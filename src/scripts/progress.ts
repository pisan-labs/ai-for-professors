// Learner progress, kept in this browser (localStorage). For a signed-in
// learner, src/scripts/progress-sync.ts also keeps it in the shared database
// (supabase/migrations/0003_progress.sql); this module stays the single place
// that reads and writes the browser's copy.

export const STORAGE_KEY = 'afp:progress:v1';

export type ModuleState = 'not-started' | 'in-progress' | 'passed';

export interface ModuleProgress {
  firstVisit?: string;
  lastVisit?: string;
  attempts?: number;
  best?: number; // best score as a fraction of questions, 0..1
  passedAt?: string;
  actionDone?: boolean;
}

export interface Progress {
  version: 1;
  modules: Record<string, ModuleProgress>;
  notes: Record<string, string>;
  last?: string;
  certName?: string;
  capstoneDone?: boolean;
}

export function emptyProgress(): Progress {
  return { version: 1, modules: {}, notes: {} };
}

/** Parse stored JSON defensively: anything unexpected yields an empty record. */
export function parseProgress(raw: string | null): Progress {
  if (!raw) return emptyProgress();
  try {
    const data = JSON.parse(raw);
    if (!data || data.version !== 1 || typeof data.modules !== 'object' || data.modules === null) {
      return emptyProgress();
    }
    return {
      version: 1,
      modules: data.modules,
      notes: typeof data.notes === 'object' && data.notes !== null ? data.notes : {},
      last: typeof data.last === 'string' ? data.last : undefined,
      certName: typeof data.certName === 'string' ? data.certName : undefined,
      capstoneDone: data.capstoneDone === true,
    };
  } catch {
    return emptyProgress();
  }
}

export function storageAvailable(): boolean {
  try {
    const k = '__afp_test__';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

export function load(): Progress {
  try {
    return parseProgress(localStorage.getItem(STORAGE_KEY));
  } catch {
    return emptyProgress();
  }
}

type SaveListener = (p: Progress) => void;
const saveListeners = new Set<SaveListener>();

/** Calls back after every save (progress-sync.ts sends the change on). Returns the unsubscribe function. */
export function onSave(fn: SaveListener): () => void {
  saveListeners.add(fn);
  return () => saveListeners.delete(fn);
}

export function save(p: Progress): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    return false;
  }
  for (const fn of saveListeners) fn(p);
  return true;
}

/** What goes to the shared database: everything but the notes, which never leave the browser. */
export interface SyncRecord {
  modules: Record<string, ModuleProgress>;
  last?: string;
  certName?: string;
  capstoneDone?: boolean;
}

const MODULE_FIELDS = ['firstVisit', 'lastVisit', 'attempts', 'best', 'passedAt', 'actionDone'] as const;

export function toSyncRecord(p: Progress): SyncRecord {
  const modules: Record<string, ModuleProgress> = {};
  for (const [slug, m] of Object.entries(p.modules)) {
    const out: Record<string, unknown> = {};
    for (const k of MODULE_FIELDS) if (m[k] !== undefined) out[k] = m[k];
    modules[slug] = out as ModuleProgress;
  }
  return { modules, last: p.last, certName: p.certName || undefined, capstoneDone: p.capstoneDone === true };
}

const earlier = (a?: string, b?: string) => (!a ? b : !b ? a : Date.parse(a) <= Date.parse(b) ? a : b);
const later = (a?: string, b?: string) => (!a ? b : !b ? a : Date.parse(a) >= Date.parse(b) ? a : b);
const iso = (v: unknown): string | undefined => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : undefined);

/**
 * Pure: the browser's progress merged with a record from the database, by the
 * rules sync_progress() uses: the best score wins, the earliest pass and first
 * visit stay, the latest last visit stays, attempts take the larger count, and
 * a tick on either side stays. The browser's notes, last module and
 * certificate name (when set) win, since they are the newest.
 */
export function mergeProgress(local: Progress, remote: Partial<SyncRecord> | null | undefined): Progress {
  const out: Progress = { ...local, modules: { ...local.modules }, notes: { ...local.notes } };
  const rm = remote && typeof remote.modules === 'object' && remote.modules !== null ? remote.modules : {};
  for (const [slug, r] of Object.entries(rm)) {
    if (!/^[a-z0-9-]{1,60}$/.test(slug) || typeof r !== 'object' || r === null) continue;
    const l = out.modules[slug] ?? {};
    const m: ModuleProgress = {};
    const firstVisit = earlier(l.firstVisit, iso(r.firstVisit));
    const lastVisit = later(l.lastVisit, iso(r.lastVisit));
    const passedAt = earlier(l.passedAt, iso(r.passedAt));
    const attempts = Math.max(l.attempts ?? 0, typeof r.attempts === 'number' ? r.attempts : 0);
    const best = Math.max(l.best ?? 0, typeof r.best === 'number' ? Math.min(1, Math.max(0, r.best)) : 0);
    if (firstVisit) m.firstVisit = firstVisit;
    if (lastVisit) m.lastVisit = lastVisit;
    if (attempts) m.attempts = attempts;
    if (best) m.best = best;
    if (passedAt) m.passedAt = passedAt;
    if (l.actionDone || r.actionDone === true) m.actionDone = true;
    out.modules[slug] = m;
  }
  if (!out.last && typeof remote?.last === 'string') out.last = remote.last;
  if (!out.certName && typeof remote?.certName === 'string' && remote.certName) out.certName = remote.certName;
  if (remote?.capstoneDone === true) out.capstoneDone = true;
  return out;
}

function update(fn: (p: Progress) => void): Progress {
  const p = load();
  fn(p);
  save(p);
  return p;
}

export function stateOf(p: Progress, slug: string): ModuleState {
  const m = p.modules[slug];
  if (!m) return 'not-started';
  if (m.passedAt) return 'passed';
  return 'in-progress';
}

export function markVisited(slug: string, now = new Date().toISOString()): Progress {
  return update((p) => {
    const m = (p.modules[slug] ??= {});
    m.firstVisit ??= now;
    m.lastVisit = now;
    p.last = slug;
  });
}

/** Pure: apply one quiz attempt to a progress record. */
export function applyAttempt(
  p: Progress,
  slug: string,
  correct: number,
  total: number,
  passMark: number,
  now = new Date().toISOString(),
): Progress {
  const m = (p.modules[slug] ??= {});
  m.attempts = (m.attempts ?? 0) + 1;
  const score = total > 0 ? correct / total : 0;
  m.best = Math.max(m.best ?? 0, score);
  if (correct >= passMark && !m.passedAt) m.passedAt = now; // the first pass stands
  return p;
}

export function recordAttempt(slug: string, correct: number, total: number, passMark: number): Progress {
  return update((p) => applyAttempt(p, slug, correct, total, passMark));
}

export function setNote(slug: string, text: string): Progress {
  return update((p) => {
    p.notes[slug] = text;
  });
}

export function setActionDone(slug: string, done: boolean): Progress {
  return update((p) => {
    (p.modules[slug] ??= {}).actionDone = done;
  });
}

export function setCertName(name: string): Progress {
  return update((p) => {
    p.certName = name;
  });
}

export function setCapstoneDone(done: boolean): Progress {
  return update((p) => {
    p.capstoneDone = done;
  });
}

export function passedCount(p: Progress, slugs: string[]): number {
  return slugs.filter((s) => stateOf(p, s) === 'passed').length;
}

export function clearAll(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* nothing stored */
  }
}

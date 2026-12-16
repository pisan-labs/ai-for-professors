// Learner progress, kept in this browser (localStorage). For a signed-in
// learner, src/scripts/progress-sync.ts also keeps it in the shared database
// (supabase/migrations/0003_progress.sql); this module stays the single place
// that reads and writes the browser's copy.

export const STORAGE_KEY = 'afp:progress:v1';
/** Which account this browser's copy last synced with (progress-sync-core.ts). */
export const OWNER_KEY = 'afp:progress-owner:v1';

export type ModuleState = 'not-started' | 'in-progress' | 'passed';

export interface ModuleProgress {
  firstVisit?: string;
  lastVisit?: string;
  attempts?: number;
  best?: number; // best score as a fraction of questions, 0..1
  passedAt?: string;
  actionDone?: boolean;
  actionDoneAt?: string; // when the tick last changed, so the newer change wins across devices
}

export interface Progress {
  version: 1;
  modules: Record<string, ModuleProgress>;
  notes: Record<string, string>;
  last?: string;
  certName?: string;
  certNameAt?: string;
  capstoneDone?: boolean;
  capstoneDoneAt?: string;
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
      certNameAt: typeof data.certNameAt === 'string' ? data.certNameAt : undefined,
      capstoneDone: data.capstoneDone === true,
      capstoneDoneAt: typeof data.capstoneDoneAt === 'string' ? data.capstoneDoneAt : undefined,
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
  certName?: string;
  certNameAt?: string;
  capstoneDone?: boolean;
  capstoneDoneAt?: string;
}

const MODULE_FIELDS = ['firstVisit', 'lastVisit', 'attempts', 'best', 'passedAt', 'actionDone', 'actionDoneAt'] as const;

/** A certificate name as the database accepts it: no control characters, at most 80 characters. */
export function cleanCertName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const chars = Array.from(name.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim()); // by code point, so no pair is split
  return chars.slice(0, 80).join('').trim();
}

export function toSyncRecord(p: Progress): SyncRecord {
  const modules: Record<string, ModuleProgress> = {};
  for (const [slug, m] of Object.entries(p.modules)) {
    const out: Record<string, unknown> = {};
    for (const k of MODULE_FIELDS) if (m[k] !== undefined) out[k] = m[k];
    modules[slug] = out as ModuleProgress;
  }
  const r: SyncRecord = { modules };
  // The learner fields go only when they say something, so an empty record writes no learner row.
  if (p.certName || p.certNameAt) {
    r.certName = cleanCertName(p.certName ?? '');
    if (p.certNameAt) r.certNameAt = p.certNameAt;
  }
  if (p.capstoneDone || p.capstoneDoneAt) {
    r.capstoneDone = p.capstoneDone === true;
    if (p.capstoneDoneAt) r.capstoneDoneAt = p.capstoneDoneAt;
  }
  return r;
}

const time = (v?: string): number => (v ? Date.parse(v) : Number.NEGATIVE_INFINITY);
const earlier = (a?: string, b?: string) => (!a ? b : !b ? a : time(a) <= time(b) ? a : b);
const later = (a?: string, b?: string) => (!a ? b : !b ? a : time(a) >= time(b) ? a : b);
const iso = (v: unknown): string | undefined => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : undefined);

/**
 * Which side of a change wins: the one changed later. A side with no time is the
 * oldest; a tie goes to the database, which every device agrees on. Returns
 * undefined when neither side has a time, and the caller decides.
 */
function newerSide(localAt?: string, remoteAt?: string): 'local' | 'remote' | undefined {
  if (!localAt && !remoteAt) return undefined;
  return time(localAt) > time(remoteAt) ? 'local' : 'remote';
}

/** The module opened most recently, by its last visit. */
export function lastOpened(p: Progress): string | undefined {
  let best: string | undefined;
  let at = Number.NEGATIVE_INFINITY;
  for (const [slug, m] of Object.entries(p.modules)) {
    const t = time(m.lastVisit);
    if (t > at) {
      at = t;
      best = slug;
    }
  }
  return best ?? p.last;
}

/**
 * Pure: the browser's progress merged with a record from the database, by the
 * rules sync_progress() uses: the best score wins, the earliest pass and first
 * visit stay, the latest last visit stays, attempts take the larger count; a
 * tick, the capstone and the certificate name take the newer change. The last
 * module is the one opened most recently. The notes are the browser's alone.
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
    const rAt = iso(r.actionDoneAt);
    const side = newerSide(l.actionDoneAt, rAt);
    const done = side === 'remote' ? r.actionDone === true : side === 'local' ? l.actionDone === true : l.actionDone === true || r.actionDone === true;
    if (done) m.actionDone = true;
    const doneAt = later(l.actionDoneAt, rAt);
    if (doneAt) m.actionDoneAt = doneAt;
    out.modules[slug] = m;
  }
  if (remote) {
    const nameAt = iso(remote.certNameAt);
    const remoteName = typeof remote.certName === 'string' ? remote.certName : undefined;
    const nameSide = newerSide(local.certNameAt, nameAt);
    if (nameSide === 'remote' || (nameSide === undefined && !local.certName && remoteName)) out.certName = remoteName;
    if (later(local.certNameAt, nameAt)) out.certNameAt = later(local.certNameAt, nameAt);
    const capAt = iso(remote.capstoneDoneAt);
    const capSide = newerSide(local.capstoneDoneAt, capAt);
    out.capstoneDone =
      capSide === 'remote' ? remote.capstoneDone === true : capSide === 'local' ? local.capstoneDone === true : local.capstoneDone === true || remote.capstoneDone === true;
    if (later(local.capstoneDoneAt, capAt)) out.capstoneDoneAt = later(local.capstoneDoneAt, capAt);
  }
  out.last = lastOpened(out);
  if (!out.certName) delete out.certName;
  return out;
}

/** Pure: this browser's copy replaced by an account's, keeping the browser's notes (another account signed in here). */
export function replaceWithAccount(local: Progress, remote: Partial<SyncRecord> | null | undefined): Progress {
  return mergeProgress({ version: 1, modules: {}, notes: { ...local.notes } }, remote);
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

export function setActionDone(slug: string, done: boolean, now = new Date().toISOString()): Progress {
  return update((p) => {
    const m = (p.modules[slug] ??= {});
    m.actionDone = done;
    m.actionDoneAt = now;
  });
}

export function setCertName(name: string, now = new Date().toISOString()): Progress {
  return update((p) => {
    const clean = cleanCertName(name);
    if (clean === (p.certName ?? '')) return; // unchanged: keep its time, so a newer change elsewhere still wins
    p.certName = clean || undefined;
    p.certNameAt = now;
  });
}

export function setCapstoneDone(done: boolean, now = new Date().toISOString()): Progress {
  return update((p) => {
    p.capstoneDone = done;
    p.capstoneDoneAt = now;
  });
}

export function passedCount(p: Progress, slugs: string[]): number {
  return slugs.filter((s) => stateOf(p, s) === 'passed').length;
}

export function clearAll(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(OWNER_KEY); // nothing left to belong to anyone: the next sign-in merges
  } catch {
    /* nothing stored */
  }
}

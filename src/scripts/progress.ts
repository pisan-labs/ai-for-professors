// Learner progress, kept in this browser (localStorage). Signed-in sync comes
// in milestone 2; this module stays the single place that reads and writes it.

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

export function save(p: Progress): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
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

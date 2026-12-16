// The logic of progress across devices, kept apart from the Supabase client so
// it can be tested on its own (tests/unit/progress-sync.test.ts). The page side
// (src/scripts/progress-sync.ts) hands it a client and tells it who is signed in.
//
// - At sign-in, the browser's progress and the account's merge (sync_progress()
//   in supabase/migrations/0003_progress.sql); after that each change is sent a
//   moment later. A change that would send the same record again is not sent,
//   so typing a note (which never leaves the browser) costs nothing.
// - The browser remembers which account its copy last synced with. When another
//   account signs in here, nothing is sent: the copy is replaced by that
//   account's (my_progress()), the notes stay, and the page says so.
// - "Delete my progress everywhere" voids any sync still on its way back, so an
//   old answer cannot restore what was just deleted.
import { OWNER_KEY, load, mergeProgress, onSave, replaceWithAccount, save, toSyncRecord, type Progress, type SyncRecord } from './progress.ts';

export { OWNER_KEY };

export type RpcClient = {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

export type SyncState = 'on' | 'off' | 'error';

export interface SyncOptions {
  delayMs?: number;
  /** The sync state, for pages that say where progress is kept (html[data-progress-sync]). */
  onState?: (state: SyncState) => void;
  /** After the browser's copy changes because of a sync, so pages can redraw. */
  onApplied?: (p: Progress) => void;
  /** Says something to the learner (another account's copy was replaced). */
  notify?: (message: string) => void;
}

export const SWITCHED_MESSAGE =
  "This browser held course progress from another account. It now shows your account's progress instead. The notes you typed in this browser are still here.";

function getOwner(): string | null {
  try {
    return localStorage.getItem(OWNER_KEY);
  } catch {
    return null;
  }
}
function setOwner(id: string): void {
  try {
    localStorage.setItem(OWNER_KEY, id);
  } catch {
    /* storage blocked: the next sign-in merges again */
  }
}

export interface ProgressSync {
  /** Who is signed in now, or null. A new person starts a sync at once. */
  setUser(id: string | null): Promise<void>;
  /** Syncs now for the signed-in person; resolves to the browser's new copy, or null when nothing was done. */
  syncNow(): Promise<Progress | null>;
  /** Deletes the account's copy and this browser's ("Delete my progress everywhere"). */
  deleteEverywhere(): Promise<void>;
  /** Stops listening for changes (tests). */
  stop(): void;
}

export function createProgressSync(client: RpcClient, opts: SyncOptions = {}): ProgressSync {
  const delay = opts.delayMs ?? 1500;
  let userId: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0; // bumped by a new person or a delete: answers from before are ignored
  let lastSent: string | null = null; // the record the database last confirmed, as JSON
  let applying = false;

  const state = (s: SyncState) => opts.onState?.(s);
  /** Saves a copy from the database. `confirmed` says whether the database now holds everything in it. */
  const apply = (p: Progress, confirmed: boolean) => {
    applying = true;
    try {
      save(p);
    } finally {
      applying = false;
    }
    lastSent = confirmed ? JSON.stringify(toSyncRecord(p)) : null;
    state('on'); // before onApplied, so a page that redraws can say where progress is kept
    opts.onApplied?.(p);
  };

  async function syncNow(): Promise<Progress | null> {
    const id = userId;
    if (!id) return null;
    const gen = generation;
    const owner = getOwner();
    if (owner && owner !== id) {
      const { data, error } = await client.rpc('my_progress');
      if (error) throw new Error(error.message);
      if (gen !== generation || userId !== id) return null;
      const replaced = replaceWithAccount(load(), data as Partial<SyncRecord>);
      setOwner(id);
      apply(replaced, true);
      opts.notify?.(SWITCHED_MESSAGE);
      return replaced;
    }
    const record = JSON.stringify(toSyncRecord(load()));
    if (record === lastSent) return null;
    const { data, error } = await client.rpc('sync_progress', { p: JSON.parse(record) });
    if (error) throw new Error(error.message);
    if (gen !== generation || userId !== id) return null;
    setOwner(id);
    // Merge into what the browser holds now, which may have changed while the request was out. A change made
    // meanwhile was not sent: leave it unconfirmed and send it shortly.
    const now = load();
    const changedMeanwhile = JSON.stringify(toSyncRecord(now)) !== record;
    const merged = mergeProgress(now, data as Partial<SyncRecord>);
    apply(merged, !changedMeanwhile);
    if (changedMeanwhile) {
      clearTimeout(timer);
      timer = setTimeout(run, delay);
    }
    return merged;
  }

  const run = () => {
    syncNow().catch(() => state('error')); // kept in the browser; the next change or page load tries again
  };

  const unsubscribe = onSave(() => {
    if (applying || !userId) return;
    clearTimeout(timer);
    timer = setTimeout(run, delay);
  });

  return {
    async setUser(id) {
      if (id === userId) return;
      userId = id;
      generation++;
      lastSent = null;
      clearTimeout(timer);
      if (!id) {
        state('off'); // signed out: the browser keeps its copy
        return;
      }
      await syncNow().catch(() => state('error'));
    },
    syncNow,
    async deleteEverywhere() {
      generation++;
      clearTimeout(timer);
      const { error } = await client.rpc('delete_progress');
      if (error) throw new Error(error.message);
      generation++; // and anything that started while the delete was out
      lastSent = null;
    },
    stop() {
      clearTimeout(timer);
      unsubscribe();
    },
  };
}

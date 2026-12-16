// Progress across devices, for a signed-in learner (PLAN.md section 6; the
// owner's yes, 16 December 2026). At sign-in the browser's progress and the
// database's merge (sync_progress() in supabase/migrations/0003_progress.sql);
// after that, each change is sent on a moment later. The notes ("In your
// course") and the capstone text never go: toSyncRecord leaves them out.
// Loaded only on a live build, after sign-in is mounted (layouts/Base.astro).
import { getSupabase, watchUser } from './session';
import { load, mergeProgress, onSave, save, toSyncRecord, type Progress, type SyncRecord } from './progress';

const DELAY_MS = 1500;

type RpcClient = { rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }> };

/** Sends the browser's progress, saves the merged answer, and tells the page. Throws on failure. */
export async function syncOnce(client: RpcClient): Promise<Progress> {
  const { data, error } = await client.rpc('sync_progress', { p: toSyncRecord(load()) });
  if (error) throw new Error(error.message);
  // Merge into what the browser holds now, which may have changed while the request was out.
  const merged = mergeProgress(load(), data as Partial<SyncRecord>);
  applying = true;
  try {
    save(merged);
  } finally {
    applying = false;
  }
  document.documentElement.dataset.progressSync = 'on'; // before the event, so pages that redraw can say so
  document.dispatchEvent(new CustomEvent('afp:progress', { detail: merged }));
  return merged;
}

/** Deletes the signed-in person's stored progress (About page). */
export async function deleteStoredProgress(client: RpcClient = getSupabase()): Promise<void> {
  const { error } = await client.rpc('delete_progress');
  if (error) throw new Error(error.message);
}

let applying = false;
let started = false;

/** Starts syncing for whoever signs in on this page. Safe to call more than once. */
export function startProgressSync(): void {
  if (started) return;
  started = true;
  const client = getSupabase();
  let userId: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const mark = (state: 'on' | 'off' | 'error') => {
    document.documentElement.dataset.progressSync = state;
  };
  const run = () => {
    if (!userId) return;
    syncOnce(client).catch(() => mark('error')); // kept in the browser; the next change or page load tries again
  };
  onSave(() => {
    if (applying || !userId) return;
    clearTimeout(timer);
    timer = setTimeout(run, DELAY_MS);
  });
  watchUser((user) => {
    const id = user?.id ?? null;
    if (id === userId) return;
    userId = id;
    clearTimeout(timer);
    if (id) run();
    else mark('off'); // signed out: the browser keeps its copy
  });
}

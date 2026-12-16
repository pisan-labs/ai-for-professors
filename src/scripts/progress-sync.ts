// Progress across devices, for a signed-in learner (PLAN.md section 6; the
// owner's yes, 16 December 2026). The rules live in progress-sync-core.ts; this
// file gives them the Supabase client, the signed-in person and the page.
// The notes ("In your course") and the capstone text never go: toSyncRecord
// leaves them out. Loaded only on a live build, after sign-in is mounted
// (layouts/Base.astro).
import { getSupabase, watchUser } from './session';
import { createProgressSync, type ProgressSync } from './progress-sync-core';

let sync: ProgressSync | null = null;

function showNotice(message: string): void {
  document.getElementById('progress-notice')?.remove();
  const box = document.createElement('div');
  box.id = 'progress-notice';
  box.className = 'progress-notice';
  box.setAttribute('role', 'status');
  const text = document.createElement('p');
  text.textContent = message;
  const ok = document.createElement('button');
  ok.type = 'button';
  ok.textContent = 'OK';
  ok.addEventListener('click', () => box.remove());
  box.append(text, ok);
  (document.querySelector('main') ?? document.body).prepend(box);
}

/** Starts syncing for whoever signs in on this page. Safe to call more than once. */
export function startProgressSync(): void {
  if (sync) return;
  const s = createProgressSync(getSupabase(), {
    onState: (state) => {
      document.documentElement.dataset.progressSync = state;
    },
    onApplied: (p) => document.dispatchEvent(new CustomEvent('afp:progress', { detail: p })),
    notify: showNotice,
  });
  sync = s;
  watchUser((user) => void s.setUser(user?.id ?? null));
}

/** Deletes the signed-in person's stored progress (About page); the caller then clears this browser's copy. */
export async function deleteStoredProgress(): Promise<void> {
  startProgressSync();
  await sync!.deleteEverywhere();
}

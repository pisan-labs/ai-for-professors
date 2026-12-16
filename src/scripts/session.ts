// Sign-in for the course, from the HintWise platform template (src/lib/platform).
// Off until the backend is live (src/lib/backend.json): then the header shows
// the template's "Sign in with Google" and "Email code", and pages can ask who
// is signed in. Notes and the capstone text stay in the browser either way;
// progress also goes to a signed-in learner's account (progress-sync.ts).
import type { User } from '@supabase/supabase-js';
import { hasSupabase, getSupabase } from '../lib/platform/supabase';
import { mountSignIn, onAuth } from '../lib/platform/auth';

export const backendLive = (): boolean => hasSupabase();

let mounted = false;
/** Mount the sign-in controls in the header (once per page). */
export function mountHeaderSignIn(): void {
  if (mounted || !backendLive()) return;
  const el = document.getElementById('signin');
  if (!el) return;
  mounted = true;
  el.hidden = false;
  mountSignIn(el);
}

/** Calls back now and on every change with the signed-in person, or null. Never calls back when the backend is off. */
export function watchUser(cb: (user: User | null) => void): () => void {
  if (!backendLive()) return () => {};
  return onAuth((user) => cb(user));
}

/** The name a person most likely wants shown: their Google name, else nothing (they type it). */
export function suggestedName(user: User | null): string {
  const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
  const name = meta.full_name ?? meta.name;
  return typeof name === 'string' ? name.slice(0, 60) : '';
}

export { getSupabase };

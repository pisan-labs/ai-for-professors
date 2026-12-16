// The admin page's logic, kept out of the page so it can be tested: the rows that
// admin_learners() (supabase/migrations/0004_admin.sql) returns, the totals at the top,
// and how dates read. Read-only; nothing here writes.

export interface LearnerRow {
  display_name: string;
  email: string | null;
  first_seen: string | null;
  last_seen: string | null;
  core_passed: number;
  optional_passed: number;
  capstone_done: boolean;
  cert_name: string | null;
}

export interface Totals {
  learners: number;
  passedOne: number;
  passedAll: number;
  certificate: number;
}

const count = (v: unknown): number => Number(v) || 0;
const text = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

/** Postgres integers can arrive as strings; make every count a number and every missing text null. */
export function normalizeRows(data: unknown): LearnerRow[] {
  if (!Array.isArray(data)) return [];
  return data.map((r: Record<string, unknown>) => ({
    display_name: String(r.display_name ?? ''),
    email: text(r.email),
    first_seen: text(r.first_seen),
    last_seen: text(r.last_seen),
    core_passed: count(r.core_passed),
    optional_passed: count(r.optional_passed),
    capstone_done: r.capstone_done === true,
    cert_name: text(r.cert_name),
  }));
}

/**
 * The totals over everyone listed. The function counts them before its row limit and repeats them on every
 * row, so they stay right when the list is cut short; with no rows, everything is zero.
 */
export function totals(data: unknown): Totals {
  const first = Array.isArray(data) && data.length ? (data[0] as Record<string, unknown>) : {};
  return {
    learners: count(first.total_learners),
    passedOne: count(first.total_passed_one),
    passedAll: count(first.total_passed_all),
    certificate: count(first.total_certificate),
  };
}

/** The status line: how many are listed, and whether the table shows fewer than that. */
export function listStatus(shown: number, total: number): string {
  if (!total) return 'Nobody has used the course signed in yet.';
  const people = `${total} ${total === 1 ? 'learner' : 'learners'}`;
  return shown < total ? `${people}. Showing the first ${shown}, most recently active first.` : `${people}.`;
}

/** A date as "16 Dec 2026", in the reader's time zone; a dash when there is none. */
export function shortDate(iso: string | null, timeZone?: string): string {
  if (!iso) return '–';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '–';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone });
}

/** What the page says when admin_learners() refuses or fails. */
export function adminError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('admin-only')) return 'This account is not an administrator of the course.';
  if (msg.includes('permission denied')) return 'Sign in with an administrator account to see this page.';
  return 'The list could not be loaded. Try again in a minute.';
}

// The admin page's logic, kept out of the page so it can be tested: the rows that
// admin_learners() (supabase/migrations/0004_admin.sql) returns, the totals at the top,
// and how dates read. Read-only; nothing here writes.

export interface LearnerRow {
  user_id: string;
  display_name: string;
  email: string | null;
  first_seen: string | null;
  last_seen: string | null;
  last_sign_in: string | null;
  core_passed: number;
  other_passed: number;
  capstone_done: boolean;
  cert_name: string | null;
}

export interface Totals {
  learners: number;
  passedOne: number;
  passedAll: number;
}

/** Postgres integers can arrive as strings; make every count a number and every missing text null. */
export function normalizeRows(data: unknown): LearnerRow[] {
  if (!Array.isArray(data)) return [];
  return data.map((r: Record<string, unknown>) => ({
    user_id: String(r.user_id ?? ''),
    display_name: String(r.display_name ?? ''),
    email: typeof r.email === 'string' ? r.email : null,
    first_seen: typeof r.first_seen === 'string' ? r.first_seen : null,
    last_seen: typeof r.last_seen === 'string' ? r.last_seen : null,
    last_sign_in: typeof r.last_sign_in === 'string' ? r.last_sign_in : null,
    core_passed: Number(r.core_passed) || 0,
    other_passed: Number(r.other_passed) || 0,
    capstone_done: r.capstone_done === true,
    cert_name: typeof r.cert_name === 'string' && r.cert_name ? r.cert_name : null,
  }));
}

/** Learners listed; those who passed at least one core module; those who passed all of them. */
export function totals(rows: LearnerRow[], coreCount: number): Totals {
  return {
    learners: rows.length,
    passedOne: rows.filter((r) => r.core_passed > 0).length,
    passedAll: rows.filter((r) => coreCount > 0 && r.core_passed >= coreCount).length,
  };
}

/** A date as "16 Dec 2026", in the reader's time zone; a dash when there is none. */
export function shortDate(iso: string | null, timeZone?: string): string {
  if (!iso) return '–';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '–';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone });
}

/** The latest of the course activity and the sign-in, for the "last seen" column. */
export function lastSeen(row: LearnerRow): string | null {
  const times = [row.last_seen, row.last_sign_in].filter((t): t is string => Boolean(t));
  if (!times.length) return null;
  return times.reduce((a, b) => (new Date(b).getTime() > new Date(a).getTime() ? b : a));
}

/** What the page says when admin_learners() refuses or fails. */
export function adminError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('admin-only')) return 'This account is not an administrator of the course.';
  if (msg.includes('permission denied')) return 'Sign in with an administrator account to see this page.';
  return 'The list could not be loaded. Try again in a minute.';
}

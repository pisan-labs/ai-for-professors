// The gallery's rules, shared by the page, the demo store and the tests.
// The database enforces the same rules (supabase/migrations/0001_gallery.sql);
// checking here first gives the person a plain message before anything is sent.

export interface GalleryItem {
  id: string;
  display_name: string;
  title: string;
  description: string;
  url: string;
  tag: string;
  created_at: string;
  votes: number;
  voted: boolean;
  mine: boolean;
}

export interface ShareInput {
  displayName: string;
  title: string;
  description: string;
  url: string;
  tag: string;
  consent: boolean;
}

/**
 * The form a claude.ai share gives, confirmed from the owner's own link on
 * 16 December 2026 (question 27): https://claude.ai/public/artifacts/<uuid>,
 * sometimes with #no_universal_links at the end, which normalizeLink drops.
 * Only that form is accepted (question 34, the owner's default): a link
 * others can't open never reaches the public list. The database's check on
 * shared_items.url is wider (it also allows /artifact/ and /code/artifact/,
 * guessed before any real link was seen); this page is the narrower gate.
 */
export const LINK_PATTERN = /^https:\/\/claude\.ai\/public\/artifacts\/[A-Za-z0-9-]{8,64}$/;
export const SHARES_PER_DAY = 5;
export const REPORTS_TO_HIDE = 3;

/** Trim, and drop a query string, fragment or trailing slash that a copied link may carry. */
export function normalizeLink(raw: string): string {
  const s = raw.trim();
  try {
    const u = new URL(s);
    u.search = '';
    u.hash = '';
    return u.toString().replace(/\/+$/, '');
  } catch {
    return s.replace(/\/+$/, '');
  }
}

const hasControl = (s: string) => /[\u0000-\u001f\u007f]/.test(s);

/** Field-by-field problems, in plain words; an empty object means the input can be sent. */
export function validateShare(input: ShareInput): Partial<Record<keyof ShareInput, string>> {
  const errors: Partial<Record<keyof ShareInput, string>> = {};
  const name = input.displayName.trim();
  if (name.length < 1 || name.length > 60 || hasControl(name)) errors.displayName = 'Give the name to show, up to 60 characters.';
  const title = input.title.trim();
  if (title.length < 3 || title.length > 80 || hasControl(title)) errors.title = 'Give a title of 3 to 80 characters.';
  if (input.description.trim().length > 200 || hasControl(input.description)) errors.description = 'Keep the description to 200 characters.';
  if (!LINK_PATTERN.test(normalizeLink(input.url))) {
    errors.url = 'Paste the link of a published Claude artifact. It starts with https://claude.ai/public/artifacts/';
  }
  if (!/^[a-z0-9-]{1,40}$/.test(input.tag)) errors.tag = 'Choose what it goes with.';
  if (!input.consent) errors.consent = 'Tick both boxes to share.';
  return errors;
}

/** Most thumbs up first, then newest: the order gallery() returns. */
export function sortItems(items: GalleryItem[]): GalleryItem[] {
  return [...items].sort((a, b) => b.votes - a.votes || b.created_at.localeCompare(a.created_at));
}

/** Database and network errors, in plain words. */
export function errorMessage(err: unknown): string {
  const raw = typeof err === 'object' && err !== null && 'message' in err ? String((err as { message: unknown }).message) : String(err);
  if (raw.includes('share-limit')) return `You can share ${SHARES_PER_DAY} items a day. Try again tomorrow.`;
  if (raw.includes('already-shared')) return 'That link is already in the gallery.';
  if (raw.includes('consent-required')) return 'Tick both boxes to share.';
  if (raw.includes('sign-in-required')) return 'Sign in first.';
  if (raw.includes('not-found')) return 'That item is no longer in the gallery.';
  if (raw.includes('link-blocked')) return 'That link was hidden after reports and cannot be shared again. Write to builder@hintwise.org if you think that is a mistake.';
  if (raw.includes('own-item')) return 'You cannot give a thumbs up to your own item.';
  if (raw.includes('url_check')) return 'Paste the link of a published Claude artifact. It starts with https://claude.ai/public/artifacts/';
  if (/fetch|network/i.test(raw)) return 'The gallery could not be reached. Check your connection and try again.';
  return 'Something went wrong. Try again in a minute.';
}

/** A report reason as the database keeps it: control characters become spaces, at most 300 characters. */
export function cleanReason(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 300);
}

/** "3 thumbs up", "1 thumb up". */
export function votesLabel(n: number): string {
  return `${n} ${n === 1 ? 'thumb' : 'thumbs'} up`;
}

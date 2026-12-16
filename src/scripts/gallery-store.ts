// Where the gallery's items live. Two stores behind one interface:
// - LiveStore: the shared HintWise database, through the functions in
//   supabase/migrations/0001_gallery.sql. Used once the backend is live.
// - DemoStore: this browser only (localStorage), clearly labelled on the page,
//   so the gallery can be tried on deploy previews before the database exists.
import { LINK_PATTERN, SHARES_PER_DAY, normalizeLink, sortItems, type GalleryItem, type ShareInput } from './gallery-core.ts';

export interface GalleryStore {
  readonly kind: 'live' | 'demo';
  list(tag?: string): Promise<GalleryItem[]>;
  share(input: ShareInput): Promise<string>;
  remove(id: string): Promise<boolean>;
  vote(id: string, on: boolean): Promise<number>;
  report(id: string, reason: string): Promise<void>;
}

/** The part of a Supabase client the live store uses. */
export interface RpcClient {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export class LiveStore implements GalleryStore {
  readonly kind = 'live' as const;
  private readonly client: RpcClient;
  constructor(client: RpcClient) {
    this.client = client;
  }

  private async call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.client.rpc(fn, args);
    if (error) throw new Error(error.message);
    return data as T;
  }

  async list(tag?: string): Promise<GalleryItem[]> {
    const rows = await this.call<GalleryItem[]>('gallery', tag ? { p_tag: tag } : {});
    return (rows ?? []).map((r) => ({ ...r, votes: Number(r.votes) }));
  }

  share(input: ShareInput): Promise<string> {
    return this.call<string>('share_item', {
      p_display_name: input.displayName,
      p_title: input.title,
      p_description: input.description,
      p_url: normalizeLink(input.url),
      p_tag: input.tag,
      p_consent: input.consent,
    });
  }

  remove(id: string): Promise<boolean> {
    return this.call<boolean>('remove_item', { p_id: id });
  }

  async vote(id: string, on: boolean): Promise<number> {
    return Number(await this.call<number>('set_vote', { p_id: id, p_on: on }));
  }

  async report(id: string, reason: string): Promise<void> {
    await this.call<boolean>('report_item', { p_id: id, p_reason: reason });
  }
}

interface DemoRow {
  id: string;
  display_name: string;
  title: string;
  description: string;
  url: string;
  tag: string;
  created_at: string;
  mine: boolean;
  votes: number;
  voted: boolean;
  reports: number;
  hidden: boolean;
}

export const DEMO_KEY = 'afp:gallery-demo:v1';

/** A stand-in for the database, in this browser only. It follows the same rules. */
export class DemoStore implements GalleryStore {
  readonly kind = 'demo' as const;
  private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  private readonly now: () => Date;
  private readonly newId: () => string;
  constructor(
    storage: Pick<Storage, 'getItem' | 'setItem'> | null,
    now: () => Date = () => new Date(),
    newId: () => string = () => Math.random().toString(36).slice(2, 12),
  ) {
    this.storage = storage;
    this.now = now;
    this.newId = newId;
  }

  private memory: DemoRow[] = [];

  private read(): DemoRow[] {
    if (!this.storage) return this.memory;
    try {
      const data = JSON.parse(this.storage.getItem(DEMO_KEY) ?? '[]');
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  private write(rows: DemoRow[]): void {
    this.memory = rows;
    try {
      this.storage?.setItem(DEMO_KEY, JSON.stringify(rows));
    } catch {
      /* the demo lasts for this page only */
    }
  }

  async list(tag?: string): Promise<GalleryItem[]> {
    const rows = this.read().filter((r) => !r.hidden && (!tag || r.tag === tag));
    return sortItems(rows.map(({ reports: _r, hidden: _h, ...item }) => item));
  }

  async share(input: ShareInput): Promise<string> {
    if (!input.consent) throw new Error('consent-required');
    const url = normalizeLink(input.url);
    if (!LINK_PATTERN.test(url)) throw new Error('url_check');
    const rows = this.read();
    if (rows.some((r) => r.url === url)) throw new Error('already-shared');
    const dayAgo = this.now().getTime() - 24 * 3600 * 1000;
    if (rows.filter((r) => r.mine && Date.parse(r.created_at) > dayAgo).length >= SHARES_PER_DAY) throw new Error('share-limit');
    const id = this.newId();
    rows.push({
      id,
      display_name: input.displayName.trim(),
      title: input.title.trim(),
      description: input.description.trim(),
      url,
      tag: input.tag,
      created_at: this.now().toISOString(),
      mine: true,
      votes: 0,
      voted: false,
      reports: 0,
      hidden: false,
    });
    this.write(rows);
    return id;
  }

  async remove(id: string): Promise<boolean> {
    const rows = this.read();
    const keep = rows.filter((r) => !(r.id === id && r.mine));
    this.write(keep);
    return keep.length !== rows.length;
  }

  async vote(id: string, on: boolean): Promise<number> {
    const rows = this.read();
    const row = rows.find((r) => r.id === id && !r.hidden);
    if (!row) throw new Error('not-found');
    if (on !== row.voted) {
      row.voted = on;
      row.votes += on ? 1 : -1;
    }
    this.write(rows);
    return row.votes;
  }

  async report(id: string, _reason: string): Promise<void> {
    const rows = this.read();
    const row = rows.find((r) => r.id === id);
    if (!row) throw new Error('not-found');
    // The demo has one person, so a report hides the item at once; the live
    // gallery hides it after reports from REPORTS_TO_HIDE different people.
    row.reports += 1;
    row.hidden = true;
    this.write(rows);
  }
}

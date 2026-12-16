// Which link targets in a Claude transcript may become real links: web, mail and
// in-page or same-site paths. Anything else (javascript:, data:, vbscript:,
// protocol-relative //host) is shown as text (src/components/Example.astro).
export function safeHref(href: string): boolean {
  return /^(https?:|mailto:|#|\/(?!\/))/i.test(href.trim());
}

/** marked's link renderer for transcripts: a safe target becomes a link, anything else its text. */
export function linkRenderer(this: { parser: { parseInline(tokens: unknown[]): string } }, { href, tokens }: { href: string; tokens: unknown[] }): string {
  const text = this.parser.parseInline(tokens);
  const attr = href.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return safeHref(href) ? `<a href="${attr}" rel="nofollow noopener">${text}</a>` : text;
}

// Which link targets in a Claude transcript may become real links: web, mail and
// in-page or same-site paths. Anything else (javascript:, data:, vbscript:,
// protocol-relative //host) is shown as text (src/components/Example.astro).
export function safeHref(href: string): boolean {
  return /^(https?:|mailto:|#|\/(?!\/))/i.test(href.trim());
}

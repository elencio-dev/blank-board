export interface Link {
  id: string;
  title: string;
  url: string;
  note: string;
}

/**
 * Turns what the user typed into a safe web address, or null.
 * Only http and https are accepted: anything else (javascript:, data:, file:) could run code or
 * read local files when clicked.
 */
export function normalizeUrl(input: string): string | null {
  const text = input.trim();
  if (text === '' || /\s/.test(text)) return null;
  let candidate = text;
  if (!/^https?:\/\//i.test(text)) {
    // "something:" is a scheme unless it is "host:port".
    if (/^[a-z][a-z0-9+.-]*:(?!\d+(\/|$))/i.test(text)) return null;
    const local = /^localhost(:\d+)?(\/|$)/i.test(text);
    candidate = `${local ? 'http' : 'https'}://${text}`;
  }
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.hostname !== 'localhost' && !url.hostname.includes('.')) return null;
  return url.href;
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

/** Does the link match what was typed in the search box? Title, site, address and note, ignoring case and accents. */
export function matchesLink(link: Link, query: string): boolean {
  const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const q = fold(query.trim());
  if (q === '') return true;
  return fold(`${link.title} ${hostOf(link.url)} ${link.url} ${link.note}`).includes(q);
}

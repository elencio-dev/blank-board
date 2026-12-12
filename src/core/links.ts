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

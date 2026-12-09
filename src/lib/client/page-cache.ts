/**
 * Instant page switches: a small in-memory cache of server-rendered pages.
 *
 * - Hovering (or touching / focusing) an internal link fetches that page in the
 *   background and keeps it for a short time.
 * - When the link is clicked, Astro's ClientRouter is handed the cached HTML
 *   instead of waiting for the server, so the page appears immediately.
 * - Each cached page is used once and expires after TTL_MS. Any change made
 *   through the app (POST/PATCH/DELETE via api()) clears the cache.
 * - Pages shown from the cache refresh their live data straight away
 *   (see useRevalidateIfCached), so nothing stays stale.
 *
 * Anything unusual (redirect, error, non-HTML) falls back to Astro's normal loader.
 */

const TTL_MS = 30_000;
const MAX_ENTRIES = 12;
const HOVER_DELAY_MS = 65;

interface Entry {
  at: number;
  html: Promise<string>;
}

const cache = new Map<string, Entry>();
let lastNavigationFromCache = false;
let initialised = false;

const keyOf = (url: URL) => url.pathname + url.search;

function eligible(anchor: HTMLAnchorElement): URL | null {
  if (!anchor.href || anchor.target === '_blank' || anchor.hasAttribute('download')) return null;
  if (anchor.hasAttribute('data-astro-reload') || anchor.closest('[data-astro-reload]')) return null;
  let url: URL;
  try {
    url = new URL(anchor.href, location.href);
  } catch {
    return null;
  }
  if (url.origin !== location.origin) return null;
  if (/^\/(api|auth|login)(\/|$)/.test(url.pathname)) return null;
  if (url.pathname === location.pathname && url.search === location.search) return null;
  return url;
}

function fresh(key: string): Entry | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > TTL_MS) {
    cache.delete(key);
    return null;
  }
  return entry;
}

function prefetch(url: URL) {
  const key = keyOf(url);
  if (fresh(key)) return;
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  const html = fetch(url.href, { credentials: 'same-origin', headers: { Accept: 'text/html' } }).then((res) => {
    const type = (res.headers.get('content-type') ?? '').split(';')[0]?.trim();
    if (!res.ok || res.redirected || type !== 'text/html') throw new Error('not cacheable');
    return res.text();
  });
  html.catch(() => cache.delete(key));
  cache.set(key, { at: Date.now(), html });
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

/** Clear every cached page (called after any change made through the app). */
export function invalidatePageCache() {
  cache.clear();
}

/** True when the page currently shown was rendered from the cache. */
export function servedFromCache(): boolean {
  return lastNavigationFromCache;
}

interface PreparationEvent extends Event {
  to: URL;
  formData?: FormData;
  newDocument: Document;
  loader: () => Promise<void>;
}

export function initPageCache() {
  if (initialised || typeof window === 'undefined') return;
  initialised = true;

  let hoverTimer: ReturnType<typeof setTimeout> | undefined;
  const anchorFrom = (e: Event) => (e.target instanceof Element ? e.target.closest('a') : null);

  document.addEventListener(
    'mouseover',
    (e) => {
      const a = anchorFrom(e);
      if (!a) return;
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(() => {
        const url = eligible(a);
        if (url) prefetch(url);
      }, HOVER_DELAY_MS);
    },
    { passive: true },
  );
  document.addEventListener('mouseout', () => clearTimeout(hoverTimer), { passive: true });
  for (const type of ['touchstart', 'focusin'] as const) {
    document.addEventListener(
      type,
      (e) => {
        const a = anchorFrom(e);
        const url = a && eligible(a);
        if (url) prefetch(url);
      },
      { passive: true },
    );
  }

  document.addEventListener('astro:before-preparation', (event) => {
    const e = event as PreparationEvent;
    lastNavigationFromCache = false;
    if (e.formData) return;
    const key = keyOf(e.to);
    const entry = fresh(key);
    if (!entry) return;
    cache.delete(key); // single use
    const original = e.loader;
    e.loader = async () => {
      let html: string;
      try {
        html = await entry.html;
      } catch {
        return original();
      }
      const doc = new DOMParser().parseFromString(html, 'text/html');
      doc.querySelectorAll('noscript').forEach((el) => el.remove());
      if (!doc.querySelector('[name="astro-view-transitions-enabled"]')) return original();
      // Make sure any stylesheet the new page needs is loaded before it is shown.
      const missing = [...doc.querySelectorAll<HTMLLinkElement>('head link[rel=stylesheet]')].filter(
        (link) => !document.querySelector(`link[rel=stylesheet][href="${CSS.escape(link.getAttribute('href') ?? '')}"]`),
      );
      await Promise.all(
        missing.map(
          (link) =>
            new Promise<void>((resolve) => {
              const preload = document.createElement('link');
              preload.rel = 'preload';
              preload.as = 'style';
              preload.href = link.href;
              preload.onload = preload.onerror = () => {
                preload.remove();
                resolve();
              };
              document.head.append(preload);
            }),
        ),
      );
      e.newDocument = doc;
      lastNavigationFromCache = true;
    };
  });
}

import { useEffect, useRef } from 'react';
import { servedFromCache } from './page-cache';

/**
 * When the page was shown from the instant-navigation cache (see page-cache.ts),
 * reload its live data once on mount so it reflects anything that changed since.
 */
export function useRevalidateIfCached(refresh: () => unknown) {
  const fn = useRef(refresh);
  fn.current = refresh;
  useEffect(() => {
    if (servedFromCache()) void Promise.resolve(fn.current()).catch(() => undefined);
  }, []);
}

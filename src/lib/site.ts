import { PUBLIC_SITE_URL } from 'astro:env/server';

/** Absolute base URL for links in auth emails. */
export function siteUrl(request: Request): string {
  const base = PUBLIC_SITE_URL?.trim() || new URL(request.url).origin;
  return base.replace(/\/+$/, '');
}

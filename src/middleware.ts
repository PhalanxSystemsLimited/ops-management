import { defineMiddleware } from 'astro:middleware';
import { loadLayoutData } from './lib/layout-data';
import { createSupabaseServerClient } from './lib/supabase/server';
import { ROLE_HOME, type UserRole } from './lib/types';

/** Reachable without a session. */
const PUBLIC_PATHS = new Set(['/login', '/auth/accept-invite', '/api/auth/login', '/api/auth/logout', '/api/auth/forgot']);
/** Sent on every page and API response. */
const SECURITY_HEADERS: Record<string, string> = {
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
};
/** Reachable by a signed-in user whose profile is still `invited`. */
const INVITED_PATHS = new Set(['/auth/accept-invite', '/api/auth/activate', '/api/auth/logout']);

const AREA_ROLES: Array<{ prefix: string; roles: UserRole[] }> = [
  { prefix: '/dev', roles: ['dev'] },
  { prefix: '/admin', roles: ['admin', 'super_admin'] },
  { prefix: '/super', roles: ['super_admin'] },
  { prefix: '/api/admin', roles: ['admin', 'super_admin'] },
  { prefix: '/api/super', roles: ['super_admin'] },
];

function matchesArea(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(prefix + '/');
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { url, request, cookies, locals, redirect } = context;
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  // Static assets, plus health/cron probes that must not create auth sessions.
  if (pathname.startsWith('/_') || pathname === '/favicon.svg' || pathname === '/robots.txt' || pathname === '/api/health' || pathname.startsWith('/api/cron/')) {
    return next();
  }

  const responseHeaders: Record<string, string> = {};
  const supabase = createSupabaseServerClient({ request, cookies, responseHeaders });
  locals.supabase = supabase;
  locals.user = null;
  locals.profile = null;

  const isApi = pathname.startsWith('/api/');
  const deny = (status: number, message: string, to: string) =>
    isApi
      ? new Response(JSON.stringify({ error: message }), { status, headers: { 'Content-Type': 'application/json' } })
      : redirect(to, 303);

  // getClaims() verifies the session JWT locally against Supabase's cached JWKS
  // (asymmetric signing keys) instead of a network round trip to the Auth server
  // on every request; legacy HS256 projects transparently fall back to getUser().
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  const user = claims?.sub ? { id: claims.sub, email: typeof claims.email === 'string' ? claims.email : null } : null;
  locals.user = user;

  if (user) {
    // Pages need the app-shell data too: start it now so it runs alongside the profile lookup.
    if (request.method === 'GET' && !isApi && !PUBLIC_PATHS.has(pathname)) {
      locals.layoutData = loadLayoutData(supabase, user.id);
    }
    const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
    locals.profile = profile;
  }
  const profile = locals.profile;

  const finish = async () => {
    const response = await next();
    for (const [key, value] of Object.entries(responseHeaders)) response.headers.set(key, value);
    for (const [key, value] of Object.entries(SECURITY_HEADERS)) response.headers.set(key, value);
    if (user) response.headers.set('Cache-Control', 'private, no-store');
    return response;
  };

  // Deactivated accounts are signed out everywhere.
  if (user && profile?.status === 'deactivated') {
    await supabase.auth.signOut();
    return deny(403, 'Account deactivated', '/login?error=deactivated');
  }

  if (PUBLIC_PATHS.has(pathname)) {
    if (pathname === '/login' && user && profile?.status === 'active') {
      return redirect(ROLE_HOME[profile.role], 303);
    }
    return finish();
  }

  if (!user || !profile) {
    if (user && !profile) await supabase.auth.signOut();
    const nextParam = pathname === '/' ? '' : `?next=${encodeURIComponent(pathname + url.search)}`;
    return deny(401, 'Not authenticated', `/login${nextParam}`);
  }

  if (profile.status === 'invited' && !INVITED_PATHS.has(pathname)) {
    return deny(403, 'Finish account activation first', '/auth/accept-invite');
  }

  if (pathname === '/') {
    return redirect(ROLE_HOME[profile.role], 303);
  }

  for (const area of AREA_ROLES) {
    if (matchesArea(pathname, area.prefix) && !area.roles.includes(profile.role)) {
      return deny(403, 'Forbidden', ROLE_HOME[profile.role]);
    }
  }

  return finish();
});

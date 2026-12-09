import type { APIRoute } from 'astro';

/**
 * Public liveness check for uptime monitors (e.g. UptimeRobot).
 * Deliberately touches no database or auth, so it is fast and never fails
 * because of an upstream service. Supports GET and HEAD.
 */
const healthy = (withBody: boolean) =>
  new Response(withBody ? JSON.stringify({ status: 'ok', time: new Date().toISOString() }) : null, {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

export const GET: APIRoute = () => healthy(true);
export const HEAD: APIRoute = () => healthy(false);

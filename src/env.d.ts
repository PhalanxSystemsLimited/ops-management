/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    supabase: import('./lib/supabase/server').ServerSupabase;
    /** Verified session identity (from the JWT claims). */
    user: { id: string; email: string | null } | null;
    profile: import('./lib/types').Profile | null;
    /** App-shell data, started early by the middleware for page requests. */
    layoutData?: Promise<import('./lib/layout-data').LayoutData>;
  }
}

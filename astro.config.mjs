// @ts-check
import { defineConfig, envField } from 'astro/config';
import react from '@astrojs/react';
import vercel from '@astrojs/vercel';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  output: 'server',
  adapter: vercel({ maxDuration: 30 }),
  integrations: [react()],
  // Hover prefetch is handled by src/lib/client/page-cache.ts (Astro's own prefetch can't
  // reuse pages sent with Cache-Control: no-store).
  prefetch: false,
  security: { checkOrigin: true },
  env: {
    schema: {
      PUBLIC_SUPABASE_URL: envField.string({ context: 'client', access: 'public', url: true }),
      PUBLIC_SUPABASE_ANON_KEY: envField.string({ context: 'client', access: 'public' }),
      PUBLIC_APP_NAME: envField.string({ context: 'client', access: 'public', default: 'TaskFlow' }),
      PUBLIC_SITE_URL: envField.string({ context: 'server', access: 'public', optional: true }),
      SUPABASE_SERVICE_ROLE_KEY: envField.string({ context: 'server', access: 'secret' }),
      SUPER_ADMIN_EMAIL: envField.string({ context: 'server', access: 'secret', optional: true }),
      CRON_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
      // App emails (notifications, reminders). All optional: email is off until SMTP_HOST/USER/PASS are set.
      SMTP_HOST: envField.string({ context: 'server', access: 'secret', optional: true }),
      SMTP_PORT: envField.number({ context: 'server', access: 'secret', optional: true }),
      SMTP_USER: envField.string({ context: 'server', access: 'secret', optional: true }),
      SMTP_PASS: envField.string({ context: 'server', access: 'secret', optional: true }),
      SMTP_FROM: envField.string({ context: 'server', access: 'secret', optional: true }),
    },
    validateSecrets: false,
  },
  vite: {
    plugins: [tailwindcss()],
    server: { watch: { ignored: ['**/refrence designs/**'] } },
  },
});

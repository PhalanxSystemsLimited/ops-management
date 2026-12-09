// @ts-check
import { defineConfig, envField } from 'astro/config';
import react from '@astrojs/react';
import vercel from '@astrojs/vercel';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  output: 'server',
  adapter: vercel({ maxDuration: 30 }),
  integrations: [react()],
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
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
    },
    validateSecrets: false,
  },
  vite: {
    plugins: [tailwindcss()],
    server: { watch: { ignored: ['**/refrence designs/**'] } },
  },
});

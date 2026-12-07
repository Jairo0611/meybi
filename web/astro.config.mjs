// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { sitio } from './src/content/meybi.ts';

// Sitio 100 % estático: el resultado de `npm run build` (carpeta dist/) se puede
// publicar en cualquier hosting estático (Cloudflare, Netlify, etc.).
export default defineConfig({
  site: sitio.url,
  output: 'static',
  trailingSlash: 'ignore',
  integrations: [sitemap()],
  build: { inlineStylesheets: 'always' },
});

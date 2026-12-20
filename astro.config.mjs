import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// Versions visées : iOS 15 / Safari 15.4 (oklch), Chrome 100, Firefox 100. lightningcss écrit alors
// des repliements pour light-dark(), color-mix() et oklch() dans le CSS généré.
const v = (major) => major << 16;

export default defineConfig({
  site: 'https://sftss.github.io',
  i18n: {
    defaultLocale: 'fr',
    locales: ['fr', 'en'],
    routing: {
      prefixDefaultLocale: true,
      // La racine choisit la langue côté navigateur (src/pages/index.astro).
      redirectToDefaultLocale: false,
    },
  },
  vite: {
    css: {
      transformer: 'lightningcss',
      lightningcss: { targets: { chrome: v(100), edge: v(100), firefox: v(100), safari: (15 << 16) | (4 << 8) } },
    },
    build: { cssMinify: 'lightningcss', cssTarget: ['chrome100', 'edge100', 'firefox100', 'safari15.4'] },
  },
  integrations: [
    sitemap({
      i18n: { defaultLocale: 'fr', locales: { fr: 'fr-FR', en: 'en-US' } },
      filter: (page) => /\/(fr|en)\//.test(page),
    }),
  ],
});

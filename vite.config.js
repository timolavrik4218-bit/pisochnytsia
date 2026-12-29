import { defineConfig } from 'vite';

export default defineConfig({
  // Відносні шляхи: dist/ працює і в корені сайту, і в підпапці (GitHub Pages).
  base: './',
  build: { chunkSizeWarningLimit: 1200 },
});

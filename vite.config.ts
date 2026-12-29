import { defineConfig } from 'vite';

// Relative base ensures assets load cleanly on GitHub Pages (/<repo-name>/)
export default defineConfig({
  base: './',
});

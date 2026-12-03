import { defineConfig } from 'vite';

export default defineConfig({
  // Use relative paths so the built site works from any folder,
  // e.g. https://<user>.github.io/art-gallery/
  base: './',
  // Serve the images in Pictures/ at the site root (e.g. ./Lush.jpg)
  publicDir: 'Pictures',
});

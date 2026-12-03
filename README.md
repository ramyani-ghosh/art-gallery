# Ramyani's Gallery

A walk-through 3D art gallery built with [three.js](https://threejs.org/).

**Live:** https://ramyani-ghosh.github.io/art-gallery/

## Editing the gallery

- **Paintings:** put image files in `Pictures/` and list them in `artworks.json` (title, year, medium).
- **Gallery name / About text:** `gallery.json`.

## Running locally

```bash
npm install
npm run dev
```

Pushing to `main` rebuilds and redeploys the site automatically (see `.github/workflows/deploy.yml`).

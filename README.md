# Ramyani's Gallery

A walk-through 3D art gallery built with [three.js](https://threejs.org/).

**Live:** https://ramyani-ghosh.github.io/art-gallery/

## Editing the gallery

- **Paintings:** put image files in `Pictures/` and list them in `artworks.json` (title, year, medium).
- **Gallery name / About text:** `gallery.json`.
- **Books on podiums:** list them in `books.json` (title, subtitle, folder, room). Put the page images in
  `Pictures/<folder>/` (e.g. `Pictures/Inktober 2019/`); they appear one per page in file-name order, with the file name (minus `.png`/`.jpg`) as the caption under each
  (`1.jpg, 2.jpg … 10.jpg` sort correctly).

## Running locally

```bash
npm install
npm run dev
```

Pushing to `main` rebuilds and redeploys the site automatically (see `.github/workflows/deploy.yml`).

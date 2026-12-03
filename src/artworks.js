// Your artwork list lives in `artworks.json` at the project root,
// and the image files live in the `Pictures/` folder.
//
// Each entry in artworks.json looks like:
//   { "file": "Lush.jpg", "title": "Lush", "year": "2024" }
// You can also add "medium" and "description" to any entry and they
// will show up on that piece's title card.
//
// Pieces are hung around the room in the order they appear in the JSON.

import list from '../artworks.json';

export const artworks = list.map((a) => ({
  ...a,
  // BASE_URL keeps image paths working when the site lives in a subfolder (e.g. on GitHub Pages)
  src: a.file ? import.meta.env.BASE_URL + encodeURIComponent(a.file) : null,
}));

// Room size in meters. Make it bigger if you add lots of pieces.
export const room = { width: 24, depth: 16, height: 5.5 };

// Gallery name and the text in the (i) panel live in gallery.json.
export { default as galleryInfo } from '../gallery.json';

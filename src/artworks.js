// Your artwork list lives in `artworks.json` at the project root, grouped by room:
//
//   {
//     "Room 1": [ { "file": "Lush.jpg", "title": "Lush", "year": "2024", "medium": "Oil on canvas" }, ... ],
//     "Room 2": [ ... ],
//     "Room 3": [ ... ]      ← add more rooms by adding more sections
//   }
//
// Rooms are built left to right in the order they appear, each joined to the
// next by a doorway. A room with an empty list ([]) is built empty.
// Image files live in the `Pictures/` folder.

import data from '../artworks.json';

// BASE_URL keeps image paths working when the site lives in a subfolder (e.g. on GitHub Pages)
// In the built site, PNGs are converted to smaller JPEGs (see scripts/optimize-images.mjs)
export const webName = (file) => (import.meta.env.PROD ? file.replace(/\.png$/i, '.jpg') : file);
const withSrc = (a) => ({ ...a, src: a.file ? import.meta.env.BASE_URL + encodeURIComponent(webName(a.file)) : null });

// (An older flat list is treated as a single room.)
const grouped = Array.isArray(data) ? { 'Room 1': data } : data;

// Per-room options (keyed by the room's name in artworks.json):
//   wallInsteadOfWindows: N  → the middle N windows become plain wall for more paintings
export const roomSettings = {
  'Room 2': { wallInsteadOfWindows: 2 },
};

export const rooms = Object.entries(grouped).map(([name, list]) => ({
  name,
  artworks: (list || []).map(withSrc),
  settings: roomSettings[name] || {},
}));

export const artworks = rooms.flatMap((r) => r.artworks);

// Size of each room in meters (all rooms are the same size).
// About 8 paintings fit comfortably in a room this size.
export const roomSize = { width: 14, depth: 12, height: 5.5 };

// Gallery name and the text in the (i) panel live in gallery.json.
export { default as galleryInfo } from '../gallery.json';

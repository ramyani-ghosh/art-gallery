import { defineConfig } from 'vite';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';

const BOOKS_JSON = path.resolve('books.json');
const PICTURES = path.resolve('Pictures');
const IMAGE = /\.(jpe?g|png|webp)$/i;

// `import books from 'virtual:books'` gives books.json with each book's `pages`:
// the image files in its Pictures/<folder>, in name order (1, 2, … 10, 11).
function booksPlugin() {
  const id = 'virtual:books', resolved = '\0' + id;
  const pageFolders = () => {
    if (!existsSync(BOOKS_JSON)) return [];
    return JSON.parse(readFileSync(BOOKS_JSON, 'utf8')).map((b) => b.folder).filter(Boolean);
  };
  return {
    name: 'gallery-books',
    resolveId: (x) => (x === id ? resolved : null),
    load(x) {
      if (x !== resolved) return null;
      this.addWatchFile(BOOKS_JSON);
      const books = existsSync(BOOKS_JSON) ? JSON.parse(readFileSync(BOOKS_JSON, 'utf8')) : [];
      for (const b of books) {
        const dir = path.join(PICTURES, b.folder || '');
        b.pages = b.folder && existsSync(dir)
          ? readdirSync(dir).filter((f) => IMAGE.test(f)).sort((a, c) => a.localeCompare(c, undefined, { numeric: true }))
          : [];
      }
      return `export default ${JSON.stringify(books)};`;
    },
    configureServer(server) {
      // adding/removing a page image reloads the page with the new list
      const onChange = (file) => {
        const rel = path.relative(PICTURES, file).split(path.sep);
        if (path.resolve(file) === BOOKS_JSON || (rel.length > 1 && pageFolders().includes(rel[0]))) {
          const mod = server.moduleGraph.getModuleById(resolved);
          if (mod) server.moduleGraph.invalidateModule(mod);
          server.ws.send({ type: 'full-reload' });
        }
      };
      server.watcher.add([PICTURES, BOOKS_JSON]);
      server.watcher.on('add', onChange);
      server.watcher.on('unlink', onChange);
    },
  };
}

export default defineConfig({
  // Use relative paths so the built site works from any folder,
  // e.g. https://<user>.github.io/art-gallery/
  base: './',
  // Serve the images in Pictures/ at the site root (e.g. ./Lush.jpg)
  publicDir: 'Pictures',
  plugins: [booksPlugin()],
});

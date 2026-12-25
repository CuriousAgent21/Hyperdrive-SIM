// scripts/make-precache.mjs  (runs after "vite build")
// Writes dist/precache.json: the list of every file in dist/. The service worker (public/sw.js) downloads
// all of them the first time the game is opened online, so afterwards it runs with NO internet.
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = 'dist';
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else files.push('./' + relative(root, p).split('\\').join('/'));
  }
})(root);
// the .glb copies are not used by the game (it loads the .json models), so they are left out to save space
const list = files.filter((f) => f !== './sw.js' && f !== './precache.json' && !f.endsWith('.glb'));
// "version" changes on every build, so a new build replaces the old offline copy.
writeFileSync(join(root, 'precache.json'), JSON.stringify({ version: Date.now(), files: ['./', ...list] }));
console.log(`precache.json: ${list.length} files`);

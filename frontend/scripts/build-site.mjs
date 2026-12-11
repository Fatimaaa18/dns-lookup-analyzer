/** Prepare the existing Sites static publication. No application build is needed. */
import { cp, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const frontend = fileURLToPath(new URL('../', import.meta.url));
const destination = path.resolve(frontend, '../dist');
const runtimeFiles = [
  'index.html', 'style.css', 'cinematic.css', 'learn.css',
  'script.js', 'config.js', 'api.js', 'all-lookup.js', 'fixtures.js', 'record-utils.js',
  'sphere.js', 'motion.js', 'lookup-motion.js', 'learn.js', 'constellation-model.js', 'constellation.js', 'constellation.css', 'ttl-model.js', 'ttl-lab.js', 'ttl-lab.css', 'command-model.js', 'command-palette.js', 'command-palette.css', 'assets',
];

// dist is the documented generated output, never the team's source directory.
await rm(destination, { recursive:true, force:true });
await mkdir(destination, { recursive:true });
for (const name of runtimeFiles) {
  await cp(path.join(frontend, name), path.join(destination, name), { recursive:true });
}
console.log(`Prepared ${runtimeFiles.length} runtime entries in dist/. Development harness, documentation and screenshots are excluded.`);

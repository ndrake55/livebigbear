// Runs before every build. Stops the build if the app's code contains a command that could wipe
// or reshape a table holding people's data. The app only ever adds tables and columns; anything
// that removes one must be a deliberate, reviewed exception listed in ALLOWED below.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RULES = [
  { name: 'DROP TABLE', re: /\bDROP\s+TABLE\b/i },
  { name: 'DROP SCHEMA', re: /\bDROP\s+SCHEMA\b/i },
  { name: 'DROP DATABASE', re: /\bDROP\s+DATABASE\b/i },
  { name: 'TRUNCATE', re: /\bTRUNCATE\b/i },
  { name: 'DROP COLUMN', re: /\bDROP\s+COLUMN\b/i },
  { name: 'RENAME (table or column)', re: /\bALTER\s+TABLE\b[^;`]*\bRENAME\b/i },
  // A delete with no WHERE empties the table.
  { name: 'DELETE without WHERE', re: /\bDELETE\s+FROM\s+[a-z_]+\s*(?![^;`]*\bWHERE\b)[;`]/i },
];

/** Deliberate exceptions: "path:rule name". Empty on purpose. Adding one needs the owner's say-so. */
const ALLOWED = new Set([]);

/** Every forbidden command found in one file's text. */
export function findWipes(text) {
  return RULES.filter((r) => r.re.test(text)).map((r) => r.name);
}

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* files(path);
    else if (/\.(ts|tsx|js|mjs|sql)$/.test(name) && !/\.test\.tsx?$/.test(name)) yield path;
  }
}

/** Scans the app's own code. Tests are left out: they wipe their own throwaway database. */
export function scan(root = '.') {
  const found = [];
  for (const dir of ['app', 'lib', 'scripts']) {
    for (const path of files(join(root, dir))) {
      if (path.endsWith('check-no-wipe.mjs')) continue;
      for (const rule of findWipes(readFileSync(path, 'utf8'))) {
        if (!ALLOWED.has(`${path}:${rule}`)) found.push(`${path}: ${rule}`);
      }
    }
  }
  return found;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const found = scan();
  if (found.length > 0) {
    console.error('\nBuild stopped: the code contains a command that could wipe or reshape a database table.\n');
    for (const f of found) console.error(`  ${f}`);
    console.error('\nThe app must only add tables and columns. See "Data safety" in PLAN.md.\n');
    process.exit(1);
  }
  console.log('Data safety check passed: no table-wiping commands in the app.');
}

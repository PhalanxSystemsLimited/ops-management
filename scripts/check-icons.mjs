#!/usr/bin/env node
/**
 * The Material Symbols font is loaded as a subset (see src/layouts/BaseHead.astro),
 * so any icon name missing from that list renders as plain text. This script finds
 * icon names used in src/ (and the badge icons seeded in supabase/schema.sql) and
 * fails if any is missing from the subset.
 *
 *   node scripts/check-icons.mjs
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const headPath = join(root, 'src/layouts/BaseHead.astro');

const subsetMatch = readFileSync(headPath, 'utf8').match(/icon_names=([a-z0-9_,]+)/);
if (!subsetMatch) {
  console.error('Could not find icon_names= in BaseHead.astro');
  process.exit(1);
}
const subset = subsetMatch[1].split(',');
const subsetSet = new Set(subset);

const sorted = [...subset].sort();
if (subset.join(',') !== sorted.join(',')) console.warn('warning: icon_names in BaseHead.astro is not alphabetical');

/**
 * Where icon names appear:
 *   icon: 'name'  /  icon="name"  /  icon={'name'}           (props, config objects)
 *   <Icon name="name" …>                                      (literal)
 *   <Icon name={cond ? 'a' : 'b'} …>                          (the possible results of the expression)
 *   <span class="icon">name</span>                           (Astro markup)
 */
const ICON_PROP = /\bicon\s*[:=]\s*\{?\s*['"]([a-z][a-z0-9_]*)['"]/g;
const ICON_LITERAL = /<Icon\b[^>]*?\bname="([a-z][a-z0-9_]*)"/g;
const ICON_EXPR = /<Icon\b[^>]*?\bname=\{([^}]*)\}/g;
const ICON_SPAN = /class="icon\b[^"]*"[^>]*>\s*([a-z][a-z0-9_]*)\s*</g;
/** const brandIcon = cond ? 'a' : 'b'  (variables whose name ends in Icon) */
const ICON_VAR = /\b\w+Icon\s*=([^;\n]*)/g;
const BRANCH = /[?:]\s*['"]([a-z][a-z0-9_]*)['"]/g;
const QUOTED = /['"]([a-z][a-z0-9_]*)['"]/g;
const SNAKE = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;

const used = new Map(); // name -> first location

function scanFile(file) {
  const text = readFileSync(file, 'utf8');
  const add = (name, index) => {
    if (!SNAKE.test(name) || used.has(name)) return;
    const line = text.slice(0, index).split('\n').length;
    used.set(name, `${relative(root, file)}:${line}`);
  };
  for (const m of text.matchAll(ICON_PROP)) add(m[1], m.index);
  for (const m of text.matchAll(ICON_LITERAL)) add(m[1], m.index);
  for (const m of text.matchAll(ICON_EXPR)) {
    // name={'x'} or the possible results of a ternary / ?? (not values it is compared against)
    const whole = m[1].trim().match(/^['"]([a-z][a-z0-9_]*)['"]$/);
    if (whole) add(whole[1], m.index);
    else for (const q of m[1].matchAll(BRANCH)) add(q[1], m.index);
  }
  for (const m of text.matchAll(ICON_SPAN)) add(m[1], m.index);
  for (const m of text.matchAll(ICON_VAR)) for (const q of m[1].matchAll(BRANCH)) add(q[1], m.index);
}

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(tsx|ts|astro)$/.test(entry) && !path.endsWith('database.types.ts')) scanFile(path);
  }
}

walk(join(root, 'src'));

// Badge icons seeded in the database.
const schema = readFileSync(join(root, 'supabase/schema.sql'), 'utf8');
const badgeBlock = schema.match(/insert into public\.badges[\s\S]*?;\s*$/m)?.[0] ?? '';
for (const row of badgeBlock.matchAll(/\(\s*'[^']*',\s*'[^']*',\s*'[^']*',\s*'([a-z0-9_]+)'/g)) {
  if (!used.has(row[1])) used.set(row[1], 'supabase/schema.sql (badges)');
}

// Every referenced name must be in the subset.
const missing = [...used].filter(([name]) => !subsetSet.has(name));

if (missing.length) {
  console.error('Icons used but missing from the font subset in src/layouts/BaseHead.astro:');
  for (const [name, where] of missing) console.error(`  - ${name}  (${where})`);
  console.error('\nAdd them to icon_names= (keep the list alphabetical).');
  process.exit(1);
}
console.log(`Icon check passed: ${used.size} icon names referenced, all in the subset (${subset.length} icons).`);

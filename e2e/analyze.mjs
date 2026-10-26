// Triage the sweep report: what is broken, grouped by cause rather than by page.
import fs from 'node:fs';
const r = JSON.parse(fs.readFileSync('./out/report.json', 'utf8'));

const all = [];
for (const [sid, st] of Object.entries(r.stacks))
  for (const [theme, th] of Object.entries(st.themes))
    for (const x of th.results) all.push({ sid, theme, ...x });

const n = all.length;
console.log(`\n=== SWEEP: ${n} page-loads, authenticated=${r.authenticated} ===`);
for (const [sid, st] of Object.entries(r.stacks))
  for (const [t, th] of Object.entries(st.themes))
    console.log(`    ${sid}/${t} loggedIn=${th.loggedIn} pages=${th.results.length}`);

// ── 1. hard failures ──────────────────────────────────────────────────────
const failed = all.filter(x => x.error || (x.status && x.status >= 400));
const redirected = all.filter(x => x.redirectedToLogin);
console.log(`\n--- hard failures: ${failed.length} | redirected to login: ${redirected.length}`);
for (const x of failed.slice(0, 12)) console.log(`    ${x.sid}/${x.theme}/${x.id} status=${x.status} ${(x.error || '').slice(0, 90)}`);
if (redirected.length) {
  const ids = [...new Set(redirected.map(x => x.id))];
  console.log(`    redirected page ids: ${ids.join(', ')}`);
}

// ── 2. JS errors, grouped by message ──────────────────────────────────────
const byErr = new Map();
for (const x of all) for (const e of x.consoleErrors) {
  const key = e.split('\n')[0].slice(0, 120);
  if (!byErr.has(key)) byErr.set(key, []);
  byErr.get(key).push(`${x.sid}/${x.theme}/${x.id}`);
}
console.log(`\n--- JS errors: ${byErr.size} distinct`);
for (const [msg, where] of byErr) console.log(`    [${where.length}x] ${msg}\n        e.g. ${where.slice(0, 3).join(', ')}`);

// ── 3. dark-mode light-surface leaks, grouped by selector ─────────────────
const bySel = new Map();
for (const x of all.filter(x => x.theme === 'dark'))
  for (const l of (x.leaks || [])) {
    const key = `${l.sel}  ${l.bg}`;
    if (!bySel.has(key)) bySel.set(key, new Set());
    bySel.get(key).add(`${x.sid}/${x.id}`);
  }
console.log(`\n--- dark-mode leaks: ${bySel.size} distinct selectors`);
for (const [sel, where] of [...bySel].sort((a, b) => b[1].size - a[1].size))
  console.log(`    [${where.size} pages] ${sel}\n        e.g. ${[...where].slice(0, 4).join(', ')}`);

// ── 4. structural drift 6.1 vs 7.0 ────────────────────────────────────────
console.log(`\n--- structural drift (6.1 vs 7.0, same page+theme)`);
let drift = 0;
for (const theme of ['light', 'dark']) {
  const a = all.filter(x => x.sid === 'r61' && x.theme === theme);
  for (const x of a) {
    const y = all.find(z => z.sid === 'r70' && z.theme === theme && z.id === x.id);
    if (!y) continue;
    const d = [];
    if (x.unifiedBar !== y.unifiedBar) d.push(`unifiedBar ${x.unifiedBar}->${y.unifiedBar}`);
    if (x.themeToggle !== y.themeToggle) d.push(`toggle ${x.themeToggle}->${y.themeToggle}`);
    if (x.navLinks !== y.navLinks) d.push(`navLinks ${x.navLinks}->${y.navLinks}`);
    if (x.horizontalOverflow !== y.horizontalOverflow) d.push(`hOverflow ${x.horizontalOverflow}->${y.horizontalOverflow}`);
    if (x.hasPrismTheme !== y.hasPrismTheme) d.push(`prismTheme ${x.hasPrismTheme}->${y.hasPrismTheme}`);
    if (d.length) { drift++; console.log(`    ${theme}/${x.id}: ${d.join(', ')}`); }
  }
}
if (!drift) console.log('    none — 6.1 and 7.0 render structurally identically on every page');

// ── 5. horizontal overflow (layout breakage) ──────────────────────────────
const ovf = all.filter(x => x.horizontalOverflow);
console.log(`\n--- horizontal overflow: ${ovf.length} page-loads`);
for (const x of [...new Set(ovf.map(x => `${x.sid}/${x.theme}/${x.id} (${x.scrollWidth}px)`))].slice(0, 12))
  console.log(`    ${x}`);
console.log();

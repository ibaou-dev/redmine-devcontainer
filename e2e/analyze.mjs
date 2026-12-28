// Triage the sweep report: what is broken, grouped by cause rather than by page.
import fs from 'node:fs';
const r = JSON.parse(fs.readFileSync('./out/report.json', 'utf8'));

const all = [];
for (const [sid, st] of Object.entries(r.stacks))
  for (const [vp, v] of Object.entries(st.viewports))
    for (const [theme, th] of Object.entries(v.themes))
      for (const x of th.results) all.push({ sid, vp, theme, ...x });

console.log(`\n=== SWEEP: ${all.length} page-loads, authenticated=${r.authenticated} ===`);
for (const [sid, st] of Object.entries(r.stacks))
  for (const [vp, v] of Object.entries(st.viewports))
    for (const [t, th] of Object.entries(v.themes))
      console.log(`    ${sid}/${vp}/${t}  ${v.width}x${v.height}  loggedIn=${th.loggedIn} pages=${th.results.length}`);

// ── 1. hard failures ──────────────────────────────────────────────────────
const failed = all.filter(x => x.error || (x.status && x.status >= 400));
console.log(`\n--- hard failures: ${failed.length} | redirected to login: ${all.filter(x => x.redirectedToLogin).length}`);
for (const x of failed.slice(0, 10))
  console.log(`    ${x.sid}/${x.vp}/${x.theme}/${x.id} status=${x.status} ${(x.error || '').split('\n')[0].slice(0, 80)}`);

// ── 2. did the theme's JS layer run, per viewport ─────────────────────────
console.log(`\n--- viewport class applied (proves initViewportClasses ran)`);
const expected = { desktop: 'desktop', tablet: 'tablet', mobile: 'mobile' };
for (const vp of [...new Set(all.map(x => x.vp))]) {
  const rows = all.filter(x => x.vp === vp);
  const wrong = rows.filter(x => x.viewportClass !== expected[vp]);
  console.log(`    ${vp.padEnd(8)} correct=${rows.length - wrong.length}/${rows.length}  unifiedBar=${rows.filter(x => x.unifiedBar).length}  themeToggle=${rows.filter(x => x.themeToggle).length}  flyout=${rows.filter(x => x.flyoutMenu).length}`);
  if (wrong.length) console.log(`        wrong on: ${[...new Set(wrong.map(x => `${x.sid}/${x.theme}/${x.id}=${x.viewportClass}`))].slice(0, 4).join(', ')}`);
}

// ── 3. JS errors, grouped by message ──────────────────────────────────────
const byErr = new Map();
for (const x of all) for (const e of x.consoleErrors) {
  const k = e.split('\n')[0].slice(0, 110);
  if (!byErr.has(k)) byErr.set(k, []);
  byErr.get(k).push(`${x.sid}/${x.vp}/${x.theme}/${x.id}`);
}
console.log(`\n--- JS errors: ${byErr.size} distinct`);
for (const [msg, where] of byErr) console.log(`    [${where.length}x] ${msg}\n        e.g. ${where.slice(0, 3).join(', ')}`);

// ── 4. dark-mode leaks, grouped by selector ───────────────────────────────
const bySel = new Map();
for (const x of all.filter(x => x.theme === 'dark'))
  for (const l of (x.leaks || [])) {
    const k = `${l.sel}  ${l.bg}`;
    if (!bySel.has(k)) bySel.set(k, { pages: new Set(), vps: new Set(), stacks: new Set() });
    const e = bySel.get(k);
    e.pages.add(x.id); e.vps.add(x.vp); e.stacks.add(x.sid);
  }
console.log(`\n--- dark-mode leaks: ${bySel.size} distinct selectors`);
for (const [sel, e] of [...bySel].sort((a, b) => b[1].pages.size - a[1].pages.size).slice(0, 25))
  console.log(`    [${e.pages.size} pages | ${[...e.vps].join('+')} | ${[...e.stacks].join('+')}] ${sel}\n        e.g. ${[...e.pages].slice(0, 4).join(', ')}`);

// ── 5. structural drift 6.1 vs 7.0 within the same viewport+theme ─────────
console.log(`\n--- structural drift (6.1 vs 7.0, same page+viewport+theme)`);
let drift = 0;
for (const x of all.filter(x => x.sid === 'r61')) {
  const y = all.find(z => z.sid === 'r70' && z.vp === x.vp && z.theme === x.theme && z.id === x.id);
  if (!y) continue;
  const d = [];
  for (const k of ['unifiedBar', 'themeToggle', 'navLinks', 'horizontalOverflow', 'hasPrismTheme', 'viewportClass', 'flyoutMenu'])
    if (x[k] !== y[k]) d.push(`${k} ${x[k]}->${y[k]}`);
  if (d.length) { drift++; console.log(`    ${x.vp}/${x.theme}/${x.id}: ${d.join(', ')}`); }
}
if (!drift) console.log('    none — 6.1 and 7.0 render structurally identically everywhere');

// ── 6. horizontal overflow — the classic mobile failure ───────────────────
const ovf = all.filter(x => x.horizontalOverflow);
console.log(`\n--- horizontal overflow: ${ovf.length} page-loads`);
const ovfBy = new Map();
for (const x of ovf) {
  const k = `${x.vp}/${x.id}`;
  if (!ovfBy.has(k)) ovfBy.set(k, new Set());
  ovfBy.get(k).add(`${x.sid}/${x.theme} ${x.scrollWidth}px`);
}
for (const [k, v] of [...ovfBy].slice(0, 25)) console.log(`    ${k}: ${[...v].join(', ')}`);
console.log();

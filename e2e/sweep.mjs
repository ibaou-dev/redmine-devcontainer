// Prism theme 6.x/7.x comparison sweep.
//
// For each {Redmine version} x {light,dark} x {page}: navigate, capture console
// errors, run structural assertions, detect light-surface leaks in dark mode, and
// screenshot. Writes out/<version>/<theme>/<page>.png plus report.json.
//
//   node sweep.mjs [--creds <file>] [--only <id,id>] [--anon]
//
// The creds file holds a single line "login:password" and is never echoed.

import { chromium } from 'playwright';
import { PAGES } from './manifest.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';

const OUT = path.resolve('out');

// The theme has three CSS regimes, so one desktop pass proves only a third of it:
//   <=480  prism-mobile   (plus core's <=599 rules)
//   <=899  prism-tablet   (600-899 exercises <=899 WITHOUT <=599)
//   >=900  prism-desktop  (the unified header is built only here)
const VIEWPORTS = [
  { id: 'desktop', width: 1600, height: 1000 },
  { id: 'tablet',  width: 768,  height: 1024 },
  { id: 'mobile',  width: 390,  height: 844  },
];

const STACKS = [
  { id: 'r61', label: 'Redmine 6.1.5', base: 'http://localhost:4000' },
  { id: 'r70', label: 'Redmine 7.0.2', base: 'http://localhost:4002' },
];

const args = process.argv.slice(2);
const argOf = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const ANON_ONLY = args.includes('--anon');
const ONLY = (argOf('--only') || '').split(',').filter(Boolean);
const CREDS_FILE = argOf('--creds');
const ONLY_VP = (argOf('--viewports') || '').split(',').filter(Boolean);

async function loadCreds() {
  if (!CREDS_FILE) return null;
  try {
    const raw = (await fs.readFile(CREDS_FILE, 'utf8')).trim();
    const i = raw.indexOf(':');
    if (i < 0) return null;
    return { user: raw.slice(0, i), pass: raw.slice(i + 1) };
  } catch { return null; }
}

// ── in-page probe: structure + dark-mode light-surface leaks ───────────────
const PROBE = () => {
  const lum = c => {
    c = c || '';
    // getComputedStyle returns color(srgb r g b [/ a]) for anything that went
    // through color-mix() — which this theme uses for several tokens. Parsing
    // only rgb()/rgba() silently skipped every one of them, so a whole class of
    // surface was invisible to this check. Components here are already 0..1.
    let m = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)/.exec(c);
    if (m) {
      const a = m[4] === undefined ? 1 : parseFloat(m[4]);
      if (a < 0.5) return null;
      const [r, g, b] = [1, 2, 3].map(i => parseFloat(m[i]));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
    m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(c);
    if (!m) return null;
    const a = m[4] === undefined ? 1 : parseFloat(m[4]);
    if (a < 0.5) return null;                       // transparent: inherits, not a leak
    const [r, g, b] = [1, 2, 3].map(i => parseFloat(m[i]) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const sel = el => {
    if (el.id) return '#' + el.id;
    const cls = (el.className && typeof el.className === 'string')
      ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    return el.tagName.toLowerCase() + cls;
  };

  const theme = document.documentElement.getAttribute('data-theme');
  const leaks = [];
  if (theme === 'dark') {
    // Deliberately-coloured identity chips and status swatches are not unthemed
    // surfaces — an avatar is *supposed* to be bright. Excluding them keeps the
    // signal honest rather than inflating the count with things working as designed.
    // Matches id as well as class: the theme's settings page previews each
    // configured colour in a swatch (#preview-ps_surface_color etc.), and a
    // swatch showing a white setting is *correct* when it renders white.
    const INTENTIONAL = /\bavatar|\bgravatar|color-swatch|\bbadge-colou?r|preview-ps_|swatch/i;
    for (const el of document.querySelectorAll('body *')) {
      const cls = typeof el.className === 'string' ? el.className : '';
      if (INTENTIONAL.test(cls) || INTENTIONAL.test(el.id || '')) continue;
      const r = el.getBoundingClientRect();
      // Area-based, not width-based: the gantt's weekend columns are only ~8px
      // wide but hundreds tall, and a width floor of 40 hid them completely.
      if (r.width < 4 || r.height < 4 || r.width * r.height < 300) continue;
      const bg = getComputedStyle(el).backgroundColor;
      const L = lum(bg);
      if (L !== null && L > 0.75) {                            // near-white surface
        const pl = lum(getComputedStyle(el.parentElement || document.body).backgroundColor);
        if (pl === null || pl < 0.75) {                        // only the topmost offender
          leaks.push({ sel: sel(el), bg, w: Math.round(r.width), h: Math.round(r.height) });
        }
      }
    }
  }
  const q = s => document.querySelector(s);
  const bodyCls = document.body.className;
  return {
    theme,
    title: document.title,
    // Which regime the theme actually selected. Mismatching the viewport means
    // initViewportClasses never ran — i.e. the JS layer is dead again.
    viewportClass: /prism-(mobile|tablet|desktop)/.exec(bodyCls)?.[1] || null,
    flyoutMenu: !!q('.flyout-menu, .js-flyout-menu'),
    flyoutToggle: !!q('.js-flyout-menu-toggle-button'),
    unifiedBar: !!q('#prism-unified-bar'),
    themeToggle: !!q('.prism-theme-toggle'),
    bodyClass: document.body.className,
    hasPrismTheme: /theme-Prism/.test(document.body.className),
    horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 2,
    scrollWidth: document.documentElement.scrollWidth,
    headerH: q('#prism-unified-bar') ? Math.round(q('#prism-unified-bar').getBoundingClientRect().height) : null,
    navLinks: q('#prism-unified-bar .prism-bar-nav') ? q('#prism-unified-bar .prism-bar-nav').querySelectorAll('a').length : 0,
    leaks: leaks.slice(0, 25),
    leakCount: leaks.length,
  };
};

async function run() {
  const creds = await loadCreds();
  // Use the system Chrome rather than a Playwright-managed build: the cached
  // revisions do not match this playwright version and there is no need to
  // download another ~150 MB browser to screenshot localhost.
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const report = { startedAt: new Date().toISOString(), authenticated: !!creds, stacks: {} };

  const pages = PAGES.filter(p => (ONLY.length ? ONLY.includes(p.id) : true))
                     .filter(p => (ANON_ONLY || !creds ? !p.auth : true));

  const viewports = VIEWPORTS.filter(v => (ONLY_VP.length ? ONLY_VP.includes(v.id) : true));

  for (const stack of STACKS) {
    report.stacks[stack.id] = { label: stack.label, base: stack.base, viewports: {} };

   for (const vp of viewports) {
    report.stacks[stack.id].viewports[vp.id] = { width: vp.width, height: vp.height, themes: {} };

    for (const theme of ['light', 'dark']) {
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        isMobile: vp.id === 'mobile',
        hasTouch: vp.id !== 'desktop',
        ignoreHTTPSErrors: true,
      });
      await ctx.addInitScript(t => {
        try { localStorage.setItem('prism-theme', t); } catch {}
      }, theme);
      const page = await ctx.newPage();

      let loggedIn = false, loginNote = '';
      if (creds) {
        try {
          await page.goto(`${stack.base}/login`, { waitUntil: 'load', timeout: 30000 });
          await page.fill('#username', creds.user);
          await page.fill('#password', creds.pass);
          // #login-submit explicitly: the page carries several search forms whose
          // submit controls come first in DOM order, so a generic
          // 'input[type=submit]' clicks the wrong form and silently does nothing.
          await Promise.all([
            page.waitForNavigation({ waitUntil: 'load', timeout: 30000 }).catch(() => {}),
            page.click('#login-submit'),
          ]);
          // Verify from outside the login flow rather than trusting the redirect.
          await page.goto(`${stack.base}/my/page`, { waitUntil: 'load', timeout: 30000 });
          loggedIn = !/\/login$/.test(new URL(page.url()).pathname);
          if (!loggedIn) {
            const body = await page.textContent('body').catch(() => '');
            loginNote = /Invalid user or password/i.test(body) ? 'rejected' : 'redirected to /login';
          }
        } catch (e) { loggedIn = false; loginNote = String(e).slice(0, 120); }
        if (!loggedIn) console.error(`  !! ${stack.id}/${vp.id}/${theme} LOGIN FAILED ${loginNote}`);
      }

      const results = [];
      for (const p of pages) {
        const errs = [];
        const onMsg = m => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); };
        const onErr = e => errs.push('PAGEERROR: ' + String(e).slice(0, 300));
        page.on('console', onMsg);
        page.on('pageerror', onErr);
        const rec = { id: p.id, path: p.path, auth: p.auth };
        try {
          // 'load', not 'networkidle': the theme @imports Google Fonts, which can
          // keep the connection busy past the timeout and flake a page that is fine.
          const resp = await page.goto(stack.base + p.path, { waitUntil: 'load', timeout: 30000 });
          await page.waitForTimeout(350); // let DOMContentLoaded enhancements settle
          rec.status = resp ? resp.status() : null;
          rec.finalPath = new URL(page.url()).pathname;
          rec.redirectedToLogin = /\/login$/.test(rec.finalPath) && p.path !== '/login';
          Object.assign(rec, await page.evaluate(PROBE));
          const dir = path.join(OUT, stack.id, vp.id, theme);
          await fs.mkdir(dir, { recursive: true });
          const shot = path.join(dir, `${p.id}.png`);
          await page.screenshot({ path: shot, fullPage: false });
          rec.shot = shot;
        } catch (e) {
          rec.error = String(e).slice(0, 300);
        }
        rec.consoleErrors = errs;
        page.off('console', onMsg); page.off('pageerror', onErr);
        results.push(rec);
        process.stdout.write(`${stack.id}/${vp.id}/${theme}/${p.id} ${rec.status ?? 'ERR'}${rec.consoleErrors.length ? ' JS!' : ''}${rec.leakCount ? ' leaks=' + rec.leakCount : ''}\n`);
      }

      report.stacks[stack.id].viewports[vp.id].themes[theme] = { loggedIn, results };
      await ctx.close();
    }
   }
  }

  await browser.close();
  await fs.mkdir(OUT, { recursive: true });
  await fs.writeFile(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  console.log('\nreport -> ' + path.join(OUT, 'report.json'));
}

run().catch(e => { console.error(e); process.exit(1); });

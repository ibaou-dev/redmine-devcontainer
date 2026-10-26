# Theme sweep

Drives both stacks of the version matrix through a page inventory and reports what
differs, so theme work on the Redmine 7 upgrade is measured rather than eyeballed.

For each **page × {6.1.x, 7.0.x} × {desktop, tablet, mobile} × {light, dark}** it
records console errors, a set of structural assertions, a screenshot, and any element
whose computed background luminance exceeds 0.75 while `data-theme="dark"` — an
unthemed light surface.

The three viewports are not arbitrary. The theme has three CSS regimes and a desktop
pass proves only one of them:

| Viewport | Size | Regime |
|---|---|---|
| `desktop` | 1600×1000 | `prism-desktop`; the unified header is built only here |
| `tablet` | 768×1024 | `prism-tablet`, core's `<=899` rules without `<=599` |
| `mobile` | 390×844 | `prism-mobile`, plus core's `<=599` rules |

Below 900px the theme takes an entirely different code path (`initHeaderLayout`, the
flyout menu), so `unifiedBar=false` there is correct rather than a failure. The report
checks `viewportClass` instead: if the body class does not match the viewport, the
theme's JS never ran.

That last check is the one that earns its keep. It found a near-white gantt, white
table rows inside `.box`, a pale activity date header, 20 near-white wiki-toolbar
buttons and 51 light surfaces on the theme's own settings page — several of which
were pre-existing on 6.1 rather than Redmine 7 regressions.

## Use

```bash
npm install                          # playwright; uses the system Chrome, no download
printf 'admin:PASSWORD' > .creds     # gitignored; 52 of 63 pages need a login
npm run sweep                        # all pages, both stacks, both themes
npm run report                       # triage, grouped by cause rather than by page
```

Both stacks must be up (`make start` and `make v7-start`). Without `.creds` the run
falls back to the ~11 anonymous pages, which is enough for a smoke check but misses
every form and admin screen.

Narrow a run with `--only id,id` using ids from `manifest.mjs`.

## Reading the report

- **hard failures / JS errors** first: they explain whole-page breakage.
- **dark-mode leaks** are grouped by selector and ranked by how many pages they hit,
  so one root cause does not read as fifty findings.
- **structural drift** compares the two Redmine versions on the same page. Non-empty
  means the theme renders differently across versions — the thing the matrix exists
  to catch.

Known-good baseline as of 2026-10-27: **756 page-loads** (63 pages x 3 viewports x 2
Redmine versions x 2 themes), zero on every counter.

## Notes

- Deliberately-coloured elements (avatars, the settings page's colour swatches) are
  excluded from the leak check — a swatch previewing `#ffffff` is *supposed* to be
  white, and counting it inflates the signal.
- `waitUntil: 'load'`, not `networkidle`: the theme imports Google Fonts, which can
  hold the connection open past the timeout and flake a page that is fine.
- Screenshots land in `out/` (gitignored). Occasional 30s timeouts are transient —
  re-run the single page with `--only` before treating one as a finding.

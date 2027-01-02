# Browser functional regression specification and procedure

## Environment

Use Node and pnpm versions declared in the repository. Install dependencies
with the frozen lockfile; install actual Playwright browsers, not mocks.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm verify:build
pnpm test:e2e:prepare --reuse-build
pnpm test:e2e
```

On Linux CI use `pnpm exec playwright install --with-deps chromium`.
Run the entire browser matrix at milestones or manually in Validate Actions
(workflow dispatch): `pnpm exec playwright install firefox webkit`, then
`pnpm test:e2e:all`. CI runs both Chromium desktop (1440×900) and mobile
(390×844 with touch/mobile emulation) on PRs; Firefox and WebKit desktop
are additional manual gates before significant UI/renderer releases.
WebKit is not a substitute for a real iOS Safari device test.

The harness serves the actual generated adapter-static output on local
loopback ports 4173 (normal site) and 4174 (isolated fixture). The fixture is
not under `urara/`, requires an explicit local static-build flag, and is
excluded from public listings, feed, sitemap, and service worker inventory.
Preparation restores the normal build afterward; do not deploy `.e2e/`.
The worker update test starts a separate server on an ephemeral port with
two independently built workers, not a fake service worker. The browser's
YouTube request is intercepted only for the deferred-embed test; it does not
verify external video playback. Other network services are not tested for
delivery or availability. No production writes are performed by these tests.

## Test catalogue

| ID | Browser steps | Expected result |
| --- | --- | --- |
| NAV-01 | Open home, open mobile menu if needed, click Blog, choose Rust/Rhai article, back, forward, reload; directly open every published article | Correct routes, title and body; missing online URL returns 404 |
| FILTER-01 | Open Blog with Rust query, reload, toggle it off, select Mac Mini | Correct pressed state and counts; encoded URL and filter persist |
| THEME-01 | Open theme picker by keyboard, Escape, select Dark, reload | Focus returns; theme persists; reduced motion suppresses canvas |
| MEDIA-01 | Open home, inspect embeds, click YouTube placeholder | No iframe until user action, then an iframe appears |
| ARTICLE-01 | Open benchmark, scroll images, inspect code, click desktop TOC, open direct Japanese fragment | Images decode and use AVIF; highlighted code; target visible; no horizontal document overflow |
| GFM-01 | Open the isolated fixture, inspect rendered task list/table/strikethrough/spoiler/code; click footnote, focus backlink and press Enter | Correct structure, unique reference IDs, one definition, two return links, target and reference in viewport, external link policy, no overflow |
| ROUTE-01 | Navigate to portfolio, request Atom/JSON feed and sitemap | Correct route and valid HTTP responses |
| OFFLINE-01 | Wait for worker control, go offline, reload article and navigate to home/blog/portfolio, then unknown URL and slide | Cached article and images work; unknown and slides show explicit offline fallback |
| UPDATE-01 | Seed unrelated and legacy cache, open two tabs, replace server build, request update, click consent, close other tab, consent again | First attempt waits; next reloads original URL, unrelated cache remains, exact legacy cache removed |

Test artifacts: open `pnpm exec playwright show-report`; failure screenshots and
traces are in `test-results/` and CI artifact `browser-regression-report`.
Record commit SHA, browser version, project, viewport, expected/actual result,
artifact path, and whether the failure reproduces on baseline. Fix the
underlying behavior (or incorrect test selector) and rerun; do not accept
flaky retries as a release gate. No browser path override is needed normally;
`E2E_CHROMIUM_PATH` is an opt-in local fallback for restricted environments.

## Visual and content comparison at renderer/stylesheet upgrades

Build the known-good and candidate commits in separate clean worktrees using
their own frozen lockfiles. Preserve the normal static directories. From
the candidate worktree run:

```sh
pnpm test:e2e:compare /path/to/baseline/build /path/to/candidate/build
```

The comparison uses the same Chromium binary, viewport and reduced-motion
settings for both versions, with remote requests and service workers blocked.
It checks all existing article metadata, heading IDs, hrefs, image fields
and code, records normalized text changes, and saves before/after and pixel
difference PNGs for each published article at both viewport widths to
`.e2e/comparison/`. Inspect `report.json` and semantic JSON files. Differences
in dimensions, text, layout and pixels require review; pixel equality is not
a portable hard gate because OS fonts and rendering engines differ. No
baseline is silently regenerated. Keep a baseline artifact from the previous
release when practical. Review feed/sitemap identity and actual PR preview
separately.

## Manual preview acceptance (before main merge)

1. Record PR head SHA and confirm the exact matching Vercel Preview deployment
   is READY; confirm production is still on its previous commit.
2. Open preview in a fresh browser profile (avoid old service worker cache).
   Visit home, Blog and Portfolio. Check nav, theme, mobile menu and tags.
3. Open all five articles and spot-check headings, code, image quality, table
   scroll and external links. Check desktop and a physical mobile browser,
   including the Japanese fragment link and history/reload.
4. Inspect browser console/network for unexpected runtime exceptions and failed
   first-party requests. Check reduced motion, keyboard-only navigation,
   focus visibility, and offline UI. Avoid sending comments/contact messages.
5. Verify public feeds and sitemap; the local fixture URL must not be present
   or reachable on the preview. Confirm automated checks and report status.
6. Report pass/fail/blocked/untested explicitly; approve main merge only after
   reviewing preview. Merging main may automatically deploy production.

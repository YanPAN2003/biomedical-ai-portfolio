# Release regression and bounded performance repair

Exact baseline 7b8508d; no scientific data, models, global stylesheet, virtual-cell source or workflow SHA gate changed. Two scoped changes:

1. Original command startup requested 18 JSON resources, 2,406,780 source bytes. The command route needs 5 actual files (atlas, results, multitask, deployment, structure-publications), 1,984,572 bytes. The other 13 files (422,208 bytes, 17.54%) are loaded when their corresponding station is opened. Each station waits for its own dependencies and caches completed fetches; a failed HTTP request isolates the station, visible file/error and retry button, and stale navigation results cannot overwrite the active station. The 1.35 MB atlas remains a startup dependency. No claim of measured public-network speedup; browser-verified request/byte count only.
2. The technical evidence page's mobile multi-grid default min-width expanded a 390px viewport to 477px. A three-rule page-local mobile CSS constraint restores width 390px, preserves local table scrolling; desktop geometry unchanged.

## Reproduction
The two tests compare the pre-change exact Git blobs (7b8508d) with the current repair, serving actual committed resource bytes rather than Windows checkout line endings. Run from this directory:
```
node test-command-lazy.cjs <repo-root>
node test-evidence-mobile-fix.cjs <repo-root>
```
Set PLAYWRIGHT_MODULE if needed, default uses the established local Playwright installation. Both run Edge headless 1440/390 and EN/ZH. Tests confirm all ten legacy station texts unchanged, fixed-reference search/profile, conformer/MD controls, legacy conformation alias, new virtual-cell navigation from both qualification/workbook, optional generation HTTP 503 baseline failure versus route-scoped repair, direct retry, stale navigation protection, and exact blob workflow 0 failed with strict SHA. No external scientific queries or user data. Evidence page baseline/fixed tested in both languages and viewport widths.

Whole-site local browser diagnostic on 3974d7c: 94 rendered route/language snapshots, no JS exceptions or internal HTTP failures, only the technical evidence page mobile overflow. Exact-blob workflow passed 5 verified/1 coverage gap/0 failed at both widths; raw Windows working-tree CRLF is correctly rejected by strict public-file SHA checks. Public root test before repair: headless navigation returned all 22 response headers without HTTP errors, but did not establish readiness within 25 seconds; individual stalled response body not proven. No full public-manifest verification asserted.

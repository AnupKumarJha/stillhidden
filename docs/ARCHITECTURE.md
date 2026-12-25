# How a file travels

The entry point is [src/core/index.ts](../src/core/index.ts). The public survey holds counts, names of columns and species, and warnings. A WeakMap keyed by that object holds the records. Passing a deserialized handle back is an error. The CLI and worker use the same synchronous engine. Core code has no clock, network or random source. Callers supply a salt for replacement IDs.

1. The [readers](../src/core/internal/read) unpack local files, resolve column roles, parse dates, measure precision, and join deployments. A JPEG reader walks segments, reads TIFF directories and reconstructs image streams with orientation but without location tags. Reopening an output resets all indexes.
2. [Links](../src/core/internal/links.ts) indexes open records by grid, value, time and serial order. It hides individual open records, tests the proposed link and compares errors with a local baseline. Sampling is deterministic. [Other checks](../src/core/internal/detect.ts) inspect coordinate strings, repeated blurs, the stated blur, embedded metadata and locality clues. [Earlier copies](../src/core/internal/earlier.ts) go through the same checks alone and beside the open rows of the new file. What they give away is keyed to the older row, so no repair can drop it.
3. [Examine](../src/core/internal/check.ts) holds temporary geometry. Its public wrapper projects findings to a fixed set of fields. Guesses and helper identities have no representation in that schema. A report is generated from that projection. A suggested grid is calculated from a supplied point, never from the mean of inferred places.
4. [Repair](../src/core/internal/repair.ts) clones the source tables, applies edits, serializes and checks again. An unresolved repair stops after ten passes. A withheld record has no row left to test. A supplied older publication is carried into the recheck unchanged. Check the exported files and the note separately.
5. The site keeps live handles in a dedicated worker. The page receives survey summaries, findings, plan summaries and downloads on request. The offline worker caches static application paths. No input goes into its cache. The invented demonstration has its own fixed input, deliberately separate from the upload path.

The [website](https://stillhidden.vercel.app/) runs the same checks as `npx github:AnupKumarJha/stillhidden --help` describes. The site caches application files for offline use. Clear files terminates the survey worker, releases download URLs and clears the form. The app does not control files saved to disk or when the browser reclaims memory.

## Rebuilding

For version 0.1.0 use Node 24 LTS or newer, or Node 22.12+ in the 22.x line, with npm. Run `npm ci` then `npm run verify`. The build bundles the public API and CLI with esbuild and the pages with Vite. Git dependencies run the prepare script. The public exports map permits the top-level library. This is API design, not isolation from a programmer with source access. ZIP uses fflate and SHA-256 uses the synchronous implementation in @noble/hashes. Fontsource supplies Overpass and Overpass Mono locally.

`node scripts/make-data.mjs` regenerates the typed asset modules for the browser and CLI. Verification compares them against the data directory. `npm run bench` is independent of the short Proof run.

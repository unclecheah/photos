# Project map

**Status** — Stages 8 and 8A, awaiting review. [Deployment Settings](http://localhost:5174/#profiles) · [Maintenance](http://localhost:5174/#maintenance). Stages 1–7 are approved. [Test gallery](https://test.unclecheah.com/photos-review/) · [Deploy Website](http://localhost:5174/#deploy). The owner has started production publication. Further hosted changes require separate approval.

## Local review

### Photo Manager

- Install with `npm --prefix manager/viewer ci` from the project root. Use PHP CLI with PDO SQLite and mbstring. Start with `npm --prefix manager/viewer run dev` and open [Photo Manager](http://localhost:5174/). Vite starts the Manager API on loopback port 8001 and a CLI worker. Stop with Ctrl+C.
- The Manager prepares an isolated sample on first startup. Switch between it and saved collection folders in Settings. See the [Stage 8A review](ROADMAP.md#stage-8a-review) and [private settings](ARCHITECTURE.md#private-settings-and-scan-history).
- Run `php manager/cli/manager.php scan` for a synchronous scan, `php manager/cli/manager.php status` for settings and recent jobs, or `php manager/cli/manager.php report 2` for a saved report by ID. Output is JSON. Failed and blocked scans return a nonzero exit code.
- See [Processing](http://localhost:5174/#processing) and [tool setup](ARCHITECTURE.md#local-generation). CLI operations are `php manager/cli/manager.php generate`, `verify`, `rebuild-media` and `rebuild-thumbnail`. Generate includes local cleanup. The other three commands do not remove obsolete files.
- Run `php manager/cli/manager.php check` for the destination, then use `build`, `plan-website frontend backend config branding` or `deploy frontend backend config branding`. Select one or more sections for preview and deployment. Install Viewer dependencies before building. Media commands are `plan-upload`, `verify-remote`, `upload` and `sync`. See [connection and review site](ARCHITECTURE.md#connection-and-review-site) for private enablement and the required remote write flag.
- For manual uploads run `php manager/cli/manager.php plan-reconcile`, review the report and run `php manager/cli/manager.php reconcile --confirm=<preview job id>` within 30 minutes. [Reconciliation](ARCHITECTURE.md#reconcile-destination) updates local records only.
- Run `python manager/test/loopback.py` for optional disposable FTPS and SFTP checks with PHP cURL and Python packages asyncssh, pyftpdlib and pyOpenSSL.
- Run `npm --prefix manager/viewer test` for temporary collection tests and `npm --prefix manager/viewer run build` for the local frontend. With the Manager dev server stopped, `npm --prefix manager/viewer run preview` serves the build on port 4174.

### Viewer

Run `npm --prefix viewer ci` from the project root on first setup. Node.js, npm and PHP CLI must be on the path. Run `npm --prefix viewer run dev` to start both the gallery and the public runtime file server. Stop with Ctrl+C.

- [Gallery](http://localhost:5173/) opens the live root. With the sample data, follow Trips to [Japan](http://localhost:5173/?folder=Trips/Japan) and its four destinations. See [local media paths](ARCHITECTURE.md#local-media-paths) to browse other generated media.
- [Review page](http://localhost:5173/review.html) opens landscape and portrait videos in 320px and 390px frames. It includes a three-second WaitOverlay demo and links for single items, folder errors, scrolling, slow loading, retry, 300 items and conditional headings. The sample links assume the seeded directory names.
- Run `npm --prefix viewer test` for the layout, enlarged photos, video playback and PHP integration checks. Tests use temporary collections and loopback servers on automatically selected ports.
- Run `npm --prefix viewer run build` to regenerate only `viewer/dist/`. With the dev server stopped, run `npm --prefix viewer run preview` for the built gallery on port 4173. Both modes reserve port 8000 for PHP.

## Existing files

| Path | Purpose |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Working agreement and project requirements |
| [HANDOVER.md](HANDOVER.md) | Stage 8A review checkpoint, local restart instructions and context for the next conversation |
| [ROADMAP.md](ROADMAP.md) | Eight stages and owner review checkpoints |
| [MAP.md](MAP.md) | Current inventory and planned ownership of components |
| [DESIGN.md](DESIGN.md) | Viewer and manager interactions, layout and acceptance checks |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Local development, runtime settings, processing and deployment |
| [misc/WaitOverlay.js](misc/WaitOverlay.js) | Supplied dialog class with support for overlapping waits |
| [misc/wait-overlay.css](misc/wait-overlay.css) | Supplied spinner, fades and reduced-motion styles |
| [misc/uc-marble-sm.png](misc/uc-marble-sm.png) | Original UC logo for the header and WaitOverlay |

## Viewer components

| Path | Responsibility |
| --- | --- |
| [viewer/package.json](viewer/package.json) and [lockfile](viewer/package-lock.json) | Scripts and pinned dependency tree |
| [viewer/vite.config.js](viewer/vite.config.js) | Vite development and preview servers, PHP launcher and runtime proxies |
| [viewer/index.html](viewer/index.html) and [viewer/src/viewer.css](viewer/src/viewer.css) | Gallery shell, sticky header, theme controls, minimum width and footer |
| [viewer/src/main.js](viewer/src/main.js) and [settings.js](viewer/src/settings.js) | Startup, runtime configuration validation, delayed spinner and failure handling |
| [viewer/src/ThemePicker.js](viewer/src/ThemePicker.js) | Theme previews, selection and local preference |
| [FolderBrowser.js](viewer/src/navigation/FolderBrowser.js) and [routes.js](viewer/src/navigation/routes.js) | Live listings, history, independent folder and media links, scroll restoration and overlay selection |
| [MediaViewer.js](viewer/src/enlarged/MediaViewer.js) and [photo-viewer.css](viewer/src/enlarged/photo-viewer.css) | Native modal in index.html, mixed navigation, configurable dimming, black fullscreen backdrop, natural-size limits, keyboard controls, focus restoration, fades and reduced motion |
| [VideoPlayer.js](viewer/src/enlarged/VideoPlayer.js) and [video-player.css](viewer/src/enlarged/video-player.css) | Inline playback, autoplay fallback, sound, seeking, replay, buffering and stream cleanup |
| [PhotoGestures.js](viewer/src/enlarged/PhotoGestures.js) and [PhotoTransform.js](viewer/src/enlarged/PhotoTransform.js) | Pointer capture, swipe, double-tap, wheel, pinch, fitted dimensions, zoom and pan bounds |
| [PhotoLoader.js](viewer/src/enlarged/PhotoLoader.js) and [sequence.js](viewer/src/enlarged/sequence.js) | Published images, adjacent photo and poster preloads, stale results, delayed spinner, retry and wraparound boundaries |
| [Breadcrumbs.js](viewer/src/navigation/Breadcrumbs.js) | Responsive folder path, current name and overflow menu |
| [scenarios.js](viewer/src/sample/scenarios.js) | Development-only delays, retry, large collection and heading checks using live listings |
| [Gallery.js](viewer/src/gallery/Gallery.js) and [gallery.css](viewer/src/gallery/gallery.css) | Cards, labels, responsive positioning, scroll anchoring, video badges, placeholders and transitions |
| [layout.js](viewer/src/gallery/layout.js) | Album columns, justified row geometry, headings and formatted counts |
| [ThumbnailLoader.js](viewer/src/gallery/ThumbnailLoader.js) | Viewport observation, bounded queue, decoding, retry and cleanup |
| [layout.test.js](viewer/test/layout.test.js) | Node tests for geometry, ordering, counts and headings |
| [enlarged.test.js](viewer/test/enlarged.test.js) | URL switches, navigation, zoom geometry, simulated touch input, preloads and failed requests |
| [video.test.js](viewer/test/video.test.js) | Dimming limits, autoplay policies, cancellation, video posters, playback controls and cleanup |
| [viewer/review.html](viewer/review.html) | Development-only navigation, layout, loading and spinner checks |
| [WaitOverlay.js](shared/WaitOverlay/WaitOverlay.js) and [wait-overlay.css](shared/WaitOverlay/wait-overlay.css) | Reusable Vite component copied from the supplied reference with a runtime logo setter |
| [viewer.json](photos.unclecheah.com/config/viewer.json) and [UC logo](photos.unclecheah.com/images/uc-marble-sm.png) | Public runtime files outside Vite output |
| `viewer/dist/` | Generated Viewer build. Runtime files, samples, review page and PHP stay separate. |

## PHP and local media

| Path | Responsibility |
| --- | --- |
| [list.php](photos.unclecheah.com/api/list.php) | Public hosted entry point using the subdomain’s data directories |
| [checksums.php](photos.unclecheah.com/api/checksums.php) and [ChecksumApi.php](photos/ChecksumApi.php) | Authenticated HTTPS endpoint and private read-only media verification |
| [GalleryApi.php](photos/GalleryApi.php) | Shared read-only JSON response and error handling |
| [MediaRoots.php](photos/MediaRoots.php) | Private root resolution, safe path components and recognised media types |
| [DirectoryReader.php](photos/DirectoryReader.php) | Live thumbnail traversal, pairing, dimensions, revisions, natural sorting, covers and totals |
| [router.php](dev/router.php) and [LocalMedia.php](dev/LocalMedia.php) | Local PHP routing, settings, generated files, MIME types and single byte ranges |
| `manager/config/manager.local.json` | Private, ignored [paths and processing settings](ARCHITECTURE.md#private-settings-and-scan-history). Includes the [private transfer profile](ARCHITECTURE.md#connection-and-review-site). |
| [seed.mjs](dev/seed.mjs), [WebP tiles](viewer/src/sample/tiles/) and [MP4 clips](dev/clips/) | Create the ignored `dev/sample-data/` collection on first local launch without private settings. The 12-second train sample has a moving marker and quiet synthetic audio. Koi and waterfall are silent one-second stills. |
| [listings.test.js](viewer/test/listings.test.js) | Integration tests for hosted and local PHP, generated file changes, navigation data, path boundaries and media requests |

<details>
<summary>Sample image provenance and generation prompt</summary>

The built-in image generator produced [japan.png](viewer/src/sample/japan.png) for design review. These illustrative images and counts are independent of the owner's media. The final prompt follows.

> Use case: photorealistic-natural. Create a single ultra high quality contact sheet asset of exactly 16 distinct, gorgeous, realistically lit Japanese travel photographs in a STRICT 4 COLUMN by 4 ROW GRID. Landscape canvas 3:2. 4 identical width columns, 4 identical height rows. Each landscape image is exactly 25 percent of width and 25 percent of height. Absolutely NO spacing, borders, margins, gutters, type, UI, watermarks, rounded corners, shadows or padding. Hard straight-edge cuts at exact quarter points, flush edge-to-edge photographs. This is a tiled texture atlas to be used in a family gallery. Capture the saturated but natural blues, warm rich orange reds and luminous greens of authentic high-end travel photography with inviting sunlight. Distinct composition per image, exquisite fine details. Subjects in center.
> ROW 1 FOUR photographs for album covers: 1 Classic Kyoto Yasaka pagoda against apricot-orange sunset with vibrant red maple leaves framing top, traditional houses below, 2 Osaka Dotonbori canal with luminous colorful neon and blue evening reflections, 3 pristine white Himeji Japanese castle above pink flowering cherry trees in soft blue sky, 4 Nara deer sunlit forest emerald moss.
> ROW 2: 1 Snowy Mount Fuji over lake at dawn, blossom sprig top right and serene blue water, 2 overhead closeup bowl of delicious ramen with orange egg on rustic dark wood, 3 Fushimi Inari brilliant vermilion torii gates tunnel, 4 vintage green and cream train by pink sakura on a sunny day.
> ROW 3: 1 soft pink cherry blossoms framing small river path dappled sunlight, 2 bright orange and white koi swirling in dark water, 3 radiant bamboo grove path upward perspective, 4 old Kyoto cobblestone alley with small glowing orange paper lanterns at twilight.
> ROW 4: 1 golden pavilion shimmering in sun across mirror pond, 2 red shrine on rocky seaside, 3 closeup of two round glowing orange hanging lanterns at dusk, 4 seascape with red torii standing alone in still sea against purple pastel sunset.
> No extra tiles. A precise contact sheet 4 x 4 with no spaces.

For Stage 2, the built-in generator supplied the additional portrait and panorama sheet. Its six cells and the sixteen original cells are stored as [individual WebP samples](viewer/src/sample/tiles/). The supplementary prompt follows.

> Use case: photorealistic-natural. A perfectly square texture atlas for a web gallery, 6 edge-to-edge beautiful realistic Japan travel photographs WITHOUT GAPS, gutters, typography, watermark, margins or borders. Square canvas. Perfectly aligned, precisely at the specified percentages. Top HALF of canvas: FOUR vertical portrait photographs side by side, each exactly 25% of canvas width and 50% canvas height. Portrait 1 a square wooden Japanese lantern glowing orange with softly out of focus green foliage in an old garden, portrait 2 a tall waterfall among lush summer moss with a traditional pagoda to the side at Nachi falls, portrait 3 a pair of vibrant vermilion traditional Japanese umbrellas leaning on a wall with sunlight, portrait 4 looking up at the white Tokyo tower against an orange pink warm sunset. Then BOTTOM HALF contains exactly TWO wide panoramic full-width photographs stacked on top of each other, each 100 percent canvas width and one quarter canvas height. From 50% to 75% height: panoramic view of the lakes of Mount Fuji at sunrise, snowcapped peak dead center, reflective still water, warm light on the peak and soft pink cherry tree branches on right. From 75% to 100% height: wide scenic vista of tranquil tropical turquoise clear waters of Okinawa, sandy remote cove, rich green headlands, clean summer sky. Luminous photographic quality rich colours, professional natural light, sharp fine detail. Full bleed, no dividers, no text.

</details>

## Local Photo Manager

| File | Responsibility |
| --- | --- |
| [Manager package](manager/viewer/package.json) and [Vite config](manager/viewer/vite.config.js) | Separate frontend, local proxy, PHP service and worker lifecycle |
| [index.html](manager/viewer/index.html), [main.js](manager/viewer/src/main.js) and [manager.css](manager/viewer/src/manager.css) | Navigation, local API calls, shared WaitOverlay and responsive layout |
| [JobProgress.js](manager/viewer/src/JobProgress.js) and [php-log.mjs](manager/php-log.mjs) | Active-job polling, progress labels and filtering of routine local PHP connection lines |
| [Progress tests](manager/test/progress.test.js) | Real loopback server output, progress lifecycle, checking and upload counts |
| [Dashboard.js](manager/viewer/src/Dashboard.js), [Report.js](manager/viewer/src/Report.js) and [Settings.js](manager/viewer/src/Settings.js) | Totals, status, history, searchable reports, paths and output options |
| [sample.mjs](manager/sample.mjs) | One-time private sample setup using existing review assets |
| [index.php](manager/public/index.php) and [manager.php](manager/cli/manager.php) | Loopback-only API, CLI commands and queue worker |
| [bootstrap.php](manager/src/bootstrap.php) and [Manager.php](manager/src/Manager.php) | Shared PHP service setup, settings and scan orchestration |
| [Settings.php](manager/src/Settings.php) and [Roots.php](manager/src/Roots.php) | Private settings, validation, path separation and root identities |
| [Inventory.php](manager/src/Inventory.php) and [Comparison.php](manager/src/Comparison.php) | Read-only traversal, fingerprints, output pairing, change detection and conflicts |
| [History.php](manager/src/History.php) | SQLite progress, reports, comparison snapshots and locking in ignored `manager/storage/` |
| [Processing.js](manager/viewer/src/Processing.js) | Manual processing actions, verification totals, removal details and previews |
| [LocalSync.php](manager/src/LocalSync.php), [OutputTree.php](manager/src/OutputTree.php) and [OutputLedger.php](manager/src/OutputLedger.php) | Incremental plans, path checks, fingerprints, staged replacements, recovery and guarded cleanup |
| [Generator.php](manager/src/Generator.php) and [Tools.php](manager/src/Tools.php) | Local preparation and placement, tool discovery and process execution |
| [Images.php](manager/src/Images.php), [Videos.php](manager/src/Videos.php) and [VideoInfo.php](manager/src/VideoInfo.php) | Orientation, colour, privacy, video streams, frame extraction and validation |
| [Profiles.js](manager/viewer/src/Profiles.js) and [Profiles.php](manager/src/Profiles.php) | Local, Test, Production and custom profiles, private settings, editable folders and [website root warnings](ARCHITECTURE.md#connection-and-review-site) |
| [Credentials.php](manager/src/Credentials.php) | Windows account password protection, scoped to the transfer identity |
| [ChecksumKey.php](manager/src/ChecksumKey.php) and [ChecksumClient.php](manager/src/ChecksumClient.php) | Private per-destination key preparation and signed [server-side verification](ARCHITECTURE.md#server-side-media-verification) |
| [checksums.test.js](manager/test/checksums.test.js) and [checksum_server.py](manager/test/checksum_server.py) | Authentication and path tests, disposable HTTPS service used by the transfer tests |
| [Maintenance.js](manager/viewer/src/Maintenance.js) and [Maintenance.php](manager/src/Maintenance.php) | [Preview and confirmation](ARCHITECTURE.md#collection-maintenance), guarded local and remote cleanup, reset, rebuild and history clearing |
| [Maintenance tests](manager/test/maintenance.test.js) | Disposable collections, profile changes, password handling, stale plans, partial cleanup, staged ownership and reset |
| [Transfers.js](manager/viewer/src/Transfers.js) | Destination, media actions, website section selection and transfer reports |
| [Reconciliation.js](manager/viewer/src/Reconciliation.js) | Reconciliation results by path and registration from a fresh preview |
| [Delivery.php](manager/src/Delivery.php), [Destinations.php](manager/src/Destinations.php) and [Website.php](manager/src/Website.php) | Operation checks, allowed paths, Viewer build and website preparation |
| [Connection.php](manager/src/Connection.php), [TransferTarget.php](manager/src/TransferTarget.php), [LocalTarget.php](manager/src/LocalTarget.php) and [CurlTarget.php](manager/src/CurlTarget.php) | Configurable mappings, local rehearsal, verified replacements, FTPS and SFTP |
| [MediaPlan.php](manager/src/MediaPlan.php) | Compare saved per-file hashes, select pending paths and pair unambiguous server-side moves |
| [Publisher.php](manager/src/Publisher.php) and [Publication.php](manager/src/Publication.php) | Transfer planning, ownership, cleanup and separate SQLite publication records |
| [Reconciliation.php](manager/src/Reconciliation.php) and [reconciliation tests](manager/test/reconciliation.test.js) | Manual upload comparison, preview validation, collection boundaries and atomic registration |
| [UploadQueue.php](manager/src/UploadQueue.php) and [TransferFailure.php](manager/src/TransferFailure.php) | Ordered uploads, recoverable media failures, delayed retries, dependent thumbnails and per-file outcomes |
| [Upload queue tests](manager/test/upload-queue.test.js) | Retry order and limits, reconnection, delayed thumbnails, interrupted renames, safe cleanup and manual resume |
| [Deployment tests](manager/test/deployment.test.js) and [loopback.py](manager/test/loopback.py) | Disposable transfers, rename faults, recovery, selection, root confirmation, homepage protection, deletion, FTPS session reuse, offline uploads, in-place moves and server-only media checks |
| [Scanner tests](manager/test/manager.test.js), [generation tests](manager/test/generation.test.js) and [fixture.js](manager/test/fixture.js) | PHP integration checks with temporary folders and databases. Generation tests use the tools in private storage or on PATH. |

The verified-file preview endpoint reuses the byte-range streamer in [LocalMedia.php](dev/LocalMedia.php). The Manager frontend build, storage, settings and all Manager services stay local.

## External media

| Logical directory | Managed by | Published destination under the subdomain |
| --- | --- | --- |
| `org/` | User through Windows Explorer | Never published |
| `photos/` | Photo Manager | `data/photos/` |
| `thumbnails/` | Photo Manager | `data/thumbnails/` |

Each local media path is configurable. The external generated `photos/` directory contains media. The project's `photos/` directory contains private PHP.

## How the parts fit together

- **Browsing** — Viewer requests a folder listing from the public API. The private PHP reader inspects the live thumbnail tree. The browser requests the listed media directly.
- **Publishing photos** — Manager UI or CLI starts a scan. Shared services compare originals against SQLite. Generate updates local outputs and cleans up obsolete managed copies. Upload compares stored hashes locally. Only pending files require a connection. Verify destination checks published files on demand. Sync combines generation and upload.
- **Deploying the website** — Deploy Website prepares and publishes selected application sections. Media sync remains independent.
- **Changing appearance** — Edit the public viewer settings or replace the runtime logo. Both remain outside the Vite bundle.

## Maintaining this map

When a component is introduced, move its entry into the existing inventory and link to its actual location. Update the corresponding design or architecture description when responsibilities change. Keep machine-specific paths and credentials out of this map.

# Development roadmap

Finish one stage at a time. At each checkpoint, update [MAP.md](MAP.md), test the work, provide a localhost review link and wait for the owner's approval before starting the next stage. Resolve review feedback in the current stage.

- [x] Stage 0 — Requirements and documentation. See [DESIGN.md](DESIGN.md) and [ARCHITECTURE.md](ARCHITECTURE.md).

## Viewer

- [x] **1. Foundation and visual design** — Approved. Local Vite project with Bootstrap, jQuery and Bootstrap Icons, header, breadcrumbs, footer, six themes, runtime configuration, shared WaitOverlay and sample tiles.
- [x] **2. Gallery layout and loading** — Approved. Responsive album cards, common-height justified rows, side trimming, progressive loading, shimmer, lazy loading, video indicators and filename hover.
- [x] **3. PHP and directory navigation** — Approved. External media paths, live listings, hidden-folder rules, covers, counts, sorting, history, scroll restoration and configurable direct folder links.
- [x] **4. Enlarged photos** — Approved. Overlay, navigation, zoom, pan, controls, wraparound, preloading and direct photo links.
- [x] **5. Video and Viewer completion** — Approved. Configurable dimming, mixed navigation, video links, playback, volume, seeking, autoplay fallback and production build checks.

## Local Photo Manager

- [x] **6. Manager and change detection** — Approved. Dedicated local UI, PHP CLI, SQLite, private settings, read-only scans and history.
- [x] **7. Generation and local sync** — Approved. Incremental image and video processing, metadata removal, thumbnails, output verification, recovery and local cleanup.
- [x] **8. Upload and deployment** — Implemented and tested, awaiting owner review. Incremental media sync, protected removals, retry, destination verification and independent website deployment. Published samples to the approved test folder only.
- [x] **8A. Deployment settings and maintenance** — Implemented and tested, awaiting owner review. Named profiles, Windows password protection, configurable folders and confirmed collection maintenance.

## Stage 8A review

[Deployment Settings](http://localhost:5174/#profiles) · [Maintenance](http://localhost:5174/#maintenance) · [Settings](http://localhost:5174/#settings) · [Restart instructions](MAP.md#local-review)

- [ ] Leave Local rehearsal active. Choose Test and Production in the profile editor to inspect their folders. Selecting a profile for editing does not switch destinations. Check the active destination in the header.
- [ ] In Test, try changing the public folder to `test.unclecheah.com` without saving. Check the website root warning. Adding a subfolder clears the warning. Leave the hosted review in its existing folder.
- [ ] In Deploy Website review all four sections. Preview changes builds the Viewer when selected. Deploy locally applies only to the rehearsal copy. Use Scan & Sync separately for media.
- [ ] During a local rehearsal, check that the active job shows its current file and separate checking and uploading totals. Confirm that routine PHP connection lines stay hidden and the report appears at completion.
- [ ] Under Settings, switch to the sample if desired. Maintenance previews show the affected paths and counts. Stop at Preview to leave files unchanged. A reset affects local outputs and the active destination only. Return to your saved collection folders after reviewing the sample.
- [ ] Review [maintenance rules](ARCHITECTURE.md#collection-maintenance) and [disposable tests](manager/test/maintenance.test.js). Clearing history affects reports across all profiles. Approval for production is separate.

## Stage 8 review

[Hosted gallery](https://test.unclecheah.com/photos-review/) · [Deploy Website](http://localhost:5174/#deploy) · [Scan & Sync](http://localhost:5174/#scan) · [History](http://localhost:5174/#history) · [Restart instructions](MAP.md#local-review)

- [ ] Check Kyoto, Tokyo and Wakayama. Expect 14 photos and three videos in total. Open the [train video](https://test.unclecheah.com/photos-review/?media=Tokyo%2Ftrain.mp4), seek and navigate to the adjacent photo. Close it and use the UC logo to return to the review gallery.
- [ ] In Deploy Website, confirm **Local rehearsal** and choose **Check connection**. Select Viewer settings alone and choose **Preview changes**. Expect one matched file on this machine. **Deploy locally** updates only the rehearsal folder.
- [ ] In Scan & Sync, run **Verify destination** with the sample. Expect 34 matched, zero pending. **Preview uploads** shows the transfer plan without writing. **Sync** also runs local generation.
- [ ] Open History to compare [hosted deployment](http://localhost:5174/#report/19), [interrupted upload](http://localhost:5174/#report/20) and [successful retry](http://localhost:5174/#report/21). The retry matched 27 files and transferred seven.
- [ ] Review [connection and publication rules](ARCHITECTURE.md#connection-and-review-site) and the [disposable tests](manager/test/deployment.test.js) for deletion and ownership protection. Approve Stage 8 or request adjustments. Any production publication requires separate explicit approval.

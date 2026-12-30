# Development roadmap

Finish one stage at a time. At each checkpoint, update [MAP.md](MAP.md), test the work, provide a localhost review link and wait for the owner's approval before starting the next stage. Resolve review feedback in the current stage.

- [x] Stage 0 — Requirements and documentation. See [DESIGN.md](DESIGN.md) and [ARCHITECTURE.md](ARCHITECTURE.md).

## Viewer

- [x] **1. Foundation and visual design** — Approved. Local Vite project with Bootstrap, jQuery and Bootstrap Icons, header, breadcrumbs, footer, six themes, runtime configuration, shared WaitOverlay and sample tiles.
- [x] **2. Gallery layout and loading** — Approved. Responsive album cards, common-height justified rows, side trimming, progressive loading, shimmer, lazy loading, video indicators and filename hover.
- [x] **3. PHP and directory navigation** — Approved. External media paths, live listings, hidden-folder rules, covers, counts, sorting, history, scroll restoration and configurable direct folder links.
- [x] **4. Enlarged photos** — Approved. Overlay, navigation, zoom, pan, controls, wraparound, preloading and direct photo links.
- [x] **5. Video and Viewer completion** — Built and tested locally, awaiting owner review. Configurable dimming, mixed navigation, video links, playback, volume, seeking, autoplay fallback and production build checks.

## Local Photo Manager

- [ ] **6. Manager and change detection** — Set up the local UI, PHP CLI, SQLite, settings and read-only scans. Review the reported changes and unavailable sources before allowing file operations.
- [ ] **7. Generation and local sync** — Process images and video, strip private metadata, generate thumbnails, verify outputs and remove obsolete managed derivatives. Review quality, recovery and deletion on a test collection.
- [ ] **8. Upload and deployment** — Verify the host connection, incremental transfers, removals, retries and separate website deployment. Obtain explicit approval before publishing to production.

## Stage 5 review

[Open the gallery](http://localhost:5173/) · [Compare phone widths and preview WaitOverlay](http://localhost:5173/review.html) · [Restart instructions](MAP.md#local-review)

The [Japan album](http://localhost:5173/?folder=Trips/Japan) contains 15 photos and three videos in one sequence. The [train sample](http://localhost:5173/?media=Trips/Japan/4+Spring+train.mp4) has 12 seconds of quiet synthetic sound and a moving white line at the bottom. The other two are one-second silent stills. See [external path setup](ARCHITECTURE.md#local-media-paths) to use another generated collection.

- [ ] Open the train and check sound, mute, volume, pause, seeking and replay. If the browser blocks autoplay with sound, use Unmute or Play.
- [ ] Move between the [portrait](http://localhost:5173/?media=Trips/Japan/3+Garden+lantern.webp), train and following photo. Check that zoom resets and audio stops immediately on leaving the train.
- [ ] Review the 82% dimming and solid black fullscreen background. Confirm that small media stay at natural size. Adjust `overlay.dimFactor` in [viewer.json](photos.unclecheah.com/config/viewer.json) and reload to change the dimming.
- [ ] Check Back, Escape and Close for focus and scroll restoration. Try [one video](http://localhost:5173/?media=Trips/Japan/Kyoto/Day+3/Spring+train.mp4) and [video-only navigation](http://localhost:5173/?folder=Trips/Japan&sample=videos).
- [ ] Approve Stage 5 or request adjustments before Stage 6.

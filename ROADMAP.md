# Development roadmap

Finish one stage at a time. At each checkpoint, update [MAP.md](MAP.md), test the work, provide a localhost review link and wait for the owner's approval before starting the next stage. Resolve review feedback in the current stage.

- [x] Stage 0 — Requirements and documentation. See [DESIGN.md](DESIGN.md) and [ARCHITECTURE.md](ARCHITECTURE.md).

## Viewer

- [x] **1. Foundation and visual design** — Approved. Local Vite project with Bootstrap, jQuery and Bootstrap Icons, header, breadcrumbs, footer, six themes, runtime configuration, shared WaitOverlay and sample tiles.
- [x] **2. Gallery layout and loading** — Approved. Responsive album cards, common-height justified rows, side trimming, progressive loading, shimmer, lazy loading, video indicators and filename hover.
- [x] **3. PHP and directory navigation** — Approved. External media paths, live listings, hidden-folder rules, covers, counts, sorting, history, scroll restoration and configurable direct folder links.
- [x] **4. Enlarged photos** — Built and tested locally, awaiting owner review. Overlay, navigation, zoom, pan, controls, wraparound, preloading and direct photo links.
- [ ] **5. Video and Viewer completion** — Add playback, seeking, autoplay fallback and mixed navigation. Review the complete Viewer across browsers and validate its production build.

## Local Photo Manager

- [ ] **6. Manager and change detection** — Set up the local UI, PHP CLI, SQLite, settings and read-only scans. Review the reported changes and unavailable sources before allowing file operations.
- [ ] **7. Generation and local sync** — Process images and video, strip private metadata, generate thumbnails, verify outputs and remove obsolete managed derivatives. Review quality, recovery and deletion on a test collection.
- [ ] **8. Upload and deployment** — Verify the host connection, incremental transfers, removals, retries and separate website deployment. Obtain explicit approval before publishing to production.

## Stage 4 review

[Open the gallery](http://localhost:5173/) · [Compare phone widths and preview WaitOverlay](http://localhost:5173/review.html) · [Restart instructions](MAP.md#local-review)

The [Japan album](http://localhost:5173/?folder=Trips/Japan) contains 15 photos and three video posters. The enlarged viewer steps through the 15 photos. Mixed navigation and playback belong to Stage 5. The local sample photos use the same resolution as their thumbnails, so zoom will reveal pixelation. See [external path setup](ARCHITECTURE.md#local-media-paths) to use another generated collection.

- [ ] Open the [panorama](http://localhost:5173/?media=Trips/Japan/1+Mount+Fuji+at+dawn.webp). Move left to wrap to the last photo, then right to return.
- [ ] Try zoom buttons, wheel, double-click, pinch and drag on the [portrait](http://localhost:5173/?media=Trips/Japan/3+Garden+lantern.webp). Reset zoom and swipe to change photos.
- [ ] Check the [small photo](http://localhost:5173/?media=Trips/Japan/2+Ramen.webp) at its natural size over the dimmed gallery. Enter fullscreen in a supporting browser and check for a solid black background. Let controls fade and bring them back with a tap, pointer movement or keyboard focus.
- [ ] Open a photo near the bottom of Japan. Move several photos, then use Escape, Close or Back and check focus and scroll.
- [ ] Compare a [single photo](http://localhost:5173/?media=Trips/Japan/Nara/Nara.webp) and a [missing photo](http://localhost:5173/?media=Trips/Japan/Missing.webp).
- [ ] Approve Stage 4 or request adjustments before Stage 5.

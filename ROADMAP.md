# Development roadmap

Finish one stage at a time. At each checkpoint, update [MAP.md](MAP.md), test the work, provide a localhost review link and wait for the owner's approval before starting the next stage. Resolve review feedback in the current stage.

- [x] Stage 0 — Requirements and documentation. See [DESIGN.md](DESIGN.md) and [ARCHITECTURE.md](ARCHITECTURE.md).

## Viewer

- [x] **1. Foundation and visual design** — Built and tested, awaiting owner review. Local Vite project with Bootstrap, jQuery and Bootstrap Icons, header, breadcrumbs, footer, six themes, runtime configuration, shared WaitOverlay and sample tiles.
- [ ] **2. Gallery layout and loading** — Implement responsive album cards, common-height justified rows, side trimming, progressive loading, shimmer, lazy loading, video indicators and filename hover. Review mixed aspect ratios, incomplete rows, resizing and 300 items.
- [ ] **3. PHP and directory navigation** — Connect external paths, live listings, hidden-folder rules, covers, counts, sorting, history, scroll restoration and direct folder links. Review real folders and error cases.
- [ ] **4. Enlarged photos** — Build the overlay, navigation, zoom, pan, controls, wraparound, preloading and direct media links. Review touch and keyboard use and return to the gallery.
- [ ] **5. Video and Viewer completion** — Add playback, seeking, autoplay fallback and mixed navigation. Review the complete Viewer across browsers and validate its production build.

## Local Photo Manager

- [ ] **6. Manager and change detection** — Set up the local UI, PHP CLI, SQLite, settings and read-only scans. Review the reported changes and unavailable sources before allowing file operations.
- [ ] **7. Generation and local sync** — Process images and video, strip private metadata, generate thumbnails, verify outputs and remove obsolete managed derivatives. Review quality, recovery and deletion on a test collection.
- [ ] **8. Upload and deployment** — Verify the host connection, incremental transfers, removals, retries and separate website deployment. Obtain explicit approval before publishing to production.

## Stage 1 review

[Open the gallery](http://localhost:5173/) · [Compare phone widths and preview WaitOverlay](http://localhost:5173/review.html) · [Restart instructions](MAP.md#local-review)

The sample hierarchy is UC logo → Trips → Japan. The four destination covers and individual photos are static. The sample grid uses equal-width tiles until Stage 2.

- [ ] Compare the header, UC logo, breadcrumbs, album covers, sample photographs and footer with the selected B + C design.
- [ ] Check the sticky header on a short viewport and inspect the page on a phone-sized screen.
- [ ] Try the six palettes, reload to check persistence, then choose the preferred default.
- [ ] Approve Stage 1 or request changes. Stage 2 stays pending until approval.

# Photos project handover

**Resume at Stage 4 review.** The owner approved Stage 3 and authorised Stage 4. Stage 4 is implemented and tested locally. Wait for explicit approval before starting Stage 5. A tick in [ROADMAP.md](ROADMAP.md) records implementation.

## Start here

1. Read [AGENTS.md](AGENTS.md), [ROADMAP.md](ROADMAP.md), [MAP.md](MAP.md), [DESIGN.md](DESIGN.md) and [ARCHITECTURE.md](ARCHITECTURE.md). Check the latest owner message for feedback or approval.
2. Run `git status --short --branch`. At this checkpoint the branch was `main`, HEAD was `7e2bdb5` and Stages 2–4 were uncommitted. Continue in this workspace. The new PHP, JS, tests, sample tiles and silent clips include untracked files. The removals of the sample stylesheet and SampleGallery class are intentional.
3. Resolve review feedback within Stage 4. Advance only when the owner asks. Publication requires separate approval.

## Run and review

Check [the gallery](http://localhost:5173/) first. If the local servers have stopped, run `npm --prefix viewer run dev` from the project root. Vite launches PHP on 127.0.0.1 port 8000. The development server and the built preview on port 4173 share that PHP port. Run one at a time. Windows sandbox networking can hide the existing server. Check the browser before starting a second instance.

See [local review commands](MAP.md#local-review) and the [Stage 4 checklist](ROADMAP.md#stage-4-review). The [phone review](http://localhost:5173/review.html) opens a portrait at 320px and a panorama at 390px. [Japan](http://localhost:5173/?folder=Trips/Japan) has four albums, 15 direct photos and three video posters. Only the 15 photos currently open. The sample WebPs have thumbnail resolution, which limits detail at high zoom.

The owner has not supplied external roots. The local router uses real files seeded under the ignored `dev/sample-data/` directory. The photos are sample WebPs and the three MP4s are silent one-second stills. See [local media paths](ARCHITECTURE.md#local-media-paths) before changing collections. No originals, manager operation or hosting access are needed for Viewer review.

The production build and 20 Node tests passed with PHP 8.2.12 locally. Seven Stage 4 tests cover links, sequence boundaries, natural sizing, zoom, simulated two-pointer touch, loading and retries. Windows sandbox restrictions can block the directory junction test. Browser checks covered phone layouts, mouse and keyboard controls, history, scroll, focus, automatic control fading, disabled links and disabled wraparound. All three navigation switches are back to true. The in-app browser declined fullscreen and displayed the fallback message. Successful native fullscreen and physical multitouch remain to be checked in a supporting browser. StableHost PHP 8.1.34 has not been tested directly.

## Decisions to preserve

- The owner requested a dimmed gallery behind enlarged photos and videos, with solid black in fullscreen. Centre media at natural size and only scale down automatically. Keep manual photo zoom available. The shared stage CSS already covers both media types. Carry these rules into Stage 5.

- Keep the transparent replaceable UC logo on all six themes. Keep the sticky header 56px tall, the logo linked to the root, breadcrumbs on the left and the palette on the right. The footer is exactly `© unclecheah`.
- Preserve the compact fixed type scale in [viewer.css](viewer/src/viewer.css) and browser text scaling. [viewer.json](photos.unclecheah.com/config/viewer.json) holds the Graphite default, themes, layout, branding and direct folder link setting. Owner-controlled layout remains independent of Vite builds.
- Preserve natural order, album-first layout, common-height side-trimmed media rows, left-aligned final rows and independent thumbnail reveals. Use the shared [WaitOverlay](shared/WaitOverlay/WaitOverlay.js) for blocking waits.
- The public API accepts relative folders only. Keep the private reader in the sibling `photos/` folder and keep local paths outside the public settings and build. See [MAP.md](MAP.md#php-and-local-media).

## Stage 5 entry point after approval

[FolderBrowser](viewer/src/navigation/FolderBrowser.js) filters the listing to photos for the overlay. [Gallery](viewer/src/gallery/Gallery.js) creates photo links and buttons. [PhotoViewer](viewer/src/enlarged/PhotoViewer.js) coordinates gestures, preloading and controls. For Stage 5 use the whole ordered media sequence, enable video selection and handle adjacent posters without preloading video streams. Preserve photo gestures and gallery return behaviour. Follow [the enlarged viewer design](DESIGN.md#enlarged-viewer) for playback, sound, autoplay fallback and seeking. The still clips have no sound. Audio checks will need an appropriate test video. Keep manager work for Stages 6–8.

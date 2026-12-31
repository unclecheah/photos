# Photos project instructions

The public Viewer browses a photo and video collection. Photo Manager builds and publishes that collection from a development computer.

## Working agreement

- Ask before making changes. Ask specific questions about material gaps or conflicting requirements. Carry forward decisions the user has already made.
- Follow [ROADMAP.md](ROADMAP.md). Stages 1–7 are approved. Stage 8 and its Stage 8A update are implemented and awaiting review. Stop for review after each stage and wait for explicit approval before advancing.
- Keep [MAP.md](MAP.md) current as files and responsibilities change. Distinguish planned components from existing ones.
- Use [DESIGN.md](DESIGN.md) for interactions and visual details. Use [ARCHITECTURE.md](ARCHITECTURE.md) for paths, settings, media handling and deployment.
- Keep components small and reusable. Use classes for maintainability, tabs for indentation and async/await in preference to promise chains.
- Keep development and deployment structures close. Use separate Vite frontends with JavaScript, Bootstrap, jQuery and Bootstrap Icons. Use PHP for the backend and manager.
- Prefer localhost with the PHP development server (`php -S`). Keep configuration editable without rebuilding either frontend.

## Viewer

- The gallery is public, mobile first and at least 320px wide. Allow horizontal scrolling below that width. Default to a dark theme and offer multiple dark and light themes. Only configuration controls the layout.
- Keep the UC logo and collapsing breadcrumbs at the top left of the sticky header and the theme selector at the top right. The logo goes to the root. Use the exact footer text `© unclecheah`.
- Read `data/thumbnails/` live on each directory request. Mirror the directory hierarchy of `data/photos/`. Each published item has a corresponding thumbnail. Generate video thumbnails from video frames.
- Show visible nonempty subfolders before media. Exclude names beginning with a dot or underscore. Sort each group in ascending natural filename order.
- Album covers use the first direct media item, falling back to descendants. Show immediate album counts and recursive photo and video totals.
- Use a justified media grid with a common configurable height. Preserve proportions. Crop only the left and right edges of media thumbnails as needed to fit. Reveal each image as it loads with an animated placeholder.
- Copy the WaitOverlay class and stylesheet from `misc/` into a reusable Vite component. Keep the supplied `uc-marble-sm.png` replaceable at runtime for the header and spinner. Never import from `misc/` in the running applications.
- Prefer slightly rounded rectangles. Animate screen and modal changes, respect reduced motion and reserve WaitOverlay for blocking waits.
- Open media above the header. Support overlay arrows, keyboard, swipes, zoom, panning and automatic video playback. Preload adjacent photos. Stay in the current folder and restore scroll position on return.
- Dim the gallery using the configured overlay factor. Use solid black in fullscreen. Fit media without automatic upscaling and keep manual photo zoom available.
- Enable direct links and wraparound by default. Make both configurable. Omit slideshow, download and EXIF controls.

## Photo Manager

- Keep the manager independent and local only. Provide a dedicated Vite interface and a PHP CLI sharing the same processing logic. Include a separate Deploy Website section.
- The user organises originals in Windows Explorer and starts operations manually. Treat originals as read-only. Never upload the originals directory.
- Allow independent external paths for originals, processed media and thumbnails. Keep all three outside Vite builds.
- Detect additions, edits, moves and deletions. Generate and upload only required changes. Automatically remove obsolete managed derivatives locally and remotely during the corresponding operations after a verified scan.
- Keep output sizes configurable. Preserve compatible video streams where possible. Remove private metadata, including GPS, from published images and videos.
- Require a fresh preview and confirmation for maintenance. Scope media cleanup to the selected collection and destination. Preserve originals, website files, unrelated files and other destinations. Preserve ownership and scan baselines when clearing reports.
- Keep manager state, credentials and configuration private. Combine related settings as described in the architecture.

## Hosting

- StableHost shared hosting with cPanel. Target PHP 8.1.34 compatibility for the hosted backend.
- Stage 8 review uses only `test.unclecheah.com/photos-review/` and private `photos-test/` under the account home. Preserve the existing test site. Production publication needs explicit separate approval.
- For production, deploy public assets to `/photos.unclecheah.com/` and private PHP to `/photos/` relative to the hosting account home.
- Publish generated media only under `data/photos/` and `data/thumbnails/` within the approved public destination. Keep application deployment separate from media sync.

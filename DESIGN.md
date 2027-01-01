# Viewer and Photo Manager design

This is the design brief for the applications. [ARCHITECTURE.md](ARCHITECTURE.md) describes how the runtime settings, gallery listing and media pipeline support these interactions.

## Gallery page

**Viewer** — The [local gallery](http://localhost:5173/) opens at the root of a live collection. Select a photo or video in [Japan](http://localhost:5173/?folder=Trips/Japan) or compare landscape and portrait videos on the [phone review page](http://localhost:5173/review.html). The Viewer is approved through Stage 5.

Combine the separate album section of concept B with the varied thumbnail widths of concept C. Use a mobile-first layout. At widths below 320px retain the 320px layout and allow horizontal scrolling.

| Position | Content and behaviour |
| --- | --- |
| Sticky header, left | The replaceable UC logo links to the root. Follow it with the current folder path. |
| Sticky header, right | A rounded rectangle with a palette icon opens an animated theme picker with previews. |
| Albums | Landscape covers, folder names, folder icons and counts. Omit the section when empty. |
| Media | A justified grid headed **Photos**, **Videos** or **Photos & Videos**, based on direct contents. Omit the section when empty. |
| Footer | Exactly `© unclecheah`, centred, with no year. |

Show each folder as a breadcrumb link except the current folder. The logo serves as the root breadcrumb. Collapse intermediate levels into a selectable ellipsis when space is limited. Keep the current folder visible and make long names accessible in full. Returning to a parent restores its scroll position.

The ellipsis opens the full path, including the full current name. Escape closes it. Back and Forward navigate within the gallery even when direct folder links are disabled. An empty root displays “No photos or videos yet”. Missing, hidden and empty subfolders share the same unavailable message, with retry and home actions.

The visitor can change the theme. The site owner controls layout through the runtime configuration. Remember theme choice locally. If the saved theme no longer exists, use the configured default.

### Starting visual settings

| Setting | Initial value |
| --- | --- |
| Default theme | Graphite, dark |
| Additional theme proposals | Midnight and Forest for dark themes, Porcelain, Ivory and Blush for light themes |
| Maximum content width | 1600px |
| Sticky header height | 56px including the divider |
| Section headings and album names | 18px and 15px respectively |
| Breadcrumbs and theme choices | 14px |
| Counts, filenames and footer | 11px for counts, 12px for filenames and footer |
| Album target width | 320px, responsive |
| Album cover ratio | 16:9 with a 100px minimum height to keep labels readable on small cards |
| Common media row height | 180px, configurable independently of generated thumbnail resolution |
| Gap between media | 6px |
| Corner radius | 6px |

Keep the header height and type sizes consistent across screen widths. Font sizes use rem units so browser text preferences still apply. Use slightly rounded rectangles for buttons and thumbnails. Theme changes should fade smoothly without resetting the current folder, scroll position or layout.

## Albums

- Display subfolders before individual media. Sort visible albums and direct media separately in ascending natural order, so `Trip 2` precedes `Trip 10`.
- Exclude names starting with `.` or `_` throughout the hierarchy. Hide any folder with no visible media anywhere inside it.
- Use the first directly contained photo or video still in natural order. If there is no direct media, descend through visible child albums in natural order until a cover is found. No manual cover overrides.
- Display the number of immediate visible child albums and recursive totals for photos and videos, including the album's own media. Use singular or plural labels as appropriate. Omit zero values.
- For example, Japan containing Kyoto with 30 photos, Osaka with 20 photos and one direct photo shows **2 albums · 51 photos**. The direct photo supplies the cover.
- Let the number of cards per row respond to available width and the configured target. Keep names legible on narrow screens. Place the folder icon, title and counts over a shaded lower edge.

## Justified thumbnails

Use the same configured height for every media row at a given viewport size. Widths vary with the images. Maintain natural file order across rows, including videos.

1. Use the supplied thumbnail dimensions to calculate each image's width at the common height, scaling both dimensions by the same factor.
2. Add items until the row fills the available width, including gaps.
3. Distribute excess width in proportion to each thumbnail's width, trimming the left and right edges of its display window equally. Centre each image within its window. Preserve the top and bottom edges, avoid distortion and keep the generated thumbnail intact.
4. Apply the same rule to a panorama wider than the available row. Align an incomplete final row left at the common height and leave the remaining space empty.
5. Recalculate on viewport changes while retaining the user's place. The enlarged viewer always opens the uncropped published media.

For example, three 300px-wide thumbnails separated by two 6px gaps need 912px. In an 852px row, each can lose 10px on each side. All three keep their original proportions and height.

Show a play badge on each video still. On desktop reveal the filename over a subtle gradient on hover or keyboard focus. On touch devices show the filename in the enlarged viewer only.

## Progressive loading and motion

- Reserve each thumbnail's space before requesting its image. Use a quiet theme-coloured shimmer in each empty slot.
- Prioritise the visible region, then load roughly one viewport ahead. Fade each thumbnail in independently as it becomes ready. Keep ready items interactive while others load.
- A failed thumbnail gets a stable fallback with a retry option. Stop its shimmer and leave other items usable.
- Use the supplied WaitOverlay for blocking waits such as a delayed directory response or an enlarged image that is not ready. A proposed 200ms delay avoids flashing it for fast operations. Release it once interaction can resume, even if thumbnail downloads continue.
- Reuse the UC image for the header and overlay. Preserve overlapping wait handling and fade-out behaviour.
- Start with a 1.5s shimmer cycle and 150–250ms fades for thumbnails, filename overlays, page changes, themes and modals. Respect reduced-motion preferences.

## Enlarged viewer

Photos and videos share one sequence. The top bar shows position, filename, fullscreen where available and Close. Arrow keys move between items and Escape closes the overlay. Back returns to the gallery in one step and Forward reopens the last viewed item.

On photos, the bottom controls show zoom relative to the fitted size. Select the percentage or press 0 to reset. Use + and − to zoom. Double-click or double-tap toggles between fit and 2×.

On videos, the bottom controls provide play, pause, replay, elapsed and total time, seeking, mute and volume. Press K to play or pause when a slider is not focused. On a focused slider, arrow keys adjust its value. The controls fade after three seconds of inactivity during playback and remain visible when paused or finished. Playback ends on the current item.

Open above the sticky header with the gallery visible through a configurable black overlay, initially 82% opaque. Use solid black in fullscreen. Centre each photo or video at its natural size and scale it down proportionally only when needed to fit the viewport. Apply the same limit on resize, on entering or leaving fullscreen and when resetting zoom. Manual photo zoom can exceed the natural size.

| Action | Expected result |
| --- | --- |
| Select a photo | Open the enlarged photo and preload adjacent photos. |
| Select or navigate to a video | Start playback with sound. If the browser blocks it, try muted playback with an unmute control. If still blocked, show Play. |
| Arrow buttons, left/right keys or horizontal swipe at normal zoom | Move within the current folder's media sequence, skipping album cards. |
| Pinch, double-click, mouse wheel or zoom buttons | Zoom the photo. Reset zoom restores fit-to-view. |
| Drag or swipe while zoomed | Pan the photo. Resume swipe navigation when zoom returns to normal. |
| Navigate away | Stop any active video immediately and reset zoom for the next item. |
| Close or Escape | Return to the same album and scroll position. Restore focus to the originating thumbnail when available. |

Include close, previous, next, position (for example, 12 / 86), fullscreen, zoom in, zoom out, reset zoom and filename. Keep controls reachable by keyboard. Hide them after inactivity and reveal them on tap, pointer movement or focus. Retain usable video playback, volume and seek controls.

Enable wraparound by default, with a configuration switch. With wraparound disabled, disable navigation beyond either end. Hide redundant navigation for a single item. Preload one photo on each adjacent side when applicable. For adjacent videos load posters only.

Enable direct folder and media links by default, with separate configuration switches. Disabled links affect navigation and sharing only. The gallery and its media remain public.

Do not include a slideshow, download button or camera metadata panel.

## Local Photo Manager

**Stage 8A review** — Open [Photo Manager](http://localhost:5174/). The dashboard shows original counts, source changes, missing outputs and name conflicts, with the latest report and current folder and profile summary. Scan & Sync has a manual scan button, an active file indicator, filename search and a result filter. History shows recent runs and opens saved reports. Settings edits paths and processing limits. The header links to the active destination on every page. Remote writes show a highlighted indicator. Settings lets the owner switch between the Manager sample and saved external folders.

Deployment Settings separates the active destination from the profile being edited. Check connection tests the active profile. Save and activate switches the destination for website deployment and media sync. Passwords can be entered, replaced or forgotten. A saved password is never displayed.

Show a prominent warning when the public folder is a top-level website root, both while editing it and on Deploy Website. Confirm the host, folders and selected sections before deploying. Cancellation leaves the queue unchanged. Existing unowned files remain protected.

Maintenance shows the local output folders and destination before offering five previews. Display the affected count, destination and inspectable file list before enabling the corresponding confirmation. Reset shows separate local and destination counts. Clearing history affects all profiles. A preview alone never removes files.

For Clear remote media, explain in the preview and confirmation that content verification happens just before each deletion. A modified file stops cleanup and earlier deletions stand. Show separate Checking and Removing progress with the current path and item number.

The [Processing page](http://localhost:5174/#processing) provides Generate, Verify and a choice of media or thumbnail rebuild. Generate includes a fresh scan and local cleanup. Show progress for the running job and offer retry after a failure. Reports list pending, verified, written and obsolete outputs, issues and successful removals. Open a verified media or thumbnail preview from the full report. If that version is no longer available, explain that verification is needed.

The dedicated Vite interface and PHP CLI share the scanner and local processing services. All work starts manually. Originals are organised in Windows Explorer. Scan & Sync shows the active destination and offers Preview uploads, Upload, Sync and Verify destination. Deploy Website offers Check connection, Build Viewer only, Preview changes and deployment of any combination of Viewer, PHP backend, Viewer settings and Branding. The default Local rehearsal writes only on this computer. A remote write requires private enablement and confirmation. Review results by file and section, including matched, pending and protected files. History retains failed runs and retries separately.

| Area | User task |
| --- | --- |
| Dashboard | Inspect totals, last scan, pending changes and failed jobs. |
| Scan & Sync | Review additions, changes, moves and removals. Run Scan, Generate, Upload, or the combined Sync operation. |
| Processing | Follow progress, inspect failures, retry work, verify outputs or rebuild a selected type of derivative. |
| Deploy Website | Build the public Viewer and deploy selected frontend, backend, runtime configuration or branding changes independently of media. |
| Deployment Settings | Select, edit and test a profile. Set public and private folders and enable writes explicitly. |
| Maintenance | Preview and confirm local cleanup, destination cleanup, reset, full rebuild or history removal. |
| History | Inspect previous runs, including automatic removals. |
| Settings | Manage local paths and output options. Check the deployment destination. Keep secrets out of the browser. |

Use the shared loading component for brief blocking actions. Long jobs show progress and remain observable while running. Scan alone makes no media changes. Clearly distinguish local generation, remote publication and website deployment.

Show the current path when checking the destination. The check total includes media, thumbnails and obsolete managed paths. Once checking finishes, count uploads against the files that need writing and show the matched count separately. Before cleanup, label verification and removal independently. Update the notice without rebuilding the page on each poll.

Preview uploads compares saved hashes locally. Label reports that reuse a saved scan and show remote moves separately from uploaded and removed files. Verify destination requests fresh hashes. For Upload and Sync, show the retry number and filename during retries. When transfers fail, open the report with failed files first, followed by waiting thumbnails and files that recovered. Expand an attempt count to see the errors. Clear the filter to review every transfer. Keep automatic attempts together in one History report. Each manual run gets its own report.

In Scan & Sync, offer Reconcile destination for files copied manually. Show different contents, missing files and other collections’ files first, with matching and already managed paths collapsed. Offer Register matching files only for the latest fresh preview. Explain that future Upload and Sync runs can replace or remove registered files. Keep History read-only.

## Acceptance checks for implementation

- Check a deep path at 320px and below, a wide desktop and a change of orientation. The header stays usable and disappears behind the enlarged viewer.
- Mix portraits, landscapes, panoramas and video posters. Confirm equal heights, undistorted proportions, side-only cropping and stable ordering.
- Throttle the connection with up to 300 items. Confirm independent reveals, no row jumps and no global spinner waiting for the last thumbnail.
- Verify direct-only, nested-only, mixed, hidden and empty folders. Check counts, covers and conditional headings.
- Exercise keyboard, touch, mouse and reduced motion. Test wraparound and direct links both enabled and disabled.
- Check that audio stops when leaving a video and that blocked autoplay still leaves a usable control.

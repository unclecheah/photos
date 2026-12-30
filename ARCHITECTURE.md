# Architecture and deployment plan

The public Viewer and local Photo Manager have separate Vite projects. They share selected UI source at build time and operate independently. The public site needs PHP and a filesystem. Media processing, the SQLite manifest and upload tools stay on the development computer.

See [MAP.md](MAP.md) for current files and local launch instructions and [DESIGN.md](DESIGN.md) for interaction requirements. Stages 1–5 implement the Viewer shell, public settings, layout, thumbnail loading, PHP listing service, directory navigation, enlarged photos and video playback. The manager and deployment remain planned.

## Configuration

The design uses **two settings files**. The Viewer reads branding, navigation, layout, default theme and palettes from [viewer.json](photos.unclecheah.com/config/viewer.json). Reload after editing. The layout group controls maximum width, album target width, common media row height, gap and corner radius in CSS pixels. Each theme needs a unique ID, a name, a dark or light mode and five six-digit hex colours. Only the paths group of the private settings is used so far.

| File | Read by | Contents |
| --- | --- | --- |
| `photos.unclecheah.com/config/viewer.json` | Public Viewer at runtime | Branding, logo URL, footer, layout dimensions, themes, default theme, direct folder and media links, wraparound, overlay dimming and zoom |
| `manager/config/manager.local.json` | Local PHP manager, CLI and local development router | External media roots, local services, processing profiles, tool locations, upload connection, remote directories, website build and deployment options |

- Define all themes together inside the public viewer file. The logo is an independent runtime image. Editing either does not require a Vite build.
- Combine manager and website deployment settings in the same private file. Share a connection profile across uploads and deployment. Keep the local file outside web roots, source control, build output and uploads.
- Use credential references, such as an SSH key location or a credential store entry. Only the local PHP process needs access to authentication material. Return only necessary nonsecret settings to the local UI.
- Validate settings on load. Report invalid values clearly. Refuse destructive sync operations when required paths or identities cannot be validated.
- Derive hosted paths from the known public entry point and sibling private directory. Introduce a private host override only if the provider requires one. The public JSON must never determine which filesystem paths PHP may read.
- Changing output settings can require regenerating affected media. Changing layout or colours only changes presentation.

## Development on localhost

Vite starts PHP on loopback port 8000 with `photos.unclecheah.com/` as the document root and [dev/router.php](dev/router.php) as the local router. Development and preview share the same PHP service. The gallery reserves each tile from the listing dimensions before loading. Up to six thumbnails load concurrently, with visible tiles prioritised over those within one extra viewport on either side. Each decoded image fades in independently.

Use the PHP built-in server and Vite. XAMPP's Apache service is unnecessary for this design. Bind development services to loopback only. The ports below are illustrative and configurable.

| Local address | Responsibility |
| --- | --- |
| `localhost:5173` | Viewer Vite server, including frontend hot reload |
| `localhost:8000` | Viewer PHP development router for API, runtime resources and external generated media |
| `localhost:5174` | Manager Vite server |
| `localhost:8001` | Manager PHP API, bound to the manager's public directory |

The Viewer Vite server forwards `/api/`, `/data/`, `/config/` and `/images/` to the local viewer service. Serve only the public viewer settings under `/config/`. The manager proxies its own API to its own PHP service. Keep the project root, originals and private manager files outside both public roots.

The local viewer router maps `/data/photos/` and `/data/thumbnails/` to the two configured output directories. Use the same logical URLs as production, including correct media types and byte-range responses for video seeking. This avoids an extra copy into Vite or a dependency on Apache aliases.

The [PHP development server](https://www.php.net/manual/en/features.commandline.webserver.php) handles requests in a single process by default. Its multi-worker option is unavailable on Windows. Run long manager operations in a separate PHP CLI worker and let the UI read progress from local state. Avoid holding a web request open for a conversion or upload. Check local gallery responsiveness during large video requests before adopting additional services.

### Local media paths

Without a private settings file, Vite seeds `dev/sample-data/` once from the review assets. The two local directories hold WebP photos and thumbnails, a 12-second train MP4 with synthetic audio and two silent MP4 stills. Existing sample directories are left alone on restart. The sample, the seed script and the development router stay outside the Viewer build.

To browse generated files elsewhere, create the ignored file `manager/config/manager.local.json` with absolute paths to separate output directories. For example, on Windows use forward slashes in JSON.

```json
{
	"paths": {
		"photos": "D:/MyPhotos/data/photos",
		"thumbnails": "D:/MyPhotos/data/thumbnails"
	}
}
```

Reload the gallery after a change. The local router reads these paths on each request. If a file exists with invalid or unavailable paths, the service reports an error instead of silently changing collections. The optional `paths.originals` is checked for overlap when supplied. The router never lists or serves that path. Only the manager will need it. Keep each output tree dedicated to its generated files.

## Storage and deployment

Generated media lives outside both Vite projects. Example defaults below can be changed independently before the first scan.

| Purpose | Local example | Hosted location relative to account home |
| --- | --- | --- |
| Originals | `D:\MyPhotos\org\` | Never uploaded |
| Published photos and videos | `D:\MyPhotos\data\photos\` | `photos.unclecheah.com/data/photos/` |
| Thumbnail images | `D:\MyPhotos\data\thumbnails\` | `photos.unclecheah.com/data/thumbnails/` |
| Viewer build | `viewer/dist/` | `photos.unclecheah.com/` |
| Public API, config and images | `photos.unclecheah.com/` | Matching paths under `photos.unclecheah.com/` |
| Private PHP backend | `photos/` in the project | `photos/` |

The shared host is StableHost with cPanel. The existing main site's `public_html/` remains untouched. Verify the subdomain document root and PHP access to the private sibling directory during deployment setup. Target compatibility with the reported PHP 8.1.34 runtime. PHP lists [8.1 as end of life](https://www.php.net/eol.php), so check for a supported host version before publishing.

### Website deployment

- Build only the public Viewer into its own disposable `viewer/dist/`. Keep external media and runtime resources out of Vite's public and output directories. See [Vite build options](https://vite.dev/config/build-options).
- The manager's Deploy Website action publishes selected application files to their mapped destinations. Treat the build output and public runtime tree as separate inputs. Publish assets before the HTML that references them.
- Limit cleanup to previously deployed application files owned by the selected operation. Never mirror-delete the subdomain root. Preserve media and any unselected runtime files.
- Never deploy manager code, local configuration, SQLite records, original files, logs, temporary files, development routers or reference materials.
- Reuse the upload connection for both operations. Prefer SFTP if enabled for the account. Verify that capability separately from SSH shell access. Use FTPS as the alternative.

## Live gallery listing

Target a collection of hundreds of items, with up to about 300 direct items in one folder. Begin with a live directory reader. The hosted gallery has no dependency on the manager's manifest.

1. Accept a folder path relative to the thumbnail root. Resolve it within that root. Reject traversal, invalid names, escapes through filesystem links and hidden segments.
2. Inspect the current thumbnail directory on every listing request. Pair each recognised thumbnail with its published media. Skip orphaned or incomplete pairs.
3. Sort albums and direct media separately using ascending natural filename order. Exclude files and directories beginning with `.` or `_` throughout traversal.
4. Walk visible descendants to find covers and totals. Reuse results within the request. An album's own first media item takes precedence over child covers. Hide subtrees with zero eligible items.
5. Return breadcrumbs, visible album names and covers, immediate album counts, recursive media counts and direct media entries. Include each item's filename, type, relative URLs and thumbnail pixel dimensions so the browser can reserve space immediately.
6. Load individual files directly from the public data directories. Keep full-size media out of listing responses. Use a file revision in asset URLs to refresh changed items without invalidating all thumbnails.

The public [GET endpoint](photos.unclecheah.com/api/list.php) accepts `/api/list.php?folder=Trips/Japan`. An omitted or empty folder selects the root. The JSON has `breadcrumbs`, `albums` and `media` arrays. Album and breadcrumb paths are relative to the root. Media URLs include a revision based on modification time and byte size. The service returns 404 for missing, hidden, invalid or empty subfolders and 503 for unavailable storage. A valid empty root returns three empty arrays.

The Viewer uses `?folder=Trips/Japan` for direct links. Set `navigation.directFolderLinks` to `false` in the public settings to ignore incoming folder links and keep folder names out of the address bar. History still works within the tab. The service and published media remain public.

### Enlarged media

The `media` query parameter carries the full relative published filename, for example `?media=Trips/Japan/4+Spring+train.mp4`. The Viewer loads its containing folder and matches the name against the live listing. Only listed media can be opened. A missing item returns to the containing gallery with a message. A failed media request offers retry.

`navigation.directMediaLinks` and `navigation.wraparound` default to true. Disabling media links leaves the folder URL unchanged during viewing and ignores incoming media links. Folder links have a separate switch. Opening the overlay creates one history entry in a top-level tab. Switching items replaces that entry. Embedded review frames replace their current entry to avoid navigating sibling frames.

Set `overlay.dimFactor` in [viewer.json](photos.unclecheah.com/config/viewer.json) to a number from 0 (transparent) to 1 (black). The default is 0.82. Reload to apply. Fullscreen always uses black. Both modes centre media and scale down only as needed. Manual photo zoom is relative to the initial fitted dimensions. The `zoom.max` and `zoom.step` multipliers default to 8 and 1.5 and must both exceed 1.

The viewer preloads one neighbour on each side, using the published file for photos and the thumbnail for videos. A blocking photo wait uses WaitOverlay after 200ms. Only the active video requests a stream. Playback starts with sound, retries muted when permission is denied and offers Play if both attempts are blocked. Buffering shows a local indicator after 250ms. Switching items or closing the viewer stops playback, detaches listeners and releases the source.

### Pairing convention

Mirror the relative folder tree across both generated roots. Use the full published filename plus a thumbnail extension so the viewer can identify the matching media deterministically.

| Original relative path | Published media | Thumbnail |
| --- | --- | --- |
| `Japan/Kyoto.heic` | `Japan/Kyoto.jpg` | `Japan/Kyoto.jpg.webp` |
| `Japan/Train.mov` | `Japan/Train.mp4` | `Japan/Train.mp4.webp` |
| `Japan/Train.jpg` | `Japan/Train.jpg` | `Japan/Train.jpg.webp` |

Check for duplicate output names before generation, including differences in case and collisions introduced by conversion. Report conflicts without overwriting another item.

## Local Photo Manager

Use the same PHP services from the CLI and the dedicated Vite interface. Keep SQLite local for fingerprints, settings used, output paths, job progress, completed uploads, errors and pending removals. Only one mutating job should operate on a collection at a time.

### Processing profiles

| Setting | Initial value |
| --- | --- |
| Accepted image inputs | JPEG, PNG, WebP, HEIC |
| Accepted video inputs | MOV, MP4, AVI, MKV |
| Photo output | JPEG, 2560px maximum long edge, quality 85 |
| Thumbnail output | WebP, 480px maximum long edge, quality 80 |
| Video output | MP4, H.264 video and AAC audio where present, up to 1080p |
| Video poster | Frame at 10% of duration, with a valid-frame fallback for short clips |

Keep limits and quality configurable. Do not upscale. Preserve orientation and aspect ratio. Generate uncropped thumbnails so layout changes do not require processing the originals again.

- Use ImageMagick for image orientation, colour handling, resizing and metadata removal. Verify HEIC support in the installed build before processing that format.
- Use FFprobe to inspect streams and FFmpeg to generate video stills and prepare published video. Preserve compatible streams without re-encoding. Copy a compatible file into the generated collection only when it satisfies the privacy requirements. Otherwise remux to remove metadata or change container, and transcode only streams that require it.
- Strip private metadata including GPS from all generated files. Preserve correct display orientation when removing metadata. Verify the output before publication. The uploader reads only from the generated roots.

### Manual operations and automatic removal

| Operation | Effect |
| --- | --- |
| Scan | Compare originals with local history. Record additions, edits, moves, deletions and missing outputs. Leave local and remote media unchanged. |
| Generate | Build missing or affected derivatives, validate results and remove obsolete managed local copies after a successful scan. |
| Upload | Publish pending changes, verify success and remove obsolete managed remote copies. |
| Sync | Perform Scan, Generate and Upload in sequence. No schedule or watcher. |
| Verify | Check expected files against local or remote results. Report discrepancies. |
| Rebuild | Regenerate selected derivative types, such as thumbnails after a size change. |

Use file size, modification time and content fingerprints to detect changes and help match moves. Track generation separately from publication. A failed upload must remain pending even when its local derivative is complete.

For new or replaced items publish media before exposing the corresponding thumbnail. For removals withdraw the thumbnail first. On moves, verify the new pair before removing the old remote pair.

Automatic deletion applies only to previously managed outputs in the verified collection. Never infer deletion from a missing drive, inaccessible subtree, incomplete scan, changed root or lost manifest. If the source unexpectedly appears completely empty, suspend removals until the source identity and intentional empty state are established. Never delete originals or unrelated files. Retain pending remote deletion records after local cleanup and log successful removals.

## Checks before first publication

- Confirm the configured roots are distinct, accessible and safe for their roles. Test a disconnected source and a failed nested scan.
- Verify the host's PHP version, private include access, transfer protocol and remote directory mapping.
- Test mixed image and video formats, camera rotation, metadata removal, name collisions and seekable video playback.
- Test an interrupted upload, a rename, an ordinary deletion and a settings-only change. Confirm retries leave unrelated files intact.
- Verify a Viewer rebuild preserves runtime configuration, the logo and media. Confirm a media-only sync leaves the application unchanged.

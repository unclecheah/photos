# Architecture and deployment plan

The public Viewer and local Photo Manager have separate Vite projects. They share selected UI source at build time and operate independently. The public site needs PHP and a filesystem. Media processing, the SQLite manifest and upload tools stay on the development computer.

See [MAP.md](MAP.md) for current files and local launch instructions and [DESIGN.md](DESIGN.md) for interaction requirements. Stages 1–5 implement the Viewer shell, public settings, layout, thumbnail loading, PHP listing service, directory navigation, enlarged photos and video playback. Stage 6 implements local Manager settings, scanning and history. Stage 7 adds generation, verification and cleanup of managed local derivatives. Stage 8 adds verified media publication and independent website deployment. Stage 8A adds deployment profiles and confirmed maintenance.

## Configuration

The design uses **two settings files**. The Viewer reads branding, navigation, layout, default theme and palettes from [viewer.json](photos.unclecheah.com/config/viewer.json). Reload after editing. The layout group controls maximum width, album target width, common media row height, gap and corner radius in CSS pixels. Each theme needs a unique ID, a name, a dark or light mode and five six-digit hex colours. The Manager reads the private paths, processing, tools and connection groups. The local Viewer reads only the paths group.

| File | Read by | Contents |
| --- | --- | --- |
| `photos.unclecheah.com/config/viewer.json` | Public Viewer at runtime | Branding, logo URL, footer, layout dimensions, themes, default theme, direct folder and media links, wraparound, overlay dimming and zoom |
| `manager/config/manager.local.json` | Local PHP manager, CLI and local development router | External media roots, local services, processing profiles, tool locations, upload connection and deployment target |

- Define all themes together inside the public viewer file. The logo is an independent runtime image. Editing either does not require a Vite build.
- Combine manager and website deployment settings in the same private file. Share a connection profile across uploads and deployment. Keep the local file outside web roots, source control, build output and uploads.
- Use credential references, such as an SSH key location or a credential store entry. The local profile editor accepts a new password over loopback. Never return saved passwords, protected blobs or private key references to the UI.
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

Reload the gallery after a change. The local router reads these paths on each request. If a file exists with invalid or unavailable paths, the service reports an error instead of silently changing collections. The optional `paths.originals` is checked for overlap when supplied. The router never lists or serves that path. Manager scans require it. Keep each output tree dedicated to its generated files.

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

### Connection and review site

The Test profile defaults to `test.unclecheah.com/photos-review` and `photos-test`. Both can be changed. Saving a top-level public folder such as `test.unclecheah.com` is allowed. The editor and deployment screen flag it as a website root. Every hosted website deployment asks for confirmation showing the host, destination and selected sections. A top-level deployment must also match the exact folder confirmed in the UI. On the CLI add `--confirm-root=<public-folder>` alongside `--publish` for that case. Preview, build and local rehearsal need no such flag.

Confirmation preserves all ownership checks. An existing unowned `index.html` blocks deployment of the Viewer before any writes, even after confirmation. Use a separate public folder to keep an existing site running. A changed folder mapping has a separate ownership history and requires the saved password to be entered again or forgotten.

Open [Deployment Settings](http://localhost:5174/#profiles). The header shows the active profile. Choose Local rehearsal, Test, Production or New profile. Selection opens the editor. Save and activate switches the destination for both Deploy Website and Scan & Sync. Enter the transfer host, protocol, port, username, password, account home and two folders. Verify the TLS certificate name or SFTP host fingerprint with the provider. Start read-only, use Check connection and preview the changes. Enable publishing only for an intended destination. Saving credentials or selecting a profile never deploys files.

The Manager keeps `activeProfile` and `profiles` in the private settings file. The profile editor uses [Windows ProtectedData](https://learn.microsoft.com/en-us/dotnet/api/system.security.cryptography.protecteddata.protect?view=windowsdesktop-9.0) with CurrentUser scope. PHP passes data to Windows PowerShell through pipes. The stored blob is bound to the connection identity. Changing the host, account, key fingerprint or directory mapping requires re-entering or forgetting the password. Forgetting it also disables publishing. Do not share this file or use a different Windows account to run this worker. The local profile editor can show usernames. Passwords are never sent back, included in reports or supplied on a command line.

Public and private folders are relative to the account home. Use separate top-level directories. The public top-level directory must exist. Verify that the private directory is outside all hosted sites. For a custom mapping the Manager prepares a temporary public API entry point with a relative private include, checks its syntax and deploys it with the backend. Include the backend when first deploying a custom site. Changing profiles does not move files. Destination ownership depends on the connection and paths, independently of the display name.

With no selected profile or legacy connection the Manager uses **Local rehearsal**. It works under ignored `manager/storage/rehearsal/` with the same destination mapping and transfer checks. It never connects to hosting. The hosted review uses only [the isolated gallery](https://test.unclecheah.com/photos-review/) and the account's private `photos-test/` folder. The existing test site has its own files at the root. Relative asset, API, logo and media URLs allow the Viewer to run under the review prefix. The public entry point resolves its private PHP outside the web root.

For an existing environment-variable or SSH key workflow, a legacy profile can instead use a top-level group alongside your existing paths in `manager/config/manager.local.json`. This is a read-only example. Supply the environment variable to the local CLI or worker before starting it. Keep passwords, keys and passphrases out of the JSON, command arguments and browser.

```json
{
	"connection": {
		"protocol": "ftps",
		"site": "test.unclecheah.com",
		"host": "test.unclecheah.com",
		"tlsName": "scluster08.stablehost.com",
		"home": "/",
		"user": "<FTP account>",
		"passwordEnv": "PHOTOS_FTPS_PASSWORD",
		"allowPublish": false
	}
}
```

- Require PHP cURL with the chosen protocol. The test account uses explicit [FTPS](https://curl.se/libcurl/c/CURLOPT_USE_SSL.html) on port 21. The approved certificate name is used for TLS validation while connecting to the test host's address. Both channels require encryption. Use `caFile` for a custom CA bundle if necessary.
- For SFTP use `protocol` set to `sftp` (default port 22), omit `tlsName` and supply the verified [SHA256 host fingerprint](https://curl.se/libcurl/c/CURLOPT_SSH_HOST_PUBLIC_KEY_SHA256.html) in `hostKey`. Supply a `privateKey` path with optional `passphraseEnv`, or use `passwordEnv`. Both adapters expect Unix directory listings.
- The Production preset targets `photos.unclecheah.com` as described above. Confirm the actual transfer hostname and TLS name separately. Production needs separate owner approval. Verify the account home, mapping and planned changes first. Remote writes require both `allowPublish: true` and confirmation in the Manager or `--publish` on the CLI. Sample media is restricted to the test site.
- Check connection reads the account mapping. Website preview compares destination files without writing to the target. Selecting the frontend rebuilds the local Viewer. Backend preparation checks PHP syntax. Runtime settings and branding can be deployed independently. Website transfers put private PHP and runtime files before the frontend, then publish the new assets before the index.
- Publication history in SQLite separates each destination, website section and media collection. Back up the database. Losing it or changing the connection identity can leave matching files protected as unowned. A pending write to an unowned path is blocked. An external edit stops replacement, movement or removal of that file. Only previously managed obsolete files in scope are eligible for cleanup.
- Each FTPS job reuses separate cURL sessions for uploads and for listings, commands and verification. Change to the full directory in one command and keep the current parent for the listing after a rename. Each transfer still opens its own encrypted data channel. The server can require a fresh login after an idle timeout or a rejected command.
- Only changed files are uploaded. Retry the operation after an interruption. It checks the staged and completed records, then transfers outstanding files. A broken connection can leave a hidden partial file. Cleanup never guesses ownership from a filename.

### Incremental media publication

Preview uploads and Upload use the latest complete scan, verified output records and the last verified hash per destination, collection and relative filename. Preview is local. Upload checks root identities and generated paths without scanning originals or hashing local files. If all records match, the Manager opens no transfer or HTTPS connection. New changes in Explorer need Generate or Sync. Sync saves the completed local inventory before publication so Upload can resume after interruption.

Photo Manager assumes exclusive control of the generated files and published media. Run Verify locally to find edits to generated files. Verify destination requests fresh hashes for managed remote paths, makes missing files pending and flags changed files for review. It never adopts unknown remote content. Ordinary Upload checks only pending paths, including uncertain transfers left by an interrupted job.

The Manager pairs a unique removed and added path with the same output kind and SHA-256. It verifies the old file on the server and checks the new path is free before renaming it in place. A successful move updates both ownership records together. Ambiguous matches use normal uploads and cleanup. Each replacement and removal requires a fresh match with a trusted remote hash. Remote cleanup waits for all uploads and moves to succeed.

### Reconcile destination

Use Reconcile destination after copying generated media manually. The preview compares the saved SHA-256 of each expected photo, video and thumbnail with a fresh hash at the corresponding destination path. Hosted comparisons use the signed server checksum service. Neither step transfers media or changes destination files. Unrelated paths are outside the comparison.

Confirm the latest preview within 30 minutes, with the same settings and collection. Confirmation repeats the comparison and rejects changes to the results or ownership. A single local transaction registers exact matches, clears their interrupted transfer records and flags previously trusted matches that have disappeared or changed for another check on Upload. Missing or different files and paths belonging to another collection at this destination cannot be adopted. Once registered, files are subject to the usual managed replacement and removal rules.

### Media upload retries

After preflight, Upload and Sync record interrupted transfers and continue with independent files. A failed photo or video holds its pending thumbnail until the media is verified. After the first pass the Manager retries each affected file up to five times, waiting 1, 2, 4, 8 and 16 seconds between rounds. A released thumbnail gets its own attempts. Every retry starts fresh transfer sessions, clears cached directory listings and checks the source and destination again. If a rename may have succeeded, a matching remote digest confirms it without another upload.

The job report retains the destination, individual errors, server reply codes and available byte counts. If retries run out, the job fails, leaves outstanding entries pending and skips remote cleanup. The next manual Upload skips confirmed matches and resumes the remaining work. Failed preflight, changed files, unsafe paths, authentication problems and uncertain backup operations stop the job. Website deployment and maintenance never use the media retry policy.

### Server-side media verification

For an existing destination, select **PHP backend** alone in [Deploy Website](http://localhost:5174/#deploy), preview and review the paths before deploying. Use **Check connection** afterward to confirm server-side SHA-256 is available. This requires the public folder to match the HTTPS domain and optional subfolder, for example `test.unclecheah.com/photos-review`. The transfer hostname may differ. The Viewer frontend and media need no changes. Website files still use transfer readback.

Preparing that section creates a random key per destination in ignored `manager/storage/checksums-<destination-id>.php`. Back up this private file with SQLite. Only the selected private PHP directory receives `ChecksumKey.php` and `ChecksumApi.php`. Keep it outside all document roots. The public entry point `api/checksums.php` contains no credential. An empty signed request confirms the service before sending filenames. The Manager sends HTTPS POST requests, disallows redirects and verifies TLS. HMAC-SHA256 covers the request body including its timestamp and random nonce. The server allows five minutes of clock skew. A separate response signature binds the ordered hashes to that request. Keep both clocks synchronised.

The read-only endpoint accepts relative paths under `data/photos/` and `data/thumbnails/` for generated files and the Manager’s temporary uploads and replacement backups. It rejects links, traversal and other hidden paths. Requests are limited to 32 KiB and 24 files. The Manager groups independent comparisons up to 64 MiB per batch, sending larger videos individually. Hosted media requires this service. An unavailable or invalid response leaves the work pending. Photo Manager never downloads media for verification.

For each new or replacement file, the server hashes the hidden upload once. The Manager compares that result with the generated hash, then renames the file. A listing confirms the final name, size and disappearance of the temporary name. A same-size edit after hashing requires Verify destination to detect. Website deployment keeps its separate readback checks.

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

The Manager uses its own Vite project on localhost port 5174, with preview on 4174. Both launch the loopback PHP API on port 8001 (override with `MANAGER_PHP_PORT`) and a separate PHP CLI worker. Run one Manager frontend at a time. The Viewer can run alongside either. Browser requests go through the same-origin Vite proxy. Only the Manager's public PHP directory is the API document root.

The local Manager requires PHP CLI with PDO SQLite and mbstring. The Manager frontend prepares an isolated sample under `manager/storage/sample/` once. The Viewer has separate demo data when no settings file exists. Switching to the Manager sample in Settings explicitly selects its generated media for local viewing. Saved external folders are preserved. Start the Manager frontend once before running sample CLI scans. Configured collections need no frontend for CLI scans.

### Private settings and scan history

Save three existing, separate, absolute paths outside the project in [Settings](http://localhost:5174/#settings) or edit `manager/config/manager.local.json` directly. Select dedicated folders below a drive root. Use real paths without links. The paths apply to both local applications. Status exposes paths, processing values, the destination summary and job results. The separate profile editor supplies connection fields. Saving merges the supported fields into the file, preserving unrelated private settings. For example,

```json
{
	"paths": {
		"originals": "D:/MyPhotos/org",
		"photos": "D:/MyPhotos/data/photos",
		"thumbnails": "D:/MyPhotos/data/thumbnails"
	},
	"processing": {
		"photo": { "longEdge": 2560, "quality": 85 },
		"thumbnail": { "longEdge": 480, "quality": 80 },
		"video": { "height": 1080, "posterPercent": 10 }
	}
}
```

The browser queues a job and reads only the active job from `/api/progress` every 1.5 seconds while visible or 5 seconds when hidden. It waits for the previous response before scheduling the next request. On completion it reloads the full status and report once. The Manager Vite launcher filters routine loopback Accepted and Closing messages from the PHP web server. Other server messages and CLI worker output remain visible. Keep the Manager running until the operation finishes.

The CLI can run the same operations directly. Both use the same services and exclusive local lock. The private SQLite database in `manager/storage/manager.sqlite` stores run status, settings, errors, reports and the last successful inventory per collection. History lists the latest 100 runs. Each collection key includes the canonical paths and filesystem identities of all three roots. A new identity or missing database starts a fresh comparison.

Scans walk visible folders, ignore unsupported extensions and names starting with a dot or underscore, and record byte size, modification time and SHA-256 for every supported file. Scan, Generate and Sync reuse the digest when the path, byte size and modification time match. An edit preserving all three can escape detection. Use Verify to rehash originals and outputs. Equal content at a unique removed and added path identifies a move. Ambiguous matches stay separate. A timestamp-only change leaves content unchanged. Missing outputs reflect file presence on every scan. Profile differences identify affected outputs since the previous successful scan. An existing file or a successful scan never establishes generation, ownership or upload status.

An unavailable folder, linked entry, failed read, changed inventory during traversal or completely empty supported source fails the scan. Case-insensitive output name collisions block the scan and retain a conflict report. These runs leave the last good inventory intact. A worker that exits with a running job releases its lock. The next worker records the interruption. Scans never create, rename or delete media. Local generation has its own output records. Separate publication records retain pending remote removals until the destination is verified.

### Local generation

Install [ImageMagick 7](https://imagemagick.org/download/) and FFmpeg with FFprobe, H.264 and AAC support. The portable Windows build of ImageMagick can be extracted into ignored `manager/storage/tools/`. Place complete FFmpeg binaries and their required libraries there or put the tools on PATH. Optional absolute executable paths in the private JSON take precedence over both. Set only the fields needed under the top-level `tools` group, alongside the existing `paths` and `processing` groups.

```json
{
	"tools": {
		"magick": "D:/Tools/ImageMagick/magick.exe",
		"ffmpeg": "D:/Tools/FFmpeg/bin/ffmpeg.exe",
		"ffprobe": "D:/Tools/FFmpeg/bin/ffprobe.exe"
	}
}
```

Only PHP selects executables. The browser cannot change or read those paths through Settings. Restart the Manager after worker source changes. The worker reads settings afresh for each operation. On this machine the tools are already in private storage. They are excluded from Git and both Vite builds.

- **Generate** runs a fresh scan. For each output, SQLite tracks the source fingerprint, applicable processing values, target, verified output digest, dimensions and method. Reuse matching files, including an old verified copy on a move. A profile change affects only the relevant output. Changing poster position affects video thumbnails only.
- **Verify** compares current sources, processing settings and file contents with the verified output records. Missing, stale, changed, untracked targets or pending cleanup prevent a clean result. The previews stream only matching versions of managed outputs from the current collection. The local API supports video range requests.
- **Rebuild** forces just the selected output type for all current sources, leaving other types and obsolete files alone. Each operation records its report independently of publication.
- Files are prepared under random dot-prefixed names in the destination folder. Images are decoded, oriented and stripped. Video output is checked for streams, rotation, dimensions, duration and allowed tags, then decoded. Before placement the worker checks source and target fingerprints again. A staged SQLite record allows recovery if the worker exits after the rename. Run Generate again to finish pending work. A forced stop may leave hidden temporary files. They are excluded from gallery listings and are never inferred to be managed media.
- Automatic local cleanup runs in Generate and the generation phase of Sync after all conversions succeed. Recheck source inventory, output presence and collection identity, then remove obsolete managed thumbnails before their corresponding media. Recheck each old target against its saved digest before unlinking it. Keep a local removal log. Leave empty directories alone. Unmanaged or externally changed files at expected destinations block processing. Inspect and move those files aside manually if appropriate.
- The video height setting bounds the short side and defines the long-side limit at 16:9. The box follows the display orientation. Compatible H.264 and AAC streams are remuxed, with camera SEI, private tags, chapters and additional tracks removed. A resized or incompatible stream is encoded separately. Video posters come from the original, with a first-frame fallback. JPEG and WebP output uses sRGB and flattens transparency onto white.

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
| Upload | Compare saved hashes locally, publish pending changes and remove obsolete managed remote copies. |
| Sync | Perform Scan, Generate and Upload in sequence. No schedule or watcher. |
| Verify | Check expected files against local or remote results. Report discrepancies. |
| Rebuild | Regenerate selected derivative types, such as thumbnails after a size change. |

Use file size, modification time and content fingerprints to detect changes and help match moves. Track generation separately from publication. A failed upload must remain pending even when its local derivative is complete.

For new or replaced items publish media before exposing the corresponding thumbnail. For removals withdraw the thumbnail first. Move the media before its thumbnail. For moves that require new uploads, complete the new pair before cleanup.

Automatic deletion applies only to previously managed outputs in the verified collection. Never infer deletion from a missing drive, inaccessible subtree, incomplete scan, changed root or lost manifest. If the source unexpectedly appears completely empty, suspend removals until the source identity and intentional empty state are established. Never delete originals or unrelated files. Retain pending remote deletion records after local cleanup and log successful removals.

## Collection maintenance

[Maintenance](http://localhost:5174/#maintenance) uses the selected collection and active destination. Local rehearsal confines destination changes to its rehearsal tree. For the Stage 8 test samples, select **Use sample collection** in Settings and the matching **Test** profile before previewing a hosted cleanup. Verify the counts first. Switching back to the saved folders restores the external collection.

| Action | Effect |
| --- | --- |
| Clear local media | Remove verified managed local output files. Preserve destination records. |
| Clear remote media | Remove only the current collection’s managed files on the active destination. Preserve local outputs. |
| Reset collection | Clear destination and local outputs, then forget the collection’s comparison baseline. The next scan treats originals as new. |
| Rebuild collection | Force local generation for every supported original, including both media and thumbnails. No upload or obsolete cleanup. |
| Clear history | Delete previous job reports for all collections and profiles. Keep the cleanup receipt, snapshots, ownership and transfer and removal logs. |

Choose Preview, check the destination, counts and file list, then confirm the intended action. Only the latest job can authorise its corresponding action for up to 30 minutes. The worker repeats the inventory and ownership checks. A different configuration, changed files or an expired preview requires a fresh preview. Explicit cleanup allows an intentionally empty source after verifying the same accessible roots. Ordinary scans and sync still reject an empty source. A missing manifest gives no authority to delete existing files.

Clear remote media uses directory listings to check which managed files exist. The preview includes their paths, presence and recorded versions in its signature. Confirmation repeats these checks before any deletion. For each present file the Manager reads its contents once, immediately before deletion, and requires a match with the verified or staged digest. It then confirms the path is absent. If the contents differ, cleanup stops and leaves that file in place. Earlier deletions remain recorded. Preview again to inspect remaining work. Local rehearsal follows the same rules. Reset collection retains full content checks during preview and before starting removal.

Media cleanup removes owned thumbnails before their media and never recursively removes directories. Unrelated files and website assets remain. A disconnect can interrupt a reset after some files were removed. Do not delete the database. Preserve the original root folders and profile identity for future ownership checks.

The CLI uses the same worker logic. Run `php manager/cli/manager.php plan-clear-local` to preview. Use `clear-local --confirm=<preview-job-id>` with that job’s ID to execute. The other action names are `clear-remote`, `reset-collection`, `rebuild-all` and `clear-history`. Prefix each with `plan-` for preview. A hosted clearance or reset also requires `--publish` and an enabled profile.

## Checks before first publication

- Confirm the configured roots are distinct, accessible and safe for their roles. Test a disconnected source and a failed nested scan.
- Verify the host's PHP version, private include access, transfer protocol and remote directory mapping.
- Test mixed image and video formats, camera rotation, metadata removal, name collisions and seekable video playback.
- Test an interrupted upload, a rename, an ordinary deletion and a settings-only change. Confirm retries leave unrelated files intact.
- Verify a Viewer rebuild preserves runtime configuration, the logo and media. Confirm a media-only sync leaves the application unchanged.

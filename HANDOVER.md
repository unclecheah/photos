# Photos project handover

**Resume at Stage 8A review.** Stages 1–7 are approved. The owner has started production publication. Check the active profile and job queue first. Further hosted changes require separate approval.

## Start here

1. Read [AGENTS.md](AGENTS.md), [ROADMAP.md](ROADMAP.md), [MAP.md](MAP.md), [DESIGN.md](DESIGN.md) and [ARCHITECTURE.md](ARCHITECTURE.md). Check the latest owner message.
2. Run `git status --short --branch`. Stage 8A began on `main` at `08ffc7b`. Include new Manager files when reviewing the working tree. Settings, tools, SQLite, sample data and generated files are ignored.
3. Resolve Stage 8A feedback first. Preserve the existing site at the test subdomain root and leave production alone.

## Run and review

Open [Deployment Settings](http://localhost:5174/#profiles) and [Maintenance](http://localhost:5174/#maintenance). Follow the [Stage 8A checklist](ROADMAP.md#stage-8a-review). Start `npm --prefix manager/viewer run dev` if needed. [Local commands](MAP.md#local-review) cover the PHP CLI, dev and build. Restart the Manager after editing worker PHP because the worker stays loaded. The Viewer has independent demo data on [port 5173](http://localhost:5173/).

The owner now has external collection folders saved. Stage 8A left those settings, files and hosted sites alone. Only the isolated Manager sample and disposable test collections were processed in development. The sample now has 14 JPEGs, three MP4s and 17 WebPs. Repeat generation wrote zero files. A browser thumbnail rebuild wrote exactly 17 and Verify checked all 34. The early failed sample run in History is from a Windows sandbox access check in Stage 6.

ImageMagick 7.1.2-39 portable Q16 and FFmpeg/FFprobe 8.1.2 are available in ignored `manager/storage/tools/` on this computer. The ImageMagick archive was verified against the official release checksum. FFmpeg with its libraries was copied locally from the installed VideoPaw bundle. See [tool configuration and safety](ARCHITECTURE.md#local-generation) for other machines.

All 34 Manager tests and 26 Viewer tests passed, along with PHP syntax checks and the Manager build. Tested sample generation, verification, history, MP4 and poster previews in the browser. Verified a synthetic HEIC still locally in addition to automated tests for EXIF rotation, video GPS removal, resizing, conversion, protected files, moves, interruptions and retries. Real owner media remains untested. Both frontends built and PHP syntax checks passed. Loopback FTPS and SFTP both verified upload, replacement, readback and removal.

## Decisions to preserve

- Read [private settings and scan history](ARCHITECTURE.md#private-settings-and-scan-history) before changing paths or database semantics. CLI and browser scans share [Manager.php](manager/src/Manager.php). Only complete, nonempty, conflict-free inventories replace the comparison point. History and the settings file are private.
- Scans track source changes since the last successful scan. Output existence is checked independently on every run. Never infer ownership or completed generation from a scan. Use [LocalSync.php](manager/src/LocalSync.php) and [OutputLedger.php](manager/src/OutputLedger.php) for independent output verification and recovery. Generate and Sync automatically remove obsolete local derivatives. Maintenance actions have separate explicit previews. Keep remote state separate.

- Set `overlay.dimFactor` in [viewer.json](photos.unclecheah.com/config/viewer.json) and reload. The default is 0.82, with 0 transparent and 1 black. Keep fullscreen solid black. Automatically scale down only. Manual photo zoom remains available.
- Keep one ordered sequence for photos and videos, independent folder and media link settings, focus and scroll restoration, and wraparound. Preload adjacent photos and video posters only. [VideoPlayer](viewer/src/enlarged/VideoPlayer.js) tries playback with sound, then muted, then offers Play. Always stop and release video on navigation or close.
- Keep the transparent replaceable UC logo on all six themes. Keep the sticky header 56px tall, the logo linked to the root, breadcrumbs on the left and the palette on the right. The footer is exactly `© unclecheah`.
- Preserve the compact fixed type scale in [viewer.css](viewer/src/viewer.css) and browser text scaling. [viewer.json](photos.unclecheah.com/config/viewer.json) holds the Graphite default, themes, layout, branding and navigation settings. Owner-controlled layout remains independent of Vite builds.
- Preserve natural order, album-first layout, common-height side-trimmed media rows, left-aligned final rows and independent thumbnail reveals. Use the shared [WaitOverlay](shared/WaitOverlay/WaitOverlay.js) for blocking waits.
- The public API accepts relative folders only. Keep the private reader in the sibling `photos/` folder and keep local paths outside the public settings and build. See [MAP.md](MAP.md#php-and-local-media).

## Stage 8A review notes

The owner's Production deployment completed in job 56. Media uploads 58 and 59 stopped with cURL error 18. The owner requested a stop during job 60. The worker was already gone when checked. A local-only comparison found 76 verified files, 2,158 pending and no deletions. Further uploads are manual. The local [media retry queue](ARCHITECTURE.md#media-upload-retries) now continues other files, holds dependent thumbnails and retries interrupted files up to five times. Check the History report for failed, held and recovered files. A disposable FTPS server reproduced error 18 with reply 426 and verified recovery. The live server's reply for the earlier failures was not recorded. No hosted changes were made during this update.

The owner requested editable Test paths. The original review folders are now defaults. Top-level website deployment requires explicit folder confirmation. All 37 Manager tests passed after this update, including a disposable deployment blocked by an unrelated homepage. No change to the hosted review or production was authorised by this feature request.

The owner subsequently selected a hosted FTPS profile. Check the active destination before any operation. Console troubleshooting does not authorise hosted changes. See [profiles](ARCHITECTURE.md#connection-and-review-site) and [maintenance](ARCHITECTURE.md#collection-maintenance). The Test preset retains the previously approved test folder mapping. Production transfer details still require provider verification. The earlier browser check inspected both presets without activating them, previewed history and checked Local rehearsal. No user reports were removed. Disposable tests covered all five actions, profile switching, Windows-protected credentials and both transfer protocols.

The Manager now checks active job progress through a lightweight endpoint. The dashboard separates destination checks from pending uploads. The Vite launcher filters routine PHP loopback Accepted and Closing lines and preserves diagnostics. Wait for the queue to empty before editing Vite configuration or restarting the Manager because a restart stops the worker. All 43 Manager tests passed, including progress and log filtering checks.

FTPS reuses the upload session within a job and avoids repeated folder traversal. A short pause before the first data block on Windows prevents a small-file TLS shutdown stall seen with the local test server. The speed changes were tested locally only. Actual hosted performance remains unmeasured.

[Incremental media publication](ARCHITECTURE.md#incremental-media-publication) uses the existing SQLite output and destination records. Keep the private checksum key with the database. Server-side hashing is required for hosted media. Use Verify destination to check for external changes and local Verify to catch edits that preserve original size and modification time.

The owner manually uploaded media. Production job 62 stopped because 2,155 destination files lacked ownership records. Another three had interrupted transfer records and 76 were already verified. Use [Reconcile destination](ARCHITECTURE.md#reconcile-destination) in Scan & Sync, review the results and confirm Register matching files before starting another job. Production reconciliation has not been run. The 67 Manager tests passed. A disposable FTPS and HTTPS test registered a manually copied media pair without transferring or changing files and verified that the next unchanged Upload stayed offline.

The disposable FTPS and HTTPS tests verified 40 new files with one staged hash each and zero downloads. Unchanged Upload, Preview and Sync made no transfer requests. A cross-folder rename moved both files without uploading. Website deployment retains its separate checks.

Clear remote media now previews file presence and verifies contents immediately before each deletion. A mismatch stops cleanup and preserves the file. Successful removals are recorded individually. Reset collection still verifies contents up front. The local FTPS test confirmed zero preview downloads and 40 verification reads for 40 removals. No hosted cleanup was run as part of this change.

## Stage 8 deployment record

- The owner chose FTPS to the test host and authorised the certificate name in [connection and review site](ARCHITECTURE.md#connection-and-review-site). The first account was denied. A different login worked. Credentials were supplied for the session only. Recommend rotating the passwords shared in chat. No private profile was saved. Manager defaults to Local rehearsal.
- Only `test.unclecheah.com/photos-review/` and private `photos-test/` were used for publication. Production and existing test site files were untouched. Remote deletion and replacement tests used disposable targets.
- History job 19 deployed 11 website files. Job 20 lost its FTPS connection after verifying 27 files. Job 21 verified those again and published the seven remaining thumbnails, with zero transfers pending. A disconnect can leave a hidden temporary file. No sweep for partial files was performed. Keep the private SQLite database for future ownership checks.
- Confirmed HTTPS album totals, runtime config and logo, the final thumbnail and an MP4 byte range (206). Verified live direct video playback, navigation to a photo and the home link in the browser. The API successfully used the private PHP reader. The exact hosting PHP version was not exposed by the response. Confirm it in cPanel before production.
- Browser checks against Local rehearsal confirmed a settings-only preview matched one file and Verify destination matched all 34. Review the transfer order and cleanup guards in [Publisher.php](manager/src/Publisher.php) and the independent records in [Publication.php](manager/src/Publication.php). Keep deployment separate from media sync.

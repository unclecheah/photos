# Project map

**Status** — Stage 1 Viewer, awaiting design review. The sample views are static. Live directories, full-size media and Photo Manager are still planned.

## Local review

Run `npm --prefix viewer ci` from the project root on first setup. Node.js, npm and PHP CLI must be on the path. Run `npm --prefix viewer run dev` to start both the gallery and the public runtime file server. Stop with Ctrl+C.

- [Gallery](http://localhost:5173/) opens the Japan sample. Select the UC logo or Trips to inspect the sample parent views. The four destination covers and twelve images illustrate the styling only.
- [Phone widths and WaitOverlay](http://localhost:5173/review.html) shows the gallery in 320px and 390px frames. The button demonstrates a three-second blocking wait.
- Run `npm --prefix viewer run build` to regenerate only `viewer/dist/`. With the dev server stopped, run `npm --prefix viewer run preview` for the built gallery on port 4173. Both modes reserve port 8000 for PHP.

## Existing files

| Path | Purpose |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Working agreement and project requirements |
| [ROADMAP.md](ROADMAP.md) | Eight stages and owner review checkpoints |
| [MAP.md](MAP.md) | Current inventory and planned ownership of components |
| [DESIGN.md](DESIGN.md) | Viewer and manager interactions, layout and acceptance checks |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Local development, runtime settings, processing and deployment |
| [misc/WaitOverlay.js](misc/WaitOverlay.js) | Supplied dialog class with support for overlapping waits |
| [misc/wait-overlay.css](misc/wait-overlay.css) | Supplied spinner, fades and reduced-motion styles |
| [misc/uc-marble-sm.png](misc/uc-marble-sm.png) | Original UC logo for the header and WaitOverlay |

## Stage 1 components

| Path | Responsibility |
| --- | --- |
| [viewer/package.json](viewer/package.json) and [lockfile](viewer/package-lock.json) | Scripts and pinned dependency tree |
| [viewer/vite.config.js](viewer/vite.config.js) | Vite development and preview servers, PHP launcher and runtime proxies |
| [viewer/index.html](viewer/index.html) and [viewer/src/viewer.css](viewer/src/viewer.css) | Gallery shell, sticky header, theme controls, minimum width and footer |
| [viewer/src/main.js](viewer/src/main.js) and [settings.js](viewer/src/settings.js) | Startup, runtime configuration validation, delayed spinner and failure handling |
| [viewer/src/ThemePicker.js](viewer/src/ThemePicker.js) | Theme previews, selection and local preference |
| [SampleGallery.js](viewer/src/sample/SampleGallery.js), [sample.css](viewer/src/sample/sample.css) and [japan.png](viewer/src/sample/japan.png) | Temporary composition and generated travel sample sheet. Replace before live gallery integration. |
| [viewer/review.html](viewer/review.html) | Development-only narrow screen and spinner checks |
| [WaitOverlay.js](shared/WaitOverlay/WaitOverlay.js) and [wait-overlay.css](shared/WaitOverlay/wait-overlay.css) | Reusable Vite component copied from the supplied reference with a runtime logo setter |
| [viewer.json](photos.unclecheah.com/config/viewer.json) and [UC logo](photos.unclecheah.com/images/uc-marble-sm.png) | Public runtime files outside Vite output |
| `viewer/dist/` | Generated review build. The sample sheet is included and the phone review page is excluded. |

<details>
<summary>Sample image provenance and generation prompt</summary>

The built-in image generator produced [japan.png](viewer/src/sample/japan.png) for design review. These illustrative images and counts are independent of the owner's media. The final prompt follows.

> Use case: photorealistic-natural. Create a single ultra high quality contact sheet asset of exactly 16 distinct, gorgeous, realistically lit Japanese travel photographs in a STRICT 4 COLUMN by 4 ROW GRID. Landscape canvas 3:2. 4 identical width columns, 4 identical height rows. Each landscape image is exactly 25 percent of width and 25 percent of height. Absolutely NO spacing, borders, margins, gutters, type, UI, watermarks, rounded corners, shadows or padding. Hard straight-edge cuts at exact quarter points, flush edge-to-edge photographs. This is a tiled texture atlas to be used in a family gallery. Capture the saturated but natural blues, warm rich orange reds and luminous greens of authentic high-end travel photography with inviting sunlight. Distinct composition per image, exquisite fine details. Subjects in center.
> ROW 1 FOUR photographs for album covers: 1 Classic Kyoto Yasaka pagoda against apricot-orange sunset with vibrant red maple leaves framing top, traditional houses below, 2 Osaka Dotonbori canal with luminous colorful neon and blue evening reflections, 3 pristine white Himeji Japanese castle above pink flowering cherry trees in soft blue sky, 4 Nara deer sunlit forest emerald moss.
> ROW 2: 1 Snowy Mount Fuji over lake at dawn, blossom sprig top right and serene blue water, 2 overhead closeup bowl of delicious ramen with orange egg on rustic dark wood, 3 Fushimi Inari brilliant vermilion torii gates tunnel, 4 vintage green and cream train by pink sakura on a sunny day.
> ROW 3: 1 soft pink cherry blossoms framing small river path dappled sunlight, 2 bright orange and white koi swirling in dark water, 3 radiant bamboo grove path upward perspective, 4 old Kyoto cobblestone alley with small glowing orange paper lanterns at twilight.
> ROW 4: 1 golden pavilion shimmering in sun across mirror pond, 2 red shrine on rocky seaside, 3 closeup of two round glowing orange hanging lanterns at dusk, 4 seascape with red torii standing alone in still sea against purple pastel sunset.
> No extra tiles. A precise contact sheet 4 x 4 with no spaces.

</details>

## Planned application directories

| Path | Responsibility | Destination |
| --- | --- | --- |
| `photos.unclecheah.com/api/` | Thin public PHP entry point | Public subdomain API |
| `photos/` | Private PHP gallery logic and filesystem access | Hosting account's private `photos/` folder |
| `dev/` | Local routing and service startup for localhost | Local only |
| `manager/viewer/` | Separate Vite project for the local control panel | Local only |
| `manager/public/` | Local PHP entry point for the manager | Local only |
| `manager/cli/` | Manual commands and job worker | Local only |
| `manager/src/` | Shared PHP processing, upload and website deployment services | Local only |
| `manager/config/manager.local.json` | Local paths, processing, connection references and deployment settings | Private, local only |
| `manager/storage/` and `manager/temp/` | SQLite history, job progress, logs and working files | Private, local only |

The planned directory names are proposals. Keep the hosted public and private roots distinct. Never deploy the project root wholesale.

## External media

| Logical directory | Managed by | Published destination under the subdomain |
| --- | --- | --- |
| `org/` | User through Windows Explorer | Never published |
| `photos/` | Photo Manager | `data/photos/` |
| `thumbnails/` | Photo Manager | `data/thumbnails/` |

Each local media path is configurable. The external generated `photos/` directory contains media. The project's `photos/` directory contains private PHP.

## How the parts fit together

- **Browsing** — Viewer requests a folder listing from the public API. The private PHP reader inspects the live thumbnail tree. The browser requests the listed media directly.
- **Publishing photos** — Manager UI or CLI starts a scan. Shared services compare originals against SQLite, generate derivatives and synchronise managed files.
- **Deploying the website** — A separate manager action builds the Viewer and publishes selected application files. Media sync remains independent.
- **Changing appearance** — Edit the public viewer settings or replace the runtime logo. Both remain outside the Vite bundle.

## Maintaining this map

When a component is introduced, move its entry into the existing inventory and link to its actual location. Update the corresponding design or architecture description when responsibilities change. Keep machine-specific paths and credentials out of this map.

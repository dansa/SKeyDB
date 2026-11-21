# Sprite viewer

SKeyDB’s Sprite tab is an optional Spine 4.1 integration. The database controls
drive a WebGL canvas using the official Spine core and WebGL packages pinned to
`4.1.23`, the version used for the MomenTB-Tools evaluation. Animation and slot
names come from the loaded skeleton.

## Local asset preparation

Use the reviewed [Awakener web evaluation from MomenTB-Tools](codex://threads/01a0ea00-3b24-7a51-90a0-370f6bc0a52f)
and its recovered package directory. From the SKeyDB checkout, run:

```powershell
python scripts/prepare-sprite-assets.py --demo "<evaluation directory>" --packages "<recovered packages directory>"
npm run dev
```

The default output is `untracked/sprite-assets/`, which Vite serves on the
development server. The staging command requires a new destination to keep
versions and asset pages together. For a subset, pass `--model B01` or repeat
`--model` for multiple base rigs. Use `--output untracked/<version>` to stage a
fresh set alongside a previous one.

The packer matches the source-audited base entries against the site's current
public Awakener catalog by in-game ID. It reports catalog entries that lack a
reviewed rig. It includes the reviewed extra-rig bindings and source-derived
sequence and camera data for those entries. Skins, test assets and boss rigs
are outside the base pack. A separate skin prefab found in the client is not
sufficient evidence of public release.

## Hosting contract

Set `VITE_SPRITE_ASSET_BASE_URL` on an enabled website build to the HTTPS URL of
a versioned asset directory, for example
`https://assets.example.org/sprites/reviewed-2026-11-21/`. Keep the generated
`manifest.json`, `rigs/`, and `effects/` hierarchy and the texture filenames
referenced by the atlases. The root manifest maps in-game IDs to individual
model manifests. Only the active model and requested extra rigs are fetched.

Configure the asset origin to allow cross-origin GET requests from the website.
For Cloudflare R2, use the production asset domain and its CORS policy. Publish
complete, immutable versions and point each enabled website build at exactly one
version. Use the cache policy for a versioned directory rather than overwriting
files at the same URL. [R2 public buckets](https://developers.cloudflare.com/r2/buckets/public-buckets/)
and [R2 CORS](https://developers.cloudflare.com/r2/buckets/cors/) describe the
hosting configuration.

Production builds without an asset base URL omit the Sprite renderer and its
Spine code. The pinned package notice remains available at
`/licenses/spine-runtimes-4.1.23.txt`. See [SKeyDB licensing](../LICENSE.md) and the
[asset notice](../ASSET-NOTICE.md). The asset pack belongs on the separate origin
and contains no editor activation key.

## Playback scope

Fullscreen keeps animation selection beside the playback controls. Double-click
the stage to fit the sprite, or pinch to zoom on a touchscreen. At Fit, a
one-finger swipe scrolls the tab. Scene toggle choices are saved in the browser
and apply when the selected clip supports them.

Open Pan to move the artwork with directional buttons. Arrow keys also pan
while focus is on those buttons, and Escape closes the controls.

Character framing keeps the body centered and follows preview travel when Battle
camera is off. Full scene fits the enabled skill effects and travel into view.
Both framing modes give Battle camera extra room to pan from a fixed scene
origin. Selecting either framing resets zoom and pan. The animation list labels
clips with effects, a sequence, or a camera track. Tools has separate Scene,
Body parts, and Export sections that stay beside or below the live preview.

Full sequence switches timelines while preserving the main clip time and the
play/pause state. Battle camera applies recovered XY tracks. Preview travel is
illustrative. Skill effects use the reviewed flat extra-rig compositions and
their authored timings. Unity material effects, unverified follow/target
bindings, and cinematic perspective are outside the preview.

PNG snapshots use the current pose and distinguish transparent output from the
selected background color. WebM is available in browsers that support recording
a canvas to that format. It records one loop at 1× independently of the
preview’s playback speed.

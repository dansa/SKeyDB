# Sprite viewer

SKeyDB’s Sprite tab is an optional Spine 4.1 integration. The database controls
drive a WebGL canvas using the official Spine core and WebGL packages pinned to
`4.1.56`. The viewer reads clips and slot names from the loaded skeleton.
Common clips use player-facing labels, such as Rouse for `Exalt` and Exalt for
`ExSkill`. Variants use generic numbers, such as Rouse 2 or Skill 1-2.
Saved selections and export filenames keep the original clip IDs.

## Hosting contract

Set `VITE_SPRITE_ASSET_BASE_URL` on an enabled website build to the HTTPS URL of
a versioned asset directory, for example
`https://assets.example.org/sprites/reviewed-2026-11-21/`. Keep the generated
`manifest.json`, `rigs/`, and `effects/` hierarchy and the texture filenames
referenced by the atlases. The root manifest maps in-game IDs to individual
model manifests. An optional `skins` map lists reviewed alternatives for each
in-game ID. Each entry pairs a display label with its own model manifest. Only
the selected rig and its requested extra rigs are fetched.

For an awakener with multiple forms, `models` points to the base form.
The optional `forms` map contains alternate model manifests keyed by in-game ID
and the database form key, such as `forms[ingameId].theophany`. Both forms use
the same model manifest format and can point to the same rig files. A model
manifest can list the exact animation names to show in `animations` and choose
its starting clip with `initialAnimation`. Effects and sequences can differ by
form.
The Sprite tab uses the form switch in the database header. If a form is missing
from the configured pack, the viewer displays a message for that form. Keep
unreleased rigs in local preview packs until they are cleared for publication.

Configure the asset origin to allow cross-origin GET requests from the website.
For Cloudflare R2, use the production asset domain and its CORS policy. Publish
complete, immutable versions and point each enabled website build at exactly one
version. Use the cache policy for a versioned directory rather than overwriting
files at the same URL. [R2 public buckets](https://developers.cloudflare.com/r2/buckets/public-buckets/)
and [R2 CORS](https://developers.cloudflare.com/r2/buckets/cors/) describe the
hosting configuration.

Production builds without an asset base URL hide the Sprite tab and omit the
renderer and its Spine code. The GitHub Pages build reads the asset base URL
from the `VITE_SPRITE_ASSET_BASE_URL` repository variable. The pinned package
notice remains available at
`/licenses/spine-runtimes-4.1.23.txt`. See [SKeyDB licensing](../LICENSE.md) and the
[asset notice](../ASSET-NOTICE.md). The asset pack belongs on the separate origin
and contains no editor activation key.

## Playback scope

Fullscreen keeps animation selection beside the playback controls. Select the
zoom percentage or double-click the stage to reset zoom and pan. Pinch to zoom
on a touchscreen. At 100%, a one-finger swipe scrolls the tab. Toggle **Move**
to drag the artwork at that zoom. Turning Move off keeps the artwork in its
new position, and resetting the view also turns Move off. Above 100%, one
finger pans the artwork. On narrow layouts, click or focus the stage before
using the mouse wheel to zoom.

The stage toolbar includes a skin picker for rigs with reviewed alternatives
and a background picker with named presets and a custom color. The background
choice is saved across Awakeners. The current clip and skin are remembered
when leaving and reopening the tab during the page
session. The stage is keyboard-focusable: arrow keys pan (Shift pans faster),
`+` and `-` zoom, `0` resets the view, Space or `K` toggles playback, and
`[` and `]` switch animations. Escape closes an open stage menu before it
closes the parent dialog.

The default framing follows the character. Enable **Fit whole scene** when
skill effects or sequence movement are active to frame their combined footprint.
Scene toggle choices are saved in the browser. The animation list marks clips
with effects or a sequence and omits backup clips under `beifen/`.

Full sequence switches timelines while preserving the main clip time and the
play/pause state. Preview travel is illustrative. Skill effects use the reviewed
flat extra-rig compositions and their authored timings. Unity materials,
cinematic camera tracks, and unverified follow/target bindings are outside the
preview.

The Tools surface contains Export and Parts. Parts puts slots used by the active
clip first, sorts each group by name, and dims unused slots while keeping their
visibility controls available. Full sequence includes the sequence clips, and
the Skill effects toggle leaves the part ordering alone. Export downloads the
finished file automatically and only offers **Save again** while the current
settings and scene still match that file. The default **Native** size is
estimated from the rig’s atlas detail and framed bounds, not from the browser viewport. PNG
snapshots use the current pose and distinguish transparent output from the
selected background color. For PNG, **Save again** is available while playback
is paused on the exported pose. APNG and animated WebP can export transparent
loops. WebP and WebM appear when the browser supports their encoders. Loop
exports use the selected playback speed. The frame rate sets how many frames
are captured per second of the exported loop.

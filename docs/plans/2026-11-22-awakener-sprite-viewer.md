# Awakener Sprite viewer

**Goal**: Let players inspect and export released Awakener rigs from the Sprite tab.

**Architecture**: The web app loads versioned asset manifests and renders Spine 4.1 rigs in WebGL. Asset recovery, review, and pack preparation live in MomenTB-Tools. R2 hosts the reviewed files.

**Status**: In progress

**Last updated**: 2026-11-22

**Related docs**: [Sprite viewer](../sprite-viewer.md)

## Progress snapshot

- Implemented playback, framing, pan and zoom, scene controls, slot visibility, and PNG and WebM export. Skin selection covers the three released alternate rigs in the reviewed pack.
- The reviewed pack is available from both site origins. The dev viewer uses it by default. Production activation requires an explicit asset URL.
- Keep the branch local until the release roster and eligible skins are reviewed. Confirm the target pack and permitted origins before enabling the feature on either site.

## Verification

- Run formatting, lint, React Doctor, the full website test suite, and a production build.
- Verify an unconfigured build omits the renderer. Test R2-backed playback, skin switching, keyboard controls, and mobile layout in the dev viewer.
- Review the pack inventory before publication and verify both site origins after uploading each new version.

Move this plan to the archive when the viewer ships or the work is abandoned.

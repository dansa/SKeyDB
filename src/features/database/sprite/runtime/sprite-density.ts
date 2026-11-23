import {
  BlendMode,
  MeshAttachment,
  RegionAttachment,
  TextureAtlasRegion,
  type Skeleton,
} from '@esotericsoftware/spine-core'

const regionTriangles = [0, 1, 2, 2, 3, 0]
const DENSITY_BINS_PER_OCTAVE = 16

/** Estimate how densely the visible body artwork can be sampled in rig units. */
export function createSpriteDensityEstimator() {
  const bins = new Map<number, number>()
  const vertices: number[] = []
  let totalWeight = 0

  function sample(skeleton: Skeleton, hiddenSlots: ReadonlySet<string>, ignoredSlot?: string) {
    for (const slot of skeleton.drawOrder) {
      const attachment = slot.attachment
      if (
        !slot.bone.active ||
        slot.color.a <= 0 ||
        slot.data.blendMode !== BlendMode.Normal ||
        slot.data.name === ignoredSlot ||
        hiddenSlots.has(slot.data.name)
      )
        continue

      let triangles: ArrayLike<number>
      if (attachment instanceof RegionAttachment && attachment.color.a > 0) {
        attachment.computeWorldVertices(slot, vertices, 0, 2)
        triangles = regionTriangles
      } else if (attachment instanceof MeshAttachment && attachment.color.a > 0) {
        attachment.computeWorldVertices(slot, 0, attachment.worldVerticesLength, vertices, 0, 2)
        triangles = attachment.triangles
      } else {
        continue
      }
      if (!(attachment.region instanceof TextureAtlasRegion)) continue
      const {width, height} = attachment.region.page
      const uvs = attachment.uvs
      for (let i = 0; i < triangles.length; i += 3) {
        const a = 2 * triangles[i]
        const b = 2 * triangles[i + 1]
        const c = 2 * triangles[i + 2]
        const u1 = (uvs[b] - uvs[a]) * width
        const v1 = (uvs[b + 1] - uvs[a + 1]) * height
        const u2 = (uvs[c] - uvs[a]) * width
        const v2 = (uvs[c + 1] - uvs[a + 1]) * height
        const determinant = u1 * v2 - u2 * v1
        if (Math.abs(determinant) < 1) continue

        const x1 = vertices[b] - vertices[a]
        const y1 = vertices[b + 1] - vertices[a + 1]
        const x2 = vertices[c] - vertices[a]
        const y2 = vertices[c + 1] - vertices[a + 1]
        // Largest stretch of the affine mapping from atlas pixels to the posed triangle.
        const xx = (x1 * v2 - x2 * v1) / determinant
        const yx = (y1 * v2 - y2 * v1) / determinant
        const xy = (x2 * u1 - x1 * u2) / determinant
        const yy = (y2 * u1 - y1 * u2) / determinant
        const stretch = (Math.hypot(xx + yy, yx - xy) + Math.hypot(xx - yy, yx + xy)) / 2
        if (!(stretch > 0) || !Number.isFinite(stretch)) continue

        const bin = Math.floor(-Math.log2(stretch) * DENSITY_BINS_PER_OCTAVE)
        // Weight by source area so a tiny patch stretched across the stage has little influence.
        const weight = Math.abs(determinant) * slot.color.a * attachment.color.a
        bins.set(bin, (bins.get(bin) ?? 0) + weight)
        totalWeight += weight
      }
    }
  }

  return {
    sample,
    read() {
      // The lower fifth of the distribution can include small or briefly stretched details.
      let remaining = totalWeight * 0.2
      for (const [bin, weight] of [...bins].sort(([a], [b]) => a - b)) {
        remaining -= weight
        if (remaining <= 0) return 2 ** (bin / DENSITY_BINS_PER_OCTAVE)
      }
      return 1
    },
  }
}

import * as spine from '@esotericsoftware/spine-core'
import {AssetManager, type ManagedWebGLRenderingContext} from '@esotericsoftware/spine-webgl'

import type {
  SpriteAssetPair,
  SpriteComposition,
  SpriteEffectLayer,
  SpritePositionTrack,
  SpriteSequence,
} from '../sprite-assets'

interface Bounds {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

export interface ExtraRig {
  config: SpriteEffectLayer
  skeleton: spine.Skeleton
  animation: spine.Animation
}

export function readSkeleton(assets: AssetManager, base: URL, files: SpriteAssetPair, scale = 1) {
  const atlas = assets.require(new URL(files.atlas, base).href) as spine.TextureAtlas
  const binary = assets.require(new URL(files.binary, base).href) as Uint8Array
  const reader = new spine.SkeletonBinary(new spine.AtlasAttachmentLoader(atlas))
  reader.scale = scale
  return reader.readSkeletonData(binary)
}

export function queueRig(assets: AssetManager, base: URL, files: SpriteAssetPair) {
  assets.loadBinary(new URL(files.binary, base).href)
  assets.loadTextureAtlas(new URL(files.atlas, base).href)
}

/** The reviewed cross-skeleton clips are valid only on the same index-based setup layout. */
function referencedAnimation(source: spine.SkeletonData, target: spine.SkeletonData, name: string) {
  const setup = (data: spine.SkeletonData) => ({
    bones: data.bones.map(({parent, ...bone}) => ({...bone, parent: parent?.index ?? null})),
    slots: data.slots.map(({boneData, ...slot}) => ({...slot, boneData: boneData.index})),
  })
  for (const data of [source, target]) {
    if (
      data.ikConstraints.length ||
      data.transformConstraints.length ||
      data.pathConstraints.length
    ) {
      throw new Error('Referenced animation has unsupported constraints')
    }
  }
  if (JSON.stringify(setup(source)) !== JSON.stringify(setup(target))) {
    throw new Error('Referenced animation setup differs from its target')
  }

  const animation = source.findAnimation(name)
  if (!animation) throw new Error('Referenced extra animation is unavailable')
  const supportedTimelines = [
    spine.AttachmentTimeline,
    spine.AlphaTimeline,
    spine.RGBATimeline,
    spine.RGBTimeline,
    spine.RotateTimeline,
    spine.TranslateTimeline,
    spine.TranslateXTimeline,
    spine.TranslateYTimeline,
    spine.ScaleTimeline,
    spine.ScaleXTimeline,
    spine.ScaleYTimeline,
    spine.ShearTimeline,
    spine.ShearXTimeline,
    spine.ShearYTimeline,
  ]
  const supportedFields = new Set([
    'propertyIds',
    'frames',
    'curves',
    'boneIndex',
    'slotIndex',
    'attachmentNames',
  ])
  for (const timeline of animation.timelines) {
    if (
      !supportedTimelines.some((type) => type === timeline.constructor) ||
      Object.keys(timeline).some((key) => !supportedFields.has(key))
    ) {
      throw new Error('Referenced animation contains an unsupported timeline')
    }
    if (
      'boneIndex' in timeline &&
      typeof timeline.boneIndex === 'number' &&
      !target.bones[timeline.boneIndex]
    ) {
      throw new Error('Referenced animation targets an absent bone')
    }
    if ('slotIndex' in timeline && typeof timeline.slotIndex === 'number') {
      const index = timeline.slotIndex
      if (
        !target.slots[index] ||
        (timeline instanceof spine.AttachmentTimeline &&
          timeline.attachmentNames.some(
            (entry) => entry !== null && !target.defaultSkin?.getAttachment(index, entry),
          ))
      ) {
        throw new Error('Referenced animation targets an absent slot or attachment')
      }
    }
  }
  return animation
}

export async function loadExtraRigs(
  context: ManagedWebGLRenderingContext,
  base: URL,
  composition: SpriteComposition,
) {
  const assets = new AssetManager(context)
  try {
    const binaries = new Set<string>()
    const atlases = new Set<string>()
    for (const layer of composition.layers) {
      for (const source of [layer, layer.animationSource]) {
        if (!source) continue
        if (!binaries.has(source.binary)) assets.loadBinary(new URL(source.binary, base).href)
        if (!atlases.has(source.atlas)) assets.loadTextureAtlas(new URL(source.atlas, base).href)
        binaries.add(source.binary)
        atlases.add(source.atlas)
      }
    }
    await assets.loadAll()
    const rigs = composition.layers.map((config): ExtraRig => {
      const data = readSkeleton(assets, base, config, config.skeletonScale)
      const source = config.animationSource
      const animation = source
        ? referencedAnimation(
            readSkeleton(assets, base, source, source.skeletonScale),
            data,
            config.animation,
          )
        : data.findAnimation(config.animation)
      if (!animation) throw new Error('Extra animation is unavailable')
      return {config, animation, skeleton: new spine.Skeleton(data)}
    })
    return {
      rigs,
      dispose: () => {
        assets.dispose()
      },
    }
  } catch (error) {
    assets.dispose()
    throw error
  }
}

export function sequenceMainClip(sequence: SpriteSequence) {
  const clip = sequence.clips.find((entry) => entry.animation === sequence.animation)
  if (!clip) throw new Error('Sequence has no main clip')
  return clip
}

function samplePosition(track: SpritePositionTrack, time: number) {
  const {points} = track
  const end = points.findIndex((point) => point.time > time)
  if (end === 0) return points[0].position
  if (end === -1) return points[points.length - 1].position
  const left = points[end - 1]
  const right = points[end]
  const t = (time - left.time) / (right.time - left.time)
  // The source position keys use zero tangents.
  const eased = t * t * (3 - 2 * t)
  return left.position.map((value, axis) => value + (right.position[axis] - value) * eased)
}

export function getCameraOffset(recipe: SpriteSequence, time: number) {
  const track = recipe.cameraTranslation
  if (
    !track ||
    (track.activeWindows &&
      !track.activeWindows.some(
        (entry) => time >= entry.start && time < entry.start + entry.duration,
      ))
  ) {
    return {x: 0, y: 0}
  }
  const [x, y] = samplePosition(track, time)
  return {
    x: (x - track.referencePosition[0]) / track.bodyUnitScale,
    y: (y - track.referencePosition[1]) / track.bodyUnitScale,
  }
}

function applyPose(
  skeleton: spine.Skeleton,
  animation: spine.Animation,
  time: number,
  loop: boolean,
) {
  animation.apply(skeleton, -1, time, loop, [], 1, spine.MixBlend.replace, spine.MixDirection.mixIn)
  skeleton.updateWorldTransform()
}

export function poseBody(
  skeleton: spine.Skeleton,
  animation: spine.Animation,
  time: number,
  recipe?: SpriteSequence,
  travel = false,
  forBounds = false,
) {
  skeleton.setToSetupPose()
  skeleton.x = 0
  skeleton.y = 0
  if (!recipe) {
    applyPose(skeleton, animation, time, false)
    return
  }

  const clip =
    recipe.clips.find((entry) => time >= entry.start && time < entry.start + entry.duration) ??
    recipe.clips[recipe.clips.length - 1]
  const authoredClip = skeleton.data.findAnimation(clip.animation)
  if (!authoredClip) throw new Error('Sequence references an absent clip')
  const clipTime = Math.max(0, time - clip.start)
  if (travel && clip.animation === 'Move') skeleton.x = -1800 * (1 - clipTime / clip.duration)
  if (travel && clip.animation === 'Back') skeleton.x = (-1800 * clipTime) / clip.duration

  const track = recipe.positionTrack
  if (track && !(forBounds && recipe.cameraTranslation)) {
    const [x, y] = samplePosition(track, time)
    skeleton.x += x / track.bodyUnitScale
    skeleton.y = y / track.bodyUnitScale
  }
  applyPose(skeleton, authoredClip, clipTime * clip.speed + clip.clipIn, clip.loop)
}

type RootChannel = NonNullable<SpriteEffectLayer['rootMotion']>['channels'][number]

function sampleRootCurve({keys}: RootChannel, time: number) {
  const end = keys.findIndex((key) => key.time > time)
  if (end === 0) return keys[0].value
  if (end === -1) return keys[keys.length - 1].value
  const left = keys[end - 1]
  const right = keys[end]
  const dt = right.time - left.time
  const t = (time - left.time) / dt
  return left.value.map((value, axis) => {
    const outgoing = Number(left.outSlope[axis])
    const incoming = Number(right.inSlope[axis])
    if (!Number.isFinite(outgoing) || !Number.isFinite(incoming)) return value
    return (
      (2 * t * t * t - 3 * t * t + 1) * value +
      (t * t * t - 2 * t * t + t) * dt * outgoing +
      (-2 * t * t * t + 3 * t * t) * right.value[axis] +
      (t * t * t - t * t) * dt * incoming
    )
  })
}

function projectRotation(euler: readonly number[]): SpriteEffectLayer['affine'] {
  const [x, y, z] = euler.map((value) => (value * Math.PI) / 180)
  const [sx, sy, sz] = [Math.sin(x), Math.sin(y), Math.sin(z)]
  const [cx, cy, cz] = [Math.cos(x), Math.cos(y), Math.cos(z)]
  return [cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, cx * sz, cx * cz]
}

export function poseExtra(
  {config, skeleton, animation}: ExtraRig,
  time: number,
  battleSlot: string,
) {
  if (time < config.start || time >= config.start + config.duration) return false

  const placement = config.placement.battleSlots?.[battleSlot] ?? config.placement
  skeleton.setToSetupPose()
  skeleton.x = placement.x
  skeleton.y = placement.y
  skeleton.scaleX = placement.scaleX ?? config.scaleX
  skeleton.scaleY = placement.scaleY ?? config.scaleY

  let affine = config.affine
  const motion = config.rootMotion
  if (motion) {
    const clock = (time + motion.clockStart) * motion.clockSpeed + motion.clockClipIn
    for (const channel of motion.channels) {
      const value = sampleRootCurve(channel, clock)
      if (channel.kind === 'Translations') {
        const world = value.map(
          (axis, i) =>
            motion.parentOrigin[i] + motion.parentScale[i] * (axis + motion.offsetPosition[i]),
        )
        skeleton.x = (world[0] - placement.bodyWorld.x) / motion.bodyUnitScale
        skeleton.y = (world[1] - placement.bodyWorld.y) / motion.bodyUnitScale
      } else if (channel.kind === 'Eulers') {
        affine = projectRotation(value)
      } else {
        skeleton.scaleX = motion.parentScale[0] * value[0]
        skeleton.scaleY = motion.parentScale[1] * value[1]
      }
    }
  }

  applyPose(skeleton, animation, (time - config.start) * config.speed + config.clipIn, config.loop)
  const [m00, m01, m10, m11] = affine
  for (const bone of skeleton.bones) {
    const {a, b, c, d} = bone
    const x = bone.worldX - skeleton.x
    const y = bone.worldY - skeleton.y
    bone.a = m00 * a + m01 * c
    bone.b = m00 * b + m01 * d
    bone.c = m10 * a + m11 * c
    bone.d = m10 * b + m11 * d
    bone.worldX = skeleton.x + m00 * x + m01 * y
    bone.worldY = skeleton.y + m10 * x + m11 * y
  }
  return true
}

export function includeVisibleBounds(
  bounds: Bounds,
  skeleton: spine.Skeleton,
  vertices: number[],
  originX = 0,
  originY = 0,
) {
  for (const slot of skeleton.drawOrder) {
    const attachment = slot.attachment
    if (!slot.bone.active || slot.color.a <= 0) continue
    let count
    if (attachment instanceof spine.RegionAttachment && attachment.color.a > 0) {
      count = 8
      attachment.computeWorldVertices(slot, vertices, 0, 2)
    } else if (attachment instanceof spine.MeshAttachment && attachment.color.a > 0) {
      count = attachment.worldVerticesLength
      attachment.computeWorldVertices(slot, 0, count, vertices, 0, 2)
    } else {
      continue
    }
    for (let i = 0; i < count; i += 2) {
      const x = vertices[i] - originX
      const y = vertices[i + 1] - originY
      bounds.minX = Math.min(bounds.minX, x)
      bounds.maxX = Math.max(bounds.maxX, x)
      bounds.minY = Math.min(bounds.minY, y)
      bounds.maxY = Math.max(bounds.maxY, y)
    }
  }
}

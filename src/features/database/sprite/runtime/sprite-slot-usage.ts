import {
  AlphaTimeline,
  AttachmentTimeline,
  ClippingAttachment,
  MeshAttachment,
  MixBlend,
  MixDirection,
  RegionAttachment,
  RGBA2Timeline,
  RGBATimeline,
  Skeleton,
  type Animation,
  type SkeletonData,
  type Slot,
} from '@esotericsoftware/spine-core'

import type {SpriteSequence} from '../sprite-assets'

type VisibilityTimeline = AttachmentTimeline | AlphaTimeline | RGBATimeline | RGBA2Timeline
const noEvents: never[] = []

function isVisibilityTimeline(
  timeline: Animation['timelines'][number],
): timeline is VisibilityTimeline {
  return (
    timeline instanceof AttachmentTimeline ||
    timeline instanceof AlphaTimeline ||
    timeline instanceof RGBATimeline ||
    timeline instanceof RGBA2Timeline
  )
}

function hasVisibleAttachment(slot: Slot) {
  const attachment = slot.attachment
  return (
    slot.bone.active &&
    (attachment instanceof ClippingAttachment ||
      ((attachment instanceof RegionAttachment || attachment instanceof MeshAttachment) &&
        slot.color.a > 0 &&
        attachment.color.a > 0))
  )
}

function slotAppears(
  skeleton: Skeleton,
  slot: Slot,
  timelines: readonly VisibilityTimeline[],
  start: number,
  end: number,
) {
  function isVisibleAt(time: number) {
    slot.setToSetupPose()
    for (const timeline of timelines) {
      timeline.apply(skeleton, -1, time, noEvents, 1, MixBlend.replace, MixDirection.mixIn)
    }
    return hasVisibleAttachment(slot)
  }

  if (timelines.length === 0) return isVisibleAt(start)
  const keyTimes = new Set([start, end])
  for (const timeline of timelines) {
    const {frames} = timeline
    for (let i = 0; i < frames.length; i += timeline.getFrameEntries()) {
      const time = frames[i]
      if (time > start && time < end) keyTimes.add(time)
    }
  }

  // Attachment changes are discrete. Sample between keys too, where alpha can ease in or out.
  let previous = start
  for (const time of [...keyTimes].sort((a, b) => a - b)) {
    if (isVisibleAt(time)) return true
    const interval = time - previous
    if (
      interval > 0 &&
      [0.25, 0.5, 0.75].some((fraction) => isVisibleAt(previous + interval * fraction))
    ) {
      return true
    }
    previous = time
  }
  return false
}

function collectClipSlots(
  skeleton: Skeleton,
  animation: Animation,
  ranges: readonly (readonly [number, number])[],
  used: Set<string>,
) {
  const bySlot = new Map<number, VisibilityTimeline[]>()
  for (const timeline of animation.timelines) {
    if (!isVisibilityTimeline(timeline)) continue
    const group = bySlot.get(timeline.slotIndex)
    if (group) group.push(timeline)
    else bySlot.set(timeline.slotIndex, [timeline])
  }
  for (const slot of skeleton.slots) {
    if (used.has(slot.data.name)) continue
    const timelines = bySlot.get(slot.data.index) ?? []
    if (ranges.some(([start, end]) => slotAppears(skeleton, slot, timelines, start, end))) {
      used.add(slot.data.name)
    }
  }
}

function clipRanges(start: number, end: number, duration: number, loop: boolean) {
  if (!loop || duration <= 0) return [[start, end]] as const
  const length = end - start
  if (length >= duration) return [[0, duration]] as const
  const first = start % duration
  const last = first + length
  return last < duration
    ? ([[first, last]] as const)
    : ([
        [first, duration],
        [0, last - duration],
      ] as const)
}

export function collectVisibleSpriteSlots(
  data: SkeletonData,
  name: string,
  sequence?: SpriteSequence,
): ReadonlySet<string> | undefined {
  const animation = data.findAnimation(name)
  if (!animation) return
  const skeleton = new Skeleton(data)
  const used = new Set<string>()
  if (!sequence) {
    collectClipSlots(skeleton, animation, [[0, animation.duration]], used)
    return used
  }
  for (const clip of sequence.clips) {
    const segmentStart = Math.max(0, -clip.start)
    const segmentEnd = Math.min(clip.duration, sequence.duration - clip.start)
    if (segmentEnd <= segmentStart) continue
    const source = data.findAnimation(clip.animation)
    if (!source) return
    const start = clip.clipIn + segmentStart * clip.speed
    const end = clip.clipIn + segmentEnd * clip.speed
    collectClipSlots(skeleton, source, clipRanges(start, end, source.duration, clip.loop), used)
  }
  return used
}

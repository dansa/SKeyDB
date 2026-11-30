export interface SpriteClip {
  name: string
  label: string
  duration: number
  hasEffects: boolean
  sequence?: {duration: number; travelSupported: boolean; hasPositionTrack?: boolean}
  battleSlots?: readonly {id: string; label: string}[]
}

export interface SpriteRig {
  clips: readonly SpriteClip[]
  slots: readonly string[]
  initialAnimation: string
}

export interface SpriteClipOptions {
  effects: boolean
  sequence: boolean
  travel: boolean
}

export const DEFAULT_SPRITE_CLIP_OPTIONS: SpriteClipOptions = {
  effects: false,
  sequence: false,
  travel: false,
}

export interface SpriteView {
  zoom: number
  x: number
  y: number
}

export type SpriteFraming = 'character' | 'scene'

export interface SpriteScene {
  clip: SpriteClip
  framing: SpriteFraming
  options: SpriteClipOptions
  battleSlot: string | undefined
  hiddenSlots: ReadonlySet<string>
  view: SpriteView
}

export interface SpritePlayback {
  time: number
  duration: number
  isPlaying: boolean
  speed: number
}

export interface SpriteExportOptions {
  longEdge: number
  background: string | null
}

export interface SpriteExportSize {
  width: number
  height: number
}

export interface SpriteExportState {
  recommendedSize: SpriteExportSize
  sceneKey: string
  pausedTime: number | null
  speed: number
}

export function getSpriteExportSceneKey({
  clip,
  framing,
  options,
  battleSlot,
  hiddenSlots,
}: SpriteScene) {
  return JSON.stringify([
    clip.name,
    framing,
    options.effects,
    options.sequence,
    options.travel,
    battleSlot,
    [...hiddenSlots].sort(),
  ])
}

export const MAX_SPRITE_EXPORT_LONG_EDGE = 2048

export function getSpriteExportDimensions({width, height}: SpriteExportSize, longEdge = 0) {
  const sourceLongEdge = Math.max(width, height)
  const targetLongEdge = Math.min(
    longEdge > 0 ? longEdge : sourceLongEdge,
    MAX_SPRITE_EXPORT_LONG_EDGE,
  )
  const scale = targetLongEdge / sourceLongEdge
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

export type SpriteExportFormat = 'png' | 'apng' | 'webp' | 'webm'
export type SpriteFrameRate = 12 | 24 | 30
export const MAX_SPRITE_LOOP_SECONDS = 30

export interface SpriteLoopExportOptions extends SpriteExportOptions {
  format: Exclude<SpriteExportFormat, 'png'>
  frameRate: SpriteFrameRate
  speed: number
  onProgress: (progress: number) => void
}

export interface SpriteRenderer {
  ready: Promise<SpriteRig>
  configure: (scene: SpriteScene) => void
  togglePlaying: () => void
  seek: (time: number) => void
  setSpeed: (speed: number) => void
  getVisibleSlots: (clip: string, fullSequence: boolean) => ReadonlySet<string> | undefined
  readExportState: () => SpriteExportState | undefined
  subscribeExportState: (listener: () => void) => () => void
  snapshot: (options: SpriteExportOptions) => Promise<Blob>
  record: (options: SpriteLoopExportOptions, signal: AbortSignal) => Promise<Blob>
  canRecordWebm: boolean
  dispose: () => void
}

export type SpriteEffectsStatus = 'idle' | 'loading' | 'ready' | 'error'

export function supportsSpriteSceneFit(clip: SpriteClip | undefined, options: SpriteClipOptions) {
  const sequence = options.sequence ? clip?.sequence : undefined
  return (
    (clip?.hasEffects === true && options.effects) ||
    sequence?.hasPositionTrack === true ||
    (sequence?.travelSupported === true && options.travel)
  )
}

export function getSpriteClipDuration(clip: SpriteClip, options: SpriteClipOptions): number {
  return options.sequence && clip.sequence ? clip.sequence.duration : clip.duration
}

export function formatSpriteSeconds(seconds: number): string {
  return seconds.toFixed(2)
}

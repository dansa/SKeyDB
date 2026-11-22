export interface SpriteClip {
  name: string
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

export interface SpriteRenderer {
  ready: Promise<SpriteRig>
  configure: (scene: SpriteScene) => void
  togglePlaying: () => void
  seek: (time: number) => void
  setSpeed: (speed: number) => void
  snapshot: (options: SpriteExportOptions) => Promise<Blob>
  record: (options: SpriteExportOptions, signal: AbortSignal) => Promise<Blob>
  canRecord: boolean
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

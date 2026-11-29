import {z} from 'zod'

import {
  getBrowserLocalStorage,
  safeStorageRead,
  safeStorageRemove,
  safeStorageWrite,
} from '@/domain/storage'

import {DEFAULT_SPRITE_CLIP_OPTIONS, type SpriteClipOptions} from './sprite-rig'

const storageKey = 'sprite-viewer-scene-options'
const backgroundStorageKey = 'sprite-viewer-background'
const sceneOptions = z.object({
  effects: z.boolean().catch(false),
  sequence: z.boolean().catch(false),
  travel: z.boolean().catch(false),
})

export function readSpriteSceneOptions(): SpriteClipOptions {
  const stored = safeStorageRead(getBrowserLocalStorage(), storageKey)
  if (!stored) return DEFAULT_SPRITE_CLIP_OPTIONS
  try {
    const parsed = sceneOptions.safeParse(JSON.parse(stored))
    return parsed.success ? parsed.data : DEFAULT_SPRITE_CLIP_OPTIONS
  } catch {
    return DEFAULT_SPRITE_CLIP_OPTIONS
  }
}

export function writeSpriteSceneOptions(options: SpriteClipOptions) {
  safeStorageWrite(getBrowserLocalStorage(), storageKey, JSON.stringify(options))
}

export function readSpriteBackground(): string | null {
  const stored = safeStorageRead(getBrowserLocalStorage(), backgroundStorageKey)
  return stored && /^#[0-9a-f]{6}$/i.test(stored) ? stored : null
}

export function writeSpriteBackground(background: string | null) {
  const storage = getBrowserLocalStorage()
  if (background === null) safeStorageRemove(storage, backgroundStorageKey)
  else safeStorageWrite(storage, backgroundStorageKey, background)
}

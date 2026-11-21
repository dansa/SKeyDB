import {z} from 'zod'

import {getBrowserLocalStorage, safeStorageRead, safeStorageWrite} from '@/domain/storage'

import {DEFAULT_SPRITE_CLIP_OPTIONS, type SpriteClipOptions} from './sprite-rig'

const storageKey = 'sprite-viewer-scene-options'
const sceneOptions = z.object({
  effects: z.boolean().catch(false),
  sequence: z.boolean().catch(false),
  camera: z.boolean().catch(false),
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

export type SpriteRailMode = 'animations' | 'tools'

export interface SpriteViewerMemory {
  skinId: string
  clipName?: string
  railMode: SpriteRailMode
}

const DEFAULT_MEMORY: SpriteViewerMemory = {skinId: '', railMode: 'animations'}
// Kept for the page session so leaving the Sprite tab and returning restores the viewer.
const memory = new Map<string, SpriteViewerMemory>()

export function readSpriteViewerMemory(key: string): SpriteViewerMemory {
  return memory.get(key) ?? DEFAULT_MEMORY
}

export function writeSpriteViewerMemory(key: string, next: Partial<SpriteViewerMemory>) {
  memory.set(key, {...readSpriteViewerMemory(key), ...next})
}

export function clearSpriteViewerMemory() {
  memory.clear()
}

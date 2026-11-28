import {z} from 'zod'

const relativePath = z
  .string()
  .regex(/^(?:[\w-]+\/)*[\w.-]+$/)
  .refine((path) => !path.endsWith('/.') && !path.endsWith('/..') && path !== '.' && path !== '..')
const assetPair = z.object({binary: relativePath, atlas: relativePath})
const vector = z.tuple([z.number(), z.number(), z.number()])
const matrix = z.tuple([z.number(), z.number(), z.number(), z.number()])
const duration = z.number().positive().max(120)
const window = z.object({start: z.number(), duration})
const positionTrack = z.object({
  bodyUnitScale: z.number().positive(),
  points: z.array(z.object({time: z.number(), position: vector})).min(1),
})
const clip = window.extend({
  animation: z.string().min(1),
  clipIn: z.number(),
  speed: z.number().positive(),
  loop: z.boolean(),
})
const sequence = z
  .object({
    animation: z.string().min(1),
    duration,
    clips: z.array(clip).min(1),
    travelSupported: z.boolean(),
    positionTrack: positionTrack.optional(),
  })
  .refine((recipe) => recipe.clips.some((entry) => entry.animation === recipe.animation))

const slope = z.union([z.number(), z.enum(['Infinity', '-Infinity'])])
const placement = z.object({
  x: z.number(),
  y: z.number(),
  scaleX: z.number().optional(),
  scaleY: z.number().optional(),
  bodyWorld: z.object({x: z.number(), y: z.number()}),
})
const rootMotion = z.object({
  channels: z.array(
    z.object({
      kind: z.enum(['Translations', 'Eulers', 'Scales']),
      keys: z
        .array(
          z.object({
            time: z.number(),
            value: vector,
            inSlope: z.tuple([slope, slope, slope]),
            outSlope: z.tuple([slope, slope, slope]),
          }),
        )
        .min(1),
    }),
  ),
  parentOrigin: vector,
  parentScale: vector,
  offsetPosition: vector,
  clockStart: z.number(),
  clockSpeed: z.number().positive(),
  clockClipIn: z.number(),
  bodyUnitScale: z.number().positive(),
})
const effectLayer = assetPair.extend(clip.shape).extend({
  x: z.number(),
  y: z.number(),
  scaleX: z.number(),
  scaleY: z.number(),
  skeletonScale: z.number().positive(),
  affine: matrix,
  placement: placement.extend({battleSlots: z.record(z.string(), placement).optional()}),
  rootMotion: rootMotion.nullable(),
  animationSource: assetPair.extend({skeletonScale: z.number().positive()}).optional(),
})
const composition = z.object({
  animation: z.string().min(1),
  bodyClipSpeed: z.number().positive(),
  bodyClipIn: z.number(),
  layers: z.array(effectLayer).min(1),
  battleSlots: z.record(z.string(), z.object({label: z.string()})).nullish(),
  defaultBattleSlot: z.string().nullish(),
})
export const spriteModelSchema = assetPair.extend({
  initialAnimation: z.string().nullable(),
  animations: z.array(z.string().min(1)).min(1).optional(),
  sequences: z.partialRecord(z.string(), sequence),
  effects: z.partialRecord(z.string(), composition),
})
const awakenerId = z.string().regex(/^[A-Z][0-9]{2}(?:EX(?:[0-9]{2})?)?$/)
const formKey = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
const spriteSkinSchema = z.object({
  label: z.string().trim().min(1),
  manifest: relativePath,
})
const spriteIndexSchema = z.object({
  schemaVersion: z.literal(1),
  models: z.record(awakenerId, relativePath),
  forms: z.record(awakenerId, z.record(formKey, relativePath)).optional(),
  skins: z
    .record(
      awakenerId,
      z.record(z.string().regex(/^[A-Z][0-9]{2}(?:EX)?S[0-9]{2}$/), spriteSkinSchema),
    )
    .optional(),
})

export type SpriteModel = z.infer<typeof spriteModelSchema>
export type SpriteSkin = z.infer<typeof spriteSkinSchema>
export type SpriteSequence = z.infer<typeof sequence>
export type SpriteComposition = z.infer<typeof composition>
export type SpriteAssetPair = z.infer<typeof assetPair>
export type SpriteEffectLayer = z.infer<typeof effectLayer>
export type SpritePositionTrack = z.infer<typeof positionTrack>

export interface SpriteModelSource {
  base: URL
  model: SpriteModel
  skins?: Record<string, SpriteSkin>
  ingameId: string
}

async function fetchJson(url: URL, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, {signal, credentials: 'omit'})
  if (!response.ok) throw new Error('Sprite manifest request failed')
  return response.json()
}

export async function loadSpriteSkin(
  {base, ingameId}: Pick<SpriteModelSource, 'base' | 'ingameId'>,
  skin: SpriteSkin,
  signal: AbortSignal,
): Promise<SpriteModelSource> {
  const model = spriteModelSchema.parse(await fetchJson(new URL(skin.manifest, base), signal))
  return {base, model, ingameId}
}

export async function loadSpriteModel(
  ingameId: string,
  signal: AbortSignal,
  selectedForm?: string,
): Promise<SpriteModelSource | null> {
  const assetBase = import.meta.env.DEV
    ? `${import.meta.env.BASE_URL}__sprite-assets/`
    : import.meta.env.VITE_SPRITE_ASSET_BASE_URL?.trim()
  if (!assetBase) return null

  const base = new URL(assetBase, document.baseURI)
  if (
    base.username ||
    base.password ||
    base.search ||
    base.hash ||
    (base.protocol !== 'https:' && !(import.meta.env.DEV && base.protocol === 'http:'))
  ) {
    throw new Error('Invalid sprite asset origin')
  }
  if (!base.pathname.endsWith('/')) base.pathname += '/'
  const index = spriteIndexSchema.parse(await fetchJson(new URL('manifest.json', base), signal))
  const models = selectedForm === undefined ? index.models : index.forms?.[ingameId]
  const key = selectedForm ?? ingameId
  if (!models || !Object.hasOwn(models, key)) return null
  const model = spriteModelSchema.parse(await fetchJson(new URL(models[key], base), signal))
  return {
    base,
    model,
    ingameId,
    skins: selectedForm === undefined ? index.skins?.[ingameId] : undefined,
  }
}

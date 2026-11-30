import {z} from 'zod'

import relicSetsIndexJson from '@/data/public-v3/indexes/relic-sets.json'
import {publicDescriptionArgsSchema} from '@/domain/public-description-args.schema'

const bonusDescription = {
  descriptionTemplate: z.string(),
  descriptionArgs: publicDescriptionArgsSchema,
}

const relicSetsIndexSchema = z.object({
  schemaVersion: z.literal(3),
  sets: z.record(
    z.string(),
    z.object({
      name: z.string(),
      sortOrder: z.number().int(),
      qualifier: z.string().optional(),
      bonuses: z.tuple([
        z.object({points: z.literal(3), ...bonusDescription}),
        z.object({points: z.literal(6), ...bonusDescription}),
      ]),
    }),
  ),
})

let relicSetsIndexCache: z.infer<typeof relicSetsIndexSchema> | undefined

export function getPublicRelicSets() {
  relicSetsIndexCache ??= relicSetsIndexSchema.parse(relicSetsIndexJson)
  return relicSetsIndexCache.sets
}

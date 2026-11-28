import {getPublicRelicSets} from '@/data-access/public-data/relicSetRepository'

const sets = getPublicRelicSets()

export function getRelicSet(id: string) {
  return Object.hasOwn(sets, id) ? sets[id] : undefined
}

export function getRelicSetLabel(id: string): string | undefined {
  const set = getRelicSet(id)
  if (!set) return undefined
  return set.qualifier ? `${set.name} (${set.qualifier})` : set.name
}

const REALM_MASTERY_SET_IDS = new Set([
  'relic-set-overflow',
  'relic-set-confluence',
  'relic-set-intertwine',
])
const REALM_SET_IDS = new Set(['relic-set-aequor', 'relic-set-caro', 'relic-set-ultra'])

const setOptions = Object.keys(sets)
  .sort((left, right) => sets[left].sortOrder - sets[right].sortOrder)
  .map((id) => ({id, label: getRelicSetLabel(id) ?? sets[id].name}))

export const RELIC_SET_GROUPS = [
  {
    label: 'General',
    options: setOptions.filter(({id}) => !REALM_MASTERY_SET_IDS.has(id) && !REALM_SET_IDS.has(id)),
  },
  {label: 'Realm Mastery', options: setOptions.filter(({id}) => REALM_MASTERY_SET_IDS.has(id))},
  {label: 'Realm', options: setOptions.filter(({id}) => REALM_SET_IDS.has(id))},
].filter(({options}) => options.length > 0)

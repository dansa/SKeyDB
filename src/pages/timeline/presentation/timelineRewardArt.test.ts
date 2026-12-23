import {describe, expect, it} from 'vitest'

import events from '@/data/timeline/events.json'
import type {EventEntry} from '@/domain/timeline'

import {getRewardArt, rewardArtNames} from './timelineRewardArt'

describe('timeline reward art', () => {
  it('highlights the Sworn in Silver outfit but not the Radix Sediment reward', () => {
    const event = (events as EventEntry[]).find(({id}) => id === 'day-of-obsequies-261224')
    const items = event?.rewards?.[0]?.items ?? []
    const [outfit] = items
    expect(outfit).toEqual({name: 'Sworn in Silver', amount: '×1'})
    expect(getRewardArt({name: 'Sworn in Silver'})).toMatchObject({
      icon: expect.stringContaining('sworn-in-silver-icon.webp'),
      highlight: true,
    })

    const material = items.find(({name}) => name === 'Radix Sediment')
    expect(material?.amount).toBe('×250')
    const art = getRewardArt({name: 'Radix Sediment'})
    expect(art?.icon).toContain('radix-sediment.webp')
    expect(art?.highlight).toBeFalsy()
  })

  it('uses the in-game Synaptic Enzyme icon without treating it as a cosmetic', () => {
    const art = getRewardArt({name: 'Synaptic Enzyme'})
    expect(art?.icon).toContain('synaptic-enzyme.webp')
    expect(art?.highlight).toBeFalsy()
  })

  it('uses the Origin of Time icon without treating it as a cosmetic', () => {
    const art = getRewardArt({name: 'Origin of Time', itemId: 34703})
    expect(art?.icon).toContain('origin-of-time.webp')
    expect(art?.highlight).toBeFalsy()
  })

  it('resolves Curriculum cosmetics with item IDs regardless of localized name', () => {
    const cosmetics = (events as EventEntry[])
      .filter(({category}) => category === 'curriculum')
      .flatMap(({rewards}) => rewards?.flatMap(({items}) => items) ?? [])
      .filter(({cosmetic, itemId}) => cosmetic !== undefined && itemId !== undefined)

    expect(cosmetics.length).toBeGreaterThanOrEqual(220)
    for (const {itemId} of cosmetics) {
      expect(getRewardArt({itemId, name: 'Renamed cosmetic'})).toMatchObject({
        highlight: true,
        icon: expect.stringContaining(`curriculum-${String(itemId)}.webp`),
      })
    }
  })

  it('resolves both Solstice tickets and every cosmetic by exact item ID', () => {
    const event = (events as EventEntry[]).find(({id}) => id === 'solstice-passage-261224')
    const items = (event?.rewards ?? []).flatMap(({items}) => items)
    const nativeItems = items.filter(({itemId}) => itemId !== undefined)
    expect(nativeItems.filter(({cosmetic}) => cosmetic === 'emote')).toHaveLength(10)
    expect(nativeItems.filter(({cosmetic}) => cosmetic === 'avatar')).toHaveLength(6)
    expect(nativeItems.filter(({cosmetic}) => !cosmetic).map(({itemId}) => itemId)).toEqual([
      123560, 123559,
    ])
    expect(new Set(nativeItems.map(({itemId}) => itemId)).size).toBe(18)
    for (const {itemId, cosmetic} of nativeItems) {
      expect(getRewardArt({itemId, cosmetic, name: 'Renamed item'})).toMatchObject({
        icon: expect.stringContaining(`item-${String(itemId)}.webp`),
        highlight: Boolean(cosmetic),
      })
    }
  })

  it('only registers names used by reward, mission, or claim items', () => {
    const names = new Set<string>()
    for (const event of events as EventEntry[]) {
      for (const group of event.rewards ?? []) {
        for (const item of group.items) names.add(item.name)
        for (const claim of group.claims ?? []) {
          for (const item of claim.items) names.add(item.name)
        }
      }
      for (const mission of event.missions ?? []) {
        for (const item of [...mission.standard, ...(mission.premium ?? [])]) names.add(item.name)
      }
    }
    expect(rewardArtNames.filter((name) => !names.has(name))).toEqual([])
  })
})

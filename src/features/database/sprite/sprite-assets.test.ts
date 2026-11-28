import {afterEach, expect, it, vi} from 'vitest'

import {loadSpriteModel, loadSpriteSkin} from './sprite-assets'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('loads only the selected form manifest and skips unmapped forms', async () => {
  const base = new URL(`${import.meta.env.BASE_URL}__sprite-assets/`, document.baseURI)
  const ingameId = 'O01EX01'
  const model = {
    atlas: 'rigs/alternate/body.atlas',
    binary: 'rigs/alternate/body.skel',
    initialAnimation: 'Idle_2',
    animations: ['Idle_2'],
    sequences: {},
    effects: {},
  }
  const index = {
    schemaVersion: 1,
    models: {[ingameId]: 'rigs/base/manifest.json'},
    forms: {[ingameId]: {theophany: 'rigs/alternate/manifest.json'}},
  }
  const signal = new AbortController().signal
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(JSON.stringify(index)))
    .mockResolvedValueOnce(new Response(JSON.stringify(model)))
    .mockResolvedValueOnce(new Response(JSON.stringify(index)))
  vi.stubGlobal('fetch', fetchMock)

  await expect(loadSpriteModel(ingameId, signal, 'theophany')).resolves.toMatchObject({
    base,
    ingameId,
    model,
  })
  await expect(loadSpriteModel(ingameId, signal, 'unmapped')).resolves.toBeNull()
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
    new URL('manifest.json', base),
    new URL('rigs/alternate/manifest.json', base),
    new URL('manifest.json', base),
  ])
})

it('preserves the character ID when loading an alternate rig', async () => {
  const base = new URL('https://assets.example.org/sprites/test/')
  const model = {
    atlas: 'skins/C02EX/C02EXS01/body.atlas',
    binary: 'skins/C02EX/C02EXS01/body.skel',
    initialAnimation: 'Idle_1',
    sequences: {},
    effects: {},
  }
  const manifest = 'skins/C02EX/C02EXS01/manifest.json'
  const signal = new AbortController().signal
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(model)))
  vi.stubGlobal('fetch', fetchMock)

  await expect(
    loadSpriteSkin({base, ingameId: 'C02EX'}, {label: 'Test outfit', manifest}, signal),
  ).resolves.toEqual({base, ingameId: 'C02EX', model})
  expect(fetchMock).toHaveBeenCalledWith(new URL(manifest, base), {signal, credentials: 'omit'})
})

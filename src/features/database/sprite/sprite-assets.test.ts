import {afterEach, expect, it, vi} from 'vitest'

import {loadSpriteSkin} from './sprite-assets'

afterEach(() => {
  vi.unstubAllGlobals()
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

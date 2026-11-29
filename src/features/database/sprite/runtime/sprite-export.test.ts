import {afterEach, expect, it, vi} from 'vitest'

import {recordWebm} from './sprite-export'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('plays the entire loop when encoder startup takes longer than the clip', async () => {
  vi.useFakeTimers({
    toFake: [
      'setTimeout',
      'clearTimeout',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'performance',
    ],
  })
  const clip = new Blob(['video'], {type: 'video/webm'})
  const recorder = {
    state: 'inactive',
    mimeType: clip.type,
    onstart: () => undefined,
    ondataavailable: (_event: {data: Blob}) => undefined,
    onstop: () => undefined,
    start: vi.fn(() => {
      recorder.state = 'recording'
    }),
    stop: vi.fn(() => {
      recorder.state = 'inactive'
      recorder.ondataavailable({data: clip})
      recorder.onstop()
    }),
  }
  vi.stubGlobal('MediaRecorder', function MockRecorder() {
    return recorder
  })
  const track = {stop: vi.fn()}
  const canvas = document.createElement('canvas')
  Object.defineProperty(canvas, 'captureStream', {value: () => ({getTracks: () => [track]})})
  const paint = vi.fn<(time: number) => void>()

  const pending = recordWebm(
    canvas,
    clip.type,
    0.67,
    12,
    paint,
    new AbortController().signal,
    vi.fn(),
  )
  await vi.advanceTimersByTimeAsync(1000)
  expect(recorder.stop).not.toHaveBeenCalled()
  expect(paint).toHaveBeenLastCalledWith(7 / 12)

  recorder.onstart()
  await vi.advanceTimersByTimeAsync(0)
  expect(recorder.start).toHaveBeenCalledTimes(2)
  recorder.onstart()
  await vi.advanceTimersByTimeAsync(800)

  await expect(pending).resolves.toMatchObject({type: clip.type, size: clip.size})
  expect(paint).toHaveBeenLastCalledWith(7 / 12)
  expect(recorder.stop).toHaveBeenCalledTimes(2)
  expect(track.stop).toHaveBeenCalledTimes(2)
})

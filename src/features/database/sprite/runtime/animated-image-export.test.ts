// @vitest-environment node
import {Buffer} from 'node:buffer'

import {describe, expect, it, vi} from 'vitest'

import {exportAnimatedImage} from './animated-image-export'

const png =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVQImWM4wSXSBAAD7QFpfI04DAAAAABJRU5ErkJggg=='
const webp =
  'UklGRlYAAABXRUJQVlA4WAoAAAAQAAAAAAAAAAAAQUxQSAIAAAAAglZQOCAuAAAAkAEAnQEqAQABAAFAJiWgAnS6AAOYAP71uH/8Buvi2mX/4E7/4E7/4E7/wAAAAA=='

function canvasWithFrame(encoded: string, type: string) {
  const blob = new Blob([new Uint8Array(Buffer.from(encoded, 'base64'))], {type})
  return {
    width: 1,
    height: 1,
    toBlob(callback: BlobCallback) {
      callback(blob)
    },
  } as HTMLCanvasElement
}

describe('animated Sprite exports', () => {
  it('keeps APNG frames ordered and bounded when encodes complete out of order', async () => {
    const paint = vi.fn()
    const progress = vi.fn()
    const canvas = canvasWithFrame(png, 'image/png')
    const encode = canvas.toBlob.bind(canvas)
    const pending: BlobCallback[] = []
    canvas.toBlob = (callback) => {
      pending.push(callback)
    }
    const result = exportAnimatedImage(
      canvas,
      'apng',
      0.22,
      12,
      paint,
      new AbortController().signal,
      progress,
    )

    expect(paint.mock.calls).toEqual([[0], [1 / 12]])
    encode(pending[1])
    expect(paint).toHaveBeenCalledTimes(2)
    encode(pending[0])
    await vi.waitFor(() => {
      expect(pending).toHaveLength(3)
    })
    encode(pending[2])

    const blob = await result
    const bytes = Buffer.from(await blob.arrayBuffer())
    const control = bytes.indexOf('acTL') + 4
    const frames = Array.from(
      bytes.toString('latin1').matchAll(/fcTL/g),
      (match) => match.index + 4,
    )

    expect(blob.type).toBe('image/apng')
    expect(bytes.readUInt32BE(control)).toBe(3)
    expect(bytes.readUInt32BE(control + 4)).toBe(0)
    expect(frames.map((offset) => bytes.readUInt32BE(offset))).toEqual([0, 1, 3])
    expect(frames.map((offset) => bytes.readUInt16BE(offset + 20))).toEqual([83, 84, 53])
    expect(paint.mock.calls).toEqual([[0], [1 / 12], [2 / 12]])
    expect(progress).toHaveBeenLastCalledWith(1)
  })

  it('writes animated WebP frames which replace the previous frame and preserve alpha', async () => {
    const blob = await exportAnimatedImage(
      canvasWithFrame(webp, 'image/webp'),
      'webp',
      0.07,
      24,
      vi.fn(),
      new AbortController().signal,
      vi.fn(),
    )
    const bytes = Buffer.from(await blob.arrayBuffer())
    const frames = Array.from(
      bytes.toString('latin1').matchAll(/ANMF/g),
      (match) => match.index + 8,
    )

    expect(blob.type).toBe('image/webp')
    expect(bytes.readUInt32LE(4)).toBe(bytes.length - 8)
    expect(bytes[20]).toBe(0x12)
    expect(frames.map((offset) => bytes.readUIntLE(offset + 12, 3))).toEqual([42, 28])
    expect(frames.map((offset) => bytes[offset + 15])).toEqual([2, 2])
  })

  it('keeps only one encode in flight for a large canvas and stops after cancellation', async () => {
    const canvas = canvasWithFrame(png, 'image/png')
    canvas.width = 2048
    canvas.height = 2048
    const encode = canvas.toBlob.bind(canvas)
    const pending: BlobCallback[] = []
    canvas.toBlob = (callback) => {
      pending.push(callback)
    }
    const controller = new AbortController()
    const paint = vi.fn()
    const result = exportAnimatedImage(canvas, 'apng', 0.22, 12, paint, controller.signal, vi.fn())

    expect(pending).toHaveLength(1)
    controller.abort()
    encode(pending[0])
    await expect(result).rejects.toMatchObject({name: 'AbortError'})
    expect(paint).toHaveBeenCalledOnce()
  })

  it('rejects a browser that silently encodes PNG for WebP', async () => {
    await expect(
      exportAnimatedImage(
        canvasWithFrame(png, 'image/png'),
        'webp',
        0.05,
        24,
        vi.fn(),
        new AbortController().signal,
        vi.fn(),
      ),
    ).rejects.toThrow('could not encode image/webp')
  })
})

import {MAX_SPRITE_LOOP_SECONDS, type SpriteFrameRate} from '../sprite-rig'
import {encodeCanvas} from './sprite-export'

type Bytes = Uint8Array<ArrayBuffer>
type ImageFormat = 'apng' | 'webp'

interface Frame {
  bytes: Bytes
  delay: number
}

const MAX_ENCODED_BYTES = 96 * 1024 * 1024
const MAX_PENDING_BITMAP_BYTES = 16 * 1024 * 1024
const pngSignature = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)
const colorChunks = new Set(['cHRM', 'gAMA', 'iCCP', 'sRGB', 'cICP'])
const crcTable = Uint32Array.from({length: 256}, (_, index) => {
  let crc = index
  for (let bit = 0; bit < 8; bit++) {
    crc = (crc & 1 ? 0xedb88320 : 0) ^ (crc >>> 1)
  }
  return crc >>> 0
})

function readTag(bytes: Bytes, offset: number) {
  return String.fromCharCode(...bytes.subarray(offset, offset + 4))
}

function writeTag(bytes: Bytes, offset: number, tag: string) {
  for (let i = 0; i < 4; i++) bytes[offset + i] = tag.charCodeAt(i)
}

function pngChunk(tag: string, ...body: Bytes[]) {
  const header = new Uint8Array(8)
  const checksum = new Uint8Array(4)
  new DataView(header.buffer).setUint32(
    0,
    body.reduce((size, part) => size + part.length, 0),
  )
  writeTag(header, 4, tag)
  let crc = 0xffffffff
  for (const part of [header.subarray(4), ...body]) {
    for (const byte of part) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  }
  new DataView(checksum.buffer).setUint32(0, (crc ^ 0xffffffff) >>> 0)
  return [header, ...body, checksum]
}

function readPng(bytes: Bytes) {
  const view = new DataView(bytes.buffer)
  if (!pngSignature.every((byte, i) => bytes[i] === byte)) throw new Error('Invalid PNG frame')
  let header: Bytes | undefined
  const colors: Bytes[] = []
  const image: Bytes[] = []
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const size = view.getUint32(offset)
    const end = offset + size + 12
    if (end > bytes.length) throw new Error('Incomplete PNG chunk')
    const tag = readTag(bytes, offset + 4)
    const body = bytes.subarray(offset + 8, end - 4)
    if (tag === 'IHDR') header = body
    if (colorChunks.has(tag)) colors.push(bytes.subarray(offset, end))
    if (tag === 'IDAT') image.push(body)
    if (tag === 'IEND') break
    offset = end
  }
  if (header?.length !== 13 || (header[9] !== 2 && header[9] !== 6) || !image.length) {
    throw new Error('Unsupported PNG frame layout')
  }
  return {header, colors, image}
}

function buildApng(frames: Frame[], width: number, height: number) {
  const control = new Uint8Array(8)
  new DataView(control.buffer).setUint32(0, frames.length)
  const first = readPng(frames[0].bytes)
  const parts = [
    pngSignature,
    ...pngChunk('IHDR', first.header),
    ...first.colors,
    ...pngChunk('acTL', control),
  ]
  let sequence = 0

  for (const [i, frame] of frames.entries()) {
    const {header, image} = i === 0 ? first : readPng(frame.bytes)
    if (!first.header.every((byte, index) => byte === header[index])) {
      throw new Error('PNG frame layouts do not match')
    }
    const frameControl = new Uint8Array(26)
    const view = new DataView(frameControl.buffer)
    view.setUint32(0, sequence++)
    view.setUint32(4, width)
    view.setUint32(8, height)
    view.setUint16(20, frame.delay)
    view.setUint16(22, 1000)
    parts.push(...pngChunk('fcTL', frameControl))
    for (const data of image) {
      if (i === 0) {
        parts.push(...pngChunk('IDAT', data))
      } else {
        const sequenceNumber = new Uint8Array(4)
        new DataView(sequenceNumber.buffer).setUint32(0, sequence++)
        parts.push(...pngChunk('fdAT', sequenceNumber, data))
      }
    }
  }
  parts.push(...pngChunk('IEND'))
  return new Blob(parts, {type: 'image/apng'})
}

function riffChunk(tag: string, size: number) {
  const bytes = new Uint8Array(8)
  writeTag(bytes, 0, tag)
  new DataView(bytes.buffer).setUint32(4, size, true)
  return bytes
}

function writeUint24(bytes: Bytes, offset: number, value: number) {
  bytes[offset] = value & 0xff
  bytes[offset + 1] = (value >>> 8) & 0xff
  bytes[offset + 2] = value >>> 16
}

function readWebp(bytes: Bytes) {
  if (readTag(bytes, 0) !== 'RIFF' || readTag(bytes, 8) !== 'WEBP') {
    throw new Error('Invalid WebP frame')
  }
  const view = new DataView(bytes.buffer)
  const parts: Bytes[] = []
  let alpha = false
  let hasImage = false
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const tag = readTag(bytes, offset)
    const size = view.getUint32(offset + 4, true)
    const end = offset + 8 + size + (size % 2)
    if (end > bytes.length) throw new Error('Incomplete WebP chunk')
    if (tag === 'VP8 ' || tag === 'VP8L') hasImage = true
    if (tag === 'ALPH' || (tag === 'VP8L' && bytes[offset + 12] & 0x10)) alpha = true
    if (tag === 'ALPH' || tag === 'VP8 ' || tag === 'VP8L') parts.push(bytes.subarray(offset, end))
    offset = end
  }
  if (!hasImage) throw new Error('WebP frame has no image data')
  return {parts, alpha}
}

function buildWebp(frames: Frame[], width: number, height: number) {
  const header = new Uint8Array(10)
  header[0] = 0x02 // Animation flag.
  writeUint24(header, 4, width - 1)
  writeUint24(header, 7, height - 1)
  const parts = [riffChunk('VP8X', 10), header, riffChunk('ANIM', 6), new Uint8Array(6)]
  for (const frame of frames) {
    const image = readWebp(frame.bytes)
    if (image.alpha) header[0] |= 0x10
    const frameHeader = new Uint8Array(16)
    writeUint24(frameHeader, 6, width - 1)
    writeUint24(frameHeader, 9, height - 1)
    writeUint24(frameHeader, 12, frame.delay)
    frameHeader[15] = 0x02 // Replace all pixels, including alpha.
    const frameSize = image.parts.reduce((total, part) => total + part.length, frameHeader.length)
    parts.push(riffChunk('ANMF', frameSize), frameHeader, ...image.parts)
  }
  const type = Uint8Array.of(87, 69, 66, 80)
  const size = parts.reduce((total, part) => total + part.length, type.length)
  return new Blob([riffChunk('RIFF', size), type, ...parts], {type: 'image/webp'})
}

export async function exportAnimatedImage(
  canvas: HTMLCanvasElement,
  format: ImageFormat,
  duration: number,
  frameRate: SpriteFrameRate,
  paint: (time: number) => void,
  signal: AbortSignal,
  onProgress: (progress: number) => void,
) {
  if (!(duration > 0 && duration <= MAX_SPRITE_LOOP_SECONDS)) {
    throw new Error('Animated exports support clips up to 30 seconds')
  }
  const frames: Frame[] = []
  // Using the nearest frame count avoids a final sub-frame delay that decoders can clamp.
  const count = Math.max(1, Math.round(duration * frameRate))
  const type = format === 'apng' ? 'image/png' : 'image/webp'
  const {width, height} = canvas
  const batchSize = width * height * 4 * 2 <= MAX_PENDING_BITMAP_BYTES ? 2 : 1
  let totalBytes = 0

  async function captureFrame(i: number): Promise<Frame> {
    signal.throwIfAborted()
    const start = i / frameRate
    paint(start)
    const blob = await encodeCanvas(canvas, type)
    signal.throwIfAborted()
    totalBytes += blob.size
    if (totalBytes > MAX_ENCODED_BYTES)
      throw new Error('Export is too large. Choose a smaller size or lower frame rate.')
    const end = i === count - 1 ? duration : (i + 1) / frameRate
    const delay = Math.max(1, Math.round(end * 1000) - Math.round(start * 1000))
    return {bytes: new Uint8Array(await blob.arrayBuffer()), delay}
  }

  async function* captureBatches() {
    for (let first = 0; first < count; first += batchSize) {
      // toBlob snapshots the canvas before encoding, so the next pose can reuse it.
      yield Promise.all(
        Array.from({length: Math.min(batchSize, count - first)}, (_, offset) =>
          captureFrame(first + offset),
        ),
      )
    }
  }

  for await (const batch of captureBatches()) {
    signal.throwIfAborted()
    frames.push(...batch)
    onProgress(frames.length / count)
  }
  signal.throwIfAborted()
  return format === 'apng' ? buildApng(frames, width, height) : buildWebp(frames, width, height)
}

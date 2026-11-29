import {MAX_SPRITE_LOOP_SECONDS, type SpriteExportSize, type SpriteFrameRate} from '../sprite-rig'

const WEBM_START_TIMEOUT_MS = 8_000

export function getWebmMime() {
  if (typeof MediaRecorder === 'undefined' || !('captureStream' in HTMLCanvasElement.prototype)) {
    return undefined
  }
  return ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm'].find((type) =>
    MediaRecorder.isTypeSupported(type),
  )
}

export function createOutput(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
  {width, height}: SpriteExportSize,
  background: string | null,
) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', {alpha: background === null})
  if (!context) throw new Error('The browser could not create an export canvas')
  const image = context.createImageData(width, height)
  const pixels = new Uint8Array(image.data.length)
  const sprite = background ? document.createElement('canvas').getContext('2d') : context
  if (!sprite) throw new Error('The browser could not create a sprite canvas')
  if (background) {
    sprite.canvas.width = width
    sprite.canvas.height = height
  }

  const framebuffer = gl.createFramebuffer() as WebGLFramebuffer | null
  const texture = gl.createTexture() as WebGLTexture | null
  function dispose() {
    gl.deleteFramebuffer(framebuffer)
    gl.deleteTexture(texture)
  }
  if (!framebuffer || !texture) {
    dispose()
    throw new Error('The browser could not allocate a sprite export target')
  }
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  gl.bindTexture(gl.TEXTURE_2D, null)
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
  const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  if (!complete) {
    dispose()
    throw new Error('The browser could not create a sprite export target')
  }

  return {
    canvas,
    dispose,
    paint(draw: () => void) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
      try {
        gl.viewport(0, 0, width, height)
        draw()
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      } finally {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      }
      // WebGL reads from the bottom and stores blended RGB premultiplied by alpha.
      const stride = width * 4
      for (let y = 0; y < height; y++) {
        const row = y * stride
        const sourceRow = (height - 1 - y) * stride
        for (let x = 0; x < stride; x += 4) {
          const from = sourceRow + x
          const to = row + x
          const alpha = pixels[from + 3]
          const scale = alpha ? 255 / alpha : 0
          image.data[to] = pixels[from] * scale
          image.data[to + 1] = pixels[from + 1] * scale
          image.data[to + 2] = pixels[from + 2] * scale
          image.data[to + 3] = alpha
        }
      }
      sprite.putImageData(image, 0, 0)
      if (background) {
        // Custom and theme backgrounds can be translucent. Start every frame with the same matte.
        context.clearRect(0, 0, width, height)
        context.fillStyle = background
        context.fillRect(0, 0, width, height)
        context.drawImage(sprite.canvas, 0, 0)
      }
    },
  }
}

export function encodeCanvas(
  canvas: HTMLCanvasElement,
  type: 'image/png' | 'image/webp',
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob?.type === type) resolve(blob)
        else reject(new Error(`The browser could not encode ${type}`))
      },
      type,
      0.9,
    )
  })
}

let webpSupport: Promise<boolean> | undefined

export function checkWebpEncoding() {
  if (!webpSupport) {
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    webpSupport = encodeCanvas(canvas, 'image/webp').then(
      () => true,
      () => false,
    )
  }
  return webpSupport
}

/** Record a deterministic pose from the same scene at 1×, independent of playback controls. */
export async function recordWebm(
  canvas: HTMLCanvasElement,
  mime: string,
  duration: number,
  frameRate: SpriteFrameRate,
  paint: (time: number) => void,
  signal: AbortSignal,
  onProgress: (progress: number) => void,
): Promise<Blob> {
  if (!(duration > 0 && duration <= MAX_SPRITE_LOOP_SECONDS))
    throw new Error('Video exports support clips up to 30 seconds')

  const first = await capture()
  if (first) return first
  onProgress(0)
  const retry = await capture()
  if (!retry) throw new Error('Video recorder started after the clip')
  return retry

  function capture(): Promise<Blob | undefined> {
    return new Promise((resolve, reject) => {
      signal.throwIfAborted()
      paint(0)
      const stream = canvas.captureStream(frameRate)
      let recorder: MediaRecorder
      try {
        recorder = new MediaRecorder(stream, {mimeType: mime, videoBitsPerSecond: 5_000_000})
      } catch (error) {
        for (const track of stream.getTracks()) track.stop()
        throw error
      }

      const chunks: Blob[] = []
      let frame = 0
      let finished = false
      let completed = false
      let recorderStarted = false
      let startedAfterClip = false
      let startedAt: number | undefined
      let lastFrame = -1
      const startupTimer = window.setTimeout(() => {
        finish(new Error('Video recorder did not start'))
      }, WEBM_START_TIMEOUT_MS)
      function finish(error?: Error) {
        if (finished) return
        finished = true
        window.clearTimeout(startupTimer)
        cancelAnimationFrame(frame)
        signal.removeEventListener('abort', cancel)
        document.removeEventListener('visibilitychange', onVisibilityChange)
        if (recorder.state !== 'inactive') recorder.stop()
        for (const track of stream.getTracks()) track.stop()
        const blob = new Blob(chunks, {type: recorder.mimeType || mime})
        if (error) reject(error)
        else if (startedAfterClip) resolve(undefined)
        else if (!completed || !recorderStarted || blob.size === 0)
          reject(new Error('The recording did not complete'))
        else resolve(blob)
      }
      function cancel() {
        finish(new DOMException('Export cancelled', 'AbortError'))
      }
      function onVisibilityChange() {
        if (document.hidden) cancel()
      }

      recorder.onstart = () => {
        if (finished) return
        window.clearTimeout(startupTimer)
        recorderStarted = true
        if (completed) {
          // Finish warming the encoder, then capture a fresh loop without a frozen lead-in.
          startedAfterClip = true
          recorder.stop()
        }
      }
      recorder.ondataavailable = ({data}) => {
        if (!finished && data.size) chunks.push(data)
      }
      recorder.onstop = () => {
        finish()
      }
      recorder.onerror = () => {
        finish(new Error('Video recording failed'))
      }
      signal.addEventListener('abort', cancel)
      document.addEventListener('visibilitychange', onVisibilityChange)
      try {
        recorder.start()
      } catch (error) {
        finish(error instanceof Error ? error : new Error('Couldn’t start the recorder'))
        return
      }
      function tick(now: number) {
        startedAt ??= now
        const time = (now - startedAt) / 1000
        try {
          if (time >= duration) {
            completed = true
            // A cold encoder can still be processing the frames of a short clip.
            if (recorderStarted) recorder.stop()
            return
          }
          const sample = Math.floor(time * frameRate)
          if (sample !== lastFrame) {
            lastFrame = sample
            paint(sample / frameRate)
            onProgress(time / duration)
          }
          frame = requestAnimationFrame(tick)
        } catch (error) {
          finish(error instanceof Error ? error : new Error('Couldn’t record a frame'))
        }
      }
      frame = requestAnimationFrame(tick)
    })
  }
}

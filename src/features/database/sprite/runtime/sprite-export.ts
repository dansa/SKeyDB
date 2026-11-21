import type {SpriteExportOptions} from '../sprite-rig'

export function getWebmMime() {
  if (typeof MediaRecorder === 'undefined' || !('captureStream' in HTMLCanvasElement.prototype)) {
    return undefined
  }
  return ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((type) =>
    MediaRecorder.isTypeSupported(type),
  )
}

export function createOutput(
  source: HTMLCanvasElement,
  {longEdge, background}: SpriteExportOptions,
) {
  const canvas = document.createElement('canvas')
  const scale = longEdge ? longEdge / Math.max(source.width, source.height) : 1
  canvas.width = Math.max(1, Math.round(source.width * scale))
  canvas.height = Math.max(1, Math.round(source.height * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('The browser could not create an export canvas')
  return {
    canvas,
    copy() {
      context.clearRect(0, 0, canvas.width, canvas.height)
      if (background) {
        context.fillStyle = background
        context.fillRect(0, 0, canvas.width, canvas.height)
      }
      context.drawImage(source, 0, 0, canvas.width, canvas.height)
    },
  }
}

export function snapshotPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('PNG export failed'))
    }, 'image/png')
  })
}

/** Record a deterministic pose from the same scene at 1×, independent of playback controls. */
export function recordWebm(
  canvas: HTMLCanvasElement,
  mime: string,
  duration: number,
  paint: (time: number) => void,
  signal: AbortSignal,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    if (!(duration > 0 && duration <= 30))
      throw new Error('Video exports support clips up to 30 seconds')
    paint(0)
    const stream = canvas.captureStream(30)
    let recorder: MediaRecorder
    try {
      recorder = new MediaRecorder(stream, {mimeType: mime, videoBitsPerSecond: 5_000_000})
    } catch (error) {
      for (const track of stream.getTracks()) track.stop()
      throw error
    }

    const chunks: Blob[] = []
    let frame = 0
    let cancelled = false
    let finished = false
    function finish(error?: Error) {
      if (finished) return
      finished = true
      cancelAnimationFrame(frame)
      signal.removeEventListener('abort', cancel)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      if (recorder.state !== 'inactive') recorder.stop()
      for (const track of stream.getTracks()) track.stop()
      const blob = new Blob(chunks, {type: recorder.mimeType || mime})
      if (error) reject(error)
      else if (blob.size === 0) reject(new Error('The recording was empty'))
      else resolve(blob)
    }
    function cancel() {
      cancelled = true
      finish(new DOMException('Export cancelled', 'AbortError'))
    }
    function onVisibilityChange() {
      if (document.hidden) cancel()
    }

    recorder.ondataavailable = ({data}) => {
      if (!cancelled && data.size) chunks.push(data)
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
    const start = performance.now()
    let lastFrame = -1
    function tick(now: number) {
      const time = (now - start) / 1000
      if (time >= duration) {
        recorder.stop()
        return
      }
      try {
        const sample = Math.floor(time * 30)
        if (sample !== lastFrame) {
          lastFrame = sample
          paint(sample / 30)
        }
        frame = requestAnimationFrame(tick)
      } catch (error) {
        finish(error instanceof Error ? error : new Error('Couldn’t record a frame'))
      }
    }
    frame = requestAnimationFrame(tick)
  })
}

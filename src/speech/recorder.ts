// Record your own voice with MediaRecorder so it can be played back next to the original.

export function recorderSupported(): boolean {
  return !!navigator.mediaDevices?.getUserMedia && 'MediaRecorder' in window
}

const CANDIDATE_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']

export function pickMimeType(): string | undefined {
  return CANDIDATE_TYPES.find((t) => MediaRecorder.isTypeSupported(t))
}

export type Recording = { blob: Blob; url: string; ms: number; mimeType: string }

export async function startRecording(): Promise<{ stop: () => Promise<Recording> }> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const mimeType = pickMimeType()
  const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data)
  }
  const t0 = performance.now()
  rec.start()

  return {
    stop: () =>
      new Promise<Recording>((resolve) => {
        rec.onstop = () => {
          stream.getTracks().forEach((t) => t.stop())
          const type = rec.mimeType || mimeType || 'audio/webm'
          const blob = new Blob(chunks, { type })
          resolve({ blob, url: URL.createObjectURL(blob), ms: performance.now() - t0, mimeType: type })
        }
        rec.stop()
      }),
  }
}

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024 * 1024

export const TRANSCRIPTION_MODEL =
  process.env.GROQ_TRANSCRIPTION_MODEL?.trim() || 'whisper-large-v3'

export const TRANSCRIPTION_LANGUAGE =
  process.env.TRANSCRIPTION_LANGUAGE?.trim() || 'en'

export const TRANSCRIPTION_PROMPT =
  process.env.TRANSCRIPTION_PROMPT?.trim() ||
  'Transcribe natural spoken English accurately. Preserve names, numbers, punctuation, and sentence boundaries.'

export const TTS_VOICE =
  process.env.BETTERVOICE_TTS_VOICE?.trim() || 'en-US-AriaNeural'

export const TTS_RATE =
  process.env.BETTERVOICE_TTS_RATE?.trim() || '-2%'

export const TTS_PITCH =
  process.env.BETTERVOICE_TTS_PITCH?.trim() || 'default'

export const TTS_VOLUME =
  process.env.BETTERVOICE_TTS_VOLUME?.trim() || 'default'

export function assertRuntimeConfig(): void {
  if (!process.env.GROQ_API_KEY) {
    throw new Error('Missing GROQ_API_KEY. Add it to .env.local before processing videos.')
  }
}

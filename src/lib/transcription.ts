import Groq from 'groq-sdk'
import { createReadStream } from 'fs'
import type { AudioChunk, TranscriptSegment } from './types'
import { TRANSCRIPTION_LANGUAGE, TRANSCRIPTION_MODEL, TRANSCRIPTION_PROMPT } from './config'

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY })

type GroqTranscriptSegment = {
  id?: number
  start: number
  end: number
  text: string
}

type GroqTranscriptWord = {
  start: number
  end: number
  word: string
}

async function withRetry<T>(fn: () => Promise<T>, retries = 3): Promise<T> {
  for (let i = 0; i < retries; i++) {
    try {
      return await fn()
    } catch (err: unknown) {
      const e = err as { status?: number }
      if (e?.status === 429 && i < retries - 1) {
        await new Promise((r) => setTimeout(r, (i + 1) * 2000))
        continue
      }
      throw err
    }
  }
  throw new Error('Max retries exceeded')
}

async function transcribeChunk(chunk: AudioChunk): Promise<TranscriptSegment[]> {
  const response = await withRetry(() =>
    groq.audio.transcriptions.create({
      file: createReadStream(chunk.path),
      model: TRANSCRIPTION_MODEL,
      response_format: 'verbose_json',
      timestamp_granularities: ['segment', 'word'],
      language: TRANSCRIPTION_LANGUAGE,
      prompt: TRANSCRIPTION_PROMPT,
      temperature: 0,
    })
  )

  const verboseResponse = response as unknown as {
    segments?: GroqTranscriptSegment[]
    words?: GroqTranscriptWord[]
  }
  const segments = verboseResponse.segments ?? []
  const words = verboseResponse.words ?? []

  return segments
    .map((seg, index) => {
      const segmentWords = words.filter(
        (word) => word.start >= seg.start - 0.05 && word.end <= seg.end + 0.05
      )
      const firstWord = segmentWords[0]
      const lastWord = segmentWords[segmentWords.length - 1]
      const start = firstWord?.start ?? seg.start
      const end = lastWord?.end ?? seg.end

      return {
        id: seg.id ?? index,
        start: Number((start + chunk.startTime).toFixed(3)),
        end: Number((end + chunk.startTime).toFixed(3)),
        text: seg.text.trim(),
      }
    })
    .filter((s) => s.text.length > 0 && s.end > s.start)
}

export async function transcribeAllChunks(
  chunks: AudioChunk[],
  onChunkComplete: (done: number, total: number) => void
): Promise<TranscriptSegment[]> {
  const { default: pLimit } = await import('p-limit')
  const limit = pLimit(3)
  const results: TranscriptSegment[][] = new Array(chunks.length)

  await Promise.all(
    chunks.map((chunk, i) =>
      limit(async () => {
        results[i] = await transcribeChunk(chunk)
        onChunkComplete(results.filter(Boolean).length, chunks.length)
      })
    )
  )

  return results.flat().sort((a, b) => a.start - b.start)
}

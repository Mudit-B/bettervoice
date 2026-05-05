import { existsSync } from 'fs'
import { mkdir, rename, rm } from 'fs/promises'
import path from 'path'
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts'
import type { ProsodyOptions } from 'msedge-tts'
import type { TranscriptSegment, TtsSegmentResult } from './types'
import { getAudioDuration } from './ffmpeg'
import { TTS_PITCH, TTS_RATE, TTS_VOICE, TTS_VOLUME } from './config'

const TTS_CONCURRENCY = 6
const MAX_GROUPED_TEXT_CHARS = 450
const MAX_GROUP_GAP_SECONDS = 0.45

function normalizeTtsText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/([([{])\s+/g, '$1')
    .trim()
}

function ensureSentenceEnding(text: string): string {
  if (!text) return ''
  return /[.!?…"')\]]$/.test(text) ? text : `${text}.`
}

function joinSegmentText(currentText: string, nextText: string): string {
  if (!currentText) return nextText
  if (!nextText) return currentText
  return `${currentText} ${nextText}`
}

function groupTranscriptSegments(segments: TranscriptSegment[]): TranscriptSegment[] {
  const preparedSegments = segments
    .map((segment) => ({
      ...segment,
      text: normalizeTtsText(segment.text),
    }))
    .filter((segment) => segment.text.length > 0)
    .sort((a, b) => a.start - b.start)

  const grouped: TranscriptSegment[] = []

  for (const segment of preparedSegments) {
    const previous = grouped[grouped.length - 1]
    if (!previous) {
      grouped.push({ ...segment })
      continue
    }

    const gap = segment.start - previous.end
    const mergedText = joinSegmentText(previous.text, segment.text)
    const canMerge =
      gap >= 0 &&
      gap <= MAX_GROUP_GAP_SECONDS &&
      mergedText.length <= MAX_GROUPED_TEXT_CHARS

    if (canMerge) {
      previous.end = Math.max(previous.end, segment.end)
      previous.text = mergedText
    } else {
      grouped.push({ ...segment })
    }
  }

  return grouped.map((segment) => ({
    ...segment,
    text: ensureSentenceEnding(segment.text),
  }))
}

function escapeXmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

async function synthesizeSegment(
  segment: TranscriptSegment,
  outputPath: string,
  tempDir: string
): Promise<boolean> {
  const tts = new MsEdgeTTS()
  const options: ProsodyOptions = {
    rate: TTS_RATE,
    pitch: TTS_PITCH,
    volume: TTS_VOLUME,
  }

  try {
    await mkdir(tempDir, { recursive: true })
    await tts.setMetadata(TTS_VOICE, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3)
    const { audioFilePath } = await tts.toFile(
      tempDir,
      escapeXmlText(segment.text),
      options
    )

    await rm(outputPath, { force: true })
    await rename(audioFilePath, outputPath)
    return true
  } catch (err) {
    console.warn(`[tts] skipped segment ${segment.id}:`, err)
    return false
  } finally {
    tts.close()
    await rm(tempDir, { recursive: true, force: true })
  }
}

export async function generateAllTts(
  segments: TranscriptSegment[],
  jobDir: string,
  onProgress: (done: number, total: number) => void
): Promise<TtsSegmentResult[]> {
  const { default: pLimit } = await import('p-limit')
  const ttsDir = path.join(jobDir, 'tts')
  await mkdir(ttsDir, { recursive: true })

  const validSegments = groupTranscriptSegments(segments)
  const limit = pLimit(TTS_CONCURRENCY)
  let completed = 0

  onProgress(0, validSegments.length)

  const generated = await Promise.all(
    validSegments.map((segment, i) =>
      limit(async () => {
        const ttsPath = path.join(ttsDir, `seg_${String(i).padStart(6, '0')}.mp3`)
        const tempDir = path.join(ttsDir, `work_${String(i).padStart(6, '0')}`)
        const ok = await synthesizeSegment(segment, ttsPath, tempDir)
        completed += 1
        onProgress(completed, validSegments.length)
        return ok ? { segment, ttsPath } : null
      })
    )
  )

  const results: TtsSegmentResult[] = []
  for (const item of generated) {
    if (!item || !existsSync(item.ttsPath)) continue
    const ttsDuration = await getAudioDuration(item.ttsPath)
    if (ttsDuration > 0) {
      results.push({ ...item, ttsDuration })
    }
  }

  if (results.length === 0) {
    throw new Error('Speech generation failed for every transcript segment.')
  }

  return results
}

import ffmpeg from 'fluent-ffmpeg'
import ffmpegStatic from 'ffmpeg-static'
import ffprobeStatic from 'ffprobe-static'
import { spawn } from 'child_process'
import path from 'path'

ffmpeg.setFfmpegPath(ffmpegStatic as string)
ffmpeg.setFfprobePath(ffprobeStatic.path)

export function extractAudio(inputPath: string, outputPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    ffmpeg(inputPath)
      .noVideo()
      .audioCodec('pcm_s16le')
      .audioFrequency(16000)
      .audioChannels(1)
      .format('wav')
      .output(outputPath)
      .on('end', () => resolve())
      .on('error', reject)
      .run()
  })
}

export function getAudioDuration(filePath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(filePath, (err, data) => {
      if (err) return reject(err)
      resolve(data.format.duration ?? 0)
    })
  })
}

export interface SilencePoint {
  start: number
  end: number
}

export function detectSilences(audioPath: string): Promise<SilencePoint[]> {
  return new Promise((resolve, reject) => {
    const silences: SilencePoint[] = []
    let currentStart: number | null = null
    const nullDev = process.platform === 'win32' ? 'NUL' : '/dev/null'

    ffmpeg(audioPath)
      .audioFilter('silencedetect=noise=-30dB:duration=0.3')
      .format('null')
      .output(nullDev)
      .on('stderr', (line: string) => {
        const startMatch = /silence_start: ([\d.]+)/.exec(line)
        const endMatch = /silence_end: ([\d.]+)/.exec(line)
        if (startMatch) currentStart = parseFloat(startMatch[1])
        if (endMatch && currentStart !== null) {
          silences.push({ start: currentStart, end: parseFloat(endMatch[1]) })
          currentStart = null
        }
      })
      .on('end', () => resolve(silences))
      .on('error', reject)
      .run()
  })
}

export function extractAudioSegment(
  inputPath: string,
  outputPath: string,
  startSec: number,
  endSec: number
): Promise<void> {
  return new Promise((resolve, reject) => {
    const duration = Math.max(0, endSec - startSec)
    ffmpeg(inputPath)
      .seekInput(startSec)
      .duration(duration)
      .noVideo()
      .audioCodec('pcm_s16le')
      .audioFrequency(16000)
      .audioChannels(1)
      .format('wav')
      .output(outputPath)
      .on('end', () => resolve())
      .on('error', reject)
      .run()
  })
}

export function mergeAudioIntoVideo(
  videoPath: string,
  audioPath: string,
  outputPath: string
): Promise<void> {
  return new Promise((resolve, reject) => {
    ffmpeg()
      .input(videoPath)
      .input(audioPath)
      .videoCodec('copy')
      .audioCodec('aac')
      .outputOption('-map', '0:v:0')
      .outputOption('-map', '1:a:0')
      .outputOption('-shortest')
      .output(outputPath)
      .on('end', () => resolve())
      .on('error', reject)
      .run()
  })
}

export async function chunkAudioAtSilences(
  audioPath: string,
  totalDuration: number,
  jobDir: string
): Promise<import('./types').AudioChunk[]> {
  const TARGET_CHUNK = 600
  const SEARCH_WINDOW = 60
  const { mkdir } = await import('fs/promises')
  await mkdir(path.join(jobDir, 'chunks'), { recursive: true })

  if (totalDuration <= TARGET_CHUNK) {
    return [{ path: audioPath, startTime: 0, endTime: totalDuration }]
  }

  const silences = await detectSilences(audioPath)
  const chunks: import('./types').AudioChunk[] = []
  let cursor = 0
  let chunkIndex = 0

  while (cursor < totalDuration) {
    const targetEnd = Math.min(cursor + TARGET_CHUNK, totalDuration)
    let splitPoint = targetEnd

    if (targetEnd < totalDuration) {
      const windowStart = targetEnd - SEARCH_WINDOW
      const windowEnd = targetEnd + SEARCH_WINDOW
      const candidates = silences
        .filter((s) => s.end >= windowStart && s.end <= windowEnd)
        .sort((a, b) => Math.abs(a.end - targetEnd) - Math.abs(b.end - targetEnd))
      if (candidates.length > 0) splitPoint = candidates[0].end
    }

    const chunkPath = path.join(
      jobDir,
      'chunks',
      `chunk_${String(chunkIndex).padStart(3, '0')}.wav`
    )
    await extractAudioSegment(audioPath, chunkPath, cursor, splitPoint)
    chunks.push({ path: chunkPath, startTime: cursor, endTime: splitPoint })
    cursor = splitPoint
    chunkIndex++
  }

  return chunks
}

// Keep spawn available for other modules that need it
export { spawn as spawnProcess }
export { ffmpegStatic }

import { spawn } from 'child_process'
import path from 'path'
import ffmpegStatic from 'ffmpeg-static'
import type { TtsSegmentResult } from './types'

function buildAtempoChain(ratio: number): string[] {
  if (!Number.isFinite(ratio) || ratio <= 0) return []

  const filters: string[] = []
  let remaining = ratio

  while (remaining > 2) {
    filters.push('atempo=2')
    remaining /= 2
  }

  while (remaining < 0.5) {
    filters.push('atempo=0.5')
    remaining /= 0.5
  }

  filters.push(`atempo=${remaining.toFixed(6)}`)
  return filters
}

// Assembles the final audio track in a single FFmpeg call:
// - A silence base for the full duration (anullsrc via lavfi)
// - Each TTS segment time-fitted to its original transcript window
// - All mixed together (amix normalize=0, so silence stays 0 and voice plays at natural volume)
export async function assembleAudioTrack(
  ttsResults: TtsSegmentResult[],
  originalDuration: number,
  jobDir: string
): Promise<string> {
  if (ttsResults.length === 0) throw new Error('No TTS segments to assemble')

  const outputPath = path.join(jobDir, 'final_audio.mp3')
  const ffmpegPath = ffmpegStatic as string

  const args: string[] = []

  args.push(
    '-f',
    'lavfi',
    '-i',
    `anullsrc=sample_rate=44100:channel_layout=mono:duration=${originalDuration.toFixed(3)}`
  )

  // Inputs 1..N: each TTS segment
  for (const r of ttsResults) {
    args.push('-i', r.ttsPath)
  }

  // Filter: fit every clip to its original speaking window, then delay and mix.
  const filterParts: string[] = []
  const mixLabels = ['[0:a]']

  for (let i = 0; i < ttsResults.length; i++) {
    const { segment, ttsDuration } = ttsResults[i]
    const targetDuration = Math.max(0.1, segment.end - segment.start)
    const tempoRatio = ttsDuration / targetDuration
    const fitFilters = [
      'aresample=44100',
      'aformat=sample_fmts=fltp:channel_layouts=mono',
      ...buildAtempoChain(tempoRatio),
      'apad',
      `atrim=0:${targetDuration.toFixed(3)}`,
      'asetpts=PTS-STARTPTS',
    ]
    const delayMs = Math.max(0, Math.round(segment.start * 1000))
    const label = `[a${i}]`
    filterParts.push(`[${i + 1}:a]${fitFilters.join(',')},adelay=${delayMs}:all=1${label}`)
    mixLabels.push(label)
  }

  const totalInputs = mixLabels.length
  filterParts.push(
    `${mixLabels.join('')}amix=inputs=${totalInputs}:normalize=0:duration=longest[out]`
  )

  args.push(
    '-filter_complex', filterParts.join(';'),
    '-map', '[out]',
    '-c:a', 'libmp3lame',
    '-b:a', '128k',
    '-t', originalDuration.toFixed(3),
    '-y',
    outputPath,
  )

  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath, args)
    let stderr = ''
    proc.stderr.on('data', (d) => { stderr += d.toString() })
    proc.on('close', (code) => {
      if (code === 0) resolve(outputPath)
      else reject(new Error(`Audio assembly failed: ${stderr.slice(-500)}`))
    })
    proc.on('error', reject)
  })
}

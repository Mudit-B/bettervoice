import { spawn } from 'child_process'
import { mkdir, writeFile } from 'fs/promises'
import path from 'path'
import ffmpegStatic from 'ffmpeg-static'
import type { TtsSegmentResult } from './types'

const WINDOW_SECONDS = 5 * 60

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

function runFfmpeg(args: string[], errorPrefix: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegStatic as string, args)
    let stderr = ''

    proc.stderr.on('data', (d) => { stderr += d.toString() })
    proc.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`${errorPrefix}: ${stderr.slice(-800)}`))
    })
    proc.on('error', reject)
  })
}

function concatFileLine(filePath: string): string {
  return `file '${filePath.replace(/'/g, "'\\''")}'`
}

async function renderSilentWindow(outputPath: string, duration: number): Promise<void> {
  await runFfmpeg(
    [
      '-f',
      'lavfi',
      '-i',
      `anullsrc=sample_rate=44100:channel_layout=mono:duration=${duration.toFixed(3)}`,
      '-c:a',
      'libmp3lame',
      '-b:a',
      '128k',
      '-t',
      duration.toFixed(3),
      '-y',
      outputPath,
    ],
    'Silent window assembly failed'
  )
}

async function renderSpeechWindow(
  windowResults: TtsSegmentResult[],
  windowStart: number,
  windowDuration: number,
  outputPath: string,
  filterScriptPath: string
): Promise<void> {
  const args: string[] = [
    '-f',
    'lavfi',
    '-i',
    `anullsrc=sample_rate=44100:channel_layout=mono:duration=${windowDuration.toFixed(3)}`,
  ]

  for (const r of windowResults) {
    args.push('-i', r.ttsPath)
  }

  const filterParts: string[] = []
  const mixLabels = ['[0:a]']

  for (let i = 0; i < windowResults.length; i++) {
    const { segment, ttsDuration } = windowResults[i]
    const targetDuration = Math.max(0.1, segment.end - segment.start)
    const tempoRatio = ttsDuration / targetDuration
    const delayMs = Math.max(0, Math.round((segment.start - windowStart) * 1000))
    const label = `[a${i}]`
    const fitFilters = [
      'aresample=44100',
      'aformat=sample_fmts=fltp:channel_layouts=mono',
      ...buildAtempoChain(tempoRatio),
      'apad',
      `atrim=0:${targetDuration.toFixed(3)}`,
      'asetpts=PTS-STARTPTS',
    ]

    filterParts.push(`[${i + 1}:a]${fitFilters.join(',')},adelay=${delayMs}:all=1${label}`)
    mixLabels.push(label)
  }

  filterParts.push(
    `${mixLabels.join('')}amix=inputs=${mixLabels.length}:normalize=0:duration=longest[out]`
  )

  await writeFile(filterScriptPath, filterParts.join(';\n'), 'utf8')

  args.push(
    '-filter_complex_script',
    filterScriptPath,
    '-map',
    '[out]',
    '-c:a',
    'libmp3lame',
    '-b:a',
    '128k',
    '-t',
    windowDuration.toFixed(3),
    '-y',
    outputPath
  )

  await runFfmpeg(args, 'Speech window assembly failed')
}

export async function assembleAudioTrack(
  ttsResults: TtsSegmentResult[],
  originalDuration: number,
  jobDir: string,
  onProgress?: (done: number, total: number) => void
): Promise<string> {
  if (ttsResults.length === 0) throw new Error('No TTS segments to assemble')

  const assemblyDir = path.join(jobDir, 'assembly')
  const outputPath = path.join(jobDir, 'final_audio.mp3')
  const concatListPath = path.join(assemblyDir, 'windows.ffconcat')
  await mkdir(assemblyDir, { recursive: true })

  const sortedResults = [...ttsResults].sort((a, b) => a.segment.start - b.segment.start)
  const windowCount = Math.ceil(originalDuration / WINDOW_SECONDS)
  const windowPaths: string[] = []

  for (let windowIndex = 0; windowIndex < windowCount; windowIndex++) {
    const windowStart = windowIndex * WINDOW_SECONDS
    const windowEnd = Math.min(windowStart + WINDOW_SECONDS, originalDuration)
    const windowDuration = Math.max(0.1, windowEnd - windowStart)
    const windowPath = path.join(assemblyDir, `window_${String(windowIndex).padStart(4, '0')}.mp3`)
    const filterScriptPath = path.join(
      assemblyDir,
      `window_${String(windowIndex).padStart(4, '0')}.ffscript`
    )
    const windowResults = sortedResults.filter(
      (r) => r.segment.start >= windowStart && r.segment.start < windowEnd
    )

    if (windowResults.length === 0) {
      await renderSilentWindow(windowPath, windowDuration)
    } else {
      await renderSpeechWindow(
        windowResults,
        windowStart,
        windowDuration,
        windowPath,
        filterScriptPath
      )
    }

    windowPaths.push(windowPath)
    onProgress?.(windowIndex + 1, windowCount + 1)
  }

  await writeFile(
    concatListPath,
    ['ffconcat version 1.0', ...windowPaths.map(concatFileLine)].join('\n'),
    'utf8'
  )

  await runFfmpeg(
    [
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      concatListPath,
      '-c:a',
      'libmp3lame',
      '-b:a',
      '128k',
      '-t',
      originalDuration.toFixed(3),
      '-y',
      outputPath,
    ],
    'Final audio concat failed'
  )
  onProgress?.(windowCount + 1, windowCount + 1)

  return outputPath
}

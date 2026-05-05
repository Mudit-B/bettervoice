import path from 'path'
import { rm } from 'fs/promises'
import { updateJob, scheduleCleanup } from './jobStore'
import { extractAudio, getAudioDuration, mergeAudioIntoVideo, chunkAudioAtSilences } from './ffmpeg'
import { transcribeAllChunks } from './transcription'
import { generateAllTts } from './tts'
import { assembleAudioTrack } from './assembly'
import { assertRuntimeConfig } from './config'

export async function startProcessingJob(
  jobId: string,
  inputVideoPath: string,
  jobDir: string
): Promise<void> {
  const update = (patch: Parameters<typeof updateJob>[1]) => updateJob(jobId, patch)

  try {
    assertRuntimeConfig()

    // Stage 1: Extract audio
    update({ stage: 'extracting_audio', percent: 5, message: 'Extracting audio from video...' })
    const audioPath = path.join(jobDir, 'audio_full.wav')
    await extractAudio(inputVideoPath, audioPath)
    const totalDuration = await getAudioDuration(audioPath)
    update({
      percent: 10,
      message: `Audio extracted (${Math.round(totalDuration / 60)} min ${Math.round(totalDuration % 60)} sec)`,
    })

    // Stage 2: Chunk + transcribe
    update({ stage: 'transcribing', percent: 12, message: 'Preparing audio for transcription...' })
    const chunks = await chunkAudioAtSilences(audioPath, totalDuration, jobDir)
    update({ percent: 15, message: `Transcribing ${chunks.length} chunk(s)...` })

    const segments = await transcribeAllChunks(chunks, (done, total) => {
      const pct = 15 + Math.round((done / total) * 25)
      update({ percent: pct, message: `Transcribing chunk ${done} of ${total}...` })
    })

    if (segments.length === 0) {
      throw new Error('No speech detected in the video. Please check the audio track.')
    }

    update({
      stage: 'generating_tts',
      percent: 40,
      message: `Transcribed ${segments.length} segments. Generating speech...`,
    })

    // Stage 3: Generate TTS
    const ttsResults = await generateAllTts(segments, jobDir, (done, total) => {
      const pct = 40 + Math.round((done / total) * 30)
      update({ percent: pct, message: `Generating speech: ${done} / ${total} segments` })
    })

    update({ stage: 'assembling_audio', percent: 70, message: 'Assembling synced audio track...' })

    // Stage 4: Assemble audio with timing sync
    const finalAudioPath = await assembleAudioTrack(ttsResults, totalDuration, jobDir, (done, total) => {
      const pct = 70 + Math.round((done / total) * 15)
      update({ percent: pct, message: `Assembling audio window ${done} of ${total}...` })
    })

    update({ stage: 'merging_video', percent: 85, message: 'Merging audio into video...' })

    // Stage 5: Merge into video
    const inputExt = path.extname(inputVideoPath).replace('.', '') || 'mp4'
    const outputPath = path.join(jobDir, `output.${inputExt}`)
    await mergeAudioIntoVideo(inputVideoPath, finalAudioPath, outputPath)

    update({
      stage: 'complete',
      percent: 100,
      message: 'Done! Your video is ready to download.',
      outputPath,
      outputExt: inputExt,
      completedAt: Date.now(),
    })

    scheduleCleanup(jobId, 60 * 60 * 1000, async () => {
      await rm(jobDir, { recursive: true, force: true })
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    update({
      stage: 'error',
      percent: 0,
      message: 'Processing failed',
      error: message,
    })
    scheduleCleanup(jobId, 5 * 60 * 1000, async () => {
      await rm(jobDir, { recursive: true, force: true })
    })
  }
}

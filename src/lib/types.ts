export type JobStage =
  | 'queued'
  | 'extracting_audio'
  | 'transcribing'
  | 'generating_tts'
  | 'assembling_audio'
  | 'merging_video'
  | 'complete'
  | 'error'

export interface JobProgress {
  jobId: string
  stage: JobStage
  percent: number
  message: string
  error?: string
  outputPath?: string
  outputExt?: string
  createdAt: number
  completedAt?: number
}

export interface TranscriptSegment {
  id: number
  start: number
  end: number
  text: string
}

export interface AudioChunk {
  path: string
  startTime: number
  endTime: number
}

export interface TtsSegmentResult {
  segment: TranscriptSegment
  ttsPath: string
  ttsDuration: number
}

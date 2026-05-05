'use client'

import type { JobProgress, JobStage } from '@/lib/types'

interface ProgressBarProps {
  job: JobProgress
}

const STAGES: { key: JobStage; label: string }[] = [
  { key: 'extracting_audio', label: 'Extract Audio' },
  { key: 'transcribing', label: 'Transcribe' },
  { key: 'generating_tts', label: 'Generate Speech' },
  { key: 'assembling_audio', label: 'Sync & Assemble' },
  { key: 'merging_video', label: 'Merge Video' },
  { key: 'complete', label: 'Complete' },
]

const STAGE_ORDER: JobStage[] = [
  'queued',
  'extracting_audio',
  'transcribing',
  'generating_tts',
  'assembling_audio',
  'merging_video',
  'complete',
]

function stageIndex(stage: JobStage): number {
  return STAGE_ORDER.indexOf(stage)
}

export default function ProgressBar({ job }: ProgressBarProps) {
  const currentIdx = stageIndex(job.stage)

  return (
    <div className="w-full space-y-6">
      {/* Step indicators */}
      <div className="flex items-center gap-0">
        {STAGES.map((s, i) => {
          const sIdx = stageIndex(s.key)
          const isDone = sIdx < currentIdx
          const isActive = s.key === job.stage

          return (
            <div key={s.key} className="flex items-center flex-1 min-w-0">
              <div className="flex flex-col items-center flex-shrink-0">
                <div
                  className={[
                    'flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold transition-all',
                    isDone ? 'bg-indigo-500 text-white' :
                    isActive ? 'bg-indigo-500 text-white ring-4 ring-indigo-500/30' :
                    'bg-zinc-800 text-zinc-500',
                  ].join(' ')}
                >
                  {isDone ? (
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                    </svg>
                  ) : (
                    i + 1
                  )}
                </div>
                <span
                  className={[
                    'mt-1.5 text-[10px] font-medium text-center leading-tight w-16',
                    isActive ? 'text-indigo-400' : isDone ? 'text-zinc-300' : 'text-zinc-600',
                  ].join(' ')}
                >
                  {s.label}
                </span>
              </div>
              {i < STAGES.length - 1 && (
                <div
                  className={[
                    'h-0.5 flex-1 mx-1 mb-5 transition-all',
                    isDone ? 'bg-indigo-500' : 'bg-zinc-700',
                  ].join(' ')}
                />
              )}
            </div>
          )
        })}
      </div>

      {/* Progress bar */}
      {job.stage !== 'complete' && job.stage !== 'error' && (
        <div className="space-y-2">
          <div className="h-2 w-full rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-500"
              style={{ width: `${job.percent}%` }}
            />
          </div>
          <div className="flex justify-between text-xs text-zinc-500">
            <span className="truncate max-w-xs">{job.message}</span>
            <span className="ml-2 flex-shrink-0">{job.percent}%</span>
          </div>
        </div>
      )}

      {/* Error state */}
      {job.stage === 'error' && (
        <div className="rounded-xl border border-red-800/50 bg-red-900/20 p-4 text-sm text-red-300">
          <p className="font-medium">Processing failed</p>
          {job.error && <p className="mt-1 text-xs text-red-400/80">{job.error}</p>}
        </div>
      )}
    </div>
  )
}

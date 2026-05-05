'use client'

import { useEffect, useRef, useState } from 'react'
import UploadZone from '@/components/UploadZone'
import ProgressBar from '@/components/ProgressBar'
import type { JobProgress } from '@/lib/types'

type AppState =
  | { phase: 'idle' }
  | { phase: 'uploading'; progress: number; fileName: string }
  | { phase: 'processing'; job: JobProgress }
  | { phase: 'done'; jobId: string; fileName: string }
  | { phase: 'error'; message: string }

function uploadFile(
  file: File,
  onProgress: (p: number) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const formData = new FormData()
    formData.append('video', file)

    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total)
    })

    xhr.addEventListener('load', () => {
      if (xhr.status === 200) {
        try {
          const { jobId } = JSON.parse(xhr.responseText)
          resolve(jobId)
        } catch {
          reject(new Error('Invalid server response'))
        }
      } else {
        reject(new Error(`Upload failed (${xhr.status})`))
      }
    })

    xhr.addEventListener('error', () => reject(new Error('Network error during upload')))
    xhr.open('POST', '/api/process')
    xhr.send(formData)
  })
}

export default function Home() {
  const [state, setState] = useState<AppState>({ phase: 'idle' })
  const esRef = useRef<EventSource | null>(null)

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (state.phase === 'uploading' || state.phase === 'processing') {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [state.phase])

  useEffect(() => () => { esRef.current?.close() }, [])

  async function handleFile(file: File) {
    setState({ phase: 'uploading', progress: 0, fileName: file.name })

    let jobId: string
    try {
      jobId = await uploadFile(file, (p) => {
        setState({ phase: 'uploading', progress: p, fileName: file.name })
      })
    } catch (err) {
      setState({ phase: 'error', message: err instanceof Error ? err.message : String(err) })
      return
    }

    setState({
      phase: 'processing',
      job: {
        jobId,
        stage: 'queued',
        percent: 0,
        message: 'Starting...',
        createdAt: Date.now(),
      },
    })

    const es = new EventSource(`/api/progress/${jobId}`)
    esRef.current = es

    es.onmessage = (event) => {
      const data: JobProgress & { error?: string } = JSON.parse(event.data)

      if (data.error && !data.stage) {
        setState({ phase: 'error', message: data.error })
        es.close()
        return
      }

      if (data.stage === 'error') {
        setState({ phase: 'processing', job: data })
        es.close()
        return
      }

      if (data.stage === 'complete') {
        setState({ phase: 'done', jobId, fileName: file.name })
        es.close()
        return
      }

      setState({ phase: 'processing', job: data })
    }

    es.onerror = () => {
      setState((prev) =>
        prev.phase !== 'done'
          ? { phase: 'error', message: 'Lost connection to server. Refresh and try again.' }
          : prev
      )
      es.close()
    }
  }

  function reset() {
    esRef.current?.close()
    setState({ phase: 'idle' })
  }

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-2xl space-y-8">
        {/* Header */}
        <div className="text-center space-y-2">
          <h1 className="text-3xl font-bold tracking-tight">
            Better<span className="text-indigo-400">Voice</span>
          </h1>
          <p className="text-sm text-zinc-400">
            Replace hard-to-understand speech with clear, timed American English
          </p>
        </div>

        {/* Upload */}
        {(state.phase === 'idle' || state.phase === 'error') && (
          <div className="space-y-4">
            <UploadZone onFile={handleFile} />
            {state.phase === 'error' && (
              <div className="rounded-xl border border-red-800/50 bg-red-900/20 p-4 text-sm text-red-300">
                <p className="font-medium">Something went wrong</p>
                <p className="mt-1 text-xs text-red-400/80">{state.message}</p>
                <button
                  onClick={reset}
                  className="mt-3 text-xs text-red-400 underline underline-offset-2 hover:text-red-300"
                >
                  Try again
                </button>
              </div>
            )}
          </div>
        )}

        {/* Uploading */}
        {state.phase === 'uploading' && (
          <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-6">
            <div className="flex items-center gap-3">
              <div className="h-2 flex-1 rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                  style={{ width: `${Math.round(state.progress * 100)}%` }}
                />
              </div>
              <span className="text-xs text-zinc-400 flex-shrink-0">
                {Math.round(state.progress * 100)}%
              </span>
            </div>
            <p className="text-xs text-zinc-500 truncate">Uploading {state.fileName}...</p>
          </div>
        )}

        {/* Processing */}
        {state.phase === 'processing' && (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6 space-y-2">
            <ProgressBar job={state.job} />
            {state.job.stage === 'error' && (
              <button
                onClick={reset}
                className="mt-4 text-xs text-zinc-400 underline underline-offset-2 hover:text-zinc-300"
              >
                Start over
              </button>
            )}
          </div>
        )}

        {/* Done */}
        {state.phase === 'done' && (
          <div className="rounded-2xl border border-indigo-800/50 bg-indigo-950/30 p-8 text-center space-y-5">
            <div className="flex justify-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-indigo-500/20">
                <svg className="h-8 w-8 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
            </div>
            <div>
              <p className="text-lg font-semibold text-zinc-100">Your video is ready</p>
              <p className="mt-1 text-xs text-zinc-500">Clear American English audio, synced to the original timing</p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
              <a
                href={`/api/download/${state.jobId}`}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white hover:bg-indigo-500 transition-colors"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                Download Video
              </a>
              <button
                onClick={reset}
                className="inline-flex items-center justify-center rounded-xl border border-zinc-700 px-6 py-3 text-sm font-medium text-zinc-300 hover:bg-zinc-800 transition-colors"
              >
                Process Another
              </button>
            </div>
          </div>
        )}

        {/* Footer note */}
        <p className="text-center text-xs text-zinc-600">
          Processing happens locally on your machine. Only audio is sent to Groq for transcription.
        </p>
      </div>
    </main>
  )
}

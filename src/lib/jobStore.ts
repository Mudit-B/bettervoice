import type { JobProgress } from './types'

// Use global to share state across Next.js route module instances in dev mode
declare global {
  // eslint-disable-next-line no-var
  var __bvJobs: Map<string, JobProgress> | undefined
  // eslint-disable-next-line no-var
  var __bvTimers: Map<string, ReturnType<typeof setTimeout>> | undefined
}

const jobs: Map<string, JobProgress> = global.__bvJobs ?? (global.__bvJobs = new Map())
const cleanupTimers: Map<string, ReturnType<typeof setTimeout>> =
  global.__bvTimers ?? (global.__bvTimers = new Map())

export function createJob(jobId: string, ext: string): JobProgress {
  const job: JobProgress = {
    jobId,
    stage: 'queued',
    percent: 0,
    message: 'Job queued',
    createdAt: Date.now(),
    outputExt: ext,
  }
  jobs.set(jobId, job)
  return job
}

export function updateJob(jobId: string, patch: Partial<JobProgress>): void {
  const job = jobs.get(jobId)
  if (!job) return
  Object.assign(job, patch)
}

export function getJob(jobId: string): JobProgress | undefined {
  return jobs.get(jobId)
}

export function scheduleCleanup(jobId: string, delayMs: number, cleanup: () => void): void {
  const existing = cleanupTimers.get(jobId)
  if (existing) clearTimeout(existing)
  const timer = setTimeout(() => {
    void Promise.resolve(cleanup()).catch((err) => {
      console.error(`[jobs] cleanup failed for ${jobId}:`, err)
    })
    jobs.delete(jobId)
    cleanupTimers.delete(jobId)
  }, delayMs)
  cleanupTimers.set(jobId, timer)
}

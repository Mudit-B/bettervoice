import { getJob } from '@/lib/jobStore'

export const dynamic = 'force-dynamic'

export async function GET(
  _request: Request,
  { params }: { params: { jobId: string } }
) {
  const { jobId } = params
  let interval: ReturnType<typeof setInterval> | undefined

  const stream = new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder()

      const send = (data: object) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))
        } catch {
          // controller already closed
        }
      }

      interval = setInterval(() => {
        const job = getJob(jobId)
        if (!job) {
          send({ error: 'Job not found' })
          if (interval) clearInterval(interval)
          try { controller.close() } catch { /* ignore */ }
          return
        }

        send(job)

        if (job.stage === 'complete' || job.stage === 'error') {
          if (interval) clearInterval(interval)
          setTimeout(() => {
            try { controller.close() } catch { /* ignore */ }
          }, 500)
        }
      }, 500)
    },
    cancel() {
      if (interval) clearInterval(interval)
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}

import { createReadStream, statSync } from 'fs'
import { existsSync } from 'fs'
import path from 'path'
import { getJob } from '@/lib/jobStore'

export const dynamic = 'force-dynamic'

export async function GET(
  _request: Request,
  { params }: { params: { jobId: string } }
) {
  const job = getJob(params.jobId)

  if (!job || job.stage !== 'complete' || !job.outputPath) {
    return new Response('Not found or not ready', { status: 404 })
  }

  const filePath = job.outputPath
  if (!existsSync(filePath)) {
    return new Response('Output file no longer available', { status: 410 })
  }

  const stat = statSync(filePath)
  const ext = path.extname(filePath).replace('.', '').toLowerCase()
  const mimeTypes: Record<string, string> = {
    mp4: 'video/mp4',
    mkv: 'video/x-matroska',
    mov: 'video/quicktime',
    avi: 'video/x-msvideo',
    webm: 'video/webm',
  }
  const mimeType = mimeTypes[ext] ?? 'video/mp4'

  const fileStream = createReadStream(filePath)
  const webStream = new ReadableStream({
    start(controller) {
      fileStream.on('data', (chunk) => controller.enqueue(chunk))
      fileStream.on('end', () => controller.close())
      fileStream.on('error', (err) => controller.error(err))
    },
    cancel() {
      fileStream.destroy()
    },
  })

  return new Response(webStream, {
    headers: {
      'Content-Type': mimeType,
      'Content-Length': String(stat.size),
      'Content-Disposition': `attachment; filename="bettervoice-output.${ext}"`,
      'Cache-Control': 'no-store',
    },
  })
}

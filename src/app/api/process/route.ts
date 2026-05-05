import { Readable } from 'stream'
import busboy from 'busboy'
import { createWriteStream } from 'fs'
import { mkdir, rm } from 'fs/promises'
import path from 'path'
import { v4 as uuidv4 } from 'uuid'
import { createJob } from '@/lib/jobStore'
import { startProcessingJob } from '@/lib/pipeline'
import { MAX_UPLOAD_BYTES } from '@/lib/config'

export const maxDuration = 300
export const dynamic = 'force-dynamic'

const SUPPORTED_EXTENSIONS = new Set(['mp4', 'mkv', 'mov', 'avi', 'webm'])

export async function POST(request: Request) {
  const jobId = uuidv4()
  const jobDir = path.join(process.cwd(), 'tmp', jobId)
  await mkdir(jobDir, { recursive: true })

  const contentType = request.headers.get('content-type') ?? ''
  if (!contentType.toLowerCase().includes('multipart/form-data')) {
    await rm(jobDir, { recursive: true, force: true })
    return Response.json({ error: 'Expected multipart/form-data upload.' }, { status: 400 })
  }

  if (!request.body) {
    await rm(jobDir, { recursive: true, force: true })
    return Response.json({ error: 'Request body is empty.' }, { status: 400 })
  }

  return new Promise<Response>((resolve) => {
    let settled = false
    let receivedFile = false

    const finish = async (response: Response, cleanup = false) => {
      if (settled) return
      settled = true
      if (cleanup) {
        await rm(jobDir, { recursive: true, force: true })
      }
      resolve(response)
    }

    const bb = busboy({
      headers: { 'content-type': contentType },
      limits: { files: 1, fileSize: MAX_UPLOAD_BYTES },
    })

    bb.on('file', (_field, fileStream, info) => {
      receivedFile = true
      const fileExt = path.extname(info.filename).replace('.', '').toLowerCase()

      if (!SUPPORTED_EXTENSIONS.has(fileExt)) {
        fileStream.resume()
        void finish(
          Response.json(
            { error: 'Unsupported video type. Use MP4, MKV, MOV, AVI, or WEBM.' },
            { status: 400 }
          ),
          true
        )
        return
      }

      const savedPath = path.join(jobDir, `input.${fileExt}`)
      const writeStream = createWriteStream(savedPath)

      fileStream.on('limit', () => {
        writeStream.destroy()
        void finish(Response.json({ error: 'Video is larger than the 10 GB limit.' }, { status: 413 }), true)
      })

      fileStream.pipe(writeStream)

      writeStream.on('finish', () => {
        if (settled) return
        createJob(jobId, fileExt)
        startProcessingJob(jobId, savedPath, jobDir).catch((err) => {
          console.error('[pipeline] fatal error:', err)
        })
        void finish(Response.json({ jobId }))
      })

      writeStream.on('error', (err) => {
        void finish(Response.json({ error: String(err) }, { status: 500 }), true)
      })
    })

    bb.on('error', (err) => {
      void finish(Response.json({ error: String(err) }, { status: 500 }), true)
    })

    bb.on('finish', () => {
      if (!receivedFile) {
        void finish(Response.json({ error: 'No video file was uploaded.' }, { status: 400 }), true)
      }
    })

    const nodeReadable = Readable.fromWeb(request.body as Parameters<typeof Readable.fromWeb>[0])
    nodeReadable.pipe(bb)
  })
}

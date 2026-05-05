# BetterVoice

BetterVoice is a local Next.js app for replacing speech in a video with clearer synthetic speech while preserving the original speaking timestamps.

It extracts the video's audio, transcribes speech with Groq Whisper, generates a cleaner voice track with Microsoft Edge neural TTS, time-fits every generated speech segment to the original transcript window, and merges the new audio back into the original video.

## Features

- Upload MP4, MKV, MOV, AVI, or WEBM videos.
- Extract high-quality mono WAV for transcription instead of low-bitrate MP3.
- Transcribe with Groq `whisper-large-v3` by default.
- Use word timestamps to tighten each segment's start and end time.
- Generate clearer speech with configurable Edge neural voices.
- Time-stretch, pad, and trim generated speech to match original speaking windows.
- Stream job progress through server-sent events.
- Automatically clean temporary job files after processing.

## How It Works

1. `src/app/api/process/route.ts` receives the video upload and creates a job.
2. `src/lib/ffmpeg.ts` extracts a 16 kHz mono WAV track and chunks long audio on silence.
3. `src/lib/transcription.ts` sends each chunk to Groq Whisper and normalizes timestamps back to the original video timeline.
4. `src/lib/tts.ts` generates one TTS file per transcript segment using `msedge-tts`.
5. `src/lib/assembly.ts` fits every TTS clip to the original segment duration and mixes them onto a full-length silent track.
6. `src/lib/ffmpeg.ts` merges the replacement audio into the original video stream.

## Requirements

- Node.js 20 or newer.
- npm.
- A Groq API key.

FFmpeg and FFprobe are provided by `ffmpeg-static` and `ffprobe-static`, so you do not need a system FFmpeg install for normal use.

## Setup

```bash
npm install
cp .env.example .env.local
```

Add your Groq key to `.env.local`:

```bash
GROQ_API_KEY=your_groq_api_key_here
```

Run the app:

```bash
npm run dev
```

Open the local URL printed by Next.js.

## Configuration

BetterVoice works with only `GROQ_API_KEY`, but you can tune quality and voice output in `.env.local`.

```bash
GROQ_TRANSCRIPTION_MODEL=whisper-large-v3
TRANSCRIPTION_LANGUAGE=en
TRANSCRIPTION_PROMPT=Transcribe natural spoken English accurately. Preserve names, numbers, punctuation, and sentence boundaries.

BETTERVOICE_TTS_VOICE=en-US-AvaNeural
BETTERVOICE_TTS_RATE=+4%
BETTERVOICE_TTS_PITCH=default
BETTERVOICE_TTS_VOLUME=default
```

Notes:

- `whisper-large-v3` is the quality-first Groq option currently used by default.
- `whisper-large-v3-turbo` may be faster, but quality can be lower for difficult audio.
- `TRANSCRIPTION_LANGUAGE=en` improves accuracy and latency for English videos. Change it only when the source speech is another language.
- `BETTERVOICE_TTS_VOICE` accepts Edge neural voice short names such as `en-US-AvaNeural`, `en-US-EmmaNeural`, or `en-US-AndrewNeural`.

## Scripts

```bash
npm run dev        # Start local development server
npm run build      # Create a production build
npm run start      # Run the production build
npm run lint       # Run Next.js linting
npm run typecheck  # Run TypeScript without emitting files
```

## Troubleshooting

### Missing API Key

If processing fails with `Missing GROQ_API_KEY`, make sure `.env.local` exists and contains a valid key.

### Bad Transcription

Use the default `whisper-large-v3` model, keep `TRANSCRIPTION_LANGUAGE` set correctly, and upload the cleanest source audio available. BetterVoice now sends WAV to the transcription API, but heavily distorted or overlapping speech can still produce weak transcripts.

### Speech Feels Too Fast Or Slow

The final assembly stage forces each generated clip into the original speaking window. BetterVoice now groups nearby transcript fragments before generating speech so the voice has more phrase context, but very fast source speech can still sound compressed because strict sync is preserved. Try a slightly faster voice rate, such as:

```bash
BETTERVOICE_TTS_RATE=+4%
```

### Unsupported Video

The upload endpoint accepts MP4, MKV, MOV, AVI, and WEBM. Other file extensions are rejected before processing.

import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'BetterVoice',
  description: 'Replace hard-to-understand speech with clear, timed American English',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  )
}

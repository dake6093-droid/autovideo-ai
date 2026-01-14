import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'AutoVideo AI - AI 漫剧创作平台',
  description: '基于 AI 的漫剧视频创作工具',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="zh-CN" className="dark">
      <body className={`${inter.className} min-h-screen bg-[#030305]`}>
        {children}
        {/* 第三个极光光斑 */}
        <div className="ambient-glow-extra" />
      </body>
    </html>
  )
}

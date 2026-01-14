'use client'

import Link from 'next/link'
import { useState } from 'react'
import AppNav from '@/components/AppNav'
import { BackgroundGradientAnimation } from '@/components/ui/background-gradient-animation'

export default function AppHomePage() {
  const [activeFaq, setActiveFaq] = useState<number | null>(null)

  const toggleFaq = (index: number) => {
    setActiveFaq(activeFaq === index ? null : index)
  }

  return (
    <div className="min-h-screen bg-bg-primary">
      {/* 导航栏 */}
      <AppNav />
      {/* Hero */}
      <BackgroundGradientAnimation className="min-h-screen" containerClassName="pt-32 pb-20">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="text-center">
            <div className="inline-block mb-6 px-4 py-2 bg-bg-card/50 backdrop-blur-sm border border-border rounded-full shadow-glass">
              <span className="text-sm text-text-secondary">
                新一代 AI 漫剧创作引擎 · 已帮助大量创作者快速完成漫剧内容
              </span>
            </div>

            <h1 className="text-5xl md:text-6xl lg:text-7xl font-bold mb-6 leading-tight">
              <span className="text-text-primary">AutoVideo AI</span>
              <br />
              <span className="bg-gradient-to-r from-violet-400 via-cyan-400 to-violet-400 bg-clip-text text-transparent drop-shadow-lg">
                一键创建专业级 AI 漫剧视频
              </span>
            </h1>

            <p className="text-lg md:text-xl text-text-secondary max-w-3xl mx-auto mb-10 leading-relaxed">
              把文字、图片或角色设定,快速生成可持续创作的 AI 漫剧视频内容。
              <br />
              不需要影视基础,不需要导演思维,AI 已内置大师级运镜与叙事节奏。
            </p>

            <div className="flex flex-col sm:flex-row gap-4 justify-center mb-12">
              <Link
                href="/app/videos"
                className="px-8 py-4 bg-gradient-brand text-white rounded-lg hover:shadow-glow-lg hover:scale-105 transition-all duration-300 font-semibold text-lg"
              >
                立即开始创作我的第一部 AI 漫剧
              </Link>
              <Link
                href="#capabilities"
                className="px-8 py-4 bg-bg-card/30 backdrop-blur-sm text-text-primary border border-border rounded-lg hover:border-primary hover:shadow-glow transition-all duration-300 font-semibold text-lg"
              >
                了解核心能力
              </Link>
            </div>

            <div className="flex flex-wrap gap-6 justify-center text-sm text-text-tertiary">
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-success shadow-glow"></span>
                <span>Powered by State-of-the-art AI Models</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-success shadow-glow"></span>
                <span>支持角色一致性</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-success shadow-glow"></span>
                <span>支持参考图片与角色生成</span>
              </div>
            </div>
          </div>
        </div>
      </BackgroundGradientAnimation>

      {/* 核心优势 */}
      <section className="py-20 bg-bg-secondary">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-4xl md:text-5xl font-bold mb-4 text-text-primary">
              为什么选择 AutoVideo AI？
            </h2>
            <p className="text-lg text-text-secondary">
              不是只生成"好看的一段"，而是为漫剧和连续内容设计
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            <div className="p-8 bg-white/5 backdrop-blur-sm border border-white/10 rounded-2xl hover:bg-white/10 hover:border-gradient-to-r hover:from-violet-500 hover:to-cyan-500 hover:shadow-glow hover:-translate-y-1 transition-all duration-300 group">
              <div className="w-12 h-12 rounded-lg bg-gradient-brand flex items-center justify-center mb-6 group-hover:shadow-glow transition-all duration-300">
                <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z" />
                </svg>
              </div>
              <h3 className="text-xl font-semibold mb-3 text-text-primary">为连续内容设计</h3>
              <p className="text-text-secondary leading-relaxed">
                适合长期创作、连载和账号运营，不是一次性生成工具
              </p>
            </div>

            <div className="p-8 bg-white/5 backdrop-blur-sm border border-white/10 rounded-2xl hover:bg-white/10 hover:border-gradient-to-r hover:from-violet-500 hover:to-cyan-500 hover:shadow-glow hover:-translate-y-1 transition-all duration-300 group">
              <div className="w-12 h-12 rounded-lg bg-gradient-brand flex items-center justify-center mb-6 group-hover:shadow-glow transition-all duration-300">
                <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
              </div>
              <h3 className="text-xl font-semibold mb-3 text-text-primary">内置专业运镜</h3>
              <p className="text-text-secondary leading-relaxed">
                AI 已内置成熟的导演级运镜逻辑和节奏控制，用户只需关注内容想法
              </p>
            </div>

            <div className="p-8 bg-white/5 backdrop-blur-sm border border-white/10 rounded-2xl hover:bg-white/10 hover:border-gradient-to-r hover:from-violet-500 hover:to-cyan-500 hover:shadow-glow hover:-translate-y-1 transition-all duration-300 group">
              <div className="w-12 h-12 rounded-lg bg-gradient-brand flex items-center justify-center mb-6 group-hover:shadow-glow transition-all duration-300">
                <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
              </div>
              <h3 className="text-xl font-semibold mb-3 text-text-primary">角色风格可复用</h3>
              <p className="text-text-secondary leading-relaxed">
                角色和风格可复用，支持批量生成，不是每条视频都从零开始
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 核心能力 */}
      <section id="capabilities" className="py-20 bg-bg-primary">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-4xl md:text-5xl font-bold mb-4 text-text-primary">
              核心能力
            </h2>
            <p className="text-lg text-text-secondary">
              从文字到视频，从角色管理到批量生成，完整覆盖你的创作需求
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-8">
            <div className="p-8 bg-white/5 backdrop-blur-sm border border-white/10 rounded-2xl hover:bg-white/10 hover:border-gradient-to-r hover:from-violet-500 hover:to-cyan-500 hover:shadow-glow hover:-translate-y-1 transition-all duration-300">
              <div className="flex items-start gap-6 mb-6">
                <div className="w-14 h-14 rounded-xl bg-gradient-brand flex items-center justify-center flex-shrink-0 shadow-glow">
                  <svg className="w-7 h-7 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                  </svg>
                </div>
                <h3 className="text-xl font-semibold text-text-primary">文字生成 AI 漫剧视频</h3>
              </div>
              <ul className="space-y-3">
                <li className="flex items-start gap-3 text-text-secondary">
                  <span className="text-success font-bold mt-0.5">✓</span>
                  <span>输入剧情、对白或故事想法</span>
                </li>
                <li className="flex items-start gap-3 text-text-secondary">
                  <span className="text-success font-bold mt-0.5">✓</span>
                  <span>生成具有连贯叙事的漫剧视频</span>
                </li>
                <li className="flex items-start gap-3 text-text-secondary">
                  <span className="text-success font-bold mt-0.5">✓</span>
                  <span>适合剧情短视频、小说/IP 视频化、连载创作</span>
                </li>
              </ul>
            </div>

            <div className="p-8 bg-white/5 backdrop-blur-sm border border-white/10 rounded-2xl hover:bg-white/10 hover:border-gradient-to-r hover:from-violet-500 hover:to-cyan-500 hover:shadow-glow hover:-translate-y-1 transition-all duration-300">
              <div className="flex items-start gap-6 mb-6">
                <div className="w-14 h-14 rounded-xl bg-gradient-brand flex items-center justify-center flex-shrink-0 shadow-glow">
                  <svg className="w-7 h-7 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                </div>
                <h3 className="text-xl font-semibold text-text-primary">创建并管理角色</h3>
              </div>
              <ul className="space-y-3">
                <li className="flex items-start gap-3 text-text-secondary">
                  <span className="text-success font-bold mt-0.5">✓</span>
                  <span>创建固定角色形象</span>
                </li>
                <li className="flex items-start gap-3 text-text-secondary">
                  <span className="text-success font-bold mt-0.5">✓</span>
                  <span>同一角色在不同视频中保持一致</span>
                </li>
                <li className="flex items-start gap-3 text-text-secondary">
                  <span className="text-success font-bold mt-0.5">✓</span>
                  <span>支持多角色、多故事线</span>
                </li>
              </ul>
            </div>

            <div className="p-8 bg-white/5 backdrop-blur-sm border border-white/10 rounded-2xl hover:bg-white/10 hover:border-gradient-to-r hover:from-violet-500 hover:to-cyan-500 hover:shadow-glow hover:-translate-y-1 transition-all duration-300">
              <div className="flex items-start gap-6 mb-6">
                <div className="w-14 h-14 rounded-xl bg-gradient-brand flex items-center justify-center flex-shrink-0 shadow-glow">
                  <svg className="w-7 h-7 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                </div>
                <h3 className="text-xl font-semibold text-text-primary">参考图片 / 风格生成</h3>
              </div>
              <ul className="space-y-3">
                <li className="flex items-start gap-3 text-text-secondary">
                  <span className="text-success font-bold mt-0.5">✓</span>
                  <span>上传角色图、设定图或风格图</span>
                </li>
                <li className="flex items-start gap-3 text-text-secondary">
                  <span className="text-success font-bold mt-0.5">✓</span>
                  <span>AI 按参考生成内容，避免画风漂移</span>
                </li>
                <li className="flex items-start gap-3 text-text-secondary">
                  <span className="text-success font-bold mt-0.5">✓</span>
                  <span>保持系列作品视觉一致性</span>
                </li>
              </ul>
            </div>

            <div className="p-8 bg-white/5 backdrop-blur-sm border border-white/10 rounded-2xl hover:bg-white/10 hover:border-gradient-to-r hover:from-violet-500 hover:to-cyan-500 hover:shadow-glow hover:-translate-y-1 transition-all duration-300">
              <div className="flex items-start gap-6 mb-6">
                <div className="w-14 h-14 rounded-xl bg-gradient-brand flex items-center justify-center flex-shrink-0 shadow-glow">
                  <svg className="w-7 h-7 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                </div>
                <h3 className="text-xl font-semibold text-text-primary">批量生成</h3>
              </div>
              <ul className="space-y-3">
                <li className="flex items-start gap-3 text-text-secondary">
                  <span className="text-success font-bold mt-0.5">✓</span>
                  <span>同一角色、同一风格快速生成多条内容</span>
                </li>
                <li className="flex items-start gap-3 text-text-secondary">
                  <span className="text-success font-bold mt-0.5">✓</span>
                  <span>适合高频更新和剧情测试</span>
                </li>
                <li className="flex items-start gap-3 text-text-secondary">
                  <span className="text-success font-bold mt-0.5">✓</span>
                  <span>提升创作效率，降低试错成本</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 适合谁 */}
      <section className="py-20 bg-bg-secondary">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-4xl md:text-5xl font-bold mb-4 text-text-primary">
              适合谁？
            </h2>
            <p className="text-lg text-text-secondary">
              无论你是创作者还是小白，都能快速上手
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8 max-w-5xl mx-auto">
            <div className="text-center p-8 bg-white/5 backdrop-blur-sm rounded-2xl border border-white/10 hover:bg-white/10 hover:border-gradient-to-r hover:from-violet-500 hover:to-cyan-500 hover:shadow-glow hover:-translate-y-1 transition-all duration-300">
              <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-gradient-brand flex items-center justify-center shadow-glow">
                <svg className="w-8 h-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                </svg>
              </div>
              <h4 className="text-xl font-semibold mb-2 text-text-primary">AI 漫剧创作者</h4>
              <p className="text-text-secondary">有故事、有角色，追求长期连载和效率</p>
            </div>

            <div className="text-center p-8 bg-white/5 backdrop-blur-sm rounded-2xl border border-white/10 hover:bg-white/10 hover:border-gradient-to-r hover:from-violet-500 hover:to-cyan-500 hover:shadow-glow hover:-translate-y-1 transition-all duration-300">
              <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-gradient-brand flex items-center justify-center shadow-glow">
                <svg className="w-8 h-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                </svg>
              </div>
              <h4 className="text-xl font-semibold mb-2 text-text-primary">AI 视频小白</h4>
              <p className="text-text-secondary">没有影视基础，不想学导演思维或专业剪辑</p>
            </div>

            <div className="text-center p-8 bg-white/5 backdrop-blur-sm rounded-2xl border border-white/10 hover:bg-white/10 hover:border-gradient-to-r hover:from-violet-500 hover:to-cyan-500 hover:shadow-glow hover:-translate-y-1 transition-all duration-300">
              <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-gradient-brand flex items-center justify-center shadow-glow">
                <svg className="w-8 h-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                </svg>
              </div>
              <h4 className="text-xl font-semibold mb-2 text-text-primary">内容运营者</h4>
              <p className="text-text-secondary">希望做连载、矩阵账号或内容变现的人</p>
            </div>
          </div>
        </div>
      </section>

      {/* 使用流程 */}
      <section className="py-20 bg-bg-primary">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-4xl md:text-5xl font-bold mb-4 text-text-primary">
              使用流程
            </h2>
            <p className="text-lg text-text-secondary">3 步完成 AI 漫剧视频</p>
          </div>

          <div className="grid md:grid-cols-3 gap-8 mb-12">
            <div className="text-center">
              <div className="w-12 h-12 mx-auto mb-6 rounded-full bg-gradient-brand flex items-center justify-center text-white font-bold text-xl shadow-glow">
                1
              </div>
              <h3 className="text-xl font-semibold mb-3 text-text-primary">输入内容</h3>
              <p className="text-text-secondary">文字剧情、角色设定或参考图片</p>
            </div>

            <div className="text-center">
              <div className="w-12 h-12 mx-auto mb-6 rounded-full bg-gradient-brand flex items-center justify-center text-white font-bold text-xl shadow-glow">
                2
              </div>
              <h3 className="text-xl font-semibold mb-3 text-text-primary">AI 自动生成</h3>
              <p className="text-text-secondary">画面、动作、运镜、节奏由 AI 完成</p>
            </div>

            <div className="text-center">
              <div className="w-12 h-12 mx-auto mb-6 rounded-full bg-gradient-brand flex items-center justify-center text-white font-bold text-xl shadow-glow">
                3
              </div>
              <h3 className="text-xl font-semibold mb-3 text-text-primary">简单剪辑 & 发布</h3>
              <p className="text-text-secondary">可进行基础剪辑优化并直接发布</p>
            </div>
          </div>

          <div className="p-6 bg-bg-secondary/50 backdrop-blur-sm border-l-4 border-primary rounded-r-xl shadow-glass">
            <p className="text-text-secondary">
              <span className="text-accent font-semibold">核心表达：</span>
              AI 负责最难的 80%，用户只做最后的创作判断。
            </p>
          </div>
        </div>
      </section>

      {/* 效率对比 */}
      <section className="py-20 bg-bg-secondary">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-4xl md:text-5xl font-bold mb-4 text-text-primary">
              效率对比
            </h2>
            <p className="text-lg text-text-secondary">从几天到几分钟，效率提升立竿见影</p>
          </div>

          <div className="grid md:grid-cols-2 gap-8 max-w-4xl mx-auto">
            <div className="p-8 bg-bg-card/50 backdrop-blur-sm border border-border rounded-2xl text-center">
              <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-bg-tertiary flex items-center justify-center">
                <svg className="w-10 h-10 text-text-tertiary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="text-2xl font-bold mb-6 text-text-primary">传统方式</h3>
              <ul className="text-left space-y-3 mb-8">
                <li className="flex items-start gap-3 text-text-secondary">
                  <span className="text-error font-bold mt-0.5">✗</span>
                  <span>拆剧情、调画面</span>
                </li>
                <li className="flex items-start gap-3 text-text-secondary">
                  <span className="text-error font-bold mt-0.5">✗</span>
                  <span>反复试错</span>
                </li>
                <li className="flex items-start gap-3 text-text-secondary">
                  <span className="text-error font-bold mt-0.5">✗</span>
                  <span>需要专业剪辑技能</span>
                </li>
                <li className="flex items-start gap-3 text-text-secondary">
                  <span className="text-error font-bold mt-0.5">✗</span>
                  <span>角色一致性难保证</span>
                </li>
              </ul>
              <div className="pt-6 border-t border-border">
                <p className="text-text-tertiary mb-2">耗时</p>
                <p className="text-3xl font-bold text-text-primary">几天甚至更久</p>
              </div>
            </div>

            <div className="p-8 bg-gradient-brand rounded-2xl text-center relative overflow-hidden shadow-glow-lg">
              <div className="relative z-10">
                <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-white/20 flex items-center justify-center backdrop-blur-sm">
                  <svg className="w-10 h-10 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                </div>
                <h3 className="text-2xl font-bold mb-6 text-white">AutoVideo AI</h3>
                <ul className="text-left space-y-3 mb-8">
                  <li className="flex items-start gap-3 text-white">
                    <span className="text-white font-bold mt-0.5">✓</span>
                    <span>输入想法，一键生成</span>
                  </li>
                  <li className="flex items-start gap-3 text-white">
                    <span className="text-white font-bold mt-0.5">✓</span>
                    <span>批量输出</span>
                  </li>
                  <li className="flex items-start gap-3 text-white">
                    <span className="text-white font-bold mt-0.5">✓</span>
                    <span>AI 完成专业制作</span>
                  </li>
                  <li className="flex items-start gap-3 text-white">
                    <span className="text-white font-bold mt-0.5">✓</span>
                    <span>角色自动保持一致</span>
                  </li>
                </ul>
                <div className="pt-6 border-t border-white/30">
                  <p className="text-white/80 mb-2">耗时</p>
                  <p className="text-3xl font-bold text-white">几分钟起步</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="py-20 bg-bg-primary">
        <div className="max-w-4xl mx-auto px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-4xl md:text-5xl font-bold mb-4 text-text-primary">
              常见问题
            </h2>
            <p className="text-lg text-text-secondary">解答你的疑问</p>
          </div>

          <div className="space-y-4">
            {[
              {
                question: '完全没有影视基础可以用吗？',
                answer: '可以，这是核心目标用户之一。AI 已内置专业的运镜和叙事节奏，你只需要关注内容想法。'
              },
              {
                question: '生成的视频可以后期剪辑吗？',
                answer: '可以，生成的是可继续优化的视频内容，支持导入主流剪辑软件进行二次创作。'
              },
              {
                question: '适合长期连载创作吗？',
                answer: '非常适合，角色和风格可复用，支持批量生成，是专为连续内容设计的工具。'
              }
            ].map((faq, index) => (
              <div
                key={index}
                className={`bg-bg-secondary/50 border border-border rounded-xl overflow-hidden transition-all duration-300 ${
                  activeFaq === index ? 'border-primary' : ''
                }`}
              >
                <button
                  onClick={() => toggleFaq(index)}
                  className="w-full px-6 py-4 text-left flex items-center justify-between hover:bg-bg-tertiary/50 transition-colors"
                >
                  <span className="font-semibold text-text-primary">{faq.question}</span>
                  <span className="text-2xl text-text-tertiary font-light">
                    {activeFaq === index ? '−' : '+'}
                  </span>
                </button>
                {activeFaq === index && (
                  <div className="px-6 pb-4">
                    <p className="text-text-secondary leading-relaxed">{faq.answer}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 底部版权信息 */}
      <footer className="py-8 bg-bg-secondary border-t border-border">
        <div className="max-w-7xl mx-auto px-6 lg:px-8 text-center">
          <p className="text-text-tertiary text-sm">
            © 2026 AutoVideo AI. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  )
}

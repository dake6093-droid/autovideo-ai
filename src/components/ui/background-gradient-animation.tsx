'use client'

import React from 'react'

interface BackgroundGradientAnimationProps {
  children?: React.ReactNode
  className?: string
  containerClassName?: string
}

export function BackgroundGradientAnimation({
  children,
  className = '',
  containerClassName = '',
}: BackgroundGradientAnimationProps) {
  return (
    <div className={`relative overflow-hidden ${containerClassName}`}>
      {/* 渐变动画层 */}
      <div className={`absolute inset-0 z-0 ${className}`}>
        {/* 第一个渐变球 - 紫色 */}
        <div className="absolute -top-1/2 -left-1/4 w-96 h-96 bg-violet-600/10 rounded-full mix-blend-multiply filter blur-2xl opacity-40 animate-blob" />

        {/* 第二个渐变球 - 青色 */}
        <div className="absolute -bottom-1/2 -right-1/4 w-96 h-96 bg-cyan-600/10 rounded-full mix-blend-multiply filter blur-2xl opacity-40 animate-blob animation-delay-4000" />

        {/* 第三个渐变球 - 混合紫青 */}
        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-80 h-80 bg-gradient-to-br from-violet-600/8 to-cyan-600/8 rounded-full mix-blend-multiply filter blur-2xl opacity-30 animate-blob animation-delay-6000" />
      </div>

      {/* 内容层 */}
      <div className="relative z-10">
        {children}
      </div>

      <style jsx>{`
        @keyframes blob {
          0% {
            transform: translate(0px, 0px) scale(1);
          }
          33% {
            transform: translate(30px, -50px) scale(1.1);
          }
          66% {
            transform: translate(-20px, 20px) scale(0.9);
          }
          100% {
            transform: translate(0px, 0px) scale(1);
          }
        }

        .animate-blob {
          animation: blob 7s infinite;
        }

        .animation-delay-4000 {
          animation-delay: 4s;
        }

        .animation-delay-6000 {
          animation-delay: 6s;
        }
      `}</style>
    </div>
  )
}

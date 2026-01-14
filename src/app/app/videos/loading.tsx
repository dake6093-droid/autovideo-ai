export default function VideosLoading() {
  return (
    <div className="min-h-screen bg-[#030305] text-slate-300">
      {/* 背景光效层 */}
      <div className="ambient-glow" />
      <div className="ambient-glow-extra" />

      {/* 导航栏骨架 */}
      <nav className="sticky top-0 z-50 w-full backdrop-blur-2xl bg-black/10 border-b border-white/5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            {/* Logo 骨架 */}
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-white/10 animate-pulse"></div>
              <div className="w-32 h-6 bg-white/10 rounded animate-pulse"></div>
            </div>

            {/* 右侧按钮骨架 */}
            <div className="flex items-center gap-4">
              <div className="w-24 h-9 bg-white/10 rounded-full animate-pulse"></div>
              <div className="w-8 h-8 rounded-full bg-white/10 animate-pulse"></div>
            </div>
          </div>
        </div>
      </nav>

      {/* 主内容 */}
      <main className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* 页面标题骨架 */}
        <div className="mb-8">
          <div className="w-40 h-8 bg-white/10 rounded-lg mb-2 animate-pulse"></div>
          <div className="w-56 h-4 bg-white/5 rounded animate-pulse"></div>
        </div>

        {/* 创建表单骨架 */}
        <div className="bg-white/5 border border-white/10 rounded-2xl p-6 mb-8">
          <div className="flex flex-col lg:flex-row gap-6">
            {/* 左侧输入区骨架 */}
            <div className="flex-1">
              <div className="w-20 h-4 bg-white/10 rounded mb-3 animate-pulse"></div>
              <div className="w-full h-64 bg-white/5 rounded-xl animate-pulse"></div>
            </div>

            {/* 右侧控制区骨架 */}
            <div className="lg:w-80 space-y-5">
              <div className="w-full h-12 bg-white/5 rounded-lg animate-pulse"></div>
              <div className="w-full h-12 bg-white/5 rounded-lg animate-pulse"></div>
              <div className="w-full h-12 bg-white/5 rounded-lg animate-pulse"></div>
              <div className="w-full h-12 bg-white/5 rounded-lg animate-pulse"></div>
              <div className="w-full h-12 bg-gradient-to-r from-violet-600 to-cyan-500 rounded-lg animate-pulse"></div>
            </div>
          </div>
        </div>

        {/* 视频列表骨架 */}
        <div className="space-y-3">
          <div className="flex items-center justify-between mb-4">
            <div className="w-24 h-5 bg-white/10 rounded animate-pulse"></div>
            <div className="w-32 h-5 bg-white/5 rounded animate-pulse"></div>
          </div>

          {[...Array(5)].map((_, i) => (
            <div key={i} className="glass-card rounded-xl p-4">
              <div className="flex items-center gap-4">
                {/* 缩略图骨架 */}
                <div className="w-48 h-28 bg-white/5 rounded-lg flex-shrink-0 animate-pulse"></div>

                {/* 内容骨架 */}
                <div className="flex-1 space-y-2">
                  <div className="w-3/4 h-4 bg-white/10 rounded animate-pulse"></div>
                  <div className="w-1/2 h-3 bg-white/5 rounded animate-pulse"></div>
                  <div className="w-1/4 h-3 bg-white/5 rounded animate-pulse"></div>
                </div>

                {/* 状态骨架 */}
                <div className="flex items-center gap-2">
                  <div className="w-16 h-6 bg-white/10 rounded-full animate-pulse"></div>
                  <div className="w-20 h-8 bg-white/5 rounded animate-pulse"></div>
                  <div className="w-8 h-8 bg-white/5 rounded animate-pulse"></div>
                  <div className="w-8 h-8 bg-white/5 rounded animate-pulse"></div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </main>

      {/* 底部版权骨架 */}
      <footer className="py-8 bg-black/30 border-t border-white/5">
        <div className="max-w-7xl mx-auto px-6 lg:px-8 text-center">
          <div className="w-48 h-4 bg-white/5 rounded mx-auto animate-pulse"></div>
        </div>
      </footer>
    </div>
  )
}

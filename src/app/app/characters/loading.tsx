export default function CharactersLoading() {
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
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <div className="w-48 h-8 bg-white/10 rounded-lg mb-2 animate-pulse"></div>
            <div className="w-64 h-4 bg-white/5 rounded animate-pulse"></div>
          </div>
          <div className="flex gap-3">
            <div className="w-24 h-10 bg-white/10 rounded-lg animate-pulse"></div>
            <div className="w-24 h-10 bg-white/10 rounded-lg animate-pulse"></div>
          </div>
        </div>

        {/* 角色卡片骨架 - Grid 布局 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="rounded-2xl overflow-hidden bg-white/5 border border-white/10">
              {/* 卡片主体 */}
              <div className="relative aspect-[4/5] bg-gradient-to-br from-violet-900/10 to-cyan-900/10">
                {/* 占位内容 */}
                <div className="absolute inset-0 flex items-center justify-center">
                  <svg className="w-16 h-16 text-white/5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                </div>

                {/* 底部渐变 */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/60 to-transparent pointer-events-none" />

                {/* 顶部状态胶囊骨架 */}
                <div className="absolute top-4 right-4">
                  <div className="w-16 h-6 bg-white/10 backdrop-blur-md rounded-full animate-pulse"></div>
                </div>

                {/* 底部信息骨架 */}
                <div className="absolute bottom-0 left-0 right-0 p-4">
                  <div className="w-24 h-5 bg-white/10 rounded mb-2 animate-pulse"></div>
                  <div className="w-16 h-4 bg-white/5 rounded animate-pulse"></div>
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

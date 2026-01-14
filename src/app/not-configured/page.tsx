'use client'

import Link from 'next/link'

export default function NotConfiguredPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-bg-gray">
      <div className="max-w-2xl w-full mx-4">
        {/* Logo */}
        <Link href="/" className="flex items-center justify-center gap-2 mb-8">
          <div className="w-10 h-10 bg-primary rounded-md"></div>
          <span className="text-2xl font-bold text-primary">AutoVideo AI</span>
        </Link>

        {/* 错误卡片 */}
        <div className="bg-bg-white rounded-lg shadow-md p-8">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-12 h-12 bg-warning/10 rounded-full flex items-center justify-center">
              <svg className="w-6 h-6 text-warning" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h1 className="text-2xl font-bold text-text-primary">应用未配置</h1>
          </div>

          <div className="space-y-4">
            <p className="text-text-secondary">
              检测到缺少必要的环境变量配置。请在项目根目录创建 <code className="bg-bg-gray px-2 py-1 rounded text-sm">.env</code> 文件并添加以下内容：
            </p>

            <div className="bg-bg-gray rounded-md p-4">
              <pre className="text-sm text-text-primary overflow-x-auto">
{`NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
YUNWU_API_TOKEN=your-yunwu-api-token`}
              </pre>
            </div>

            <div className="bg-bg-light rounded-md p-4">
              <h3 className="font-semibold text-text-primary mb-2">配置步骤：</h3>
              <ol className="list-decimal list-inside space-y-2 text-sm text-text-secondary">
                <li>在 <a href="https://supabase.com" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">Supabase</a> 创建新项目</li>
                <li>进入 Project Settings → API 获取 URL 和 Keys</li>
                <li>复制 <code className="bg-bg-gray px-1 rounded">.env.example</code> 为 <code className="bg-bg-gray px-1 rounded">.env</code> 并填入实际值</li>
                <li>重启开发服务器：<code className="bg-bg-gray px-1 rounded">npm run dev</code></li>
              </ol>
            </div>

            <div className="flex gap-3">
              <Link
                href="/"
                className="px-4 py-2 bg-primary text-white rounded-md hover:bg-primary-hover transition-colors"
              >
                返回首页
              </Link>
              <button
                onClick={() => window.location.reload()}
                className="px-4 py-2 border border-border text-text-primary rounded-md hover:bg-bg-gray transition-colors"
              >
                重新加载
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

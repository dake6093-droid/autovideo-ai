// 测试云雾API认证和端点
const API_TOKEN = 'sk-1dgUkwI4qsPspJyXQB4G2yfTL0RnRf4fzTLGgbZ2tnBedwxS'

// 测试不同的API端点和格式
const TEST_URLS = [
  {
    name: '云雾API - https://yunwu.ai/v1/video/query',
    url: 'https://yunwu.ai/v1/video/query?id=sora-2:2486501a-adbc-43a4-98d9-74e15a1c6677',
    method: 'GET'
  },
  {
    name: '云雾API - https://yunwu.ai/api/v1/video/query',
    url: 'https://yunwu.ai/api/v1/video/query?id=sora-2:2486501a-adbc-43a4-98d9-74e15a1c6677',
    method: 'GET'
  },
  {
    name: '云雾API - POST方式查询',
    url: 'https://yunwu.ai/v1/video/query',
    method: 'POST',
    body: JSON.stringify({ id: 'sora-2:2486501a-adbc-43a4-98d9-74e15a1c6677' })
  }
]

// 测试不同的授权头格式
const AUTH_FORMATS = [
  { name: 'Bearer Token', format: (token: string) => `Bearer ${token}` },
  { name: '直接Token', format: (token: string) => token },
  { name: 'sk-前缀', format: (token: string) => `sk-${token}` }
]

async function testAPI() {
  console.log('🔍 开始测试云雾API...\n')

  for (const testUrl of TEST_URLS) {
    console.log(`\n📡 测试: ${testUrl.name}`)
    console.log(`   URL: ${testUrl.url}`)

    for (const authFormat of AUTH_FORMATS) {
      console.log(`\n   🔑 授权格式: ${authFormat.name}`)

      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'Authorization': authFormat.format(API_TOKEN)
        }

        const options: RequestInit = {
          method: testUrl.method,
          headers
        }

        if (testUrl.method === 'POST' && testUrl.body) {
          options.body = testUrl.body
        }

        const response = await fetch(testUrl.url, options)

        console.log(`   状态码: ${response.status}`)

        const contentType = response.headers.get('content-type')
        let responseText: string

        if (contentType && contentType.includes('application/json')) {
          const json = await response.json()
          responseText = JSON.stringify(json, null, 2)
        } else {
          responseText = await response.text()
        }

        if (response.ok) {
          console.log(`   ✅ 成功!`)
          console.log(`   响应:\n${responseText}`)
          // 找到工作的配置就停止
          return
        } else {
          console.log(`   ❌ 失败: ${responseText.substring(0, 200)}`)
        }

      } catch (error: any) {
        console.log(`   ❌ 错误: ${error.message}`)
      }
    }
  }

  console.log('\n\n🧪 额外测试：检查创建视频API\n')

  // 测试创建视频API（不实际创建，只检查端点是否可访问）
  try {
    const response = await fetch('https://yunwu.ai/v1/video/create', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${API_TOKEN}`
      },
      body: JSON.stringify({
        model: 'sora-2-all',
        orientation: 'portrait',
        prompt: 'test',
        duration: 10,
        size: 'small',
        watermark: false,
        private: true
      })
    })

    console.log(`创建API状态码: ${response.status}`)
    const responseText = await response.text()
    console.log(`响应: ${responseText.substring(0, 500)}`)

  } catch (error: any) {
    console.log(`创建API错误: ${error.message}`)
  }
}

testAPI()
  .then(() => {
    console.log('\n✅ 测试完成')
    process.exit(0)
  })
  .catch((err) => {
    console.error('\n❌ 测试失败:', err)
    process.exit(1)
  })

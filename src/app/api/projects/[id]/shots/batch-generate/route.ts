import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'

/**
 * POST /api/projects/[id]/shots/batch-generate
 * 批量生成分镜（仅生成 draft 状态的分镜）
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await createSupabaseServer()

    // 获取当前用户
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: 'UNAUTHORIZED', message: '请先登录' },
        { status: 401 }
      )
    }

    const { id: projectId } = await params
    const body = await request.json()
    const { shot_ids } = body

    // 验证输入
    if (!shot_ids || !Array.isArray(shot_ids) || shot_ids.length === 0) {
      return NextResponse.json(
        { success: false, error: 'INVALID_INPUT', message: '请选择要生成的分镜' },
        { status: 400 }
      )
    }

    if (shot_ids.length > 50) {
      return NextResponse.json(
        { success: false, error: 'TOO_MANY_SHOTS', message: '单次最多生成 50 个分镜' },
        { status: 400 }
      )
    }

    // 查询要生成的分镜
    const { data: shots, error: shotsError } = await supabase
      .from('project_shots')
      .select('*')
      .eq('project_id', projectId)
      .eq('user_id', user.id)
      .in('id', shot_ids)
      .in('status', ['draft', 'failed']) // 只能生成 draft 或 failed 状态的分镜

    if (shotsError || !shots || shots.length === 0) {
      return NextResponse.json(
        { success: false, error: 'NOT_FOUND', message: '没有找到可生成的分镜' },
        { status: 404 }
      )
    }

    // 估算总成本
    const totalCost = shots.reduce((sum, shot) => {
      const orientation = shot.aspect_ratio === '9:16' ? 'portrait' : 'landscape'
      const baseCost = 5 // 基础成本
      const orientationMultiplier = orientation === 'landscape' ? 1.5 : 1
      return sum + Math.ceil(shot.duration * baseCost * orientationMultiplier)
    }, 0)

    // 检查用户积分余额
    const { data: creditAccount } = await supabase
      .from('credit_accounts')
      .select('balance, reserved')
      .eq('user_id', user.id)
      .single()

    if (!creditAccount) {
      return NextResponse.json(
        { success: false, error: 'NO_CREDIT_ACCOUNT', message: '积分账户不存在' },
        { status: 400 }
      )
    }

    const availableBalance = creditAccount.balance - creditAccount.reserved

    if (availableBalance < totalCost) {
      return NextResponse.json(
        {
          success: false,
          error: 'INSUFFICIENT_BALANCE',
          message: '积分不足',
          available: availableBalance,
          required: totalCost,
        },
        { status: 400 }
      )
    }

    // 批量触发生成（不等待结果）
    const generatePromises = shots.map(async (shot) => {
      try {
        const response = await fetch(
          `${request.nextUrl.origin}/api/projects/${projectId}/shots/${shot.id}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
          }
        )

        const result = await response.json()
        return {
          shot_id: shot.id,
          success: result.success,
          error: result.error,
        }
      } catch (error) {
        console.error(`Failed to generate shot ${shot.id}:`, error)
        return {
          shot_id: shot.id,
          success: false,
          error: 'GENERATE_FAILED',
        }
      }
    })

    // 等待所有生成请求完成（只等待请求发送，不等待生成完成）
    const results = await Promise.allSettled(generatePromises)

    const successCount = results.filter(
      r => r.status === 'fulfilled' && r.value.success
    ).length

    return NextResponse.json({
      success: true,
      data: {
        total: shots.length,
        success: successCount,
        failed: shots.length - successCount,
        estimated_cost: totalCost,
        results: results.map(r =>
          r.status === 'fulfilled' ? r.value : { success: false, error: 'UNKNOWN' }
        ),
      },
      message: `已开始生成 ${successCount}/${shots.length} 个分镜`,
    })
  } catch (error) {
    console.error('POST batch generate API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}

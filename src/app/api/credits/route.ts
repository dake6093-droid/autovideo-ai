import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'

/**
 * GET /api/credits
 * 获取当前用户的积分信息
 */
export async function GET(request: NextRequest) {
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

    // 查询积分账户（只查询需要的字段）
    const { data: account, error: accountError } = await supabase
      .from('credit_accounts')
      .select('user_id, balance, reserved, total_earned, total_consumed')
      .eq('user_id', user.id)
      .maybeSingle()

    if (accountError) {
      console.error('Query credit account error:', accountError)
      return NextResponse.json(
        { success: false, error: 'QUERY_FAILED', message: '查询积分账户失败' },
        { status: 500 }
      )
    }

    // 如果没有积分账户，返回默认值
    if (!account) {
      return NextResponse.json({
        success: true,
        data: {
          balance: 0,
          reserved: 0,
          available: 0,
          total_earned: 0,
          total_consumed: 0,
        },
      })
    }

    // 计算可用余额
    const available = account ? account.balance - account.reserved : 0

    return NextResponse.json({
      success: true,
      data: {
        balance: account?.balance || 0,
        reserved: account?.reserved || 0,
        available,
        total_earned: account?.total_earned || 0,
        total_consumed: account?.total_consumed || 0,
      },
    })
  } catch (error) {
    console.error('GET credits API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}

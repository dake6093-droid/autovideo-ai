import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'

/**
 * GET /api/credits/transactions
 * 获取当前用户的积分流水记录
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

    // 获取查询参数
    const { searchParams } = new URL(request.url)
    const limit = parseInt(searchParams.get('limit') || '50')
    const offset = parseInt(searchParams.get('offset') || '0')
    const type = searchParams.get('type') // reserve, capture, release, topup

    // 构建查询
    let query = supabase
      .from('credit_transactions')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1)

    if (type) {
      query = query.eq('type', type)
    }

    const { data: transactions, error, count } = await query

    if (error) {
      console.error('Query transactions error:', error)
      return NextResponse.json(
        { success: false, error: 'QUERY_FAILED', message: '查询积分流水失败' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      data: {
        transactions: transactions || [],
        total: count || 0,
        limit,
        offset,
      },
    })
  } catch (error) {
    console.error('GET transactions API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}

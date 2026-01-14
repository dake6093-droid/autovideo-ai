import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'

/**
 * GET /api/debug/credits
 * 调试积分账户信息
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = await createSupabaseServer()
    const serviceSupabase = createServiceRoleClient()

    // 获取当前用户
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: 'UNAUTHORIZED', message: '请先登录' },
        { status: 401 }
      )
    }

    // 查询所有积分账户（使用service role）
    const { data: allAccounts, error: allError } = await serviceSupabase
      .from('credit_accounts')
      .select('*')

    // 查询当前用户的积分账户
    const { data: userAccount, error: userError } = await supabase
      .from('credit_accounts')
      .select('*')
      .eq('user_id', user.id)

    return NextResponse.json({
      success: true,
      debug: {
        currentUser: {
          id: user.id,
          email: user.email,
        },
        allAccountsCount: allAccounts?.length || 0,
        allAccounts: allAccounts || [],
        userAccountsCount: userAccount?.length || 0,
        userAccounts: userAccount || [],
        userError: userError?.message || null,
      },
    })
  } catch (error: any) {
    console.error('Debug credits API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: error.message, stack: error.stack },
      { status: 500 }
    )
  }
}

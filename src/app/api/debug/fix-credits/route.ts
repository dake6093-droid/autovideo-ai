import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'

/**
 * POST /api/debug/fix-credits
 * 修正测试账号积分充值
 */
export async function POST(request: NextRequest) {
  try {
    const serviceSupabase = createServiceRoleClient()

    // 执行修正SQL
    const { data, error } = await serviceSupabase.rpc('exec_sql', {
      sql: `
        DO $$
        DECLARE
            v_user_id UUID;
            v_credit_id UUID;
            v_new_balance INT;
        BEGIN
            -- 查找用户 ID
            SELECT id INTO v_user_id
            FROM auth.users
            WHERE email = '374990834@qq.com';

            IF v_user_id IS NULL THEN
                RAISE EXCEPTION '用户 374990834@qq.com 不存在';
            END IF;

            -- 检查是否已有积分记录
            SELECT id INTO v_credit_id
            FROM public.credit_accounts
            WHERE user_id = v_user_id;

            IF v_credit_id IS NOT NULL THEN
                -- 更新现有积分余额
                UPDATE public.credit_accounts
                SET
                    balance = balance + 10000,
                    total_earned = total_earned + 10000,
                    updated_at = NOW()
                WHERE id = v_credit_id;

                -- 获取更新后的余额
                SELECT balance INTO v_new_balance
                FROM public.credit_accounts
                WHERE id = v_credit_id;

                -- 记录充值交易
                INSERT INTO public.credit_transactions (
                    user_id,
                    idempotency_key,
                    type,
                    amount,
                    balance_after,
                    reserved_after,
                    reference_type,
                    reference_id,
                    status,
                    metadata,
                    created_at,
                    completed_at
                ) VALUES (
                    v_user_id,
                    'test_topup_fix_' || EXTRACT(EPOCH FROM NOW())::TEXT,
                    'topup',
                    10000,
                    v_new_balance,
                    (SELECT reserved FROM public.credit_accounts WHERE id = v_credit_id),
                    'test_topup',
                    v_user_id::TEXT,
                    'completed',
                    jsonb_build_object('reason', '测试账号充值修正'),
                    NOW(),
                    NOW()
                );
            ELSE
                -- 创建新的积分记录
                INSERT INTO public.credit_accounts (
                    user_id,
                    balance,
                    reserved,
                    total_earned,
                    total_consumed,
                    created_at,
                    updated_at
                ) VALUES (
                    v_user_id,
                    10000,
                    0,
                    10000,
                    0,
                    NOW(),
                    NOW()
                )
                RETURNING id INTO v_credit_id;

                -- 记录充值交易
                INSERT INTO public.credit_transactions (
                    user_id,
                    idempotency_key,
                    type,
                    amount,
                    balance_after,
                    reserved_after,
                    reference_type,
                    reference_id,
                    status,
                    metadata,
                    created_at,
                    completed_at
                ) VALUES (
                    v_user_id,
                    'test_topup_fix_' || EXTRACT(EPOCH FROM NOW())::TEXT,
                    'topup',
                    10000,
                    10000,
                    0,
                    'test_topup',
                    v_user_id::TEXT,
                    'completed',
                    jsonb_build_object('reason', '测试账号初始充值修正'),
                    NOW(),
                    NOW()
                );
            END IF;
        END $$;
      `
    })

    if (error) {
      // 尝试直接使用SQL执行
      const { data: accountData, error: accountError } = await serviceSupabase
        .from('credit_accounts')
        .select('*')
        .eq('user_id', 'placeholder') // 这会失败，但我们只是想测试连接

      return NextResponse.json({
        success: false,
        message: 'RPC方法不可用，尝试直接操作...',
        error: error.message,
        hint: '请在Supabase Dashboard中执行migration 018'
      })
    }

    return NextResponse.json({
      success: true,
      message: '积分充值成功',
      data
    })
  } catch (error: any) {
    console.error('Fix credits API error:', error)
    return NextResponse.json(
      {
        success: false,
        error: 'INTERNAL_ERROR',
        message: error.message,
        hint: '请在Supabase Dashboard中执行migration 018'
      },
      { status: 500 }
    )
  }
}

/**
 * GET /api/debug/fix-credits
 * 获取修正说明
 */
export async function GET(request: NextRequest) {
  return NextResponse.json({
    success: true,
    message: '积分修正说明',
    instructions: {
      problem: '之前的migration 017使用了错误的表名 user_credits，实际表名是 credit_accounts',
      solution: '请在Supabase Dashboard SQL Editor中执行migration 018',
      migrationFile: 'supabase/migrations/018_fix_test_credits.sql',
      email: '374990834@qq.com',
      amount: 10000
    }
  })
}

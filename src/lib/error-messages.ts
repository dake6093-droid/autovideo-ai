/**
 * 错误消息中文化工具
 *
 * 将技术性错误代码转换为用户友好的中文提示
 */

export interface ErrorDetails {
  code?: string
  message: string
  details?: unknown
}

/**
 * 错误代码到中文消息的映射
 */
const ERROR_MESSAGE_MAP: Record<string, { message: string; suggestion?: string }> = {
  // 认证相关
  'UNAUTHORIZED': {
    message: '请先登录',
    suggestion: '登录后即可使用此功能',
  },
  'AUTH_SESSION_MISSING': {
    message: '登录已过期',
    suggestion: '请重新登录后继续',
  },
  'NETWORK_TIMEOUT': {
    message: '连接超时',
    suggestion: '请检查网络连接后重试',
  },
  'NETWORK_ERROR': {
    message: '网络连接失败',
    suggestion: '请稍后重试',
  },

  // 积分相关
  'INSUFFICIENT_BALANCE': {
    message: '积分不足',
    suggestion: '请充值后再试',
  },
  'RESERVE_FAILED': {
    message: '积分预留失败',
    suggestion: '请稍后重试',
  },

  // 视频生成相关
  'YUNWU_API_ERROR': {
    message: '视频生成服务繁忙',
    suggestion: '请稍后再试',
  },
  'COST_CALCULATION_FAILED': {
    message: '无法计算生成成本',
    suggestion: '请稍后重试',
  },
  'CREATE_FAILED': {
    message: '创建任务失败',
    suggestion: '请稍后重试',
  },
  'INSERT_FAILED': {
    message: '保存任务失败',
    suggestion: '请稍后重试',
  },
  'INVALID_INPUT': {
    message: '输入内容有误',
    suggestion: '请检查输入后重试',
  },
  'INVALID_DURATION': {
    message: '时长设置无效',
    suggestion: '时长需在 1-60 秒之间',
  },
  'INVALID_ORIENTATION': {
    message: '画面比例无效',
    suggestion: '请选择横屏或竖屏',
  },
  'INVALID_SIZE': {
    message: '分辨率设置无效',
    suggestion: '请选择有效的分辨率',
  },

  // 角色相关
  'INVALID_SOURCE_TYPE': {
    message: '来源类型无效',
    suggestion: '请选择视频或任务作为来源',
  },
  'NOT_FOUND': {
    message: '未找到相关内容',
    suggestion: '请刷新页面后重试',
  },

  // 通用错误
  'INTERNAL_ERROR': {
    message: '服务暂时不可用',
    suggestion: '请稍后重试',
  },
  'QUERY_FAILED': {
    message: '查询数据失败',
    suggestion: '请刷新页面后重试',
  },
  'UPDATE_FAILED': {
    message: '更新失败',
    suggestion: '请稍后重试',
  },
  'DELETE_FAILED': {
    message: '删除失败',
    suggestion: '请稍后重试',
  },
}

/**
 * HTTP 状态码对应的中文消息
 */
const HTTP_STATUS_MAP: Record<number, { message: string; suggestion?: string }> = {
  400: { message: '请求参数有误', suggestion: '请检查输入后重试' },
  401: { message: '请先登录', suggestion: '登录后即可使用此功能' },
  403: { message: '没有操作权限', suggestion: '请联系客服' },
  404: { message: '未找到相关内容', suggestion: '请刷新页面后重试' },
  429: { message: '操作过于频繁', suggestion: '请稍后再试' },
  500: { message: '服务暂时不可用', suggestion: '请稍后重试' },
  502: { message: '网关错误', suggestion: '请稍后重试' },
  503: { message: '服务维护中', suggestion: '请稍后再试' },
  504: { message: '请求超时', suggestion: '请稍后重试' },
}

/**
 * 将 API 错误转换为用户友好的中文消息
 */
export function getLocalizedError(error: ErrorDetails): { message: string; suggestion?: string } {
  const { code, message } = error

  // 优先使用错误代码映射
  if (code && ERROR_MESSAGE_MAP[code]) {
    return ERROR_MESSAGE_MAP[code]
  }

  // 尝试从原始消息中匹配
  const upperMessage = message.toUpperCase()
  for (const [key, value] of Object.entries(ERROR_MESSAGE_MAP)) {
    if (upperMessage.includes(key) || upperMessage.includes(key.replace('_', ' '))) {
      return value
    }
  }

  // 默认通用错误
  return {
    message: '操作失败',
    suggestion: '请稍后重试',
  }
}

/**
 * 根据 HTTP 状态码获取错误消息
 */
export function getHttpErrorMessage(status: number): { message: string; suggestion?: string } {
  return HTTP_STATUS_MAP[status] || {
    message: '请求失败',
    suggestion: '请稍后重试',
  }
}

/**
 * 格式化完整错误信息（用于 Toast 或 Alert）
 */
export function formatErrorMessage(error: ErrorDetails | string): string {
  if (typeof error === 'string') {
    return error
  }

  const localized = getLocalizedError(error)
  return localized.message
}

/**
 * 格式化完整错误信息（包含建议）
 */
export function formatErrorWithSuggestion(error: ErrorDetails | string): string {
  if (typeof error === 'string') {
    return error
  }

  const localized = getLocalizedError(error)
  let result = localized.message

  if (localized.suggestion) {
    result += `\n${localized.suggestion}`
  }

  return result
}

#!/bin/bash

# AutoVideo AI 一键启动脚本
# 用于启动开发服务器，供局域网访问

echo "========================================"
echo "  AutoVideo AI 项目启动脚本"
echo "========================================"
echo ""

# 获取脚本所在目录
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$SCRIPT_DIR"

# 1. 清理所有旧的 Node.js 进程
echo "🔄 清理旧进程..."
pkill -f "next dev" 2>/dev/null
pkill -f "node.*next" 2>/dev/null

# 清理可能占用端口的进程
lsof -ti:3000 | xargs kill -9 2>/dev/null
lsof -ti:3001 | xargs kill -9 2>/dev/null
lsof -ti:3002 | xargs kill -9 2>/dev/null

# 等待进程完全退出
sleep 2

# 2. 清理 Next.js 锁文件
echo "🔓 清理锁文件..."
rm -rf .next/dev/lock 2>/dev/null

# 3. 启动开发服务器
echo "🚀 启动开发服务器..."
echo ""

# 在后台启动服务器
npm run dev > /tmp/autovideo-dev.log 2>&1 &
DEV_PID=$!

# 等待服务器启动
echo "⏳ 等待服务器启动..."
sleep 8

# 4. 检查服务器状态
if ps -p $DEV_PID > /dev/null; then
    # 从日志中提取端口信息
    PORT=$(grep -o "Network:.*http://.*:[0-9]*" /tmp/autovideo-dev.log | head -1 | grep -o "[0-9]*$")
    IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || echo "192.168.10.104")

    if [ -z "$PORT" ]; then
        PORT=3000
    fi

    echo ""
    echo "========================================"
    echo "  ✅ 项目启动成功！"
    echo "========================================"
    echo ""
    echo "  本地访问地址："
    echo "    http://localhost:$PORT"
    echo ""
    echo "  局域网访问地址（给朋友用）："
    echo "    http://$IP:$PORT"
    echo ""
    echo "  按 Ctrl+C 停止服务"
    echo ""
    echo "========================================"
    echo ""

    # 持续显示日志（按 Ctrl+C 可停止）
    tail -f /tmp/autovideo-dev.log
else
    echo ""
    echo "❌ 启动失败！请检查错误日志："
    cat /tmp/autovideo-dev.log
    exit 1
fi

#!/bin/bash
# 智慧种植管理系统 V1.1 —— 云端自动部署
#
# 【隔离原则（最重要）】
# 本脚本只操作 V1.1 自己的 compose 项目：目录 /opt/yuanxingtu/deploy，
# 项目名 v11（compose 文件里的 name: v11）。
# strawberry 项目的 /opt/strawberry/deploy（项目名 deploy）完全不动：
# 容器、网络、卷、compose 文件各是各的，docker compose 按项目名隔离。
#
# 【失败处理】
#   镜像构建失败 → set -e 直接中止 → 线上仍是旧容器，不受影响
#   容器启动失败 → 同上
#
# 【数据库保护】
#   运行时库 server/data/yuanxingtu.db 被 .gitignore 排除，
#   git checkout -f 不会覆盖它；这里额外再备份一份到 .bak/（保留最近 7 份）。
set -eu

WORKTREE=/opt/yuanxingtu
export GIT_DIR=/srv/yuanxingtu.git
# 日志放在 /opt/yuanxingtu/deploy/（ubuntu 可写）；/srv 是 root 属主，
# 钩子以 ubuntu 身份跑 → 写 /srv 会静默失败（2026-12-21 实测踩过）
LOG=/opt/yuanxingtu/deploy/deploy.log
REF=${1:-master}

exec > >(tee -a "$LOG") 2>&1

echo ""
echo "=== $(date '+%Y-%m-%d %H:%M:%S %Z') v11 deploy start (ref=$REF) ==="

# ---------- 检出代码 ----------
git --work-tree="$WORKTREE" checkout -f "$REF"

# ---------- 备份运行时库 ----------
cd "$WORKTREE"
mkdir -p server/data/.bak
STAMP=$(date +%Y%m%d-%H%M%S)
if [ -f server/data/yuanxingtu.db ]; then
  cp server/data/yuanxingtu.db "server/data/.bak/yuanxingtu.$STAMP.db"
  ls -t server/data/.bak/*.db 2>/dev/null | tail -n +8 | xargs -r rm -f
  echo "db backup -> server/data/.bak/yuanxingtu.$STAMP.db"
fi

# ---------- 构建 + 启动（只动 v11 项目） ----------
cd "$WORKTREE/deploy"
sudo docker compose build v11-api
sudo docker compose up -d v11-api

sleep 8
# 健康检查走 nginx 容器（容器端口只 expose 不映射到宿主，宿主直连不通）
sudo docker exec deploy-nginx-1 curl -s -m 10 -o /dev/null \
  -w "v11 health -> %{http_code}\n" https://v11.sqxzm.cn/api/health || true

echo "=== deploy done ==="

#!/usr/bin/env bash
# 生产热修（局部 Web）：其他出库「领用人」服务端关键词搜索
# 不执行 deploy.sh prod update、不推 kuaigeyun-dist、不拉全量 develop。
#
# 前提：本机已用含 fix(frontend) 8814840e9 的源码构建 riveredge-frontend/dist（npm run build:16g）。
#
# 本机用法（Git Bash，SSH 密码请 export SSHPASS，勿写入仓库）：
#   SSH="/c/Windows/System32/OpenSSH/ssh.exe"
#   SCP="/c/Windows/System32/OpenSSH/scp.exe"
#   export SSHPASS='…'
#   LOCAL_DIST=/f/dev/riveredge/riveredge-frontend/dist
#   ./fast-deploy/scripts/prod_hotfix_other_outbound_user_picker.sh
#
# 生产 dist 目录默认：/home/ubuntu/kuaigeyun/riveredge-frontend/dist

set -euo pipefail

SSH="${SSH:-/c/Windows/System32/OpenSSH/ssh.exe}"
SCP="${SCP:-/c/Windows/System32/OpenSSH/scp.exe}"
SSH_PORT="${SSH_PORT:-21317}"
SSH_USER="${SSH_USER:-ubuntu}"
SSH_HOST="${SSH_HOST:-erp.lzh-tech.com}"
REMOTE_DIST="${REMOTE_DIST:-/home/ubuntu/kuaigeyun/riveredge-frontend/dist}"
LOCAL_DIST="${LOCAL_DIST:-}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
if [ -z "$LOCAL_DIST" ]; then
  LOCAL_DIST="$ROOT/riveredge-frontend/dist"
fi

SOURCE_COMMIT_SHORT="${SOURCE_COMMIT_SHORT:-8814840e9}"
# Vite 懒加载 chunk（其他出库页）
OTHER_OUTBOUND_CHUNK="index-Dm0dXAHb.js"
# 快制造路由表（若生产仍引用旧 chunk 名，需一并覆盖）
KUAIZHIZAO_ROUTES_CHUNK="index-CJneDMPs.js"
# 工作台更新日志（可选，不影响搜索功能）
PLATFORM_UPDATE_LOG_CHUNK="platformUpdateLog-DJGzi2BA.js"

die() { echo "ERROR: $*" >&2; exit 1; }

[ -d "$LOCAL_DIST/assets/js" ] || die "缺少本地 dist: $LOCAL_DIST"
[ -f "$LOCAL_DIST/assets/js/$OTHER_OUTBOUND_CHUNK" ] || die "本地无 $OTHER_OUTBOUND_CHUNK，请先在本机构建"

remote_run() {
  if [ -n "${SSHPASS:-}" ] && command -v sshpass >/dev/null 2>&1; then
    sshpass -e "$SSH" -p "$SSH_PORT" -o StrictHostKeyChecking=accept-new "$SSH_USER@$SSH_HOST" "$@"
  else
    "$SSH" -p "$SSH_PORT" -o StrictHostKeyChecking=accept-new "$SSH_USER@$SSH_HOST" "$@"
  fi
}

remote_scp() {
  local src="$1" dest="$2"
  if [ -n "${SSHPASS:-}" ] && command -v sshpass >/dev/null 2>&1; then
    sshpass -e "$SCP" -P "$SSH_PORT" -o StrictHostKeyChecking=accept-new "$src" "$SSH_USER@$SSH_HOST:$dest"
  else
    "$SCP" -P "$SSH_PORT" -o StrictHostKeyChecking=accept-new "$src" "$SSH_USER@$SSH_HOST:$dest"
  fi
}

echo "热修 · other-outbound 领用人远程搜索 · 源提交 ${SOURCE_COMMIT_SHORT}"
echo "本地 dist: $LOCAL_DIST"
echo "远端 dist: $REMOTE_DIST"

remote_run "test -d '$REMOTE_DIST/assets/js'" || die "远端不存在 $REMOTE_DIST/assets/js"

prod_refs="$(remote_run "grep -o 'index-[A-Za-z0-9_-]*\\.js' '$REMOTE_DIST/assets/js/$KUAIZHIZAO_ROUTES_CHUNK' 2>/dev/null | grep -i dm0 || true")"
need_routes=0
if ! remote_run "grep -q 'Dm0dXAHb' '$REMOTE_DIST/assets/js/$KUAIZHIZAO_ROUTES_CHUNK' 2>/dev/null"; then
  need_routes=1
  echo "WARN: 生产路由 chunk 未引用 Dm0dXAHb（当前: ${prod_refs:-未知}），将同步 $KUAIZHIZAO_ROUTES_CHUNK + index.html"
fi

FILES=(
  "assets/js/$OTHER_OUTBOUND_CHUNK"
)
for ext in "" ".gz" ".br"; do
  f="assets/js/$OTHER_OUTBOUND_CHUNK$ext"
  [ -f "$LOCAL_DIST/$f" ] && FILES+=("$f")
done

if [ "$need_routes" = 1 ]; then
  FILES+=("assets/js/$KUAIZHIZAO_ROUTES_CHUNK")
  for ext in "" ".gz" ".br"; do
    f="assets/js/$KUAIZHIZAO_ROUTES_CHUNK$ext"
    [ -f "$LOCAL_DIST/$f" ] && FILES+=("$f")
  done
  [ -f "$LOCAL_DIST/index.html" ] && FILES+=("index.html")
fi

if [ "${SYNC_PLATFORM_UPDATE_LOG:-0}" = "1" ]; then
  FILES+=("assets/js/$PLATFORM_UPDATE_LOG_CHUNK")
  for ext in "" ".gz" ".br"; do
    f="assets/js/$PLATFORM_UPDATE_LOG_CHUNK$ext"
    [ -f "$LOCAL_DIST/$f" ] && FILES+=("$f")
  done
fi

backup_ts="$(date +%Y%m%d%H%M%S)"
remote_run "mkdir -p '$REMOTE_DIST/.hotfix-backup-$backup_ts'"
for rel in "${FILES[@]}"; do
  remote_run "test -f '$REMOTE_DIST/$rel' && cp '$REMOTE_DIST/$rel' '$REMOTE_DIST/.hotfix-backup-$backup_ts/' || true"
done

for rel in "${FILES[@]}"; do
  [ -f "$LOCAL_DIST/$rel" ] || { echo "跳过（本地无）: $rel"; continue; }
  echo "上传: $rel"
  remote_scp "$LOCAL_DIST/$rel" "$REMOTE_DIST/$rel"
done

echo "OK: 已覆盖 ${#FILES[@]} 个文件。备份: $REMOTE_DIST/.hotfix-backup-$backup_ts"
echo "验收: PC 其他出库 → 新建/编辑 → 领用人输入姓名/工号应远程搜索；强刷 Ctrl+F5。"
echo "说明: 未动后端、未 install-web-dist 全量、未推 develop 上其它未提交改动。"
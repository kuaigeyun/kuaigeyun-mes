#!/usr/bin/env bash
# 推送主仓源码。AOCI 默认不阻塞发版热路径。
#
# Usage: ./fast-deploy/push.sh [remote] [branch]
#
# 环境变量：
#   PUSH_WITH_AOCI=1   先 publish.aoci.sh 再 push 源码（显式需要时才开）
#   默认：只 git push 源码；认知索引延后执行 ./fast-deploy/publish.aoci.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_ROOT"

REMOTE="${1:-origin}"
BRANCH="${2:-$(git rev-parse --abbrev-ref HEAD)}"

git rev-parse --verify "refs/heads/$BRANCH" >/dev/null
git rev-parse --verify "$REMOTE/$BRANCH" >/dev/null 2>&1 || {
  echo "错误: ${REMOTE}/${BRANCH} 不存在，请先 fetch 或检查参数。" >&2
  exit 1
}

if [ -n "$(git status --porcelain --untracked-files=all)" ]; then
  echo "错误: 源码工作区有未提交改动，请先 commit。" >&2
  exit 1
fi

if [ "${PUSH_WITH_AOCI:-0}" = "1" ]; then
  echo "PUSH_WITH_AOCI=1：先发布 AOCI 正式资产..."
  BUILD_WEB_SKIP_PULL=1 ./fast-deploy/publish.aoci.sh
else
  echo "跳过 AOCI 发布（发版热路径）。需要时再执行: ./fast-deploy/publish.aoci.sh"
  echo "或: PUSH_WITH_AOCI=1 ./fast-deploy/push.sh"
fi

echo "推送主仓源码 ${REMOTE}/${BRANCH}..."
git push "$REMOTE" "HEAD:$BRANCH"
echo "完成: 主仓已推送${PUSH_WITH_AOCI:+；AOCI 已同步}。"

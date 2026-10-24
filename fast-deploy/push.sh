#!/usr/bin/env bash
# Push source and the formal AOCI repository as one release action.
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

echo "发布 AOCI 正式资产..."
BUILD_WEB_SKIP_PULL=1 ./fast-deploy/publish.aoci.sh

echo "推送主仓源码 ${REMOTE}/${BRANCH}..."
git push "$REMOTE" "HEAD:$BRANCH"
echo "完成: 主仓与 kuaigeyun-aoci 已同步推送。"

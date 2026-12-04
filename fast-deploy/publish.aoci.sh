#!/usr/bin/env bash
# 将主仓工作区 AOCI 正式资产发布到 kuaigeyun-aoci（主仓不再 git 跟踪 aoci.txt 等）。
# 发布分支 = 当前分支的上游（develop → aoci develop，prod → aoci prod）。
# 工作区的 AOCI 资产须与当前检出的代码对应：切到另一分支发布前先 ./fast-deploy/deploy.sh install-aoci。
#
# 前置：aoci_maintain / aoci_update_entry 已完成；源码已 commit（除 AOCI 文件外工作区干净）。
# 发版热路径：先 build.web / git push；本脚本可延后执行，不阻塞业务发布。
# Usage: ./fast-deploy/publish.aoci.sh [提交说明]
# 若要 push 时串联 AOCI：PUSH_WITH_AOCI=1 ./fast-deploy/push.sh
#
# 环境变量：
#   AOCI_SKIP_PUBLISH=1   仅校验资产存在，不推送
#   BUILD_WEB_SKIP_PULL=1 与 build.web.sh 相同：拒绝落后时 pull

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
export DEPLOY_MODE=dev
# shellcheck source=lib/build_web_git.sh
source "$SCRIPT_DIR/lib/build_web_git.sh"
# shellcheck source=lib/common.sh
source "$SCRIPT_DIR/lib/common.sh"
# shellcheck source=lib/aoci_repo.sh
source "$SCRIPT_DIR/lib/aoci_repo.sh"

cd "$PROJECT_ROOT" || exit 1

git rev-parse --is-inside-work-tree >/dev/null
build_web_assert_no_rebase

CURRENT_BRANCH=$(git rev-parse --abbrev-ref HEAD)
git rev-parse @{u} >/dev/null 2>&1 || {
  echo "错误: 当前分支未配置上游。"
  exit 1
}

UPSTREAM_REF="$(git rev-parse --abbrev-ref '@{upstream}')"
UPSTREAM_REMOTE="${UPSTREAM_REF%%/*}"
UPSTREAM_BRANCH="${UPSTREAM_REF#*/}"

git fetch "$UPSTREAM_REMOTE" "$UPSTREAM_BRANCH"
BEHIND=$(git rev-list --count HEAD.."@{upstream}")
echo "分支 ${CURRENT_BRANCH} | 上游 ${UPSTREAM_REF} | 落后 ${BEHIND}"

if [ "${BEHIND}" != "0" ]; then
  if [ "${BUILD_WEB_SKIP_PULL:-0}" = "1" ]; then
    echo "错误: 本地落后于 ${UPSTREAM_REF}，请先 pull。"
    exit 1
  fi
  build_web_assert_source_tree_committed
  git pull --no-rebase "$UPSTREAM_REMOTE" "$UPSTREAM_BRANCH" || exit 1
fi

build_web_assert_source_tree_committed

SOURCE_COMMIT_FULL=$(git rev-parse HEAD)
SOURCE_COMMIT=$(git rev-parse --short HEAD)
USER_MSG=${1:-}

if [ "${AOCI_SKIP_PUBLISH:-0}" = "1" ]; then
  aoci_assert_formal_assets_present "$PROJECT_ROOT"
  echo "AOCI_SKIP_PUBLISH=1：资产校验通过，未推送。"
  exit 0
fi

publish_aoci_to_repo "$UPSTREAM_BRANCH" "$SOURCE_COMMIT_FULL" "$SOURCE_COMMIT" "$USER_MSG" || exit 1
echo "完成: AOCI 已发布到 kuaigeyun-aoci（源码请使用 ./fast-deploy/push.sh 一起推送）"

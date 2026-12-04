#!/usr/bin/env bash
# 构建 riveredge-frontend，发布到 kuaigeyun-dist（仓根即 index.html/assets），主仓不再提交 dist。
#
# 流程：fetch 上游 → 落后则 pull --no-rebase → 校验源码已 commit → npm build
#       → 推送到 sibling ../kuaigeyun-dist（或 deploy.env 配置的 WEB_DIST_REPO_*）的**上游同名分支**
#
# 版本渠道：在 develop 分支构建 → dist 仓 develop（开发版）；在 prod 分支构建 → dist 仓 prod（生产版）。
# 发布分支取当前分支的上游，与发版机 deploy.env 的 GIT_BRANCH 无关。
#
# dist 仓体积：每次发布后该分支只保留最近 WEB_DIST_KEEP_BUILDS（默认 1）次提交，超出即把历史改写成
# 无父链并强推（带 lease），旧产物移出历史；发版机本地保留 backup/dist-prev 以便回退上一版。
# 详见 lib/common.sh 的 web_dist_trim_history。
#
# 生产机 update：git pull 主仓源码 + sync kuaigeyun-dist → riveredge-frontend/dist（见 cmd_ensure_frontend_dist）
#
# Usage: ./fast-deploy/build.web.sh [dist 提交说明]
#
# 环境变量：
#   WEB_DIST_KEEP_BUILDS=N          dist 仓每个分支只保留最近 N 次发布（默认 1）
#   BUILD_WEB_SKIP_PULL=1           跳过「落后则自动 merge 拉取」（仅调试）
#   BUILD_WEB_SKIP_DIST_PUBLISH=1   只构建不推 dist 仓（本地验证）
#   BUILD_WEB_SKIP_NPM_BUILD=1      跳过 npm（沿用已有 riveredge-frontend/dist，仅发布 dist 仓）
#   BUILD_WEB_SKIP_PRECOMPRESS=1    跳过 vite .gz/.br 预压缩（加快构建；Caddy 仍可 on-the-fly encode）
#   BUILD_WEB_LEGACY_MAIN_DIST=1    旧行为：filter-repo + 在主仓提交 dist（不推荐）
#
# 注意：本脚本不跑 AOCI。发版热路径为 commit → build.web → push 源码；AOCI 延后见 publish.aoci.sh。

set -euo pipefail
export NODE_OPTIONS="--max-old-space-size=16384"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
# shellcheck source=lib/build_web_git.sh
source "$SCRIPT_DIR/lib/build_web_git.sh"
export DEPLOY_MODE=dev
# shellcheck source=lib/common.sh
source "$SCRIPT_DIR/lib/common.sh"

cd "$PROJECT_ROOT" || exit 1

git rev-parse --is-inside-work-tree >/dev/null

if [ -f "$PROJECT_ROOT/.git/MERGE_HEAD" ]; then
  echo "错误: 当前处于 merge 中，请先完成或 abort merge 后再构建。"
  exit 1
fi
build_web_assert_no_rebase

CURRENT_BRANCH=$(git rev-parse --abbrev-ref HEAD)
git rev-parse @{u} >/dev/null 2>&1 || {
  echo "错误: 当前分支未配置上游。执行: git push -u <remote> ${CURRENT_BRANCH}"
  exit 1
}

UPSTREAM_REF="$(git rev-parse --abbrev-ref '@{upstream}')"
UPSTREAM_REMOTE="${UPSTREAM_REF%%/*}"
UPSTREAM_BRANCH="${UPSTREAM_REF#*/}"

git fetch "$UPSTREAM_REMOTE" "$UPSTREAM_BRANCH"

BEHIND=$(git rev-list --count HEAD.."@{upstream}")
AHEAD=$(git rev-list --count "@{upstream}"..HEAD)
echo "分支 ${CURRENT_BRANCH} | 上游 ${UPSTREAM_REF} | 落后 ${BEHIND} / 未推送 ${AHEAD}"

if [ "${BEHIND}" != "0" ]; then
  if [ "${BUILD_WEB_SKIP_PULL:-0}" = "1" ]; then
    echo "错误: 本地落后于 ${UPSTREAM_REF}，且 BUILD_WEB_SKIP_PULL=1，拒绝构建。"
    exit 1
  fi
  echo "本地落后 ${BEHIND} 个提交，先 git pull --no-rebase 合并上游再构建..."
  build_web_assert_source_tree_committed
  git pull --no-rebase "$UPSTREAM_REMOTE" "$UPSTREAM_BRANCH" || {
    echo "错误: 与上游合并失败，请先手动解决冲突后再执行 build.web.sh。"
    exit 1
  }
  BEHIND=$(git rev-list --count HEAD.."@{upstream}")
  AHEAD=$(git rev-list --count "@{upstream}"..HEAD)
  echo "合并后 | 落后 ${BEHIND} / 未推送 ${AHEAD}"
  if [ "${BEHIND}" != "0" ]; then
    echo "错误: pull 后仍落后于 ${UPSTREAM_REF}，请检查上游配置后重试。"
    exit 1
  fi
fi

SOURCE_COMMIT_FULL=$(git rev-parse HEAD)
SOURCE_COMMIT=$(git rev-parse --short HEAD)
SOURCE_MSG=$(git log -1 --pretty=%s)

echo "构建 Web: ${SOURCE_COMMIT} ${SOURCE_MSG}"

build_web_assert_source_tree_committed

if [ "${BUILD_WEB_LEGACY_MAIN_DIST:-0}" = "1" ]; then
  build_web_strip_dist_from_history
fi

WEB_DIST="$PROJECT_ROOT/riveredge-frontend/dist"
if [ "${BUILD_WEB_SKIP_NPM_BUILD:-0}" = "1" ]; then
  echo "BUILD_WEB_SKIP_NPM_BUILD=1：跳过 npm，使用已有 ${WEB_DIST}"
else
  if [ "${BUILD_WEB_SKIP_AMOUNT_SCAN:-0}" != "1" ]; then
    echo "采购价税契约扫描（scan_purchase_amount_contract）..."
  fi
  cd "$PROJECT_ROOT/riveredge-frontend"
  if [ "${BUILD_WEB_SKIP_AMOUNT_SCAN:-0}" != "1" ]; then
    python scripts/scan_purchase_amount_contract.py --fail-on high || {
      echo "错误: 采购价税契约扫描失败。修复后重试，或仅本地调试 BUILD_WEB_SKIP_AMOUNT_SCAN=1"
      exit 1
    }
  fi
  SYNC_START=$SECONDS
  npm run sync:libredwg
  echo "sync:libredwg 耗时 $((SECONDS - SYNC_START))s"
  BUILD_START=$SECONDS
  npm run build:16g
  echo "vite build:16g 耗时 $((SECONDS - BUILD_START))s"
fi
test -f "$WEB_DIST/index.html"
test -f "$WEB_DIST/login.html"

USER_MSG=${1:-}

if [ "${BUILD_WEB_LEGACY_MAIN_DIST:-0}" = "1" ]; then
  cd "$PROJECT_ROOT"
  git add -f -A riveredge-frontend/dist
  git diff --staged --quiet && {
    echo "错误: dist 无变化，无需提交。"
    exit 1
  }
  if [ -n "$USER_MSG" ]; then
    COMMIT_MSG="$USER_MSG (build-web @ ${SOURCE_COMMIT})"
  else
    COMMIT_MSG="chore: build-web sync (build-web @ ${SOURCE_COMMIT})"
  fi
  git commit -m "$COMMIT_MSG"
  build_web_verify_single_dist_commit || true
  git fetch "$UPSTREAM_REMOTE" "$UPSTREAM_BRANCH"
  BEHIND_AFTER=$(git rev-list --count HEAD.."@{upstream}")
  if [ "${BEHIND_AFTER}" != "0" ]; then
    if [ "${BUILD_WEB_SKIP_PULL:-0}" = "1" ]; then
      echo "错误: 构建后本地落后于 ${UPSTREAM_REF}，且 BUILD_WEB_SKIP_PULL=1，拒绝推送。"
      exit 1
    fi
    echo "构建期间上游前进 ${BEHIND_AFTER} 个提交，推送前再 git pull --no-rebase..."
    git pull --no-rebase "$UPSTREAM_REMOTE" "$UPSTREAM_BRANCH" || {
      echo "错误: 推送前与上游合并失败，请先手动解决冲突。"
      exit 1
    }
  fi
  build_web_push_with_lease "$CURRENT_BRANCH"
  echo "完成（legacy）: 主仓已推送 dist @ ${SOURCE_COMMIT}"
  exit 0
fi

if [ "${BUILD_WEB_SKIP_DIST_PUBLISH:-0}" = "1" ]; then
  echo "BUILD_WEB_SKIP_DIST_PUBLISH=1：已构建 ${WEB_DIST}，跳过 kuaigeyun-dist 发布。"
  exit 0
fi

PUBLISH_START=$SECONDS
publish_web_dist_to_repo "$WEB_DIST" "$UPSTREAM_BRANCH" "$SOURCE_COMMIT_FULL" "$SOURCE_COMMIT" "$USER_MSG" || exit 1
echo "publish kuaigeyun-dist 耗时 $((SECONDS - PUBLISH_START))s"

echo "完成: Web dist 已发布到 kuaigeyun-dist（主仓源码请单独 git push，不含 dist）"
if [ "${AHEAD}" != "0" ] || [ "$(git rev-list --count "@{upstream}"..HEAD)" != "0" ]; then
  echo "提示: 主仓仍有未推送源码提交，请执行: git push ${UPSTREAM_REMOTE} ${CURRENT_BRANCH}"
fi

#!/usr/bin/env bash
# 将 develop 快进到 prod（主仓 + kuaigeyun-dist），供生产机 GIT_BRANCH=prod 拉取。
# 不在此脚本里构建；前端请先 develop 上 build.web.sh，再 promote。
#
# Usage:
#   ./fast-deploy/promote-prod-branch.sh              # 主仓 + dist
#   ./fast-deploy/promote-prod-branch.sh --main-only  # 仅主仓
#   ./fast-deploy/promote-prod-branch.sh --dist-only  # 仅 dist 仓
#   ./fast-deploy/promote-prod-branch.sh --dry-run
#
# 环境变量：GIT_REMOTE（默认 origin）、GIT_PROMOTE_SOURCE（develop）、GIT_PROMOTE_TARGET（prod）

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
# shellcheck source=lib/common.sh
source "$SCRIPT_DIR/lib/common.sh"

SOURCE_BRANCH="${GIT_PROMOTE_SOURCE:-develop}"
TARGET_BRANCH="${GIT_PROMOTE_TARGET:-prod}"
REMOTE="${GIT_REMOTE:-origin}"
DRY_RUN=0
DO_MAIN=1
DO_DIST=1

while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    --main-only) DO_DIST=0 ;;
    --dist-only) DO_MAIN=0 ;;
    -h | --help)
      sed -n '1,12p' "$0"
      exit 0
      ;;
    *)
      echo "未知参数: $1" >&2
      exit 1
      ;;
  esac
  shift
done

# 远程分支 fast-forward：source 必须包含 target 当前 tip（或 target 不存在则创建）
promote_remote_branch() {
  local git_dir="$1" label="$2"
  local src_ref tgt_ref src_sha tgt_sha

  if [ ! -d "$git_dir/.git" ] && [ ! -f "$git_dir/.git" ]; then
    log_error "${label}: 不是 git 仓库 ${git_dir}"
    return 1
  fi

  log_info "${label}: fetch ${REMOTE} …"
  if [ "$DRY_RUN" = 1 ]; then
    echo "[dry-run] git -C ${git_dir} fetch ${REMOTE}"
  else
    git -C "$git_dir" fetch "$REMOTE" --prune || return 1
  fi

  src_ref="${REMOTE}/${SOURCE_BRANCH}"
  tgt_ref="${REMOTE}/${TARGET_BRANCH}"

  if [ "$DRY_RUN" = 1 ]; then
    echo "[dry-run] would promote ${label} ${src_ref} → refs/heads/${TARGET_BRANCH}"
    return 0
  fi

  git -C "$git_dir" rev-parse --verify "$src_ref" >/dev/null 2>&1 || {
    log_error "${label}: 远程分支 ${src_ref} 不存在"
    return 1
  }
  src_sha="$(git -C "$git_dir" rev-parse "$src_ref")"

  if git -C "$git_dir" rev-parse --verify "$tgt_ref" >/dev/null 2>&1; then
    tgt_sha="$(git -C "$git_dir" rev-parse "$tgt_ref")"
    if [ "$tgt_sha" = "$src_sha" ]; then
      log_ok "${label}: prod 已与 develop 相同 @ ${src_sha:0:8}"
      return 0
    fi
    if ! git -C "$git_dir" merge-base --is-ancestor "$tgt_ref" "$src_ref"; then
      log_error "${label}: ${TARGET_BRANCH} 与 ${SOURCE_BRANCH} 已分叉，禁止 fast-forward。"
      log_error "请人工对比 ${tgt_ref} 与 ${src_ref} 后再处理。"
      return 1
    fi
  else
    log_info "${label}: 远程尚无 ${TARGET_BRANCH}，将从 ${SOURCE_BRANCH} 创建"
  fi

  git -C "$git_dir" push "$REMOTE" "${src_sha}:refs/heads/${TARGET_BRANCH}" || {
    log_error "${label}: push ${TARGET_BRANCH} 失败"
    return 1
  }
  log_ok "${label}: ${TARGET_BRANCH} → ${src_sha:0:8}（与 ${SOURCE_BRANCH} 一致）"
}

cd "$PROJECT_ROOT" || exit 1
git rev-parse --is-inside-work-tree >/dev/null

if [ "$DO_MAIN" = 1 ]; then
  promote_remote_branch "$PROJECT_ROOT" "主仓 kuaigeyun" || exit 1
fi

if [ "$DO_DIST" = 1 ]; then
  load_deploy_env 2>/dev/null || true
  dist_path="$(read_deploy_env_value WEB_DIST_REPO_PATH 2>/dev/null || true)"
  [ -n "$dist_path" ] || dist_path="$(_dist_default_repo_path)"
  if [ ! -d "$dist_path" ]; then
    log_warn "未找到 dist 仓 ${dist_path}，跳过（仅 --main-only 或 clone kuaigeyun-dist 后再跑）"
  else
    promote_remote_branch "$dist_path" "Web dist kuaigeyun-dist" || exit 1
  fi
fi

log_ok "完成。生产机 deploy.env 请使用 GIT_BRANCH=${TARGET_BRANCH}、WEB_DIST_GIT_BRANCH=${TARGET_BRANCH}，再执行 update。"

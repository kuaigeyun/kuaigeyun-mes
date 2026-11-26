#!/usr/bin/env bash
# 将 kuaigeyun-dist 当前产物压成单提交并推送（清理历史 build-web 层叠，缓解 Gitee 仓体积）。
#
# 用法（Git Bash，在发版机执行）:
#   ./fast-deploy/scripts/squash_web_dist_history.sh
#   ./fast-deploy/scripts/squash_web_dist_history.sh /path/to/kuaigeyun-dist
#
# 推送 develop 须 force-with-lease；会先推备份分支 backup/dist-squash-YYYYMMDD-HHMM。

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
# shellcheck source=../lib/common.sh
source "$SCRIPT_DIR/../lib/common.sh"

load_deploy_env

dist_path="${1:-$(_dist_default_repo_path)}"
git_path="$(_git_native_path "$dist_path")"

if [ ! -d "$git_path/.git" ]; then
  log_error "非 Git 仓库: ${dist_path}"
  exit 1
fi

branch="$(read_deploy_env_value WEB_DIST_GIT_BRANCH || echo develop)"
url="$(_read_repo_url_or_default WEB_DIST_REPO_URL "$DEFAULT_WEB_DIST_REPO_URL")"
token="$(_web_dist_repo_token)"

_git_cmd -C "$git_path" checkout "$branch" 2>/dev/null || {
  log_error "分支 ${branch} 不存在于 ${dist_path}"
  exit 1
}

source_short=""
if [ -f "$dist_path/dist.meta.json" ]; then
  source_short="$(sed -n 's/.*"source_commit_short"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$dist_path/dist.meta.json" | head -1)"
fi
[ -n "$source_short" ] || source_short="$(_git_cmd -C "$git_path" rev-parse --short HEAD)"

backup_branch="backup/dist-squash-$(date +%Y%m%d-%H%M)"
old_head="$(_git_cmd -C "$git_path" rev-parse HEAD)"

log_info "备份当前 ${branch} → 本地+远程 ${backup_branch} @ ${old_head}"
_git_cmd -C "$git_path" branch -f "$backup_branch" HEAD
clean_url="$(_git_strip_auth_url "$url")"
auth_url="$(_git_auth_url "$clean_url" "$token")"
_git_cmd -C "$git_path" push "$auth_url" "HEAD:refs/heads/${backup_branch}" || {
  log_error "备份分支推送失败，未改写历史"
  exit 1
}

log_info "orphan 压平 ${branch}（保留工作树产物）"
export PROJECT_ROOT="$PROJECT_ROOT"
_git_cmd -C "$git_path" checkout --orphan "dist-squash-tmp"
_git_cmd -C "$git_path" add -A
commit_msg="chore: build-web sync (build-web @ ${source_short}) [dist history squash]"
WEB_DIST_COMMIT_AUTHOR_ARGS=()
_web_dist_git_commit_author_args "$git_path"
if [ ${#WEB_DIST_COMMIT_AUTHOR_ARGS[@]} -eq 0 ]; then
  WEB_DIST_COMMIT_AUTHOR_ARGS=(-c "user.name=Web Dist Publish" -c "user.email=web-dist@kuaigeyun.local")
fi
_git_cmd -C "$git_path" -c core.autocrlf=false -c diff.renames=false "${WEB_DIST_COMMIT_AUTHOR_ARGS[@]}" commit -q -m "$commit_msg"
_git_cmd -C "$git_path" branch -D "$branch" 2>/dev/null || true
_git_cmd -C "$git_path" branch -m "$branch"

log_info "本地 gc..."
_git_cmd -C "$git_path" reflog expire --expire=now --all 2>/dev/null || true
_git_cmd -C "$git_path" gc --prune=now --aggressive 2>/dev/null || _git_cmd -C "$git_path" gc --prune=now 2>/dev/null || true

new_head="$(_git_cmd -C "$git_path" rev-parse --short HEAD)"
log_info "推送 ${branch}（--force-with-lease）@ ${new_head}"
if ! _git_cmd -C "$git_path" push --force-with-lease "$auth_url" "HEAD:refs/heads/${branch}"; then
  log_error "develop 强制推送失败；远程保留 ${backup_branch}，本地已压平"
  exit 1
fi

log_ok "kuaigeyun-dist ${branch} 历史已压平 → ${new_head}；备份 ${backup_branch}"
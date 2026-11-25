#!/usr/bin/env bash
# 生产热修（局部）：采购入库多单 PO 号保存 + 领料/成品 IM 外推单位（禁 kg→004）
# 不执行 deploy.sh prod update / 不 reset 全仓 develop，仅覆盖约定文件并 restart-backend；
# 前端仅在 dist 落后于 ba819ebe6 时，将 kuaigeyun-dist 钉在对应 build-web 提交后 install-web-dist。
#
# 用法（在生产机项目根，如 /home/ubuntu/kuaigeyun）：
#   chmod +x fast-deploy/scripts/prod_hotfix_po_receipt_picking_unit.sh
#   ./fast-deploy/scripts/prod_hotfix_po_receipt_picking_unit.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
export DEPLOY_MODE=prod
# shellcheck source=../lib/common.sh
source "$ROOT/fast-deploy/lib/common.sh"
load_deploy_env

cd "$ROOT"

TARGET_DIST_SHORT="ba819ebe6"
# kuaigeyun-dist: chore: build-web sync (build-web @ ba819ebe6)
PIN_DIST_COMMIT="${PIN_DIST_COMMIT:-2d7973c38da31281534c504b9860d7d93e48c32e}"

BACKEND_FILES=(
  "riveredge-backend/src/core/services/integration/document_push_codes.py"
  "riveredge-backend/src/apps/kuaiconnect/services/document_push/kingdee_production_picking_push_service.py"
  "riveredge-backend/src/apps/kuaiconnect/services/document_push/kingdee_finished_goods_receipt_push_service.py"
)

remote="${GIT_REMOTE:-origin}"
branch="${GIT_BRANCH:-develop}"

log_info "热修开始（不全量 update）· 拉取 ${remote}/${branch}…"
_git_cmd fetch "$remote" "$branch"

for f in "${BACKEND_FILES[@]}"; do
  log_info "检出 ${remote}/${branch} → ${f}"
  _git_cmd checkout "${remote}/${branch}" -- "$f"
done

log_info "重启后端…"
cmd_restart_backend

meta="${FRONTEND_DIR:-$ROOT/riveredge-frontend}/dist/dist.meta.json"
need_dist=0
if [ ! -f "$meta" ]; then
  log_warn "缺少 ${meta}，将安装 Web dist"
  need_dist=1
else
  cur="$(python3 -c "import json; print(json.load(open('${meta}')).get('source_commit_short',''))" 2>/dev/null || echo "")"
  if [ "$cur" != "$TARGET_DIST_SHORT" ]; then
    log_info "当前 Web dist 源提交=${cur:-?}，目标 ${TARGET_DIST_SHORT}，同步 dist 仓…"
    need_dist=1
  else
    log_ok "Web dist 已是 ${TARGET_DIST_SHORT}，跳过前端"
  fi
fi

if [ "$need_dist" = 1 ]; then
  url="$(_read_repo_url_or_default WEB_DIST_REPO_URL "$DEFAULT_WEB_DIST_REPO_URL")"
  path="$(read_deploy_env_value WEB_DIST_REPO_PATH || true)"
  [ -n "$path" ] || path="$(_dist_default_repo_path)"
  dist_branch="$(read_deploy_env_value WEB_DIST_GIT_BRANCH || echo develop)"
  token="$(_web_dist_repo_token)"
  sync_sibling_git_repo "kuaigeyun-dist" "$url" "$path" "$dist_branch" "$token" || exit 1
  _git_cmd -C "$path" fetch origin "$dist_branch"
  if _git_cmd -C "$path" rev-parse --verify "${PIN_DIST_COMMIT}^{commit}" >/dev/null 2>&1; then
    _git_cmd -C "$path" checkout "$PIN_DIST_COMMIT"
  else
  short="$(
      _git_cmd -C "$path" log "origin/${dist_branch}" --oneline 2>/dev/null |
        grep "build-web @ ${TARGET_DIST_SHORT}" |
        head -1 |
        awk '{print $1}'
    )"
    [ -n "$short" ] || {
      log_error "dist 仓未找到 build-web @ ${TARGET_DIST_SHORT}，可设 PIN_DIST_COMMIT"
      exit 1
    }
    _git_cmd -C "$path" checkout "$short"
  fi
  install_web_dist_from_dist_repo "$path" || exit 1
  if declare -f bg_enabled >/dev/null 2>&1 && bg_enabled; then
    bg_sync_all_frontend_slots_from_dist || exit 1
  elif [ -d "${FRONTEND_DIR:-$ROOT/riveredge-frontend}/dist-live" ] && [ ! -L "${FRONTEND_DIR:-$ROOT/riveredge-frontend}/dist-live" ]; then
    log_info "同步 dist-live 与 dist…"
    rsync -a --delete "${FRONTEND_DIR:-$ROOT/riveredge-frontend}/dist/" "${FRONTEND_DIR:-$ROOT/riveredge-frontend}/dist-live/"
  fi
fi

log_ok "热修完成。请验证：① 采购入库多单编辑保存 ② 生产领料确认外推金蝶（液氮 kg 行）"
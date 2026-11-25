#!/usr/bin/env bash
# 生产热修：补 master_data partner_payment_advance（采购/仓储 schema 保存校验）
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
export DEPLOY_MODE=prod
# shellcheck source=../lib/common.sh
source "$ROOT/fast-deploy/lib/common.sh"
load_deploy_env
cd "$ROOT"
remote="${GIT_REMOTE:-origin}"
branch="${GIT_BRANCH:-develop}"
_files=(
  "riveredge-backend/src/apps/master_data/config/partner_payment_advance.py"
  "riveredge-backend/src/apps/master_data/config/partner_settlement_codes.py"
)
_git_cmd fetch "$remote" "$branch"
for f in "${_files[@]}"; do
  _git_cmd checkout "${remote}/${branch}" -- "$f"
done
cmd_restart_backend
log_ok "已部署 partner_payment_advance.py 并重启后端。"
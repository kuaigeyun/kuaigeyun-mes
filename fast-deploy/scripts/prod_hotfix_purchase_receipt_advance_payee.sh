#!/usr/bin/env bash
# 生产热修：采购入库/采购订单「员工垫付」字段（advance_payee_id）
# 症状：编辑采购入库单报错 Unknown keyword argument advance_payee_id for PurchaseReceipt
# 根因：前端与 schema 已带垫付字段，但机上 PurchaseReceipt 模型或库表未升到 1077
#
# 用法（生产机项目根，如 /home/ubuntu/kuaigeyun）：
#   chmod +x fast-deploy/scripts/prod_hotfix_purchase_receipt_advance_payee.sh
#   ./fast-deploy/scripts/prod_hotfix_purchase_receipt_advance_payee.sh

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

BACKEND_FILES=(
  "riveredge-backend/src/apps/kuaizhizao/models/purchase_receipt.py"
  "riveredge-backend/src/apps/kuaizhizao/models/purchase_order.py"
  "riveredge-backend/src/apps/master_data/config/partner_payment_advance.py"
  "riveredge-backend/src/apps/kuaizhizao/schemas/warehouse.py"
  "riveredge-backend/src/apps/kuaizhizao/schemas/purchase.py"
  "riveredge-backend/migrations/models/1077_20261125160000_purchase_advance_payee.py"
)

log_info "热修：采购入库 advance_payee · 拉取 ${remote}/${branch}…"
_git_cmd fetch "$remote" "$branch"

for f in "${BACKEND_FILES[@]}"; do
  log_info "检出 ${remote}/${branch} → ${f}"
  _git_cmd checkout "${remote}/${branch}" -- "$f"
done

log_info "执行数据库迁移（含 1077 purchase_advance_payee）…"
cmd_migrate

log_info "重启后端…"
cmd_restart_backend

log_ok "热修完成。请在生产 Web 再试：编辑并保存一张采购入库单（含付款方式/员工垫付）。"
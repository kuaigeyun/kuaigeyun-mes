#!/usr/bin/env bash
# 生产热修：其他出库「出库类型」写入/回显（schema + 校验 + 更新路径）
# 生产曾手工加列 outbound_type，但代码未含字段 → PUT 丢弃 outbound_type，界面永远保存不成功。
#
# 用法（在生产机项目根 /home/ubuntu/kuaigeyun）：
#   chmod +x fast-deploy/scripts/prod_hotfix_other_outbound_type.sh
#   ./fast-deploy/scripts/prod_hotfix_other_outbound_type.sh
#
# 本机已 push develop 后可在生产机 pull；或按 prod_hotfix_po_receipt_picking_unit.sh 从 origin/develop checkout 下列文件。

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
export DEPLOY_MODE=prod
# shellcheck source=../lib/common.sh
source "$ROOT/fast-deploy/lib/common.sh"
load_deploy_env

cd "$ROOT"

BACKEND_FILES=(
  "riveredge-backend/src/apps/kuaizhizao/constants/other_outbound_type.py"
  "riveredge-backend/src/apps/kuaizhizao/models/other_outbound.py"
  "riveredge-backend/src/apps/kuaizhizao/schemas/warehouse.py"
  "riveredge-backend/src/apps/kuaizhizao/services/warehouse_service.py"
)

remote="${GIT_REMOTE:-origin}"
branch="${GIT_BRANCH:-develop}"

log_info "热修：其他出库 outbound_type（不全量 update）· 拉取 ${remote}/${branch}…"
_git_cmd fetch "$remote" "$branch"

for f in "${BACKEND_FILES[@]}"; do
  log_info "检出 ${remote}/${branch} → ${f}"
  _git_cmd checkout "${remote}/${branch}" -- "$f"
done

log_info "重启后端…"
cmd_restart_backend

log_ok "热修完成。请在 PC 其他出库编辑单：选择「资产出库」或「物料出库」→ 保存 → 重新打开应回显。"
log_info "前端表单强制必选/禁止编辑态清空见 develop 对应提交；若仍见「未填写时按明细…」占位文案，请 install-web-dist 到含 other-outbound-update-outbound-type-r01 的 build。"
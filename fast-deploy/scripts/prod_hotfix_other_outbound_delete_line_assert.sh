#!/usr/bin/env bash
# 生产热修：其他出库编辑删行保存仍报「采购类型/存货类别不符」
# 根因：update_other_outbound 在删行落库前对库内全部明细做 outbound_type 校验（含已删行）。
# 修复：与 develop 一致，仅在明细增删改落库后校验；去掉表头 outbound_type 变更时的前置 assert。
#
# 用法（生产机 /home/ubuntu/kuaigeyun，需能 fetch origin develop 或本机 scp）：
#   chmod +x fast-deploy/scripts/prod_hotfix_other_outbound_delete_line_assert.sh
#   ./fast-deploy/scripts/prod_hotfix_other_outbound_delete_line_assert.sh
#
# 本机定点覆盖（无 git fetch 权限时）：
#   export SSHPASS='…'
#   SSH=/c/Windows/System32/OpenSSH/ssh.exe SCP=/c/Windows/System32/OpenSSH/scp.exe
#   LOCAL_WS=…/riveredge-backend/src/apps/kuaizhizao/services/warehouse_service.py
#   $SCP -P 21317 "$LOCAL_WS" ubuntu@erp.lzh-tech.com:/tmp/warehouse_service.py
#   $SSH -p 21317 ubuntu@erp.lzh-tech.com "sudo cp /tmp/warehouse_service.py …/warehouse_service.py && DEPLOY_MODE=prod ./fast-deploy/deploy.sh prod restart-backend"

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
export DEPLOY_MODE=prod
# shellcheck source=../lib/common.sh
source "$ROOT/fast-deploy/lib/common.sh"
load_deploy_env

cd "$ROOT"

BACKEND_FILE="riveredge-backend/src/apps/kuaizhizao/services/warehouse_service.py"
remote="${GIT_REMOTE:-origin}"
branch="${GIT_BRANCH:-develop}"

log_info "热修：其他出库删行后类型校验 · 拉取 ${remote}/${branch} → ${BACKEND_FILE}"
_git_cmd fetch "$remote" "$branch"
_git_cmd checkout "${remote}/${branch}" -- "$BACKEND_FILE"

if grep -q 'existing_items = await OtherOutboundItem.filter' "$BACKEND_FILE"; then
  log_error "检出文件仍含删行前校验，请确认 develop 已含修复后再执行"
  exit 1
fi

log_info "重启后端…"
cmd_restart_backend

log_ok "热修完成。请在其他出库编辑页删除资产行后保存，应不再引用已删明细拦截。"
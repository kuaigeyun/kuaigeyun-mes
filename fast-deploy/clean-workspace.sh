#!/usr/bin/env bash
# 清理主仓工作区：构建产物、缓存、未入库的过期 scripts/、AOCI 运行时（保留 install 的治理 JSON）。
# 不删：node_modules、.venv、uploads/backups、compose 组装的 Pro 应用目录、deploy.env。
#
# Usage: ./fast-deploy/clean-workspace.sh
#   CLEAN_INCLUDE_NODE=1   同时删除 riveredge-frontend/node_modules（需重新 npm ci）
#   CLEAN_INCLUDE_VENV=1   同时删除 riveredge-backend/.venv（需重新 uv sync）

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT"

rm_rf() {
  for p in "$@"; do
    if [ -e "$p" ] || [ -L "$p" ]; then
      rm -rf "$p"
      echo "removed: $p"
    fi
  done
}

echo "== Web 构建产物 =="
rm_rf \
  riveredge-frontend/dist \
  riveredge-frontend/dist-green \
  riveredge-frontend/dist-blue \
  riveredge-frontend/dist-live \
  riveredge-frontend/src/dist \
  riveredge-frontend/src/dev-dist \
  riveredge-frontend/.vite \
  riveredge-frontend/.expo \
  riveredge-frontend/static/cad-workers

echo "== 测试 / 覆盖率 / 日志 =="
rm_rf \
  .logs \
  htmlcov \
  .coverage \
  .tox \
  riveredge-frontend/e2e/output \
  riveredge-frontend/e2e/.auth \
  riveredge-frontend/e2e/routes.json \
  .playwright-browsers \
  .caddy-data \
  .caddy-config

echo "== fast-deploy 本地生成 =="
# 勿删 fast-deploy/.tools 与 ../riveredge-runtime：便携 node/caddy 与 update 无关
rm_rf fast-deploy/caddy

echo "== 未入库 scripts（运维/一次性，非 riveredge-backend/scripts 白名单） =="
rm_rf \
  scripts \
  fast-deploy/scripts \
  riveredge-backend/src/core/scripts \
  riveredge-backend/src/apps/kuaizhizao/scripts \
  riveredge-backend/src/apps/master_data/scripts \
  riveredge-backend/src/infra/scripts

echo "== Python 缓存 =="
find riveredge-backend -type d -name __pycache__ -prune -exec rm -rf {} + 2>/dev/null || true
find riveredge-backend -type d -name .pytest_cache -prune -exec rm -rf {} + 2>/dev/null || true
find riveredge-backend -type d -name .mypy_cache -prune -exec rm -rf {} + 2>/dev/null || true
find riveredge-backend -type d -name .ruff_cache -prune -exec rm -rf {} + 2>/dev/null || true
echo "pycache/pytest/mypy/ruff caches cleared"

echo "== AOCI 运行时（保留 baseline/config/curation） =="
rm_rf \
  .aoci/ledger.jsonl \
  .aoci/drafts \
  .aoci/transactions \
  .aoci/scope-change \
  .aoci/verify_history \
  .aoci/governance \
  .aoci/hooks \
  .aoci/aoci-source.meta.json
find .aoci -maxdepth 1 -type f -name '*.lock' -delete 2>/dev/null || true
find .aoci -maxdepth 1 -type f -name 'batch*.json' -delete 2>/dev/null || true

if [ "${CLEAN_INCLUDE_NODE:-0}" = "1" ]; then
  echo "== node_modules =="
  rm_rf riveredge-frontend/node_modules riveredge-frontend/.npm
fi
if [ "${CLEAN_INCLUDE_VENV:-0}" = "1" ]; then
  echo "== Python venv =="
  rm_rf riveredge-backend/.venv
fi

echo "完成: clean-workspace（源码与 .env 未动）"

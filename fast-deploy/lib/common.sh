#!/usr/bin/env bash
# RiverEdge fast-deploy 共享库（Linux / macOS / Git Bash）

set -euo pipefail

: "${LOCALAPPDATA:=}"
: "${APPDATA:=}"

FAST_DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROJECT_ROOT="$(cd "$FAST_DEPLOY_DIR/.." && pwd)"
FAST_DEPLOY_CONFIG_DIR="$FAST_DEPLOY_DIR/config"
INSTALL_SCRIPTS_JSON="$FAST_DEPLOY_CONFIG_DIR/install-scripts.json"
BACKEND_DIR="$PROJECT_ROOT/riveredge-backend"
FRONTEND_DIR="$PROJECT_ROOT/riveredge-frontend"
MOBILE_APP_DIR="$PROJECT_ROOT/riveredge-app/mobile"
MOBILE_WEB_DIR="$MOBILE_APP_DIR/web-dist"
ENV_FILE="$BACKEND_DIR/.env"
DEPLOY_ENV_FILE="$FAST_DEPLOY_CONFIG_DIR/deploy.env"
DEPLOY_ENV_EXAMPLE="$FAST_DEPLOY_CONFIG_DIR/deploy.env.example"
LOGS_DIR="$PROJECT_ROOT/.logs"
# Windows 便携 Caddy 唯一落点（fast-deploy 既有目录，不新建仓外文件夹）：
#   fast-deploy/.tools/caddy/caddy.exe
windows_portable_caddy_exe() {
    echo "$FAST_DEPLOY_DIR/.tools/caddy/caddy.exe"
}

caddy_windows_canonical_path_display() {
    caddy_native_path "$(windows_portable_caddy_exe)"
}

caddy_windows_manual_path_hint() {
    echo "$(caddy_windows_canonical_path_display)"
}

CADDY_DIR="$FAST_DEPLOY_DIR/caddy"
CADDYFILE="$CADDY_DIR/Caddyfile"
CADDY_TEMPLATE="$FAST_DEPLOY_DIR/templates/Caddyfile.template"
# 项目 Caddy 管理 API（非默认 2019，避免与 apt caddy.service 冲突；reload 依赖此端口）
CADDY_PROD_ADMIN_ADDR="${CADDY_PROD_ADMIN_ADDR:-127.0.0.1:2018}"
CADDY_DEV_API_ADMIN_ADDR="${CADDY_DEV_API_ADMIN_ADDR:-127.0.0.1:2017}"
SYSTEMD_UNIT_NAME="riveredge.service"
SYSTEMD_UNIT_PATH="/etc/systemd/system/${SYSTEMD_UNIT_NAME}"
SYSTEMD_UNIT_TEMPLATE="$FAST_DEPLOY_DIR/templates/riveredge.service.template"
SYSTEMD_BACKEND_UNIT_NAME="riveredge-backend.service"
SYSTEMD_BACKEND_UNIT_PATH="/etc/systemd/system/${SYSTEMD_BACKEND_UNIT_NAME}"
SYSTEMD_BACKEND_UNIT_TEMPLATE="$FAST_DEPLOY_DIR/templates/riveredge-backend.service.template"
SYSTEMD_TASKIQ_WORKER_UNIT_NAME="riveredge-taskiq-worker.service"
SYSTEMD_TASKIQ_WORKER_UNIT_PATH="/etc/systemd/system/${SYSTEMD_TASKIQ_WORKER_UNIT_NAME}"
SYSTEMD_TASKIQ_WORKER_UNIT_TEMPLATE="$FAST_DEPLOY_DIR/templates/riveredge-taskiq-worker.service.template"
SYSTEMD_TASKIQ_SCHEDULER_UNIT_NAME="riveredge-taskiq-scheduler.service"
SYSTEMD_TASKIQ_SCHEDULER_UNIT_PATH="/etc/systemd/system/${SYSTEMD_TASKIQ_SCHEDULER_UNIT_NAME}"
SYSTEMD_TASKIQ_SCHEDULER_UNIT_TEMPLATE="$FAST_DEPLOY_DIR/templates/riveredge-taskiq-scheduler.service.template"
SYSTEMD_CADDY_UNIT_NAME="riveredge-caddy.service"
SYSTEMD_CADDY_UNIT_PATH="/etc/systemd/system/${SYSTEMD_CADDY_UNIT_NAME}"
SYSTEMD_CADDY_UNIT_TEMPLATE="$FAST_DEPLOY_DIR/templates/riveredge-caddy.service.template"
SYSTEMD_BACKEND_EXEC_SCRIPT="$FAST_DEPLOY_DIR/linux/systemd-exec-backend.sh"
SYSTEMD_TASKIQ_WORKER_EXEC_SCRIPT="$FAST_DEPLOY_DIR/linux/systemd-exec-taskiq-worker.sh"
SYSTEMD_TASKIQ_SCHEDULER_EXEC_SCRIPT="$FAST_DEPLOY_DIR/linux/systemd-exec-taskiq-scheduler.sh"
SYSTEMD_CADDY_EXEC_SCRIPT="$FAST_DEPLOY_DIR/linux/systemd-exec-caddy.sh"
SYSTEMD_WORKBUDDY_MCP_UNIT_NAME="riveredge-workbuddy-mcp.service"
SYSTEMD_WORKBUDDY_MCP_UNIT_PATH="/etc/systemd/system/${SYSTEMD_WORKBUDDY_MCP_UNIT_NAME}"
SYSTEMD_WORKBUDDY_MCP_UNIT_TEMPLATE="$FAST_DEPLOY_DIR/templates/riveredge-workbuddy-mcp.service.template"
SYSTEMD_WORKBUDDY_MCP_EXEC_SCRIPT="$FAST_DEPLOY_DIR/linux/systemd-exec-workbuddy-mcp.sh"
SYSTEMD_SERVICE_SCRIPT="$FAST_DEPLOY_DIR/linux/riveredge-service.sh"
WINDOWS_BOOT_TASK_NAME="RiverEdge"
WINDOWS_BOOT_TASK_STOP_NAME="RiverEdge-Stop"
WINDOWS_BOOT_ENV_FILE="$FAST_DEPLOY_CONFIG_DIR/boot-service.env"

# 由入口脚本设置：dev | prod
DEPLOY_MODE="${DEPLOY_MODE:-dev}"
USE_MIRROR="${USE_MIRROR:-1}"
if [ "$DEPLOY_MODE" = "prod" ]; then
    # 冷启动需等 lifespan 内 reload_apps + 全应用路由注册后 /health 才通；弱机常超 90s
    BACKEND_START_TIMEOUT="${BACKEND_START_TIMEOUT:-360}"
else
    BACKEND_START_TIMEOUT="${BACKEND_START_TIMEOUT:-120}"
fi
# Vite 冷启动 / optimizeDeps 偏慢；仅开发前端就绪探测使用
FRONTEND_START_TIMEOUT="${FRONTEND_START_TIMEOUT:-90}"

# 私有配套仓默认地址（须在任何 sync 函数之前赋值；与 Gitee 仓库名一致）
DEFAULT_PRO_REPO_URL='https://gitee.com/kuaigeyun/kuaigeyun-pro.git'
DEFAULT_CUSTOM_REPO_URL='https://gitee.com/kuaigeyun/kuaigeyun-custom.git'
DEFAULT_CLIENT_REPO_URL='https://gitee.com/kuaigeyun/kuaigeyun-client.git'
DEFAULT_WEB_DIST_REPO_URL='https://gitee.com/kuaigeyun/kuaigeyun-dist.git'
DEFAULT_AOCI_REPO_URL='https://gitee.com/kuaigeyun/kuaigeyun-aoci.git'

log_info()  { printf '\033[0;34m[%s] INFO: %s\033[0m\n' "$(date +'%H:%M:%S')" "$*"; }
log_warn()  { printf '\033[1;33m[%s] WARN: %s\033[0m\n' "$(date +'%H:%M:%S')" "$*"; }
log_ok()    { printf '\033[0;32m[%s] OK: %s\033[0m\n' "$(date +'%H:%M:%S')" "$*"; }
log_error() { printf '\033[0;31m[%s] ERROR: %s\033[0m\n' "$(date +'%H:%M:%S')" "$*" >&2; }

# 特殊依赖日志：主流程（migrate/start）默认静默；详情菜单 / DEPLOY_SPECIAL_DEPS_VERBOSE=1 时完整输出。
# 错误仍走 log_error，不受静默影响。
special_deps_verbose() {
    [ "${DEPLOY_SPECIAL_DEPS_VERBOSE:-0}" = "1" ] && return 0
    [ "${DEPLOY_SPECIAL_DEPS_QUIET:-0}" != "1" ]
}
log_special() {
    special_deps_verbose || return 0
    log_info "$@"
}
log_special_ok() {
    special_deps_verbose || return 0
    log_ok "$@"
}
log_special_warn() {
    special_deps_verbose || return 0
    log_warn "$@"
}
special_deps_status_label() {
    case "$1" in
        ok) echo "就绪" ;;
        missing) echo "未安装" ;;
        deps-missing) echo "缺系统共享库" ;;
        installing) echo "后台补装中" ;;
        skipped) echo "包就绪 · 补装关闭" ;;
        disabled-present) echo "浏览器就绪 · 补装关闭" ;;
        disabled-missing) echo "补装关闭 · 浏览器未装" ;;
        pending) echo "待配置数据库" ;;
        partial) echo "部分就绪" ;;
        opt-off) echo "选装未启用" ;;
        not-executable) echo "不可执行（会 203/EXEC）" ;;
        crlf) echo "含 CRLF（会 203/EXEC）" ;;
        no-shebang) echo "缺 shebang" ;;
        n/a|na) echo "不适用" ;;
        old:*) echo "需升级 (${1#old:})" ;;
        *) echo "$1" ;;
    esac
}

print_special_deps_header() {
    echo "=== 可选能力依赖 ==="
    echo "  下列为机上探测结果；是否纳入 install/migrate 由 deploy.env 的 OPT_*=1 决定（默认均为 0）。"
    echo "  完整日志: DEPLOY_SPECIAL_DEPS_VERBOSE=1 ./fast-deploy/deploy.sh check"
    echo ""
}

print_special_deps_group() {
    printf '  · %s\n' "$1"
}

print_special_deps_item() {
    printf '      %-22s %s\n' "$1" "$(special_deps_status_label "$2")"
}

print_special_deps_footnotes() {
    local pw_st=$1 cr_st=$2
    local has_note=0
    if [ "$cr_st" = "deps-missing" ]; then
        [ "$has_note" -eq 0 ] && { echo "  提示:"; has_note=1; }
        echo "    - Chromium 缺 Linux 共享库，打印 PDF 会失败。"
        echo "      修复: cd riveredge-backend && sudo $(resolve_uv) run --extra pdf python -m playwright install-deps chromium"
    fi
    if [ "$cr_st" = "missing" ] || [ "$cr_st" = "disabled-missing" ]; then
        [ "$has_note" -eq 0 ] && { echo "  提示:"; has_note=1; }
        if deploy_opt_pdf_print_enabled 2>/dev/null; then
            echo "    - PDF 打印已启用但 Chromium 未装：在选装菜单按 [I] 安装已启用，或执行"
            echo "      ./fast-deploy/deploy.sh install-optional"
            echo "      进度见 .logs/playwright-install.log"
        else
            echo "    - 未开 OPT_PDF_PRINT：不会补装 Chromium（不删除已有浏览器）。"
            echo "      需要打印 PDF：选装菜单启用 [2] PDF 打印后再按 [I] 安装。"
        fi
    fi
    [ "$has_note" -eq 1 ] && echo ""
}

print_support_contact() {
    echo "  联系反馈: WeChat lu_dingjie"
}

ensure_logs_dir() { mkdir -p "$LOGS_DIR"; }

ensure_logs_dir_writable() {
    local run_user="${1:-$(id -un)}"
    ensure_logs_dir
    if [ -w "$LOGS_DIR" ] && { [ ! -f "$LOGS_DIR/backend.pid" ] || [ -w "$LOGS_DIR/backend.pid" ]; }; then
        return 0
    fi
    log_error ".logs 目录对 ${run_user} 不可写: ${LOGS_DIR}"
    log_error "若曾用 sudo 启动过服务，请执行:"
    log_error "  sudo chown -R ${run_user}:${run_user} ${LOGS_DIR}"
    if [ -f "$ENV_FILE" ] && [ ! -r "$ENV_FILE" ]; then
        log_error "  sudo chown ${run_user}:${run_user} ${ENV_FILE}"
    fi
    return 1
}

# systemd ExecStart= 包装脚本：缺 +x / 含 CRLF / 无 shebang → journal 203/EXEC
systemd_exec_script_list() {
    printf '%s\n' \
        "$SYSTEMD_SERVICE_SCRIPT" \
        "$FAST_DEPLOY_DIR/linux/prod.sh" \
        "$SYSTEMD_BACKEND_EXEC_SCRIPT" \
        "$SYSTEMD_TASKIQ_WORKER_EXEC_SCRIPT" \
        "$SYSTEMD_TASKIQ_SCHEDULER_EXEC_SCRIPT" \
        "$SYSTEMD_CADDY_EXEC_SCRIPT" \
        "$SYSTEMD_WORKBUDDY_MCP_EXEC_SCRIPT"
}

_file_has_cr() {
    local f=$1
    [ -f "$f" ] || return 1
    LC_ALL=C grep -q $'\r' "$f" 2>/dev/null
}

# 探测：ok | missing | not-executable | crlf | no-shebang | skipped
check_systemd_exec_scripts() {
    if is_windows_gitbash || [ "$(uname -s 2>/dev/null || true)" != "Linux" ]; then
        echo skipped
        return 0
    fi
    local f first
    while IFS= read -r f; do
        [ -n "$f" ] || continue
        if [ ! -f "$f" ]; then
            echo missing
            return 0
        fi
        if _file_has_cr "$f"; then
            echo crlf
            return 0
        fi
        if [ ! -x "$f" ]; then
            echo not-executable
            return 0
        fi
        IFS= read -r first < "$f" || true
        first="${first%$'\r'}"
        case "$first" in
            '#!'*) ;;
            *)
                echo no-shebang
                return 0
                ;;
        esac
    done < <(systemd_exec_script_list)
    echo ok
}

# 修复：去 CRLF、chmod +x、校验 shebang（check 失败时也可手动调用）
ensure_systemd_exec_scripts_ready() {
    if is_windows_gitbash || [ "$(uname -s 2>/dev/null || true)" != "Linux" ]; then
        return 0
    fi
    local f first tmp failed=0
    while IFS= read -r f; do
        [ -n "$f" ] || continue
        if [ ! -f "$f" ]; then
            log_error "缺少 systemd 包装脚本: $f"
            failed=1
            continue
        fi
        if _file_has_cr "$f"; then
            log_warn "去除 CRLF（避免 shebang/203/EXEC）: $f"
            tmp="$(mktemp)"
            if ! tr -d '\r' < "$f" > "$tmp"; then
                rm -f "$tmp"
                log_error "无法去除 CRLF: $f"
                failed=1
                continue
            fi
            if ! cat "$tmp" > "$f"; then
                rm -f "$tmp"
                log_error "无法写回去 CRLF 结果: $f"
                failed=1
                continue
            fi
            rm -f "$tmp"
        fi
        if ! chmod +x "$f"; then
            log_error "无法 chmod +x: $f（systemd 会报 203/EXEC）"
            failed=1
            continue
        fi
        IFS= read -r first < "$f" || true
        first="${first%$'\r'}"
        case "$first" in
            '#!'*) ;;
            *)
                log_error "缺少 shebang: $f"
                failed=1
                ;;
        esac
    done < <(systemd_exec_script_list)
    if [ "$failed" -ne 0 ]; then
        return 1
    fi
    local st
    st="$(check_systemd_exec_scripts)"
    if [ "$st" != "ok" ]; then
        log_error "systemd 包装脚本未就绪: $(special_deps_status_label "$st")"
        log_error "修复: ./fast-deploy/deploy.sh check 后重试 install-service，或 git pull 含 linux/.gitattributes 的提交"
        return 1
    fi
    return 0
}

fix_systemd_runtime_permissions() {
    local service_user=$1
    local service_home service_group
    service_home="$(getent passwd "$service_user" | cut -d: -f6)"
    service_group="$(id -gn "$service_user" 2>/dev/null || echo "$service_user")"
    [ -n "$service_home" ] || { log_error "用户不存在: $service_user"; return 1; }
    ensure_logs_dir
    log_info "修复运行时目录归属 (${service_user})..."
    # git 曾以 100644 入库 / CRLF checkout 时，systemd 会 203/EXEC
    ensure_systemd_exec_scripts_ready || return 1
    sudo chown -R "${service_user}:${service_group}" "$LOGS_DIR" || return 1
    if [ -f "$ENV_FILE" ]; then
        sudo chown "${service_user}:${service_group}" "$ENV_FILE" || return 1
        sudo chmod u+rw "$ENV_FILE" || return 1
    fi
    # systemd-exec-*.sh 以服务用户 source deploy.env；root 改成 600 会导致 Permission denied 秒退死循环
    sudo mkdir -p "$FAST_DEPLOY_CONFIG_DIR" || return 1
    sudo chown "${service_user}:${service_group}" "$FAST_DEPLOY_CONFIG_DIR" || return 1
    sudo chmod u+rwx "$FAST_DEPLOY_CONFIG_DIR" || return 1
    if [ -f "$DEPLOY_ENV_FILE" ]; then
        sudo chown "${service_user}:${service_group}" "$DEPLOY_ENV_FILE" || return 1
        sudo chmod u+rw "$DEPLOY_ENV_FILE" || return 1
    fi
    local workbuddy_env="${WORKBUDDY_MCP_ENV_FILE:-$FAST_DEPLOY_CONFIG_DIR/workbuddy-mcp.env}"
    if [ -f "$workbuddy_env" ]; then
        sudo chown "${service_user}:${service_group}" "$workbuddy_env" 2>/dev/null || true
        sudo chmod u+rw "$workbuddy_env" 2>/dev/null || true
    fi
    if [ -f "$DEPLOY_ENV_FILE" ] && ! sudo -u "$service_user" test -r "$DEPLOY_ENV_FILE" 2>/dev/null; then
        log_error "服务用户 ${service_user} 仍无法读取 ${DEPLOY_ENV_FILE}"
        log_error "请检查父目录穿越权限: ls -ld ${PROJECT_ROOT} ${FAST_DEPLOY_DIR} ${FAST_DEPLOY_CONFIG_DIR}"
        return 1
    fi
    for dir in "${service_home}/.local/share/caddy" "${service_home}/.config/caddy"; do
        if [ -d "$dir" ]; then
            sudo chown -R "${service_user}:${service_group}" "$dir" 2>/dev/null || true
        fi
    done
    load_deploy_env
    local pw_dir caddy_data caddy_config
    pw_dir="$(resolve_playwright_browsers_path)"
    mkdir -p "$pw_dir"
    sudo chown -R "${service_user}:${service_group}" "$pw_dir" 2>/dev/null || true
    caddy_data="${CADDY_DATA_DIR:-$PROJECT_ROOT/.caddy-data}"
    caddy_config="${CADDY_CONFIG_DIR:-$PROJECT_ROOT/.caddy-config}"
    mkdir -p "$caddy_data" "$caddy_config"
    sudo chown -R "${service_user}:${service_group}" "$caddy_data" "$caddy_config" 2>/dev/null || true
    log_ok "运行时目录权限已就绪"
    return 0
}

load_deploy_env() {
    if [ ! -f "$DEPLOY_ENV_FILE" ]; then
        if [ -f "$DEPLOY_ENV_EXAMPLE" ]; then
            cp "$DEPLOY_ENV_EXAMPLE" "$DEPLOY_ENV_FILE"
            log_info "已从 deploy.env.example 创建 deploy.env"
        fi
    fi
    if [ -f "$DEPLOY_ENV_FILE" ]; then
        if [ -r "$DEPLOY_ENV_FILE" ]; then
            # shellcheck disable=SC1090
            set -a
            source "$DEPLOY_ENV_FILE"
            set +a
        else
            # 常见：root 编辑后 chmod 600；运维台用普通用户 SSH 会 Permission denied。
            # 有 SUDO_ASKPASS（ops）或免密 sudo 时用 sudo 读入；否则给出可操作提示。
            _deploy_env_sudo=""
            if [ -n "${SUDO_ASKPASS:-}" ] && command -v sudo >/dev/null 2>&1; then
                _deploy_env_sudo="sudo -A"
            elif command -v sudo >/dev/null 2>&1 && sudo -n true 2>/dev/null; then
                _deploy_env_sudo="sudo -n"
            fi
            if [ -n "$_deploy_env_sudo" ] && $_deploy_env_sudo test -r "$DEPLOY_ENV_FILE" 2>/dev/null; then
                log_warn "当前用户无法直接读取 deploy.env，已通过 sudo 加载；建议修复归属："
                log_warn "  sudo chown \"\${SERVICE_USER:-部署用户}:\${SERVICE_USER:-部署用户}\" \"$DEPLOY_ENV_FILE\" && sudo chmod 640 \"$DEPLOY_ENV_FILE\""
                # shellcheck disable=SC1090
                set -a
                source <($_deploy_env_sudo cat "$DEPLOY_ENV_FILE")
                set +a
            else
                log_error "无法读取 ${DEPLOY_ENV_FILE}（Permission denied）"
                log_error "请用部署用户执行，或：sudo chown <部署用户> \"$DEPLOY_ENV_FILE\" && sudo chmod 640 \"$DEPLOY_ENV_FILE\""
                return 1
            fi
            unset _deploy_env_sudo
        fi
    fi
    BACKEND_PORT="${BACKEND_PORT:-8200}"
    FRONTEND_PORT="${FRONTEND_PORT:-8100}"
    PROXY_PORT="${PROXY_PORT:-8080}"
    CADDY_DOMAIN="${CADDY_DOMAIN:-}"
    CADDY_ENABLE_LETSENCRYPT="${CADDY_ENABLE_LETSENCRYPT:-false}"
    CADDY_EXTRA_PROXIES="${CADDY_EXTRA_PROXIES:-}"
    CADDY_EXTRA_PROXIES_FILE="${CADDY_EXTRA_PROXIES_FILE:-$FAST_DEPLOY_DIR/config/caddy-extra-proxies.list}"
    NODE_BUILD_MEM="${NODE_BUILD_MEM:-4096}"
    ALLOW_SERVER_BUILD="${ALLOW_SERVER_BUILD:-0}"
    SERVER_IP="${SERVER_IP:-}"
    # Taskiq 子进程数：生产默认 1（CLI 内置默认为 2，每子进程约 +200MB RSS）
    if [ -z "${TASKIQ_WORKERS:-}" ]; then
        if [ "$DEPLOY_MODE" = "prod" ]; then
            TASKIQ_WORKERS=1
        else
            TASKIQ_WORKERS=2
        fi
    fi
    PLAYWRIGHT_POSTINSTALL_ENABLE="${PLAYWRIGHT_POSTINSTALL_ENABLE:-1}"
    PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-$PROJECT_ROOT/.playwright-browsers}"
    CADDY_DATA_DIR="${CADDY_DATA_DIR:-$PROJECT_ROOT/.caddy-data}"
    CADDY_CONFIG_DIR="${CADDY_CONFIG_DIR:-$PROJECT_ROOT/.caddy-config}"
    CADDY_START_TIMEOUT="${CADDY_START_TIMEOUT:-45}"
    # 版本渠道：prod=生产版（默认）/ develop=开发版（须主动选择）。主仓与 dist、AOCI、专业、定制、H5 仓
    # 统一跟随同一分支；未在 deploy.env 显式配置时按 prod 拉取。这是渠道默认值的唯一出处。
    GIT_BRANCH="${GIT_BRANCH:-prod}"
    GIT_REMOTE="${GIT_REMOTE:-origin}"
    BLUE_GREEN_DEPLOY="${BLUE_GREEN_DEPLOY:-0}"
    BACKEND_PORT_BLUE="${BACKEND_PORT_BLUE:-8201}"
    BACKEND_PORT_GREEN="${BACKEND_PORT_GREEN:-8202}"
    WORKER_DRAIN_TIMEOUT="${WORKER_DRAIN_TIMEOUT:-60}"
    BLUE_GREEN_HEALTH_TIMEOUT="${BLUE_GREEN_HEALTH_TIMEOUT:-120}"
    # Taskiq worker/scheduler 就绪等待（低内存机 import 慢，sleep 也会因 swap 被拉长）
    TASKIQ_START_TIMEOUT="${TASKIQ_START_TIMEOUT:-180}"
    LOW_SPEC_MODE="${LOW_SPEC_MODE:-0}"
    OPT_INVOICE_OCR="${OPT_INVOICE_OCR:-0}"
    OPT_PDF_PRINT="${OPT_PDF_PRINT:-0}"
    OPT_KUAI_VECTOR="${OPT_KUAI_VECTOR:-0}"
    OPT_SENSITIVE_LEXICON="${OPT_SENSITIVE_LEXICON:-0}"
    OPT_LIBREOFFICE="${OPT_LIBREOFFICE:-0}"
    WORKBUDDY_MCP_ENABLE="${WORKBUDDY_MCP_ENABLE:-0}"
    WORKBUDDY_MCP_PORT="${WORKBUDDY_MCP_PORT:-8765}"
    WORKBUDDY_MCP_ENV_FILE="${WORKBUDDY_MCP_ENV_FILE:-$FAST_DEPLOY_CONFIG_DIR/workbuddy-mcp.env}"
}

# deploy.env 选装开关：1 / true / yes / on 视为启用；未设置时在 load_deploy_env 已默认 0
deploy_env_flag_enabled() {
    local raw="${1:-}"
    case "$(printf '%s' "$raw" | tr '[:upper:]' '[:lower:]')" in
        1|true|yes|on) return 0 ;;
        *) return 1 ;;
    esac
}

deploy_opt_invoice_ocr_enabled() {
    load_deploy_env
    deploy_env_flag_enabled "${OPT_INVOICE_OCR:-0}"
}

deploy_opt_pdf_print_enabled() {
    load_deploy_env
    deploy_env_flag_enabled "${OPT_PDF_PRINT:-0}"
}

deploy_opt_kuaiai_vector_enabled() {
    load_deploy_env
    deploy_env_flag_enabled "${OPT_KUAI_VECTOR:-0}"
}

deploy_opt_sensitive_lexicon_enabled() {
    load_deploy_env
    deploy_env_flag_enabled "${OPT_SENSITIVE_LEXICON:-0}"
}

deploy_opt_libreoffice_enabled() {
    load_deploy_env
    deploy_env_flag_enabled "${OPT_LIBREOFFICE:-0}"
}

# 将选装开关同步到 riveredge-backend/.env（后端运行时唯一入口）
sync_deploy_optional_features_to_backend_env() {
    ensure_env_file
    if deploy_opt_sensitive_lexicon_enabled; then
        set_env_value SENSITIVE_WORD_LEXICON_ENABLED true
    else
        set_env_value SENSITIVE_WORD_LEXICON_ENABLED false
    fi
    # LibreOffice：后端以 soffice 是否在 PATH/常见路径为准；选装开关仅驱动安装，不强制写死禁用
}

ensure_sensitive_lexicon_if_enabled() {
    if deploy_opt_sensitive_lexicon_enabled; then
        ensure_sensitive_lexicon_pack || return 1
        return 0
    fi
    log_special "敏感词选装未启用 (OPT_SENSITIVE_LEXICON=0)，跳过 lexicon.pack"
    return 0
}

deploy_opt_flag_label() {
    if deploy_env_flag_enabled "${1:-0}"; then
        printf '%s' "已启用"
    else
        printf '%s' "未启用"
    fi
}

# 机上探测结果 → 选装面板短文案（与 OPT 开关并列，不替代开关）
deploy_opt_install_short_label() {
    case "${1:-}" in
        ok|skipped|disabled-present) printf '%s' "已装" ;;
        partial) printf '%s' "部分就绪" ;;
        installing) printf '%s' "补装中" ;;
        pending) printf '%s' "待检" ;;
        deps-missing) printf '%s' "缺库" ;;
        *) printf '%s' "未装" ;;
    esac
}

# 面板一行：开关状态｜机上是否已装（间隔用全角竖线，避免与间隔号混淆）
deploy_opt_panel_status() {
    local flag_val=$1 probe_st=$2
    printf '%s｜%s' "$(deploy_opt_flag_label "$flag_val")" "$(deploy_opt_install_short_label "$probe_st")"
}

# 下列 probe_* 始终探测机上实况，与 OPT_*=0/1 无关（开关只决定是否纳入 install/migrate）
deploy_opt_probe_invoice() {
    local rt ocr
    rt="$(check_invoice_parse_runtime 2>/dev/null || echo missing)"
    ocr="$(check_ocr 2>/dev/null || echo missing)"
    if [ "$rt" = "ok" ] && [ "$ocr" = "ok" ]; then
        echo "ok"
    elif [ "$rt" = "ok" ] || [ "$ocr" = "ok" ]; then
        echo "partial"
    else
        echo "missing"
    fi
}

deploy_opt_probe_pdf() {
    local pw cr pw_ok=0 cr_ok=0
    pw="$(check_playwright 2>/dev/null || echo missing)"
    cr="$(check_playwright_chromium 2>/dev/null || echo missing)"
    case "$cr" in
        installing) echo "installing"; return ;;
        deps-missing) echo "deps-missing"; return ;;
    esac
    case "$pw" in ok|skipped) pw_ok=1 ;; esac
    case "$cr" in ok|skipped|disabled-present) cr_ok=1 ;; esac
    if [ "$pw_ok" -eq 1 ] && [ "$cr_ok" -eq 1 ]; then
        echo "ok"
    elif [ "$pw_ok" -eq 1 ] || [ "$cr_ok" -eq 1 ]; then
        echo "partial"
    else
        echo "missing"
    fi
}

deploy_opt_probe_pgvector() {
    check_pgvector 2>/dev/null || echo missing
}

deploy_opt_probe_lexicon() {
    check_sensitive_lexicon 2>/dev/null || echo missing
}

deploy_opt_probe_libreoffice() {
    check_libreoffice 2>/dev/null || echo missing
}

set_deploy_opt_flag() {
    local key=$1 val=$2
    case "$key" in
        OPT_INVOICE_OCR|OPT_PDF_PRINT|OPT_KUAI_VECTOR|OPT_SENSITIVE_LEXICON|OPT_LIBREOFFICE) ;;
        *)
            log_error "未知选装项: $key"
            return 1
            ;;
    esac
    case "$val" in
        0|1) ;;
        *)
            log_error "选装值须为 0 或 1"
            return 1
            ;;
    esac
    set_deploy_env_value "$key" "$val"
    # 启用 PDF 打印时同步打开 Chromium 补装开关（清除旧低配留下的 =0）
    if [ "$key" = "OPT_PDF_PRINT" ] && [ "$val" = "1" ]; then
        set_deploy_env_value PLAYWRIGHT_POSTINSTALL_ENABLE "1"
    fi
    load_deploy_env
    sync_deploy_optional_features_to_backend_env
}

toggle_deploy_opt_flag() {
    local key=$1 current new_val
    load_deploy_env
    case "$key" in
        OPT_INVOICE_OCR) current="${OPT_INVOICE_OCR:-0}" ;;
        OPT_PDF_PRINT) current="${OPT_PDF_PRINT:-0}" ;;
        OPT_KUAI_VECTOR) current="${OPT_KUAI_VECTOR:-0}" ;;
        OPT_SENSITIVE_LEXICON) current="${OPT_SENSITIVE_LEXICON:-0}" ;;
        OPT_LIBREOFFICE) current="${OPT_LIBREOFFICE:-0}" ;;
        *)
            log_error "未知选装项: $key"
            return 1
            ;;
    esac
    if deploy_env_flag_enabled "$current"; then
        new_val=0
    else
        new_val=1
    fi
    set_deploy_opt_flag "$key" "$new_val"
}

# shellcheck source=lib/low_spec_mode.sh
source "$FAST_DEPLOY_DIR/lib/low_spec_mode.sh"
# shellcheck source=lib/blue_green.sh
source "$FAST_DEPLOY_DIR/lib/blue_green.sh"

is_windows_gitbash() {
    case "$(uname -s)" in
        MINGW*|MSYS*|CYGWIN*) return 0 ;;
        *) return 1 ;;
    esac
}

# Git Bash / MSYS 路径 (/d/foo) 转为 PowerShell 可识别的 D:/foo 或 D:\foo
to_powershell_path() {
    local p="${1:-}"
    [ -n "$p" ] || return 1
    if command -v cygpath >/dev/null 2>&1; then
        cygpath -m "$p"
        return
    fi
    if [[ "$p" =~ ^/([a-zA-Z])/(.*)$ ]]; then
        local drive="${BASH_REMATCH[1]}"
        drive="$(echo "$drive" | tr 'a-z' 'A-Z')"
        echo "${drive}:/${BASH_REMATCH[2]}"
        return
    fi
    echo "$p"
}

# Windows Git Bash 默认 locale 为 GBK，aerich 读 pyproject.toml（UTF-8 中文注释）会 UnicodeDecodeError
if is_windows_gitbash; then
    export PYTHONUTF8="${PYTHONUTF8:-1}"
    export PYTHONIOENCODING="${PYTHONIOENCODING:-utf-8}"
fi

# nvm-windows：settings.txt 的 path（如 C:\nvm4w\nodejs）+ root 下最新 v* 目录
_prepend_nvm_windows_paths() {
    local nvm_root nvm_link settings win_path unix_path ver best=""
    nvm_root="${NVM_HOME:-}"
    [ -n "$nvm_root" ] || nvm_root="${LOCALAPPDATA}/nvm"
    # Git Bash 下 LOCALAPPDATA 可能是 C:\Users\...，统一成 /c/Users/...
    if [[ "$nvm_root" == [A-Za-z]:* ]]; then
        nvm_root="$(cygpath -u "$nvm_root" 2>/dev/null || echo "$nvm_root")"
    fi
    settings="${nvm_root}/settings.txt"
    if [ -f "$settings" ]; then
        win_path="$(grep -E '^path:' "$settings" 2>/dev/null | head -1 | sed 's/^path:[[:space:]]*//;s/\r$//')"
        if [ -n "$win_path" ]; then
            unix_path="$(cygpath -u "$win_path" 2>/dev/null || true)"
            [ -n "$unix_path" ] && [ -d "$unix_path" ] && PATH="$unix_path:$PATH"
        fi
        win_path="$(grep -E '^root:' "$settings" 2>/dev/null | head -1 | sed 's/^root:[[:space:]]*//;s/\r$//')"
        if [ -n "$win_path" ]; then
            unix_path="$(cygpath -u "$win_path" 2>/dev/null || true)"
            [ -n "$unix_path" ] && [ -d "$unix_path" ] && nvm_root="$unix_path"
        fi
    fi
    for nvm_link in "/c/nvm4w/nodejs" "/d/nvm4w/nodejs"; do
        [ -d "$nvm_link" ] && PATH="$nvm_link:$PATH"
    done
    if [ -d "$nvm_root" ]; then
        for ver in "$nvm_root"/v*; do
            [ -x "$ver/node.exe" ] || [ -x "$ver/node" ] || continue
            best="$ver"
        done
        [ -n "$best" ] && PATH="$best:$PATH"
    fi
}

# Windows 安装后补充常见路径（当前 Git Bash 会话内生效；含便携版 .tools/node、nvm-windows）
refresh_windows_path() {
    is_windows_gitbash || return 0
    local p dir
    _prepend_nvm_windows_paths
    for p in \
        "$FAST_DEPLOY_DIR/.tools/node" \
        "$LOCALAPPDATA/Programs/nodejs" \
        "/c/Program Files/nodejs" \
        "/c/Program Files (x86)/nodejs" \
        "$LOCALAPPDATA/Programs/Python/Python312" \
        "$LOCALAPPDATA/Programs/Python/Python312/Scripts" \
        "$LOCALAPPDATA/Programs/Python/Python313" \
        "$LOCALAPPDATA/Programs/Python/Python313/Scripts" \
        "$USERPROFILE/.local/bin" \
        "$FAST_DEPLOY_DIR/.tools/caddy"
    do
        [ -d "$p" ] && PATH="$p:$PATH"
    done
    # pip install --user uv 默认 Scripts：%APPDATA%\Python\Python312\Scripts\uv.exe
    for dir in "$APPDATA/Python"/Python*/Scripts; do
        [ -d "$dir" ] && PATH="$dir:$PATH"
    done
    for dir in "/c/Program Files/PostgreSQL/"*/bin; do
        [ -d "$dir" ] && PATH="$dir:$PATH"
    done
    for dir in "$LOCALAPPDATA/Programs/Python"/Python3*; do
        [ -d "$dir" ] || continue
        PATH="$dir:$dir/Scripts:$PATH"
    done
    for dir in "/c/Program Files/Python"* "/c/Program Files/python"*; do
        [ -d "$dir" ] || continue
        PATH="$dir:$dir/Scripts:$PATH"
    done
    export PATH
}

if is_windows_gitbash; then
    refresh_windows_path
fi

run_windows_install_component() {
    local comp=$1
    local ps_script="$FAST_DEPLOY_DIR/windows/install-component.ps1"
    local ps_script_win fast_deploy_win runtime_root_win
    [ -f "$ps_script" ] || { log_error "缺少 $ps_script"; return 1; }
    ps_script_win="$(to_powershell_path "$ps_script")"
    fast_deploy_win="$(to_powershell_path "$FAST_DEPLOY_DIR")"
    log_info "Windows 安装 $comp（winget 或官方安装包）..."
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$ps_script_win" \
        -Component "$comp" -UseMirror "$USE_MIRROR" -FastDeployDir "$fast_deploy_win" || return 1
    refresh_windows_path
}

run_windows_boot_task_action() {
    local action=$1
    local ps_script="$FAST_DEPLOY_DIR/windows/install-boot-task.ps1"
    local ps_script_win project_root_win fast_deploy_win
    [ -f "$ps_script" ] || { log_error "缺少 $ps_script"; return 1; }
    ps_script_win="$(to_powershell_path "$ps_script")"
    project_root_win="$(to_powershell_path "$PROJECT_ROOT")"
    fast_deploy_win="$(to_powershell_path "$FAST_DEPLOY_DIR")"
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$ps_script_win" \
        -Action "$action" -FastDeployDir "$fast_deploy_win" -ProjectRoot "$project_root_win"
}

apply_cn_mirrors() {
    [ "${USE_MIRROR}" = "0" ] && return 0
    # 默认清华：阿里云对 uv.lock hash 路径 .whl.metadata 常 404；失败仍由 uv_sync 回退阿里云/官方
    export UV_INDEX_URL="${UV_INDEX_URL:-https://pypi.tuna.tsinghua.edu.cn/simple/}"
    # uv 托管 CPython 默认走 GitHub，国内易 10060；与 PyPI 镜像无关
    export UV_PYTHON_INSTALL_MIRROR="${UV_PYTHON_INSTALL_MIRROR:-https://registry.npmmirror.com/-/binary/python-build-standalone}"
    export npm_config_registry="${npm_config_registry:-https://registry.npmmirror.com}"
    if command -v npm >/dev/null 2>&1; then
        npm config set registry https://registry.npmmirror.com 2>/dev/null || true
    fi
    log_info "已启用国内镜像 (uv=${UV_INDEX_URL}；python=${UV_PYTHON_INSTALL_MIRROR}；npm=npmmirror)"
}

# 后端 requires-python >=3.11,<3.12；无系统 3.11 时 uv 会拉 python-build-standalone（须镜像或预装）
resolve_system_python311() {
    local py ver out
    if is_windows_gitbash; then
        refresh_windows_path
    fi
    for py in python3.11 python311; do
        if command -v "$py" >/dev/null 2>&1; then
            ver="$("$py" -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")' 2>/dev/null | tr -d '\r')"
            if [ "$ver" = "3.11" ]; then
                echo "$py"
                return 0
            fi
        fi
    done
    if command -v py >/dev/null 2>&1; then
        out="$(py -3.11 -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")' 2>/dev/null | tr -d '\r')"
        if [ "$out" = "3.11" ]; then
            echo "py -3.11"
            return 0
        fi
    fi
    return 1
}

ensure_backend_python_for_uv() {
    local uv_bin py
    if [ -n "${UV_PYTHON:-}" ]; then
        return 0
    fi
    uv_bin="$(resolve_uv)"
    if py="$(resolve_system_python311)"; then
        export UV_PYTHON="$py"
        log_info "uv 使用系统 Python 3.11: $py"
        return 0
    fi
    apply_cn_mirrors
    log_info "未检测到 Python 3.11，uv 预装托管解释器（镜像: ${UV_PYTHON_INSTALL_MIRROR:-官方 GitHub}）..."
    if "$uv_bin" python install 3.11; then
        export UV_PYTHON="3.11"
        log_ok "uv 托管 Python 3.11 已安装"
        return 0
    fi
    log_warn "uv python install 3.11 失败；可手动: UV_PYTHON_INSTALL_MIRROR=... uv python install 3.11"
    return 0
}

detect_server_ip() {
    local ip=""
    case "$(uname -s)" in
        MINGW*|MSYS*|CYGWIN*)
            # ipconfig 的中文输出会被 grep 判为二进制并只打印 "Binary file ... matches"，
            # 按行取 $NF 会拿到 matches；必须 -a 按文本处理并按 IPv4 字面量提取
            ip="$(ipconfig 2>/dev/null | tr -d '\r' \
                | grep -aiE 'IPv4' \
                | grep -aoE '([0-9]{1,3}\.){3}[0-9]{1,3}' \
                | grep -vE '^(127\.|169\.254\.)' \
                | head -1)"
            ;;
        Darwin*)
            ip="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
            ;;
        *)
            ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
            ;;
    esac
    ip="$(echo "$ip" | tr -d '[:space:]')"
    if [ -z "$ip" ] || [ "$ip" = "127.0.0.1" ]; then
        echo "127.0.0.1"
    else
        echo "$ip"
    fi
}

version_ge() {
    local a="${1#v}" b="${2#v}"
    [ "$(printf '%s\n%s\n' "$a" "$b" | sort -V | head -n1)" = "$b" ]
}

# Windows: C:\foo → /c/foo（Git Bash 路径）
_unix_path_from_win32() {
    local p="${1//\\/\/}"
    p="$(echo "$p" | tr -d '\r')"
    if [[ "$p" =~ ^([A-Za-z]):/(.*)$ ]]; then
        echo "/$(echo "${BASH_REMATCH[1]}" | tr 'A-Z' 'a-z')/${BASH_REMATCH[2]}"
    fi
}

_is_windows_store_stub() {
    [[ "${1:-}" == *WindowsApps* ]]
}

# where.exe 发现已安装可执行文件（跳过 Microsoft Store 占位符）
_discover_exes_via_where() {
    local name=$1 line unix
    is_windows_gitbash || return 0
    command -v where.exe >/dev/null 2>&1 || return 0
    while IFS= read -r line; do
        line="$(echo "$line" | tr -d '\r')"
        [ -n "$line" ] || continue
        _is_windows_store_stub "$line" && continue
        unix="$(_unix_path_from_win32 "$line")"
        [ -n "$unix" ] && [ -x "$unix" ] && echo "$unix"
    done < <(where.exe "$name" 2>/dev/null)
}

# py -0p 列出 Python Launcher 已注册的解释器
_discover_python_via_launcher() {
    local line path unix spec
    is_windows_gitbash || return 0
    command -v py >/dev/null 2>&1 || return 0
    while IFS= read -r line; do
        line="$(echo "$line" | sed 's/^[[:space:]]*//;s/[[:space:]]*$//;s/\r$//')"
        [ -n "$line" ] || continue
        path="${line##*[[:space:]]}"
        [[ "$path" == *\\* ]] || continue
        _is_windows_store_stub "$path" && continue
        unix="$(_unix_path_from_win32 "$path")"
        [ -n "$unix" ] && [ -x "$unix" ] && echo "$unix"
        if [[ "$line" =~ -V:([0-9]+\.[0-9]+) ]]; then
            spec="${BASH_REMATCH[1]}"
            py "-V:${spec}" --version >/dev/null 2>&1 && echo "py -V:${spec}"
        fi
    done < <(py -0p 2>/dev/null)
}

_collect_python_candidates() {
    local item
    if is_windows_gitbash; then
        refresh_windows_path
        _discover_exes_via_where python
        _discover_exes_via_where python3
        _discover_python_via_launcher
        for item in \
            "$LOCALAPPDATA/Programs/Python/Python312/python.exe" \
            "$LOCALAPPDATA/Programs/Python/Python313/python.exe" \
            "$LOCALAPPDATA/Programs/Python/Python314/python.exe" \
            "/c/Program Files/Python312/python.exe" \
            "/c/Program Files/python/python.exe"
        do
            [ -x "$item" ] && echo "$item"
        done
        for item in "$LOCALAPPDATA/Programs/Python"/Python3* "/c/Program Files/Python"* "/c/Program Files/python"*; do
            [ -x "$item/python.exe" ] && echo "$item/python.exe"
        done
    fi
    for item in python3.12 python3 python; do
        command -v "$item" >/dev/null 2>&1 && echo "$item"
    done
    if is_windows_gitbash && command -v py >/dev/null 2>&1; then
        for item in -3.12 -3; do
            py "$item" --version >/dev/null 2>&1 && echo "py $item"
        done
    fi
}

_collect_psql_candidates() {
    local item
    if is_windows_gitbash; then
        refresh_windows_path
        _discover_exes_via_where psql
        for item in "/c/Program Files/PostgreSQL/"*/bin/psql.exe; do
            [ -x "$item" ] && echo "$item"
        done
        command -v psql >/dev/null 2>&1 && echo "$(command -v psql)"
    fi
    for item in \
        /www/server/pgsql/bin/psql \
        /usr/pgsql-*/bin/psql \
        /usr/lib/postgresql/*/bin/psql
    do
        [ -x "$item" ] 2>/dev/null && echo "$item"
    done
    command -v psql >/dev/null 2>&1 && echo "$(command -v psql)"
}

load_os_release() {
    if [ -f /etc/os-release ]; then
        # shellcheck disable=SC1091
        . /etc/os-release
    fi
}

_linux_os_id_lc() {
    load_os_release
    printf '%s' "${ID:-}" | tr '[:upper:]' '[:lower:]'
}

# 天翼云 CTyunOS / openEuler 系（dnf/yum，非 Debian）
is_linux_openeuler_family() {
    load_os_release
    local id_lc like_lc
    id_lc="$(_linux_os_id_lc)"
    like_lc="$(printf '%s' "${ID_LIKE:-}" | tr '[:upper:]' '[:lower:]')"
    case "$id_lc" in
        ctyunos|openeuler) return 0 ;;
    esac
    [[ "$like_lc" == *openeuler* ]] || [[ "$like_lc" == *ctyunos* ]]
}

is_linux_debian_family() {
    load_os_release
    case "$(_linux_os_id_lc)" in
        debian|ubuntu|linuxmint|pop|elementary|zorin) return 0 ;;
    esac
    [[ "${ID_LIKE:-}" == *debian* ]]
}

is_linux_rhel_family() {
    load_os_release
    local id_lc like_lc
    id_lc="$(_linux_os_id_lc)"
    like_lc="$(printf '%s' "${ID_LIKE:-}" | tr '[:upper:]' '[:lower:]')"
    case "$id_lc" in
        rhel|centos|rocky|almalinux|ol|scientific|eurolinux|virtuozzo|opencloudos|anolis|tencentos|ctyunos|openeuler)
            return 0 ;;
    esac
    is_linux_openeuler_family && return 0
    [[ "$like_lc" == *rhel* ]] || [[ "$like_lc" == *centos* ]] || [[ "$like_lc" == *fedora* && "$id_lc" != "fedora" ]]
}

is_linux_fedora() {
    load_os_release
    [ "$(_linux_os_id_lc)" = "fedora" ]
}

linux_pkg_manager() {
    if command -v dnf >/dev/null 2>&1; then
        echo dnf
    elif command -v yum >/dev/null 2>&1; then
        echo yum
    elif command -v apt-get >/dev/null 2>&1; then
        echo apt
    else
        echo ""
    fi
}

linux_machine_arch() {
    case "$(uname -m)" in
        x86_64|amd64) echo x86_64 ;;
        aarch64|arm64) echo aarch64 ;;
        *) uname -m ;;
    esac
}

# openEuler / CTyunOS 的 VERSION_ID 不是 EL 大版本（如 22.03、4.0、25.07），
# 第三方 rpm 源（PGDG / Caddy Cloudsmith）须映射到兼容的 EL8/EL9。
map_openeuler_family_to_el() {
    load_os_release
    local id_lc ver major platform glibc gmaj gmin
    id_lc="$(_linux_os_id_lc)"
    ver="${VERSION_ID:-}"
    major="${ver%%.*}"
    platform="$(printf '%s' "${PLATFORM_ID:-}${CPE_NAME:-}" | tr '[:upper:]' '[:lower:]')"

    case "$platform" in
        *ctyunos4*|*ctyunos-4*|*ctyunos:4*) echo "9"; return ;;
        *ctyunos3*|*ctyunos-3*|*ctyunos:3*) echo "9"; return ;;
        *ctyunos2*|*ctyunos-2*|*ctyunos:2*) echo "8"; return ;;
    esac

    case "$id_lc" in
        ctyunos)
            case "$major" in
                2) echo "8"; return ;;
                3|4) echo "9"; return ;;
                20) echo "8"; return ;;
                22|23|24|25) echo "9"; return ;;
            esac
            ;;
        openeuler)
            case "$major" in
                20) echo "8"; return ;;
                22|24|25) echo "9"; return ;;
            esac
            ;;
    esac

    if command -v ldd >/dev/null 2>&1; then
        glibc="$(ldd --version 2>/dev/null | head -n1 | grep -oE '[0-9]+\.[0-9]+' | head -n1 || true)"
        if [ -n "$glibc" ]; then
            gmaj="${glibc%%.*}"
            gmin="${glibc#*.}"
            gmin="${gmin%%.*}"
            case "$gmaj" in ''|*[!0-9]*) gmaj=0 ;; esac
            case "$gmin" in ''|*[!0-9]*) gmin=0 ;; esac
            if [ "$gmaj" -gt 2 ] 2>/dev/null || { [ "$gmaj" -eq 2 ] && [ "$gmin" -ge 34 ]; }; then
                echo "9"
                return
            fi
            if [ "$gmaj" -eq 2 ] && [ "$gmin" -ge 28 ]; then
                echo "8"
                return
            fi
        fi
    fi
    echo "9"
}

get_rhel_el_version() {
    load_os_release
    local ver el id_lc
    id_lc="$(_linux_os_id_lc)"

    if command -v rpm >/dev/null 2>&1; then
        el="$(rpm -E '%{rhel}' 2>/dev/null || true)"
        if [ -n "$el" ] && [ "$el" != "%{rhel}" ] && [[ "$el" =~ ^[0-9]+$ ]] \
            && [ "$el" -ge 7 ] 2>/dev/null && [ "$el" -le 10 ] 2>/dev/null; then
            echo "$el"
            return
        fi
    fi

    # CTyunOS / openEuler：勿把 VERSION_ID 主段（4 / 25 / 22）当成 EL
    if is_linux_openeuler_family || [ "$id_lc" = "ctyunos" ] || [ "$id_lc" = "openeuler" ]; then
        map_openeuler_family_to_el
        return
    fi

    ver="${VERSION_ID:-}"
    ver="${ver%%.*}"
    if [ -n "$ver" ] && [ "$ver" != "n/a" ] && [[ "$ver" =~ ^[0-9]+$ ]] \
        && [ "$ver" -ge 7 ] 2>/dev/null && [ "$ver" -le 10 ] 2>/dev/null; then
        echo "$ver"
        return
    fi
    echo "9"
}

linux_platform_label() {
    load_os_release
    echo "${PRETTY_NAME:-Linux}"
}

detect_linux_platform() {
    if [ ! -f /etc/os-release ]; then
        echo "linux"
        return
    fi
    load_os_release
    if [ "${ID:-}" = "ubuntu" ] && { [ "${VERSION_ID:-}" = "22.04" ] || [ "${VERSION_ID:-}" = "24.04" ] || [[ "${VERSION_ID:-}" == 22.* ]] || [[ "${VERSION_ID:-}" == 24.* ]]; }; then
        echo "ubuntu22"
        return
    fi
    if is_linux_rhel_family; then
        echo "rhel"
        return
    fi
    if is_linux_fedora; then
        echo "fedora"
        return
    fi
    if is_linux_debian_family; then
        echo "debian"
        return
    fi
    echo "linux"
}

get_install_platform_key() {
    case "$(uname -s)" in
        MINGW*|MSYS*|CYGWIN*) echo "windows" ;;
        Darwin*) echo "linux" ;;
        *) detect_linux_platform ;;
    esac
}

# 从 install-scripts.json 读取安装命令（Windows 无 Python 时用 PowerShell 解析）
_get_install_command_python() {
    local component="$1" platform="$2" py
    for py in python3.12 python3 python; do
        command -v "$py" >/dev/null 2>&1 || continue
        "$py" - "$INSTALL_SCRIPTS_JSON" "$component" "$platform" "$USE_MIRROR" <<'PY'
import json, sys
path, comp, plat, mirror = sys.argv[1:5]
with open(path, encoding="utf-8") as f:
    data = json.load(f)
if mirror == "1" and comp not in ("node", "python", "postgresql", "caddy") and plat in ("ubuntu22", "debian", "rhel", "fedora", "linux"):
    if comp in data.get("scripts_cn", {}):
        print(data["scripts_cn"][comp])
        sys.exit(0)
scripts = data.get("scripts", {}).get(comp, {})
cmd = scripts.get(plat) or scripts.get("linux") or scripts.get("windows") or ""
print(cmd)
PY
        return 0
    done
    return 1
}

_get_install_command_powershell() {
    local component="$1" platform="$2" json_path ps_path
    json_path="$INSTALL_SCRIPTS_JSON"
    if command -v cygpath >/dev/null 2>&1; then
        ps_path="$(cygpath -w "$json_path")"
    else
        ps_path="$json_path"
    fi
    ps_path="${ps_path//\'/''}"
    powershell.exe -NoProfile -Command "
        \$ErrorActionPreference = 'Stop'
        \$data = Get-Content -LiteralPath '$ps_path' -Raw -Encoding UTF8 | ConvertFrom-Json
        \$comp = '$component'
        \$plat = '$platform'
        if ('$USE_MIRROR' -eq '1' -and \$comp -notin @('node','python','postgresql','caddy') -and \$plat -in @('ubuntu22','debian','rhel','fedora','linux') -and \$data.scripts_cn.PSObject.Properties.Name -contains \$comp) {
            Write-Output \$data.scripts_cn.\$comp
            exit 0
        }
        \$scripts = \$data.scripts.\$comp
        if (\$null -eq \$scripts) { exit 1 }
        \$cmd = \$scripts.\$plat
        if (-not \$cmd) { \$cmd = \$scripts.linux }
        if (-not \$cmd) { \$cmd = \$scripts.windows }
        if (\$cmd) { Write-Output \$cmd }
    " 2>/dev/null
}

get_install_command() {
    local component="$1"
    local platform
    platform="$(get_install_platform_key)"
    if is_windows_gitbash; then
        _get_install_command_powershell "$component" "$platform"
        return
    fi
    _get_install_command_python "$component" "$platform" || {
        log_error "需要 python3 读取 install-scripts.json"
        return 1
    }
}

ensure_uv_path() {
    # 官方安装脚本默认落在 ~/.local/bin；systemd/精简 PATH 常不含此目录
    local p homes home
    homes=("$HOME")
    if [ -n "${SUDO_USER:-}" ] && [ "${SUDO_USER}" != "root" ]; then
        home="$(getent passwd "${SUDO_USER}" 2>/dev/null | cut -d: -f6 || true)"
        [ -n "$home" ] && homes+=("$home")
    fi
    for home in "${homes[@]}"; do
        for p in "${home}/.local/bin" "${home}/.cargo/bin"; do
            [ -d "$p" ] || continue
            case ":$PATH:" in
                *":$p:"*) ;;
                *) PATH="$p:$PATH" ;;
            esac
        done
    done
    export PATH
}

_uv_executable_usable() {
    local bin="$1"
    [ -n "$bin" ] || return 1
    [ -f "$bin" ] || return 1
    if is_windows_gitbash && command -v file >/dev/null 2>&1; then
        case "$(file -b "$bin" 2>/dev/null || true)" in
            *ELF*|*Linux*) return 1 ;;
        esac
    fi
    "$bin" --version >/dev/null 2>&1
}

# Windows：pip --user 的 Scripts（Roaming\Python\Python*\Scripts）
_windows_uv_scripts_dirs() {
    local py scripts
    for py in python python3 py; do
        command -v "$py" >/dev/null 2>&1 || continue
        if [ "$py" = py ]; then
            scripts="$(py -3.12 -c "import os, site; print(os.path.join(site.USER_BASE, 'Scripts'))" 2>/dev/null || true)"
        else
            scripts="$("$py" -c "import os, site; print(os.path.join(site.USER_BASE, 'Scripts'))" 2>/dev/null || true)"
        fi
        case "$scripts" in
            [A-Za-z]:*)
                scripts="$(cygpath -u "$scripts" 2>/dev/null || echo "$scripts")"
                ;;
        esac
        [ -n "$scripts" ] && [ -d "$scripts" ] && printf '%s\n' "$scripts"
    done
    for dir in "$APPDATA/Python"/Python*/Scripts; do
        [ -d "$dir" ] && printf '%s\n' "$dir"
    done
}

resolve_uv() {
    local found="" p home cand
    if [ -n "${RIVEREDGE_UV:-}" ] && _uv_executable_usable "${RIVEREDGE_UV}"; then
        echo "${RIVEREDGE_UV}"
        return
    fi
    is_windows_gitbash && refresh_windows_path
    ensure_uv_path
    # 先查本机常见落点，避免 PATH 里 Linux 版 uv 抢先（FUNIDE_OA/env 等）
    if is_windows_gitbash; then
        for p in "$HOME/.local/bin/uv.exe" "$HOME/.local/bin/uv"; do
            if _uv_executable_usable "$p"; then
                echo "$p"
                return
            fi
        done
        while IFS= read -r dir; do
            [ -n "$dir" ] || continue
            p="$dir/uv.exe"
            if _uv_executable_usable "$p"; then
                echo "$p"
                return
            fi
        done < <(_windows_uv_scripts_dirs | awk '!seen[$0]++')
    fi
    if command -v uv >/dev/null 2>&1; then
        found="$(command -v uv)"
    fi
    for cand in \
        "${found}.exe" \
        "$found" \
        "$HOME/.local/bin/uv.exe" \
        "$HOME/.local/bin/uv" \
        "$HOME/.cargo/bin/uv.exe" \
        "$HOME/.cargo/bin/uv"
    do
        [ -n "$cand" ] || continue
        if _uv_executable_usable "$cand"; then
            echo "$cand"
            return
        fi
    done
    if [ -n "${SUDO_USER:-}" ] && [ "${SUDO_USER}" != "root" ]; then
        home="$(getent passwd "${SUDO_USER}" 2>/dev/null | cut -d: -f6 || true)"
        if [ -n "$home" ]; then
            for p in "${home}/.local/bin/uv.exe" "${home}/.local/bin/uv" "${home}/.cargo/bin/uv.exe"; do
                if _uv_executable_usable "$p"; then
                    echo "$p"
                    return
                fi
            done
        fi
    fi
    if command -v uv >/dev/null 2>&1 && uv --version >/dev/null 2>&1; then
        command -v uv
        return
    fi
    echo "uv"
}

ensure_uv_windows_pip_install() {
    local py idx
    for py in py python python3; do
        command -v "$py" >/dev/null 2>&1 || continue
        for idx in \
            "https://pypi.tuna.tsinghua.edu.cn/simple/" \
            "https://mirrors.aliyun.com/pypi/simple/"; do
            log_info "Windows: pip install uv ($py, $idx)"
            if [ "$py" = py ]; then
                if py -3.12 -m pip install --user uv -i "$idx" \
                    --trusted-host pypi.tuna.tsinghua.edu.cn --trusted-host mirrors.aliyun.com 2>/dev/null; then
                    return 0
                fi
            elif "$py" -m pip install --user uv -i "$idx" \
                --trusted-host pypi.tuna.tsinghua.edu.cn --trusted-host mirrors.aliyun.com 2>/dev/null; then
                return 0
            fi
        done
    done
    return 1
}

# 更新/迁移前确保可用 uv：补 PATH → 官方脚本 → pip 镜像
ensure_uv() {
    local uv_bin
    ensure_uv_path
    uv_bin="$(resolve_uv)"
    if "$uv_bin" --version >/dev/null 2>&1; then
        return 0
    fi
    log_warn "未检测到 uv，尝试自动安装..."
    if is_windows_gitbash; then
        ensure_uv_windows_pip_install || true
        refresh_windows_path
        ensure_uv_path
        local py_scripts
        py_scripts="$(py -3.12 -c "import site; print(site.USER_BASE + '/Scripts')" 2>/dev/null \
            || python -c "import site; print(site.USER_BASE + '/Scripts')" 2>/dev/null || true)"
        if [ -n "$py_scripts" ] && [ -d "$py_scripts" ]; then
            case ":$PATH:" in
                *":$py_scripts:"*) ;;
                *) PATH="$py_scripts:$PATH"; export PATH ;;
            esac
        fi
        uv_bin="$(resolve_uv)"
        if "$uv_bin" --version >/dev/null 2>&1; then
            log_ok "uv 已就绪: $uv_bin"
            return 0
        fi
        log_error "Windows 未找到可用 uv（常见原因：PATH 含 Linux 版 uv，或 pip 未装上）"
        log_error "可设置 RIVEREDGE_UV=/绝对路径/uv.exe，或: py -3.12 -m pip install --user uv -i https://pypi.tuna.tsinghua.edu.cn/simple/"
        log_error "安装后确认: export PATH=\"\$HOME/.local/bin:\$PATH\""
        return 1
    fi
    if ! is_windows_gitbash; then
        if install_uv_shell; then
            ensure_uv_path
            uv_bin="$(resolve_uv)"
            if "$uv_bin" --version >/dev/null 2>&1; then
                return 0
            fi
        fi
        log_info "改用 pip 安装 uv（阿里云 PyPI）..."
        if python3 -m pip install -i https://mirrors.aliyun.com/pypi/simple/ --user uv \
            || pip3 install -i https://mirrors.aliyun.com/pypi/simple/ --user uv; then
            ensure_uv_path
            # pip --user 常见落点
            local py_user_bin
            py_user_bin="$(python3 -c 'import site; print(site.USER_BASE + "/bin")' 2>/dev/null || true)"
            if [ -n "$py_user_bin" ] && [ -d "$py_user_bin" ]; then
                case ":$PATH:" in
                    *":$py_user_bin:"*) ;;
                    *) PATH="$py_user_bin:$PATH"; export PATH ;;
                esac
            fi
            uv_bin="$(resolve_uv)"
            if "$uv_bin" --version >/dev/null 2>&1; then
                log_ok "uv 已通过 pip 安装: $uv_bin"
                return 0
            fi
        fi
    fi
    log_error "无法安装 uv。请手动执行: curl -LsSf https://astral.sh/uv/install.sh | sh"
    log_error "或: python3 -m pip install -i https://mirrors.aliyun.com/pypi/simple/ --user uv"
    log_error "安装后执行: export PATH=\"\$HOME/.local/bin:\$PATH\" 再重新更新"
    return 1
}

_caddy_executable_usable() {
    local bin="$1"
    [ -n "$bin" ] || return 1
    [ -f "$bin" ] || return 1
    if is_windows_gitbash && command -v file >/dev/null 2>&1; then
        case "$(file -b "$bin" 2>/dev/null || true)" in
            *ELF*|*Linux*) return 1 ;;
        esac
    fi
    "$bin" version >/dev/null 2>&1
}

resolve_caddy() {
    local found="" cand bundled
    if [ -n "${RIVEREDGE_CADDY:-}" ] && _caddy_executable_usable "${RIVEREDGE_CADDY}"; then
        echo "${RIVEREDGE_CADDY}"
        return
    fi
    is_windows_gitbash && refresh_windows_path
    # Windows 便携包固定 fast-deploy/.tools/caddy，避免 PATH 里 env 等 Linux caddy 抢先
    if is_windows_gitbash; then
        bundled="$(windows_portable_caddy_exe)"
        if _caddy_executable_usable "$bundled"; then
            echo "$bundled"
            return
        fi
    fi
    if command -v caddy >/dev/null 2>&1; then
        found="$(command -v caddy)"
    fi
    for cand in \
        "${found}.exe" \
        "$found" \
        "$(windows_portable_caddy_exe)"
    do
        [ -n "$cand" ] || continue
        if _caddy_executable_usable "$cand"; then
            echo "$cand"
            return
        fi
    done
    echo ""
}

check_node() {
    is_windows_gitbash && refresh_windows_path
    local node_bin="" v p nvm_root ver
    if command -v node >/dev/null 2>&1; then
        node_bin="node"
    elif is_windows_gitbash; then
        nvm_root="${NVM_HOME:-${LOCALAPPDATA}/nvm}"
        if [[ "$nvm_root" == [A-Za-z]:* ]]; then
            nvm_root="$(cygpath -u "$nvm_root" 2>/dev/null || echo "$nvm_root")"
        fi
        for p in \
            "$FAST_DEPLOY_DIR/.tools/node/node.exe" \
            "$LOCALAPPDATA/Programs/nodejs/node.exe" \
            "/c/nvm4w/nodejs/node.exe" \
            "/c/Program Files/nodejs/node.exe" \
            "/c/Program Files (x86)/nodejs/node.exe"
        do
            [ -x "$p" ] && { node_bin="$p"; break; }
        done
        if [ -z "$node_bin" ] && [ -d "$nvm_root" ]; then
            for ver in "$nvm_root"/v*; do
                if [ -x "$ver/node.exe" ]; then
                    node_bin="$ver/node.exe"
                elif [ -x "$ver/node" ]; then
                    node_bin="$ver/node"
                fi
            done
        fi
    fi
    [ -z "$node_bin" ] && { echo "missing"; return; }
    v="$("$node_bin" -v 2>/dev/null | sed 's/^v//' | tr -d '\r')"
    [ -z "$v" ] && { echo "missing"; return; }
    if version_ge "$v" "22.0.0"; then echo "ok"; else echo "old:$v"; fi
}

_python_version_output() {
    local py=$1
    case "$py" in
        py\ -*) "$py" --version 2>&1 ;;
        *) "$py" --version 2>&1 ;;
    esac
}

check_python() {
    local py v best="" seen="" item
    while IFS= read -r py; do
        [ -n "$py" ] || continue
        _is_windows_store_stub "$py" && continue
        [[ " $seen " == *" $py "* ]] && continue
        seen="$seen $py"
        v="$(_python_version_output "$py" 2>/dev/null | grep -oE '[0-9]+\.[0-9]+(\.[0-9]+)?' | head -1)"
        [ -n "$v" ] || continue
        [[ "$v" != *.*.* ]] && v="${v}.0"
        if version_ge "$v" "3.12.0"; then echo "ok"; return; fi
        best="$v"
    done < <(_collect_python_candidates | awk '!seen[$0]++')
    [ -n "$best" ] && { echo "old:$best"; return; }
    echo "missing"
}

check_uv() {
    is_windows_gitbash && refresh_windows_path
    local uv_bin
    uv_bin="$(resolve_uv)"
    if ! "$uv_bin" --version >/dev/null 2>&1; then echo "missing"; else echo "ok"; fi
}

check_npm() {
    is_windows_gitbash && refresh_windows_path
    local npm_bin="" v node_dir p
    if command -v npm >/dev/null 2>&1; then
        npm_bin="npm"
    elif is_windows_gitbash; then
        for p in \
            "$FAST_DEPLOY_DIR/.tools/node/npm.cmd" \
            "$LOCALAPPDATA/Programs/nodejs/npm.cmd" \
            "/c/Program Files/nodejs/npm.cmd" \
            "/c/Program Files (x86)/nodejs/npm.cmd"
        do
            [ -f "$p" ] && { npm_bin="$p"; break; }
        done
    fi
    [ -z "$npm_bin" ] && { echo "missing"; return; }
    v="$("$npm_bin" -v 2>/dev/null | tr -d '\r')"
    [ -z "$v" ] && { echo "missing"; return; }
    if version_ge "$v" "10.0.0"; then echo "ok"; else echo "old:$v"; fi
}

check_postgres() {
    local v="" bin best=""
    while IFS= read -r bin; do
        [ -n "$bin" ] || continue
        _is_windows_store_stub "$bin" && continue
        [ -x "$bin" ] 2>/dev/null || continue
        v="$("$bin" --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+' | head -1)"
        [ -n "$v" ] || continue
        if version_ge "$v" "15.0"; then
            echo "ok"
            return
        fi
        best="$v"
    done < <(_collect_psql_candidates | awk '!seen[$0]++')
    [ -n "$best" ] && { echo "old:$best"; return; }
    echo "missing"
}

check_caddy() {
    local c
    c="$(resolve_caddy)"
    [ -n "$c" ] && echo "ok" || echo "missing"
}

# Caddy 在 Windows 以原生 exe 运行，需 C:/... 路径（不能是 Git Bash 的 /c/...）
caddy_native_path() {
    local p=$1
    if is_windows_gitbash; then
        if command -v cygpath >/dev/null 2>&1; then
            cygpath -m "$p"
            return
        fi
        if [[ "$p" == /[a-zA-Z]/* ]]; then
            local drive="${p:1:1}"
            drive="$(echo "$drive" | tr 'a-z' 'A-Z')"
            echo "${drive}:${p:2}"
            return
        fi
    fi
    echo "$p"
}

# reload 与 run 须使用同一绝对路径，否则 caddy reload 找不到进程
caddy_resolved_config_path() {
    local p
    p="$(caddy_native_path "$CADDYFILE")"
    if command -v realpath >/dev/null 2>&1; then
        realpath "$p" 2>/dev/null || echo "$p"
        return
    fi
    echo "$p"
}

caddy_prod_admin_address() {
    echo "$CADDY_PROD_ADMIN_ADDR"
}

caddy_dev_api_admin_address() {
    echo "$CADDY_DEV_API_ADMIN_ADDR"
}

caddy_reload_with_admin() {
    local caddy_bin=$1 caddy_config=$2 admin_addr=$3
    "$caddy_bin" reload --config "$caddy_config" --address "$admin_addr"
}

check_port() {
    local port=$1
    if is_windows_gitbash; then
        netstat -an 2>/dev/null | grep -qiE "[:\.]${port}[[:space:]].*LISTENING" && return 0
        return 1
    fi
    if command -v ss >/dev/null 2>&1; then
        ss -ltn 2>/dev/null | grep -q ":${port} " && return 0
    elif command -v lsof >/dev/null 2>&1; then
        lsof -iTCP:"$port" -sTCP:LISTEN -t >/dev/null 2>&1 && return 0
    elif command -v netstat >/dev/null 2>&1; then
        netstat -tln 2>/dev/null | grep -q ":${port} " && return 0
    fi
    return 1
}

caddy_https_enabled() {
    [ -n "${CADDY_DOMAIN:-}" ] && [ "${CADDY_ENABLE_LETSENCRYPT:-false}" = "true" ]
}

kill_all_caddy_processes() {
    local pid
    for pid in $(pgrep -f '[c]addy' 2>/dev/null || true); do
        [ -n "$pid" ] || continue
        kill -TERM "$pid" 2>/dev/null || true
    done
    sleep 2
    for pid in $(pgrep -f '[c]addy' 2>/dev/null || true); do
        [ -n "$pid" ] || continue
        kill -9 "$pid" 2>/dev/null || true
    done
}

ensure_port_free() {
    local port=$1
    local round
    if ! check_port "$port"; then
        return 0
    fi
    log_warn "清理端口 ${port}..."
    for round in 1 2 3 4 5 6; do
        kill_all_caddy_processes
        kill_port "$port"
        if ! check_port "$port"; then
            return 0
        fi
        if [ "$round" -ge 3 ] && sudo -n true 2>/dev/null; then
            sudo -n fuser -k "${port}/tcp" 2>/dev/null || true
            sleep 2
        fi
        if ! check_port "$port"; then
            return 0
        fi
        sleep 1
    done
    log_error "端口 ${port} 仍被占用："
    if command -v ss >/dev/null 2>&1; then
        ss -tlnp 2>/dev/null | grep -E ":${port}\s" || true
    elif command -v lsof >/dev/null 2>&1; then
        lsof -iTCP:"${port}" -sTCP:LISTEN 2>/dev/null || true
    fi
    log_error "若占用者为系统 caddy 或其它 root 进程，请执行:"
    log_error "  sudo systemctl stop caddy && sudo systemctl disable caddy"
    log_error "  sudo fuser -k ${port}/tcp"
    return 1
}

caddy_prepare_listen_ports() {
    load_deploy_env
    if caddy_https_enabled; then
        ensure_port_free 80 || exit 1
        ensure_port_free 443 || exit 1
    else
        ensure_port_free "$PROXY_PORT" || exit 1
    fi
}

caddy_check_listening() {
    load_deploy_env
    if caddy_https_enabled; then
        check_port 443
    else
        check_port "$PROXY_PORT"
    fi
}

caddy_listen_port_label() {
    load_deploy_env
    if caddy_https_enabled; then
        echo "443 (+80 跳转)"
    else
        echo "$PROXY_PORT"
    fi
}

caddy_export_env() {
    load_deploy_env
    export XDG_DATA_HOME="${CADDY_DATA_DIR:-$PROJECT_ROOT/.caddy-data}"
    export XDG_CONFIG_HOME="${CADDY_CONFIG_DIR:-$PROJECT_ROOT/.caddy-config}"
    mkdir -p "$XDG_DATA_HOME" "$XDG_CONFIG_HOME"
}

ensure_caddy_data_migrated() {
    caddy_export_env
    local dest="$XDG_DATA_HOME/caddy"
    if [ -d "$dest" ] && [ -n "$(ls -A "$dest" 2>/dev/null)" ]; then
        return 0
    fi
    local legacy
    for legacy in \
        "${HOME}/.local/share/caddy" \
        "/root/.local/share/caddy"; do
        [ -d "$legacy" ] || continue
        [ -n "$(ls -A "$legacy" 2>/dev/null)" ] || continue
        log_info "迁移 Caddy TLS 数据: ${legacy} -> ${dest}"
        mkdir -p "$(dirname "$dest")"
        if cp -a "$legacy" "$dest" 2>/dev/null || cp -a "$legacy/." "$dest/" 2>/dev/null; then
            [ -n "$(ls -A "$dest" 2>/dev/null)" ] && log_ok "Caddy TLS 数据已迁移至 ${XDG_DATA_HOME}"
            return 0
        fi
        log_warn "Caddy TLS 数据迁移未成功，将重新申请证书（需 80 端口公网可达）"
    done
}

wait_for_caddy_listening() {
    load_deploy_env
    local timeout="${CADDY_START_TIMEOUT:-45}"
    local retries=0
    while [ "$retries" -lt "$timeout" ]; do
        if caddy_check_listening; then
            return 0
        fi
        if [ -f "$LOGS_DIR/caddy.pid" ]; then
            local pid
            pid="$(tr -d '[:space:]' < "$LOGS_DIR/caddy.pid" 2>/dev/null || true)"
            if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then
                return 1
            fi
        fi
        sleep 1
        retries=$((retries + 1))
    done
    return 1
}

caddy_diagnose_start_failure() {
    local caddy_bin=$1 caddy_config=$2
    log_error "Caddy 启动诊断："
    if [ -f "$LOGS_DIR/caddy.log" ]; then
        tail -30 "$LOGS_DIR/caddy.log" >&2
    fi
    if [ -n "$caddy_bin" ] && [ -f "$caddy_config" ]; then
        caddy_export_env
        log_error "Caddyfile 校验:"
        "$caddy_bin" validate --config "$caddy_config" 2>&1 | tail -15 >&2 || true
    fi
    if caddy_https_enabled; then
        log_error "HTTPS 需 caddy 绑定 80/443：sudo setcap 'cap_net_bind_service=+ep' $(command -v caddy 2>/dev/null || echo caddy)"
        log_error "并确认 80/443 公网可达、系统 caddy.service 已 stop+disable"
        log_error "HTTPS 需站点域名解析到本机；apex（如 example.com）另需 www 解析；子域（如 z.example.com）勿强求 www"
    fi
}

wait_for_backend_health() {
    local retries=0
    while [ $retries -lt "$BACKEND_START_TIMEOUT" ]; do
        if curl -sf "http://127.0.0.1:${BACKEND_PORT}/health" >/dev/null 2>&1; then
            return 0
        fi
        sleep 1
        retries=$((retries + 1))
    done
    return 1
}

wait_for_frontend_ready() {
    local retries=0
    local pid=""
    while [ $retries -lt "$FRONTEND_START_TIMEOUT" ]; do
        if [ -f "$LOGS_DIR/frontend.pid" ]; then
            pid="$(cat "$LOGS_DIR/frontend.pid" 2>/dev/null || true)"
            if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then
                log_error "前端进程已退出，查看 $LOGS_DIR/frontend.log"
                return 1
            fi
        fi
        if curl -sf --max-time 2 "http://127.0.0.1:${FRONTEND_PORT}/" >/dev/null 2>&1; then
            return 0
        fi
        sleep 1
        retries=$((retries + 1))
    done
    return 1
}

wait_for_local_postgres_ready() {
    local max_wait="${1:-120}"
    db_target_is_remote && return 0
    load_deploy_env
    local db_host db_port db_user db_name db_pass psql_bin elapsed=0
    db_host="$(read_env_value DB_HOST || echo localhost)"
    case "$db_host" in
        localhost|127.0.0.1|"") ;;
        *)
            log_info "远程数据库 (${db_host})，跳过本地 PostgreSQL 等待"
            return 0
            ;;
    esac
    db_port="$(read_env_value DB_PORT || echo 5432)"
    db_user="$(read_env_value DB_USER || echo postgres)"
    db_name="$(read_env_value DB_NAME || echo riveredge)"
    db_pass="$(read_env_value DB_PASSWORD || true)"
    log_info "等待 PostgreSQL 就绪（最多 ${max_wait}s）..."
    while [ "$elapsed" -lt "$max_wait" ]; do
        if command -v pg_isready >/dev/null 2>&1; then
            if pg_isready -h 127.0.0.1 -p "$db_port" -q 2>/dev/null; then
                log_ok "PostgreSQL 已就绪"
                return 0
            fi
        else
            psql_bin="$(resolve_psql)"
            export PGPASSWORD="$db_pass"
            if "$psql_bin" -h 127.0.0.1 -p "$db_port" -U "$db_user" -d "$db_name" -c "SELECT 1" >/dev/null 2>&1; then
                unset PGPASSWORD
                log_ok "PostgreSQL 已就绪"
                return 0
            fi
            unset PGPASSWORD
        fi
        sleep 2
        elapsed=$((elapsed + 2))
    done
    log_error "PostgreSQL 在 ${max_wait}s 内未就绪，无法启动"
    return 1
}

kill_port() {
    local port=$1
    if ! check_port "$port"; then return 0; fi
    log_warn "清理端口 $port..."
    if command -v lsof >/dev/null 2>&1; then
        local pids
        pids="$(lsof -tiTCP:"$port" -sTCP:LISTEN 2>/dev/null || true)"
        for pid in $pids; do
            kill -INT "$pid" 2>/dev/null || true
        done
        sleep 2
        for pid in $pids; do
            kill -9 "$pid" 2>/dev/null || true
        done
    elif command -v fuser >/dev/null 2>&1; then
        fuser -k "${port}/tcp" 2>/dev/null || true
    fi
    sleep 1
}

graceful_kill_pid() {
    local pid=$1
    [ -z "$pid" ] && return 0
    kill -INT "$pid" 2>/dev/null || true
    sleep 3
    kill -9 "$pid" 2>/dev/null || true
}

pidfile_alive() {
    local pidf="$1"
    [ -f "$pidf" ] || return 1
    local pid
    pid="$(cat "$pidf" 2>/dev/null || true)"
    [ -n "$pid" ] || return 1
    kill -0 "$pid" 2>/dev/null
}

wait_process_stable() {
    local name="$1"
    local pidf="$2"
    local logfile="$3"
    local stable_seconds="${4:-12}"
    local i=0
    while [ "$i" -lt "$stable_seconds" ]; do
        if ! pidfile_alive "$pidf"; then
            log_error "${name} 启动后很快退出，查看 ${logfile}"
            [ -f "$logfile" ] && tail -30 "$logfile" >&2
            return 1
        fi
        sleep 1
        i=$((i + 1))
    done
    return 0
}

# Taskiq 就绪检测：低内存机上 pid 存活不等于 import 完成；定期打进度避免误以为卡死
wait_taskiq_service_ready() {
    local name="$1"
    local pidf="$2"
    local logfile="$3"
    local ready_pattern="${4:-}"
    local timeout
    local i=0
    local last_progress=0
    load_deploy_env
    timeout="${5:-${TASKIQ_START_TIMEOUT:-180}}"
    while [ "$i" -lt "$timeout" ]; do
        if ! pidfile_alive "$pidf"; then
            log_error "${name} 启动后退出，查看 ${logfile}"
            [ -f "$logfile" ] && tail -30 "$logfile" >&2
            return 1
        fi
        if [ -n "$ready_pattern" ] && [ -f "$logfile" ] && grep -qE "$ready_pattern" "$logfile" 2>/dev/null; then
            return 0
        fi
        if [ $((i - last_progress)) -ge 15 ]; then
            log_info "${name} 仍在启动（${i}s / 最多 ${timeout}s；低内存机可能较慢）..."
            if [ -f "$logfile" ]; then
                tail -3 "$logfile" | while IFS= read -r line; do
                    [ -n "$line" ] && log_info "  ${line}"
                done
            fi
            last_progress=$i
        fi
        sleep 1
        i=$((i + 1))
    done
    if pidfile_alive "$pidf"; then
        log_warn "${name} 在 ${timeout}s 内未检测到就绪日志，进程仍在运行，继续..."
        return 0
    fi
    log_error "${name} 启动超时，查看 ${logfile}"
    [ -f "$logfile" ] && tail -30 "$logfile" >&2
    return 1
}

stop_service() {
    local name=$1
    local pidf="$LOGS_DIR/${name}.pid"
    if [ -f "$pidf" ]; then
        local pid
        pid="$(cat "$pidf" 2>/dev/null || echo "")"
        if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
            if [ "$name" = "backend" ] || [ "$name" = "worker" ] || [ "$name" = "scheduler" ]; then
                graceful_kill_pid "$pid"
            else
                kill "$pid" 2>/dev/null || true
            fi
            log_info "已停止 $name (PID $pid)"
        fi
        rm -f "$pidf"
    fi
    local patterns=()
    case "$name" in
        caddy)
            patterns=("caddy run")
            ;;
        backend)
            patterns=("uvicorn server.main:app")
            ;;
        worker)
            patterns=("taskiq worker.*core.tasks.taskiq_app:broker")
            ;;
        scheduler)
            patterns=("taskiq scheduler.*core.tasks.taskiq_app:scheduler")
            ;;
        workbuddy-mcp)
            patterns=("tools/workbuddy-mcp/server.py" "workbuddy-mcp Sidecar")
            ;;
        dev-api-proxy)
            patterns=("caddy run.*Caddyfile.dev-api")
            ;;
    esac
    if [ "${#patterns[@]}" -gt 0 ]; then
        local pattern stragglers
        for pattern in "${patterns[@]}"; do
            stragglers="$(pgrep -f "$pattern" 2>/dev/null || true)"
            for spid in $stragglers; do
                [ -n "$spid" ] || continue
                if [ "$name" = "backend" ] || [ "$name" = "worker" ] || [ "$name" = "scheduler" ]; then
                    graceful_kill_pid "$spid"
                else
                    kill "$spid" 2>/dev/null || true
                fi
                log_info "已清理残留 $name (PID $spid)"
            done
        done
    fi
}

read_env_value() {
    local key=$1
    [ -f "$ENV_FILE" ] || return 1
    grep -E "^${key}=" "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- | sed 's/^["'\'']//;s/["'\'']$//'
}

# 安全写入 .env（纯 shell，避免 sed 对 / & 等特殊字符失败；不依赖 Python，向导阶段 2 即可写入）
_env_file_set() {
    local key=$1 val=$2 path=$3
    local prefix="${key}=" tmp dir found=0
    dir="$(dirname "$path")"
    mkdir -p "$dir"
    tmp="$(mktemp "${dir}/.env-set.XXXXXX" 2>/dev/null || mktemp -t env-set.XXXXXX)"
    if [ -f "$path" ]; then
        while IFS= read -r line || [ -n "$line" ]; do
            if [[ "$line" == "${prefix}"* ]] && [ "$found" -eq 0 ]; then
                printf '%s%s\n' "$prefix" "$val" >> "$tmp"
                found=1
            else
                printf '%s\n' "$line" >> "$tmp"
            fi
        done < "$path"
    fi
    if [ "$found" -eq 0 ]; then
        printf '%s%s\n' "$prefix" "$val" >> "$tmp"
    fi
    mv "$tmp" "$path"
}

set_env_value() {
    local key=$1 val=$2
    ensure_env_file
    _env_file_set "$key" "$val" "$ENV_FILE"
}

env_value_nonempty() {
    local key=$1
    [ -n "$(read_env_value "$key" 2>/dev/null || true)" ]
}

_env_read_trim() {
    # Windows/VMware 共享盘上的 deploy.env 常带 CRLF / NBSP；空白只当未配置
    local val="$1"
    val="${val//$'\r'/}"
    val="${val//$'\xc2\xa0'/}"
    val="${val#"${val%%[![:space:]]*}"}"
    val="${val%"${val##*[![:space:]]}"}"
    printf '%s' "$val"
}

read_deploy_env_value() {
    local key=$1 val
    [ -f "$DEPLOY_ENV_FILE" ] || return 1
    val="$(grep -E "^${key}=" "$DEPLOY_ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- | sed 's/^["'\'']//;s/["'\'']$//' || true)"
    val="$(_env_read_trim "$val")"
    [ -n "$val" ] || return 1
    printf '%s\n' "$val"
}

_is_git_repo_url() {
    case "$1" in
        https://*/*|http://*/*|git@*:*|ssh://*) return 0 ;;
    esac
    return 1
}

_read_repo_url_or_default() {
    local key="$1" default="$2" val
    val="$(read_deploy_env_value "$key" || true)"
    val="$(_env_read_trim "$val")"
    if _is_git_repo_url "$val"; then
        printf '%s\n' "$val"
    else
        printf '%s\n' "$default"
    fi
}

set_deploy_env_value() {
    local key=$1 val=$2
    [ -f "$DEPLOY_ENV_FILE" ] || cp "$DEPLOY_ENV_EXAMPLE" "$DEPLOY_ENV_FILE"
    _env_file_set "$key" "$val" "$DEPLOY_ENV_FILE"
}

# ---------- 版本渠道（prod=生产版·默认 / develop=开发版·主动选择）----------
# 主仓与 kuaigeyun-dist / kuaigeyun-aoci / 专业 / 定制 / H5 仓统一使用 GIT_BRANCH。
# 各仓不再单独配置分支：旧 deploy.env 里的 *_GIT_BRANCH 已不再读取，设置渠道时一并清除。
STALE_REPO_BRANCH_KEYS=(WEB_DIST_GIT_BRANCH AOCI_GIT_BRANCH PRO_GIT_BRANCH CUSTOM_GIT_BRANCH CLIENT_GIT_BRANCH)

# 未传分支时按 deploy.env → 环境变量 → 默认 prod 取值（与 load_deploy_env 的生效顺序一致）
deploy_channel_label() {
    local branch="${1:-}"
    if [ -z "$branch" ]; then
        branch="$(read_deploy_env_value GIT_BRANCH || true)"
        [ -n "$branch" ] || branch="${GIT_BRANCH:-prod}"
    fi
    if [ "$branch" = "prod" ]; then
        echo "生产版 prod"
    else
        echo "开发版 ${branch}"
    fi
}

_env_file_unset() {
    local key=$1 path=$2
    local prefix="${key}=" tmp dir line
    [ -f "$path" ] || return 0
    grep -q "^${prefix}" "$path" 2>/dev/null || return 0
    dir="$(dirname "$path")"
    tmp="$(mktemp "${dir}/.env-unset.XXXXXX" 2>/dev/null || mktemp -t env-unset.XXXXXX)"
    while IFS= read -r line || [ -n "$line" ]; do
        if [[ "$line" != "${prefix}"* ]]; then
            printf '%s\n' "$line" >>"$tmp"
        fi
    done <"$path"
    mv "$tmp" "$path"
}

purge_stale_repo_branch_keys() {
    local key
    [ -f "$DEPLOY_ENV_FILE" ] || return 0
    for key in "${STALE_REPO_BRANCH_KEYS[@]}"; do
        _env_file_unset "$key" "$DEPLOY_ENV_FILE"
    done
}

# 写入版本渠道并立即生效（export）。previous 为切换前的渠道（未知留空）：确有切换时提示后续动作。
# 发版机 build.web / publish.aoci 不经此函数，它们按源码分支发布。
set_deploy_channel() {
    local branch="$1" previous="${2:-}"
    set_deploy_env_value GIT_BRANCH "$branch"
    purge_stale_repo_branch_keys
    export GIT_BRANCH="$branch"
    log_ok "版本渠道: $(deploy_channel_label "$branch")（主仓、前端产物、AOCI、专业/定制/H5 仓统一跟随）"
    if [ -n "$previous" ] && [ "$previous" != "$branch" ]; then
        log_warn "切换渠道后须执行「更新系统」（向导 [3] 或 deploy.sh update），拉取 ${branch} 分支的代码与前端产物"
        if [ "$branch" = "prod" ]; then
            log_warn "注意：develop 上已执行的数据库迁移不会随切回 prod 而回滚"
        fi
    fi
}

# 由 deploy.sh update / 向导安装·更新写入 riveredge-backend/.env，供工作台版本 API 读取。
# 须在启动后端前调用，以便新进程加载 PLATFORM_BUILD_TIME / GIT_SHA。
record_deploy_release_metadata() {
    ensure_env_file
    load_deploy_env
    local sha build_time install_id remote branch git_remote
    git_remote="${GIT_REMOTE:-origin}"
    sha="$(git -C "$PROJECT_ROOT" rev-parse --short HEAD 2>/dev/null | tr -d '[:space:]')"
    build_time="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
    remote="$(git -C "$PROJECT_ROOT" remote get-url "$git_remote" 2>/dev/null | tr -d '[:space:]' || true)"
    if [ -z "$remote" ]; then
        remote="$(git -C "$PROJECT_ROOT" remote get-url origin 2>/dev/null | tr -d '[:space:]' || true)"
    fi
    branch="$(git -C "$PROJECT_ROOT" rev-parse --abbrev-ref HEAD 2>/dev/null | tr -d '[:space:]' || true)"
    install_id="$(read_env_value INSTALL_INSTANCE_ID 2>/dev/null || true)"
    if [ -z "$install_id" ]; then
        install_id="$(python -c "import uuid; print(uuid.uuid4())" 2>/dev/null || true)"
        [ -n "$install_id" ] && set_env_value INSTALL_INSTANCE_ID "$install_id"
    fi
    [ -n "$sha" ] && set_env_value GIT_SHA "$sha"
    set_env_value PLATFORM_BUILD_TIME "$build_time"
    [ -n "$remote" ] && set_env_value BUILD_GIT_REMOTE "$remote"
    [ -n "$branch" ] && [ "$branch" != "HEAD" ] && set_env_value BUILD_GIT_BRANCH "$branch"
    log_info "发版记录: install_id=${install_id:-unknown} commit=${sha:-unknown} remote=${remote:-unknown} branch=${branch:-unknown} deploy_time=${build_time}"
}

# update / 向导 [3] 更新后强制重启后端，避免 .env 已写入 GIT_SHA 但旧进程仍持有旧环境。
ensure_backend_restarted_for_release() {
    stop_service backend
    kill_port "$BACKEND_PORT"
    if bg_enabled; then
        kill_port "$BACKEND_PORT_BLUE" 2>/dev/null || true
        kill_port "$BACKEND_PORT_GREEN" 2>/dev/null || true
    fi
    export FORCE_BACKEND_RESTART=1
}

admin_config_complete() {
    local pass user
    pass="$(read_env_value PLATFORM_SUPERADMIN_PASSWORD || true)"
    user="$(read_env_value PLATFORM_SUPERADMIN_USERNAME || true)"
    [ -z "$user" ] && user="infra_admin"
    [ -n "$pass" ] && [ ${#pass} -ge 6 ] && [ -n "$user" ]
}

server_access_configured() {
    [ -n "$(read_deploy_env_value SERVER_IP || true)" ]
}

env_needs_configure() {
    [ ! -f "$ENV_FILE" ] && return 0
    local jwt base_url
    if ! db_config_complete; then
        return 0
    fi
    if ! admin_config_complete; then
        return 0
    fi
    if ! server_access_configured; then
        return 0
    fi
    jwt="$(read_env_value JWT_SECRET_KEY || true)"
    if [ -z "$jwt" ] || [ "$jwt" = "your-secret-key-here-change-in-production" ]; then
        return 0
    fi
    if [ "$DEPLOY_MODE" = "prod" ]; then
        base_url="$(read_env_value BASE_URL || true)"
        [ -z "$base_url" ] && return 0
    fi
    return 1
}

ensure_env_file() {
    if [ ! -f "$ENV_FILE" ]; then
        cp "$BACKEND_DIR/.env.example" "$ENV_FILE"
    fi
}

# 纠正历史 .env.example 误写的 TIMEZONE=UTC / USE_TZ=false（时区契约收口后会差 8 小时）。
# 仅改已知错误值；已是 Asia/Shanghai 或其他显式业务时区则不动。
ensure_timezone_env() {
    ensure_env_file
    local tz use_tz changed=0
    tz="$(read_env_value TIMEZONE 2>/dev/null || true)"
    use_tz="$(read_env_value USE_TZ 2>/dev/null || true)"
    case "$(printf '%s' "$tz" | tr '[:upper:]' '[:lower:]')" in
        ''|utc|gmt|etc/utc|etc/gmt)
            set_env_value TIMEZONE "Asia/Shanghai"
            log_warn "已纠正 TIMEZONE=${tz:-<空>} → Asia/Shanghai（旧 .env.example 误写 UTC）"
            changed=1
            ;;
    esac
    case "$(printf '%s' "$use_tz" | tr '[:upper:]' '[:lower:]')" in
        ''|false|0|no)
            set_env_value USE_TZ "true"
            log_warn "已纠正 USE_TZ=${use_tz:-<空>} → true"
            changed=1
            ;;
    esac
    if [ "$changed" -eq 1 ]; then
        # 进程仍持有旧环境变量；启动路径须强制重启
        export FORCE_BACKEND_RESTART=1
        log_ok "时区环境已校正：TIMEZONE=$(read_env_value TIMEZONE) USE_TZ=$(read_env_value USE_TZ)；将强制重启后端"
    else
        log_info "时区环境 OK：TIMEZONE=${tz} USE_TZ=${use_tz}"
    fi
}

db_target_is_remote() {
    [ "$(read_env_value DB_TARGET 2>/dev/null || true)" = "remote" ]
}

db_config_complete() {
    local pass host name user port target
    target="$(read_env_value DB_TARGET || true)"
    pass="$(read_env_value DB_PASSWORD || true)"
    host="$(read_env_value DB_HOST || true)"
    name="$(read_env_value DB_NAME || true)"
    user="$(read_env_value DB_USER || true)"
    port="$(read_env_value DB_PORT || true)"
    [ -n "$target" ] && [ -n "$pass" ] && [ -n "$host" ] && [ -n "$name" ] && [ -n "$user" ] && [ -n "$port" ]
}

read_password_twice() {
    local prompt=$1 p1 p2
    read -rsp "${prompt}: " p1; echo >&2
    read -rsp "再次确认: " p2; echo >&2
    if [ "$p1" != "$p2" ]; then
        log_error "两次密码不一致"
        return 1
    fi
    if [ ${#p1} -lt 1 ]; then
        log_error "密码不能为空"
        return 1
    fi
    printf '%s' "$p1"
}

check_postgres_deploy() {
    if db_target_is_remote; then
        if test_db_connection; then echo "ok"; else echo "conn_failed"; fi
        return
    fi
    check_postgres
}

postgres_bootstrap_local() {
    local db_user db_pass db_name db_port psql_bin escaped sql
    db_user="$(read_env_value DB_USER || echo postgres)"
    db_pass="$(read_env_value DB_PASSWORD)"
    db_name="$(read_env_value DB_NAME || echo riveredge)"
    db_port="$(read_env_value DB_PORT || echo "$(detect_postgres_port)")"
    psql_bin="$(resolve_psql)"

    [ -n "$db_pass" ] || { log_error "DB_PASSWORD 未配置"; return 1; }

    log_info "初始化本地 PostgreSQL (${db_user}@${db_port}/${db_name})..."

    postgres_run_alter_password "postgres" "$db_port" "$db_pass" || {
        log_error "设置 postgres 超级用户密码失败，请确认 PostgreSQL 已启动"
        return 1
    }

    if [ "$db_user" != "postgres" ]; then
        escaped="$(postgres_sql_escape "$db_pass")"
        sql="DO \$\$ BEGIN
IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${db_user}') THEN
  CREATE ROLE \"${db_user}\" LOGIN PASSWORD '${escaped}' CREATEDB;
ELSE
  ALTER ROLE \"${db_user}\" WITH PASSWORD '${escaped}';
END IF;
END \$\$;"
        if is_windows_gitbash; then
            postgres_psql_local "$db_port" -v ON_ERROR_STOP=1 -c "$sql" || return 1
        else
            sudo -u postgres psql -p "$db_port" -d postgres -v ON_ERROR_STOP=1 -c "$sql" 2>/dev/null || \
                sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -c "$sql" || return 1
        fi
    fi

    if is_windows_gitbash; then
        if ! postgres_psql_local "$db_port" -tc "SELECT 1 FROM pg_database WHERE datname='${db_name}'" 2>/dev/null | grep -q 1; then
            postgres_psql_local "$db_port" -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"${db_name}\" OWNER \"${db_user}\";" || return 1
        fi
    elif ! sudo -u postgres psql -p "$db_port" -d postgres -tc "SELECT 1 FROM pg_database WHERE datname='${db_name}'" 2>/dev/null | grep -q 1; then
        if ! sudo -u postgres psql -p "$db_port" -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"${db_name}\" OWNER \"${db_user}\";" 2>/dev/null; then
            sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"${db_name}\" OWNER \"${db_user}\";" || return 1
        fi
    fi

    export PGPASSWORD="$db_pass"
    if ! "$psql_bin" -h localhost -p "$db_port" -U "$db_user" -d "$db_name" -c "SELECT 1" >/dev/null 2>&1; then
        unset PGPASSWORD
        log_error "数据库初始化后连接验证失败"
        return 1
    fi
    unset PGPASSWORD
    log_ok "本地 PostgreSQL 已就绪"
}

resolve_psql() {
    local bin v best_bin="" best_v=""
    while IFS= read -r bin; do
        [ -n "$bin" ] || continue
        _is_windows_store_stub "$bin" && continue
        [ -x "$bin" ] 2>/dev/null || continue
        v="$("$bin" --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+' | head -1)"
        [ -n "$v" ] || continue
        version_ge "$v" "15.0" || continue
        if [ -z "$best_v" ] || version_ge "$v" "$best_v"; then
            best_v="$v"
            best_bin="$bin"
        fi
    done < <(_collect_psql_candidates | awk '!seen[$0]++')
    [ -n "$best_bin" ] && { echo "$best_bin"; return; }
    command -v psql 2>/dev/null || echo "psql"
}

postgres_psql_local() {
    local port=$1
    shift
    local psql_bin pass
    psql_bin="$(resolve_psql)"
    if is_windows_gitbash; then
        pass="$(read_env_value DB_PASSWORD || true)"
        export PGPASSWORD="$pass"
        "$psql_bin" -h localhost -p "$port" -U postgres -d postgres "$@"
        local rc=$?
        unset PGPASSWORD
        return $rc
    fi
    sudo -u postgres psql -p "$port" -d postgres "$@" 2>/dev/null || sudo -u postgres psql -d postgres "$@"
}

detect_postgres_port() {
    local from_env
    from_env="$(read_env_value DB_PORT 2>/dev/null || true)"
    [ -n "$from_env" ] && { echo "$from_env"; return; }
    if is_windows_gitbash; then
        echo "5432"
        return
    fi
    if command -v pg_lsclusters >/dev/null 2>&1; then
        local port
        port="$(pg_lsclusters -h 2>/dev/null | awk 'NR>1 && $1+0>=15 && $4=="online"{print $3; exit}')"
        [ -n "$port" ] && { echo "$port"; return; }
        port="$(pg_lsclusters -h 2>/dev/null | awk 'NR>1 && $4=="online"{print $3; exit}')"
        [ -n "$port" ] && { echo "$port"; return; }
    fi
    echo "5432"
}

test_db_connection() {
    local psql_bin host port user pass dbname err
    psql_bin="$(resolve_psql)"
    host="$(read_env_value DB_HOST || echo localhost)"
    port="$(read_env_value DB_PORT || echo "$(detect_postgres_port)")"
    user="$(read_env_value DB_USER || echo postgres)"
    pass="$(read_env_value DB_PASSWORD)"
    dbname="$(read_env_value DB_NAME || echo riveredge)"
    export PGPASSWORD="$pass"
    if "$psql_bin" -h "$host" -p "$port" -U "$user" -d "$dbname" -c "SELECT 1" >/dev/null 2>&1; then
        unset PGPASSWORD
        return 0
    fi
    if "$psql_bin" -h "$host" -p "$port" -U "$user" -d postgres -c "SELECT 1" >/dev/null 2>&1; then
        if [ "$host" = "localhost" ] || [ "$host" = "127.0.0.1" ]; then
            "$psql_bin" -h "$host" -p "$port" -U "$user" -d postgres -tc "SELECT 1 FROM pg_database WHERE datname='${dbname}'" 2>/dev/null | grep -q 1 || \
                "$psql_bin" -h "$host" -p "$port" -U "$user" -d postgres -c "CREATE DATABASE \"${dbname}\";" >/dev/null 2>&1
        fi
        unset PGPASSWORD
        return 0
    fi
    err="$("$psql_bin" -h "$host" -p "$port" -U "$user" -d postgres -c "SELECT 1" 2>&1)" || true
    unset PGPASSWORD
    log_error "连接 ${user}@${host}:${port}/${dbname} 失败: ${err##*$'\n'}"
    log_error "常见原因: 端口不对(PG15 常为 5433)、密码与本机 postgres 不一致、服务未启动"
    return 1
}

postgres_can_local_reset() {
    local host=${1:-localhost}
    { [ "$host" = "localhost" ] || [ "$host" = "127.0.0.1" ]; } || return 1
    case "$(uname -s)" in
        Linux|Darwin) ;;
        *) return 1 ;;
    esac
    command -v sudo >/dev/null 2>&1 || return 1
    return 0
}

postgres_sql_escape() {
    local s=$1
    s="${s//\\/\\\\}"
    s="${s//\'/\'\'}"
    printf '%s' "$s"
}

postgres_run_alter_password() {
    local db_user=$1 db_port=$2 new_pass=$3
    local sql escaped psql_bin
    escaped="$(postgres_sql_escape "$new_pass")"
    sql="ALTER USER \"${db_user}\" WITH PASSWORD '${escaped}';"
    if is_windows_gitbash; then
        psql_bin="$(resolve_psql)"
        local pass
        pass="$(read_env_value DB_PASSWORD || true)"
        export PGPASSWORD="$pass"
        if "$psql_bin" -h localhost -p "$db_port" -U "$db_user" -d postgres -v ON_ERROR_STOP=1 -c "$sql" >/dev/null 2>&1; then
            unset PGPASSWORD
            return 0
        fi
        export PGPASSWORD="$new_pass"
        if "$psql_bin" -h localhost -p "$db_port" -U "$db_user" -d postgres -v ON_ERROR_STOP=1 -c "$sql" >/dev/null 2>&1; then
            unset PGPASSWORD
            return 0
        fi
        unset PGPASSWORD
        return 1
    fi
    if sudo -u postgres psql -p "$db_port" -d postgres -v ON_ERROR_STOP=1 -c "$sql" >/dev/null 2>&1; then
        return 0
    fi
    sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -c "$sql" >/dev/null 2>&1
}

configure_postgres_password_manual() {
    local db_pass input
    db_pass="$(read_env_value DB_PASSWORD || true)"
    if [ -z "$db_pass" ]; then
        read -rsp "PostgreSQL 密码 (DB_PASSWORD): " db_pass; echo
        [ ${#db_pass} -lt 1 ] && { log_error "DB_PASSWORD 不能为空"; exit 1; }
        set_env_value DB_PASSWORD "$db_pass"
    else
        read -rsp "PostgreSQL 密码 [已配置，回车跳过 / 输入新密码]: " input; echo
        if [ -n "$input" ]; then
            set_env_value DB_PASSWORD "$input"
        fi
    fi
}

configure_postgres_password_reset() {
    local db_user=$1 db_host=$2 db_port=$3
    local confirm new_pass new_pass2

    if ! postgres_can_local_reset "$db_host"; then
        log_error "强制重置仅支持本机 localhost（Linux/macOS + sudo -u postgres）"
        exit 1
    fi

    echo ""
    log_warn "━━ 强制重置密码 · 风险须知 ━━"
    echo "  · 将修改 PostgreSQL 用户「${db_user}」的登录密码"
    echo "  · 使用旧密码的其他应用、脚本、副本/从库连接将立即失效"
    echo "  · 需 sudo 以系统 postgres 用户执行，无法用于远程数据库主机"
    echo "  · 若不确定影响范围，请选择「手动填写」模式"
    echo ""
    read -rp "确认强制重置请输入 yes: " confirm
    [ "$confirm" = "yes" ] || { log_error "已取消强制重置"; exit 1; }

    read -rsp "新的 PostgreSQL 密码: " new_pass; echo
    [ ${#new_pass} -lt 1 ] && { log_error "密码不能为空"; exit 1; }
    read -rsp "再次确认新密码: " new_pass2; echo
    [ "$new_pass" = "$new_pass2" ] || { log_error "两次输入的密码不一致"; exit 1; }

    log_info "正在重置 PostgreSQL 用户 ${db_user}@${db_host}:${db_port} 的密码..."
    if ! postgres_run_alter_password "$db_user" "$db_port" "$new_pass"; then
        log_error "密码重置失败，请确认 PostgreSQL 已启动且 sudo -u postgres psql 可用"
        exit 1
    fi
    set_env_value DB_PASSWORD "$new_pass"
    log_ok "密码已重置并写入 .env"
}

configure_postgres_password() {
    local db_user db_host db_port mode
    db_user="$(read_env_value DB_USER || echo postgres)"
    db_host="$(read_env_value DB_HOST || echo localhost)"
    db_port="$(read_env_value DB_PORT || echo "$(detect_postgres_port)")"

    echo ""
    log_info "PostgreSQL 密码配置方式:"
    echo "  1) 手动填写 — 使用你已知的数据库密码连接"
    if postgres_can_local_reset "$db_host"; then
        echo "  2) 强制重置 — 将本机 ${db_user} 用户密码改为你设置的新密码（有风险，见下文）"
        read -rp "请选择 [1/2] (默认 1): " mode
    else
        echo "  （本机 localhost 以外或当前系统不支持强制重置，请选手动填写）"
        mode=1
    fi
    mode="${mode:-1}"
    case "$mode" in
        2) configure_postgres_password_reset "$db_user" "$db_host" "$db_port" ;;
        *) configure_postgres_password_manual ;;
    esac
}

generate_jwt_secret() {
    local secret py
    if command -v openssl >/dev/null 2>&1; then
        secret="$(openssl rand -base64 32 2>/dev/null | tr -d '\n\r=')"
        if [ -n "$secret" ]; then
            echo "$secret"
            return 0
        fi
    fi
    for py in python3.12 python3 python; do
        command -v "$py" >/dev/null 2>&1 || continue
        secret="$("$py" -c 'import secrets; print(secrets.token_urlsafe(32))' 2>/dev/null || true)"
        if [ -n "$secret" ]; then
            echo "$secret"
            return 0
        fi
    done
    log_error "无法生成 JWT 密钥（需要 openssl 或 Python）"
    return 1
}

normalize_domain_input() {
    local raw="${1:-}"
    raw="$(echo "$raw" | tr '[:upper:]' '[:lower:]' | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's|^https\?://||' -e 's|/.*$||' -e 's|:.*$||')"
    printf '%s' "$raw"
}

caddy_domain_apex() {
    local d
    d="$(normalize_domain_input "${1:-}")"
    case "$d" in
        www.*) printf '%s' "${d#www.}" ;;
        *) printf '%s' "$d" ;;
    esac
}

caddy_domain_www() {
    local apex
    apex="$(caddy_domain_apex "${1:-}")"
    printf 'www.%s' "$apex"
}

caddy_site_addr_for_domain() {
    local domain="${1:-}"
    load_deploy_env
    domain="$(normalize_domain_input "$domain")"
    if [ -z "$domain" ]; then
        echo ":${PROXY_PORT}"
        return 0
    fi
    if [ "$CADDY_ENABLE_LETSENCRYPT" = "true" ]; then
        local apex www_host label_count
        apex="$(caddy_domain_apex "$domain")"
        # 仅 apex（两段，如 example.com）自动挂 www；子域（如 z.z-erp.vip）只绑配置域名
        label_count="$(printf '%s' "$apex" | awk -F. '{print NF}')"
        if [ "$label_count" -eq 2 ]; then
            www_host="$(caddy_domain_www "$domain")"
            echo "${apex}, ${www_host}"
        else
            echo "${apex}"
        fi
    else
        echo "http://${domain}:${PROXY_PORT}"
    fi
}

prod_cors_origins() {
    local server_ip="${1:-}"
    load_deploy_env
    [ -n "$server_ip" ] || server_ip="$(read_deploy_env_value SERVER_IP || true)"
    [ -n "$server_ip" ] || server_ip="$(detect_server_ip)"
    local base_url cors apex www_host label_count
    if [ -n "$CADDY_DOMAIN" ]; then
        if [ "$CADDY_ENABLE_LETSENCRYPT" = "true" ]; then
            apex="$(caddy_domain_apex "$CADDY_DOMAIN")"
            base_url="https://${apex}"
            cors="${base_url},http://${apex}:${PROXY_PORT},http://${server_ip}:${PROXY_PORT},http://127.0.0.1:${PROXY_PORT},http://localhost:${PROXY_PORT}"
            label_count="$(printf '%s' "$apex" | awk -F. '{print NF}')"
            if [ "$label_count" -eq 2 ]; then
                www_host="$(caddy_domain_www "$CADDY_DOMAIN")"
                cors="${cors},https://${www_host},http://${www_host}:${PROXY_PORT}"
            fi
        else
            base_url="http://${CADDY_DOMAIN}:${PROXY_PORT}"
            cors="${base_url},http://${server_ip}:${PROXY_PORT},http://127.0.0.1:${PROXY_PORT},http://localhost:${PROXY_PORT}"
        fi
    else
        base_url="http://${server_ip}:${PROXY_PORT}"
        cors="${base_url},http://127.0.0.1:${PROXY_PORT},http://localhost:${PROXY_PORT}"
    fi
    printf '%s\n%s' "$base_url" "$cors"
}

sync_prod_app_urls() {
    load_deploy_env
    [ "$DEPLOY_MODE" = "prod" ] || return 0
    [ -f "$ENV_FILE" ] || return 0
    local server_ip base_url cors cur_base cur_cors
    server_ip="$(read_deploy_env_value SERVER_IP || true)"
    [ -n "$server_ip" ] || server_ip="$(detect_server_ip)"
    mapfile -t _prod_cors < <(prod_cors_origins "$server_ip")
    base_url="${_prod_cors[0]:-}"
    cors="${_prod_cors[1]:-}"
    cur_base="$(read_env_value BASE_URL || true)"
    cur_cors="$(read_env_value CORS_ORIGINS || true)"
    if [ "$cur_base" != "$base_url" ] || [ "$cur_cors" != "$cors" ]; then
        set_env_value BASE_URL "$base_url"
        set_env_value CORS_ORIGINS "$cors"
        log_info "已同步 BASE_URL / CORS_ORIGINS（含 www 域名）"
    fi
}

is_ipv4_address() {
    [[ "${1:-}" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]
}

resolve_prod_web_url() {
    local server_ip="${1:-}"
    load_deploy_env
    [ -n "$server_ip" ] || server_ip="$(read_deploy_env_value SERVER_IP || true)"
    [ -n "$server_ip" ] || server_ip="$(detect_server_ip)"
    if [ -n "$CADDY_DOMAIN" ]; then
        if [ "$CADDY_ENABLE_LETSENCRYPT" = "true" ]; then
            echo "https://$(caddy_domain_apex "$CADDY_DOMAIN")"
            return 0
        fi
        echo "http://${CADDY_DOMAIN}:${PROXY_PORT}"
        return 0
    fi
    echo "http://${server_ip}:${PROXY_PORT}"
}

collect_caddy_proxy_port_config() {
    local current_port input port
    load_deploy_env
    [ "$DEPLOY_MODE" = "prod" ] || return 0
    [ -f "$DEPLOY_ENV_FILE" ] || cp "$DEPLOY_ENV_EXAMPLE" "$DEPLOY_ENV_FILE"

    current_port="$(read_deploy_env_value PROXY_PORT || true)"
    [ -n "$current_port" ] || current_port="${PROXY_PORT:-8080}"

    echo ""
    log_info "Caddy 对外监听端口（PROXY_PORT，本项目主站入口）"
    echo "    默认 8080；启用域名 HTTPS 时主站走 80/443，此端口仍可作为 IP 备用入口"
    echo "    端口 <1024 时 Linux 可能需: sudo setcap 'cap_net_bind_service=+ep' \$(which caddy)"
    read -rp "Caddy 端口 (PROXY_PORT) [${current_port}]: " input
    port="${input:-$current_port}"
    port="$(printf '%s' "$port" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')"
    if ! printf '%s' "$port" | grep -qE '^[1-9][0-9]{0,4}$'; then
        log_error "端口无效: ${port}（须为 1-65535 的整数）"
        return 1
    fi
    if [ "$port" -lt 1 ] || [ "$port" -gt 65535 ]; then
        log_error "端口超出范围: ${port}"
        return 1
    fi
    set_deploy_env_value PROXY_PORT "$port"
    load_deploy_env
    if [ "$port" -lt 1024 ]; then
        log_warn "已设置特权端口 ${port}，若绑定失败请为 caddy 授予 cap_net_bind_service"
    fi
    log_ok "Caddy 端口: ${port}"
}

collect_prod_domain_https_config() {
    local current_domain current_le choice domain input enable_input enable_le default_le
    load_deploy_env
    [ "$DEPLOY_MODE" = "prod" ] || return 0
    [ -f "$DEPLOY_ENV_FILE" ] || cp "$DEPLOY_ENV_EXAMPLE" "$DEPLOY_ENV_FILE"

    current_domain="$(read_deploy_env_value CADDY_DOMAIN || true)"
    current_le="$(read_deploy_env_value CADDY_ENABLE_LETSENCRYPT || echo false)"

    log_info "生产环境 Web 访问方式："
    echo "    1) 仅 IP — http://服务器IP:${PROXY_PORT}"
    if [ -n "$current_domain" ]; then
        echo "    2) 使用域名 — 当前: ${current_domain} (HTTPS: ${current_le})"
    else
        echo "    2) 使用域名 — 可自动申请 Let's Encrypt HTTPS 证书"
    fi
    read -rp "请选择 [1/2] (默认 1): " choice
    case "${choice:-1}" in
        2|domain|https)
            if [ -n "$current_domain" ]; then
                read -rp "生产域名 [${current_domain}]: " input
                domain="${input:-$current_domain}"
            else
                read -rp "请输入生产域名 (例如 app.example.com): " domain
            fi
            domain="$(normalize_domain_input "$domain")"
            [ -n "$domain" ] || { log_error "域名不能为空"; return 1; }
            domain="$(caddy_domain_apex "$domain")"

            if is_ipv4_address "$domain"; then
                log_warn "Let's Encrypt 不支持 IP 证书，域名已保存但仅使用 HTTP"
                set_deploy_env_value CADDY_DOMAIN "$domain"
                set_deploy_env_value CADDY_ENABLE_LETSENCRYPT "false"
                log_ok "已配置: http://${domain}:${PROXY_PORT}"
                return 0
            fi

            default_le="Y"
            [ "$current_le" = "false" ] && default_le="n"
            read -rp "是否启用 HTTPS (Let's Encrypt)? [Y/n]: " enable_input
            enable_input="${enable_input:-$default_le}"
            case "$enable_input" in
                n|N|no|No|NO|false) enable_le="false" ;;
                *) enable_le="true" ;;
            esac
            set_deploy_env_value CADDY_DOMAIN "$domain"
            set_deploy_env_value CADDY_ENABLE_LETSENCRYPT "$enable_le"
            load_deploy_env
            if [ "$enable_le" = "true" ]; then
                local _apex _labels
                _apex="$(caddy_domain_apex "$domain")"
                _labels="$(printf '%s' "$_apex" | awk -F. '{print NF}')"
                if [ "$_labels" -eq 2 ]; then
                    log_ok "已配置: https://${_apex} 与 https://$(caddy_domain_www "$domain")（apex 与 www 均需 DNS 指向本机且公网 80/443 可达）"
                else
                    log_ok "已配置: https://${_apex}（子域仅绑此主机名；需 DNS 指向本机且公网 80/443 可达）"
                fi
            else
                log_ok "已配置: http://${domain}:${PROXY_PORT}"
            fi
            ;;
        *)
            set_deploy_env_value CADDY_DOMAIN ""
            set_deploy_env_value CADDY_ENABLE_LETSENCRYPT "false"
            load_deploy_env
            log_ok "已选择 IP 访问模式"
            ;;
    esac
}

# 收集当前额外反代条目（列表文件 + CADDY_EXTRA_PROXIES），每行一条「站点 -> 上游」
collect_caddy_extra_proxy_entries() {
    load_deploy_env
    local list_file="${CADDY_EXTRA_PROXIES_FILE:-$FAST_DEPLOY_DIR/config/caddy-extra-proxies.list}"
    local line entry rest site upstream

    if [ -f "$list_file" ]; then
        while IFS= read -r line || [ -n "$line" ]; do
            line="${line%%#*}"
            line="$(printf '%s' "$line" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')"
            [ -n "$line" ] || continue
            site=""
            upstream=""
            if parse_caddy_extra_proxy_entry "$line" 2>/dev/null; then
                printf '%s -> %s\n' "$site" "$upstream"
            fi
        done < "$list_file"
    fi

    if [ -n "${CADDY_EXTRA_PROXIES:-}" ]; then
        rest="$(printf '%s' "$CADDY_EXTRA_PROXIES" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
        while [ -n "$rest" ]; do
            case "$rest" in
                *,*)
                    entry="${rest%%,*}"
                    rest="${rest#*,}"
                    ;;
                *)
                    entry="$rest"
                    rest=""
                    ;;
            esac
            entry="$(printf '%s' "$entry" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')"
            [ -n "$entry" ] || continue
            site=""
            upstream=""
            if parse_caddy_extra_proxy_entry "$entry" 2>/dev/null; then
                printf '%s -> %s\n' "$site" "$upstream"
            fi
        done
    fi
}

caddy_extra_proxy_count() {
    collect_caddy_extra_proxy_entries | grep -c . || true
}

save_caddy_extra_proxy_entries() {
    # stdin: 每行「站点 -> 上游」；写入列表文件并清空 CADDY_EXTRA_PROXIES，避免双源重复
    load_deploy_env
    local list_file="${CADDY_EXTRA_PROXIES_FILE:-$FAST_DEPLOY_DIR/config/caddy-extra-proxies.list}"
    local line site upstream count=0
    mkdir -p "$(dirname "$list_file")"
    {
        printf '%s\n' "# 由部署面板「修改配置」写入；格式: 站点 -> host:port"
        while IFS= read -r line || [ -n "$line" ]; do
            line="$(printf '%s' "$line" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')"
            [ -n "$line" ] || continue
            site=""
            upstream=""
            parse_caddy_extra_proxy_entry "$line" || return 1
            printf '%s -> %s\n' "$site" "$upstream"
            count=$((count + 1))
        done
    } > "$list_file"
    set_deploy_env_value CADDY_EXTRA_PROXIES ""
    load_deploy_env
    log_ok "已保存 ${count} 条额外反向代理 → ${list_file}"
}

collect_caddy_extra_proxies_config() {
    local choice site upstream entry idx del_idx reload_input
    local -a entries=()
    load_deploy_env
    [ "$DEPLOY_MODE" = "prod" ] || return 0

    while IFS= read -r entry || [ -n "$entry" ]; do
        [ -n "$entry" ] || continue
        entries+=("$entry")
    done < <(collect_caddy_extra_proxy_entries)

    echo ""
    log_info "额外反向代理：把其它域名转到内网服务（与本项目主站并列）"
    echo "    示例站点: http://app.example.com"
    echo "    示例上游: 192.168.1.10:8888"
    echo "    http://域名 = 仅 HTTP；裸域名 = 自动 HTTPS"

    while true; do
        echo ""
        if [ "${#entries[@]}" -eq 0 ]; then
            echo "    当前: （无）"
        else
            echo "    当前:"
            idx=1
            for entry in "${entries[@]}"; do
                echo "      ${idx}) ${entry}"
                idx=$((idx + 1))
            done
        fi
        echo "    a) 添加一条"
        if [ "${#entries[@]}" -gt 0 ]; then
            echo "    d) 删除一条"
            echo "    c) 清空全部"
        fi
        echo "    0) 完成并保存"
        read -rp "请选择 [a/d/c/0] (默认 0): " choice
        choice="${choice:-0}"
        case "$choice" in
            a|A|add)
                read -rp "站点 (如 http://app.example.com): " site
                site="$(printf '%s' "$site" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's|/*$||')"
                [ -n "$site" ] || { log_warn "站点不能为空"; continue; }
                read -rp "上游 host:port (如 192.168.1.10:8888): " upstream
                upstream="$(printf '%s' "$upstream" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's|/*$||')"
                entry="${site}->${upstream}"
                site=""
                upstream=""
                if ! parse_caddy_extra_proxy_entry "$entry"; then
                    continue
                fi
                entries+=("${site} -> ${upstream}")
                log_ok "已加入: ${site} -> ${upstream}"
                ;;
            d|D|del|delete)
                if [ "${#entries[@]}" -eq 0 ]; then
                    log_warn "当前没有可删条目"
                    continue
                fi
                read -rp "删除序号 [1-${#entries[@]}]: " del_idx
                if ! printf '%s' "$del_idx" | grep -qE '^[0-9]+$'; then
                    log_warn "序号无效"
                    continue
                fi
                if [ "$del_idx" -lt 1 ] || [ "$del_idx" -gt "${#entries[@]}" ]; then
                    log_warn "序号超出范围"
                    continue
                fi
                log_info "已删除: ${entries[$((del_idx - 1))]}"
                unset "entries[$((del_idx - 1))]"
                # 压缩数组下标
                local -a _compact=()
                for entry in "${entries[@]}"; do
                    [ -n "${entry:-}" ] && _compact+=("$entry")
                done
                entries=("${_compact[@]}")
                ;;
            c|C|clear)
                entries=()
                log_ok "已清空（保存后生效）"
                ;;
            0|done|q|Q)
                break
                ;;
            *)
                log_warn "未知选项: ${choice}"
                ;;
        esac
    done

    if [ "${#entries[@]}" -eq 0 ]; then
        printf '' | save_caddy_extra_proxy_entries || return 1
    else
        printf '%s\n' "${entries[@]}" | save_caddy_extra_proxy_entries || return 1
    fi

    if [ "${CADDY_CONFIG_SKIP_RELOAD:-0}" = "1" ]; then
        return 0
    fi
    configure_offer_caddy_reload
}

configure_offer_caddy_reload() {
    local reload_input
    [ "$DEPLOY_MODE" = "prod" ] || return 0
    read -rp "是否立即 reload Caddy 使配置生效？ [Y/n]: " reload_input
    case "${reload_input:-Y}" in
        n|N|no|No|NO)
            log_info "稍后执行 ./fast-deploy/deploy.sh start 时会应用"
            ;;
        *)
            if reload_caddy_prod_config; then
                :
            else
                log_warn "Caddy reload 未成功（服务可能未在运行）；请稍后 start"
            fi
            ;;
    esac
}

apply_app_config() {
    local jwt server_ip detected_ip base_url admin_user cors
    load_deploy_env

    admin_user="$(read_env_value PLATFORM_SUPERADMIN_USERNAME || true)"
    [ -z "$admin_user" ] && set_env_value PLATFORM_SUPERADMIN_USERNAME "infra_admin"

    jwt="$(read_env_value JWT_SECRET_KEY || true)"
    if [ -z "$jwt" ] || [ "$jwt" = "your-secret-key-here-change-in-production" ]; then
        jwt="$(generate_jwt_secret)"
        set_env_value JWT_SECRET_KEY "$jwt"
    fi

    detected_ip="$(detect_server_ip)"
    server_ip="$(read_deploy_env_value SERVER_IP || true)"
    [ -z "$server_ip" ] && server_ip="$detected_ip"
    set_deploy_env_value SERVER_IP "$server_ip"
    load_deploy_env

    if [ "$DEPLOY_MODE" = "prod" ]; then
        set_env_value ENVIRONMENT production
        set_env_value DEBUG false
        base_url=""
        cors=""
        mapfile -t _prod_cors < <(prod_cors_origins "$server_ip")
        base_url="${_prod_cors[0]:-}"
        cors="${_prod_cors[1]:-}"
        set_env_value BASE_URL "$base_url"
        set_env_value CORS_ORIGINS "$cors"
    else
        set_env_value HOST "0.0.0.0"
        # PC 前端 / Expo Web / 工位 Vite：loopback + 局域网 IP
        set_env_value CORS_ORIGINS "http://${server_ip}:${FRONTEND_PORT},http://127.0.0.1:${FRONTEND_PORT},http://localhost:${FRONTEND_PORT},http://${server_ip}:8098,http://127.0.0.1:8098,http://localhost:8098,http://${server_ip}:8081,http://127.0.0.1:8081,http://localhost:8081,http://${server_ip}:8300,http://127.0.0.1:8300,http://localhost:8300"
    fi
    sync_deploy_optional_features_to_backend_env
}

blue_green_deploy_status_label() {
    load_deploy_env
    if [ -f "$BG_STATE_FILE" ]; then
        echo "已启用 (active=$(bg_active_slot 2>/dev/null || echo ?), 槽位 ${BACKEND_PORT_BLUE}/${BACKEND_PORT_GREEN})"
        return
    fi
    if [ "${BLUE_GREEN_DEPLOY:-0}" = "1" ]; then
        echo "配置开启 (槽位 ${BACKEND_PORT_BLUE}/${BACKEND_PORT_GREEN})"
        return
    fi
    echo "未启用 (update 时可选蓝绿，默认传统)"
}

print_configure_summary() {
    local db_user db_host db_port db_name server_ip admin_user
    db_user="$(read_env_value DB_USER || echo postgres)"
    db_host="$(read_env_value DB_HOST || echo localhost)"
    db_port="$(read_env_value DB_PORT || echo "$(detect_postgres_port)")"
    db_name="$(read_env_value DB_NAME || echo riveredge)"
    server_ip="$(read_deploy_env_value SERVER_IP || detect_server_ip)"
    admin_user="$(read_env_value PLATFORM_SUPERADMIN_USERNAME || echo infra_admin)"
    echo "  数据库: ${db_user}@${db_host}:${db_port}/${db_name}"
    echo "  超管账号: ${admin_user}"
    echo "  版本渠道: $(deploy_channel_label)"
    echo "  蓝绿部署: $(blue_green_deploy_status_label)"
    if [ "$DEPLOY_MODE" = "prod" ]; then
        echo "  Caddy 端口: ${PROXY_PORT}"
        echo "  访问地址: $(resolve_prod_web_url "$server_ip")"
        if [ -n "$CADDY_DOMAIN" ] && [ "$CADDY_ENABLE_LETSENCRYPT" = "true" ]; then
            echo "  备用 IP: http://${server_ip}:${PROXY_PORT}"
        fi
        echo "  额外反代: $(caddy_extra_proxy_count) 条"
    else
        echo "  访问地址: http://${server_ip}:${FRONTEND_PORT} (Web) / http://${server_ip}:${BACKEND_PORT} (API)"
    fi
    print_support_contact
}

configure_prompt_database_edit() {
    local db_user db_host db_port db_name db_target input db_pass
    db_target="$(read_env_value DB_TARGET || true)"
    [ -z "$db_target" ] && db_target="local"
    log_info "当前数据库模式: ${db_target} (local=本地 / remote=远程)"
    read -rp "数据库部署 [local/remote，回车保持]: " input
    if [ -n "$input" ]; then
        case "$input" in
            remote|2) set_env_value DB_TARGET "remote" ;;
            *) set_env_value DB_TARGET "local"; set_env_value DB_HOST "localhost" ;;
        esac
    fi
    db_target="$(read_env_value DB_TARGET || echo local)"

    db_user="$(read_env_value DB_USER || echo postgres)"
    read -rp "PostgreSQL 用户名 [${db_user}]: " input
    db_user="${input:-$db_user}"
    set_env_value DB_USER "$db_user"

    if [ "$db_target" = "remote" ]; then
        db_host="$(read_env_value DB_HOST || true)"
        read -rp "PostgreSQL 主机 [${db_host}]: " input
        db_host="${input:-$db_host}"
        set_env_value DB_HOST "$db_host"
    else
        set_env_value DB_HOST "localhost"
    fi

    db_port="$(read_env_value DB_PORT || echo "$(detect_postgres_port)")"
    read -rp "PostgreSQL 端口 [${db_port}]: " input
    db_port="${input:-$db_port}"
    set_env_value DB_PORT "$db_port"

    db_name="$(read_env_value DB_NAME || echo riveredge)"
    read -rp "数据库名 [${db_name}]: " input
    db_name="${input:-$db_name}"
    set_env_value DB_NAME "$db_name"

    read -rsp "PostgreSQL 密码 [回车跳过 / 输入新密码]: " input; echo
    if [ -n "$input" ]; then
        set_env_value DB_PASSWORD "$input"
    fi
}

configure_section_database() {
    local db_user db_host db_port db_name input
    echo ""
    log_info "[数据库]"
    if db_config_complete && [ "${CONFIGURE_FORCE_DB_EDIT:-0}" != "1" ] && [ "${CONFIGURE_ALLOW_DB_EDIT:-0}" != "1" ]; then
        log_info "数据库已配置，跳过（菜单中选此项或设置 CONFIGURE_ALLOW_DB_EDIT=1 可改）"
        return 0
    fi
    if db_config_complete; then
        configure_prompt_database_edit
    else
        db_user="$(read_env_value DB_USER || true)"
        [ -z "$db_user" ] && db_user="postgres"
        read -rp "PostgreSQL 用户名 [${db_user}]: " input
        db_user="${input:-$db_user}"
        set_env_value DB_USER "$db_user"

        db_host="$(read_env_value DB_HOST || true)"
        [ -z "$db_host" ] && db_host="localhost"
        read -rp "PostgreSQL 主机 [${db_host}] (本地填 localhost，远程填 IP): " input
        db_host="${input:-$db_host}"
        set_env_value DB_HOST "$db_host"

        db_port="$(read_env_value DB_PORT || true)"
        [ -z "$db_port" ] && db_port="$(detect_postgres_port)"
        read -rp "PostgreSQL 端口 [${db_port}]: " input
        db_port="${input:-$db_port}"
        set_env_value DB_PORT "$db_port"

        db_name="$(read_env_value DB_NAME || true)"
        [ -z "$db_name" ] && db_name="riveredge"
        read -rp "数据库名 [${db_name}]: " input
        db_name="${input:-$db_name}"
        set_env_value DB_NAME "$db_name"

        configure_postgres_password
    fi
}

configure_section_admin() {
    local admin_user admin_pass input
    echo ""
    log_info "[平台超管]"
    admin_user="$(read_env_value PLATFORM_SUPERADMIN_USERNAME || true)"
    [ -z "$admin_user" ] && admin_user="infra_admin"
    if ! admin_config_complete; then
        read -rp "平台超级管理员用户名 [${admin_user}]: " input
        admin_user="${input:-$admin_user}"
        set_env_value PLATFORM_SUPERADMIN_USERNAME "$admin_user"
        read -rsp "平台超级管理员密码: " admin_pass; echo
        [ ${#admin_pass} -lt 8 ] && { log_error "超管密码至少 8 位"; return 1; }
        set_env_value PLATFORM_SUPERADMIN_PASSWORD "$admin_pass"
    else
        read -rsp "平台超管密码 [已配置，回车跳过 / 输入新密码]: " input; echo
        if [ -n "$input" ]; then
            [ ${#input} -lt 8 ] && { log_error "超管密码至少 8 位"; return 1; }
            set_env_value PLATFORM_SUPERADMIN_PASSWORD "$input"
        fi
        read -rp "平台超管用户名 [${admin_user}，回车跳过]: " input
        if [ -n "$input" ]; then
            set_env_value PLATFORM_SUPERADMIN_USERNAME "$input"
        fi
    fi
}

configure_section_server_ip() {
    local detected_ip server_ip input
    echo ""
    log_info "[服务器 IP]"
    detected_ip="$(detect_server_ip)"
    server_ip="$(read_deploy_env_value SERVER_IP || true)"
    [ -z "$server_ip" ] && server_ip="$detected_ip"
    log_info "检测到本机 IP: ${detected_ip}"
    read -rp "服务器 IP (浏览器访问地址) [${server_ip}]: " input
    server_ip="${input:-$server_ip}"
    set_deploy_env_value SERVER_IP "$server_ip"
    load_deploy_env
}

# 版本渠道：prod=生产版（默认）/ develop=开发版（须主动选择）。回车保持当前渠道；切换后需「更新系统」才会拉取新分支。
configure_section_channel() {
    local current default_choice input
    echo ""
    log_info "[版本渠道]"
    load_deploy_env
    current="${GIT_BRANCH:-prod}"
    default_choice=1
    [ "$current" = "develop" ] && default_choice=2
    log_info "当前: $(deploy_channel_label "$current")"
    echo "    1) 生产版 prod — 稳定版本，只接收验证后合入的发布（默认）"
    echo "    2) 开发版 develop — 最新功能与修复"
    read -rp "选择版本渠道 [1/2，回车保持 ${default_choice}]: " input
    case "${input:-$default_choice}" in
        1|prod) input="prod" ;;
        2|develop) input="develop" ;;
        *) log_error "无效选择: ${input}"; return 1 ;;
    esac
    set_deploy_channel "$input" "$current"
}

configure_run_all_sections() {
    local skip_reload="${1:-0}"
    CONFIGURE_FORCE_DB_EDIT=1 configure_section_database || return 1
    configure_section_admin || return 1
    configure_section_server_ip || return 1
    configure_section_channel || return 1
    if [ "$DEPLOY_MODE" = "prod" ]; then
        collect_caddy_proxy_port_config || return 1
        echo ""
        collect_prod_domain_https_config || return 1
        if [ "$skip_reload" = "1" ]; then
            CADDY_CONFIG_SKIP_RELOAD=1 collect_caddy_extra_proxies_config || return 1
        else
            collect_caddy_extra_proxies_config || return 1
        fi
    fi
}

configure_menu_loop() {
    local choice need_caddy_reload=0
    load_deploy_env

    while true; do
        echo ""
        log_info "修改配置 — 选择要调整的分类（可多次挑选）"
        echo "    1) 数据库"
        echo "    2) 平台超管账号"
        echo "    3) 服务器 IP"
        echo "    4) 版本渠道（默认生产版 prod / 开发版 develop 需主动选择）"
        if [ "$DEPLOY_MODE" = "prod" ]; then
            echo "    5) Caddy 端口 (PROXY_PORT)"
            echo "    6) 域名与 HTTPS"
            echo "    7) 额外反向代理"
        fi
        echo "    a) 全部设置（按顺序走完以上各项）"
        echo "    0) 完成并退出"
        read -rp "请选择: " choice
        choice="$(printf '%s' "${choice:-}" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')"
        case "$choice" in
            1)
                CONFIGURE_FORCE_DB_EDIT=1 configure_section_database || return 1
                ;;
            2)
                configure_section_admin || return 1
                ;;
            3)
                configure_section_server_ip || return 1
                ;;
            4)
                configure_section_channel || return 1
                ;;
            5)
                if [ "$DEPLOY_MODE" != "prod" ]; then
                    log_warn "仅生产模式可配置 Caddy 端口"
                    continue
                fi
                collect_caddy_proxy_port_config || return 1
                need_caddy_reload=1
                ;;
            6)
                if [ "$DEPLOY_MODE" != "prod" ]; then
                    log_warn "仅生产模式可配置域名"
                    continue
                fi
                echo ""
                collect_prod_domain_https_config || return 1
                need_caddy_reload=1
                ;;
            7)
                if [ "$DEPLOY_MODE" != "prod" ]; then
                    log_warn "仅生产模式可配置额外反代"
                    continue
                fi
                CADDY_CONFIG_SKIP_RELOAD=1 collect_caddy_extra_proxies_config || return 1
                need_caddy_reload=1
                ;;
            a|A|all)
                configure_run_all_sections 1 || return 1
                need_caddy_reload=1
                ;;
            0|q|Q|"")
                break
                ;;
            *)
                log_warn "未知选项: ${choice}"
                ;;
        esac
    done

    if [ "$need_caddy_reload" = "1" ]; then
        configure_offer_caddy_reload
    fi
}

cmd_configure() {
    log_info "配置应用环境..."
    apply_cn_mirrors
    if [ ! -f "$ENV_FILE" ]; then
        cp "$BACKEND_DIR/.env.example" "$ENV_FILE"
        log_info "已从 .env.example 创建 $ENV_FILE"
    fi
    [ -f "$DEPLOY_ENV_FILE" ] || cp "$DEPLOY_ENV_EXAMPLE" "$DEPLOY_ENV_FILE"
    load_deploy_env

    # 向导「修改配置」或已具备库/超管时：分类菜单；首次缺配置时仍走全部设置
    if [ "${CONFIGURE_MENU:-0}" = "1" ] || [ "${CONFIGURE_ALLOW_DB_EDIT:-0}" = "1" ] \
        || { db_config_complete && admin_config_complete; }; then
        configure_menu_loop || exit 1
    else
        configure_run_all_sections 0 || exit 1
    fi

    apply_app_config

    log_info "测试数据库连接..."
    if ! test_db_connection; then
        exit 1
    fi
    log_ok "配置完成"
    print_configure_summary
}

# 后端 uv sync/run extras：由 deploy.env OPT_INVOICE_OCR / OPT_PDF_PRINT 选装。
# Chromium 浏览器是否补装由 OPT_PDF_PRINT 控制（开启即装）。
backend_uv_extra_args() {
    local args=""
    if deploy_opt_invoice_ocr_enabled; then
        args="${args} --extra ocr"
    fi
    if deploy_opt_pdf_print_enabled; then
        args="${args} --extra pdf"
    fi
    printf '%s' "$args"
}

# uv sync 后的 .venv Python（Windows pip 版 uv 的 `uv run` 易 trampoline 失败，迁移/脚本优先直调）
backend_venv_python() {
    local py=""
    if [ -f "$BACKEND_DIR/.venv/Scripts/python.exe" ]; then
        py="$BACKEND_DIR/.venv/Scripts/python.exe"
    elif [ -x "$BACKEND_DIR/.venv/bin/python" ]; then
        py="$BACKEND_DIR/.venv/bin/python"
    fi
    [ -n "$py" ] || return 1
    [ -f "$py" ] || return 1
    "$py" --version >/dev/null 2>&1 || return 1
    echo "$py"
}

# Windows Git Bash + pip 安装的 uv：`uv run` 会走 trampoline，在 Roaming Scripts / 部分盘符路径下失败。
# 与 11-04 部署脚本无关；以前能启动多为独立 uv.exe 或 PATH 未混 Linux 版。sync 后直调 .venv Python 等价于旧行为。
_backend_nohup() {
    local logfile="$1" pidfile="$2"
    shift 2
    local vpy
    if is_windows_gitbash && vpy="$(backend_venv_python)"; then
        # 直调 python.exe 时勿再传 argv 里的 python（否则会被当成脚本路径 riveredge-backend/python）
        [ "${1:-}" = "python" ] && shift
        nohup "$vpy" "$@" >>"$logfile" 2>&1 &
    else
        nohup "$(resolve_uv)" run $(backend_uv_extra_args) "$@" >>"$logfile" 2>&1 &
    fi
    echo $! >"$pidfile"
}

backend_run_python() {
    local vpy
    if is_windows_gitbash && vpy="$(backend_venv_python)"; then
        [ "${1:-}" = "python" ] && shift
        "$vpy" "$@"
    else
        "$(resolve_uv)" run $(backend_uv_extra_args) "$@"
    fi
}

backend_run_python_no_sync() {
    local vpy
    if is_windows_gitbash && vpy="$(backend_venv_python)"; then
        [ "${1:-}" = "python" ] && shift
        "$vpy" "$@"
    else
        "$(resolve_uv)" run --no-sync $(backend_uv_extra_args) "$@"
    fi
}

# glibc 多 arena 收敛：降低 CPython 多线程下 RSS 虚高（生产 API / Worker 启动路径唯一出口）
export_production_malloc_tuning() {
    export MALLOC_ARENA_MAX="${MALLOC_ARENA_MAX:-2}"
    export MALLOC_TRIM_THRESHOLD_="${MALLOC_TRIM_THRESHOLD_:-131072}"
}

# 将 riveredge-backend/.env 导出到当前 shell（不覆盖已有环境变量键）。
# deploy.env 与 .env 分工：前者部署开关，后者含 RIVEREDGE_DB_POOL_* 等运行态；
# 仅 source deploy.env 时低配池写进 .env 却进不了进程。
# 约定：调用方先 load_deploy_env，再 export_backend_dotenv。
export_backend_dotenv() {
    if [ ! -f "$ENV_FILE" ]; then
        return 0
    fi
    if [ ! -r "$ENV_FILE" ]; then
        log_warn "无法读取 ${ENV_FILE}，跳过导出 backend .env"
        return 0
    fi
    local _exports
    _exports="$(
        ENV_FILE_PATH="$ENV_FILE" python3 - <<'PY'
import os, shlex
from pathlib import Path
path = Path(os.environ["ENV_FILE_PATH"])
for raw in path.read_text(encoding="utf-8").splitlines():
    line = raw.strip()
    if not line or line.startswith("#") or "=" not in line:
        continue
    key, val = line.split("=", 1)
    key = key.strip()
    if not key or not key.replace("_", "").isalnum() or key[0].isdigit():
        continue
    if key in os.environ:
        continue
    val = val.strip()
    if len(val) >= 2 and val[0] == val[-1] and val[0] in "'\"":
        val = val[1:-1]
    print(f"export {key}={shlex.quote(val)}")
PY
    )" || {
        log_warn "导出 backend .env 失败，跳过"
        return 0
    }
    # shellcheck disable=SC2086
    eval "$_exports"
}

systemd_managed_prod_stack() {
    [ -f "$SYSTEMD_BACKEND_UNIT_PATH" ]
}

start_prod_via_systemd() {
    local unit service_user
    if ! command -v systemctl >/dev/null 2>&1; then
        return 1
    fi
    # pull 后可能再次变成 100644 / CRLF，启动前必须修好，否则 203/EXEC
    ensure_systemd_exec_scripts_ready || return 1
    # root 改过 deploy.env 权限时，服务用户 source 失败 → 秒退死循环；启动前强制收口
    service_user="$(resolve_service_user --quiet)" || {
        log_error "无法解析非 root 服务用户，无法修复 deploy.env 归属"
        return 1
    }
    fix_systemd_runtime_permissions "$service_user" || return 1
    log_info "通过 systemd 启动生产栈（子进程 OOM 后自动 Restart）..."
    if [ "$(id -u)" -eq 0 ]; then
        systemctl reset-failed "$SYSTEMD_UNIT_NAME" "$SYSTEMD_BACKEND_UNIT_NAME" 2>/dev/null || true
        systemctl start "$SYSTEMD_UNIT_NAME"
    elif sudo -n true 2>/dev/null; then
        sudo systemctl reset-failed "$SYSTEMD_UNIT_NAME" "$SYSTEMD_BACKEND_UNIT_NAME" 2>/dev/null || true
        sudo systemctl start "$SYSTEMD_UNIT_NAME"
    else
        log_error "需要 sudo 启动 systemd 单元: sudo systemctl start ${SYSTEMD_UNIT_NAME}"
        return 1
    fi
    log_info "等待后端就绪（最多 ${BACKEND_START_TIMEOUT}s）..."
    if ! wait_for_backend_health; then
        log_error "后端启动超时，查看: journalctl -u ${SYSTEMD_BACKEND_UNIT_NAME} -n 50 --no-pager"
        return 1
    fi
    if ! verify_caddy_serving; then
        log_error "Caddy 未就绪，查看: journalctl -u ${SYSTEMD_CADDY_UNIT_NAME} -n 50 --no-pager"
        return 1
    fi
    prepare_workbuddy_mcp_for_prod_deploy || true
    start_workbuddy_mcp_prod || return 1
    log_ok "systemd 生产栈已就绪"
    return 0
}

stop_prod_via_systemd() {
    if ! command -v systemctl >/dev/null 2>&1; then
        return 1
    fi
    if [ "$(id -u)" -eq 0 ]; then
        systemctl stop "$SYSTEMD_UNIT_NAME" 2>/dev/null || true
    else
        sudo systemctl stop "$SYSTEMD_UNIT_NAME" 2>/dev/null || true
    fi
}

# 开发 API：reload exclude 在 Python 侧（server/dev_reload.py），避免 Windows Bash 通配展开
backend_dev_server_entry() {
    printf '%s' "python scripts/run_dev_server.py"
}

# uv sync 用的 PyPI 源列表：显式 UV_INDEX_URL 优先，再国内镜像，最后官方。
# 清华优先：阿里云对 lock hash 路径 .whl.metadata 常 404。
backend_uv_index_urls() {
    local primary="${UV_INDEX_URL:-}"
    local url
    if [ -n "$primary" ]; then
        printf '%s\n' "$primary"
    fi
    for url in \
        "https://pypi.tuna.tsinghua.edu.cn/simple/" \
        "https://mirrors.aliyun.com/pypi/simple/" \
        "https://pypi.org/simple/"; do
        if [ -z "$primary" ] || [ "$url" != "$primary" ]; then
            printf '%s\n' "$url"
        fi
    done
}

uv_sync_backend_with_fallback() {
    local extras_args="$1"
    local url synced=0
    local -a urls=()
    local _old_pwd="$PWD"
    mapfile -t urls < <(backend_uv_index_urls)
    # 未开国内镜像时只走官方，避免海外机绕阿里云
    if [ "${USE_MIRROR}" = "0" ]; then
        urls=("https://pypi.org/simple/")
        [ -n "${UV_INDEX_URL:-}" ] && urls=("${UV_INDEX_URL}")
    fi
    # 勿用子 shell：成功源必须写回父进程 UV_INDEX_URL，否则后续 uv run 仍打阿里云 404
    cd "$BACKEND_DIR" || return 1
    export SETUPTOOLS_EGG_INFO_DIR="$LOGS_DIR"
    export UV_LINK_MODE="${UV_LINK_MODE:-copy}"
    export UV_HTTP_TIMEOUT="${UV_HTTP_TIMEOUT:-600}"
    for url in "${urls[@]}"; do
        [ -n "$url" ] || continue
        log_info "uv sync index: $url"
        export UV_INDEX_URL="$url"
        # shellcheck disable=SC2086
        if "$(resolve_uv)" sync --no-install-project ${extras_args}; then
            synced=1
            log_info "uv sync 采用镜像: $url"
            break
        fi
        log_warn "uv sync 失败，尝试下一镜像: $url"
    done
    cd "$_old_pwd" || true
    [ "$synced" = "1" ]
}

sync_backend_deps() {
    if [ "${_BACKEND_DEPS_SYNCED:-0}" = "1" ]; then
        return 0
    fi
    apply_cn_mirrors
    ensure_uv || { log_error "Python 依赖同步失败"; exit 1; }
    ensure_backend_python_for_uv
    log_info "同步 Python 依赖..."
    log_special "uv sync extras:$(backend_uv_extra_args)（选装见 OPT_INVOICE_OCR / OPT_PDF_PRINT；Chromium 见 PLAYWRIGHT_POSTINSTALL_ENABLE）"
    uv_sync_backend_with_fallback "$(backend_uv_extra_args)" \
        || { log_error "Python 依赖同步失败"; exit 1; }
    if is_windows_gitbash; then
        ensure_pyzbar_windows_native
    elif [ "$(uname -s)" = "Linux" ] && deploy_opt_invoice_ocr_enabled; then
        ensure_linux_invoice_parse_runtime
    fi
    _BACKEND_DEPS_SYNCED=1
}

playwright_postinstall_enabled() {
    # PDF 选装开启即补装 Chromium（不再被 PLAYWRIGHT_POSTINSTALL_ENABLE=0 挡住；
    # 该变量仅作文档/兼容字段，开启 OPT_PDF_PRINT 时会写回 1）。
    deploy_opt_pdf_print_enabled
}

resolve_playwright_browsers_path() {
    load_deploy_env
    echo "${PLAYWRIGHT_BROWSERS_PATH:-$PROJECT_ROOT/.playwright-browsers}"
}

_playwright_arch_suffix() {
    case "$(uname -m)" in
        aarch64|arm64) echo "-arm64" ;;
        *) echo "-x64" ;;
    esac
}

_playwright_version_ge() {
    # $1=已装版本如 1.63.0；$2=下限如 1.61.0 → 0=已达下限
    local cur="${1:-0}" need="${2:-0}"
    printf '%s\n%s\n' "$need" "$cur" | sort -V | head -1 | grep -qx "$need"
}

_playwright_installed_version() {
    # 尽量读已装 Playwright；失败返回空（由调用方按保守策略处理）
    local uv_bin ver
    uv_bin="$(resolve_uv 2>/dev/null)" || return 0
    [ -n "$uv_bin" ] || return 0
    [ -d "$BACKEND_DIR" ] || return 0
    ver="$(
        cd "$BACKEND_DIR" 2>/dev/null && \
        "$uv_bin" run --no-sync python -m playwright --version 2>/dev/null | \
            awk '{print $2; exit}'
    )" || true
    if [ -z "$ver" ]; then
        ver="$(
            cd "$BACKEND_DIR" 2>/dev/null && \
            "$uv_bin" run --extra pdf python -m playwright --version 2>/dev/null | \
                awk '{print $2; exit}'
        )" || true
    fi
    printf '%s' "$ver"
}

_playwright_os_id_version() {
    # 输出: "<id> <version_id>"，不污染当前 shell
    [ -f /etc/os-release ] || { echo "linux "; return 0; }
    # shellcheck disable=SC1091
    (
        set -a
        # shellcheck disable=SC1091
        . /etc/os-release
        set +a
        printf '%s %s' "$(printf '%s' "${ID:-linux}" | tr '[:upper:]' '[:lower:]')" "${VERSION_ID:-}"
    )
}

_playwright_auto_platform_override() {
    # 按 /etc/os-release + Playwright 版本选择 install/install-deps 用的宿主平台。
    # 空字符串 = 不覆盖，交给 Playwright 原生探测。
    # deploy.env 已设 PLAYWRIGHT_HOST_PLATFORM_OVERRIDE 时本函数不会被用来覆盖。
    [ "$(uname -s)" = "Linux" ] || { echo ""; return 0; }

    local id ver major minor arch pw_ver os_line
    os_line="$(_playwright_os_id_version)"
    id="${os_line%% *}"
    ver="${os_line#* }"
    major="${ver%%.*}"
    minor="${ver#*.}"
    minor="${minor%%.*}"
    case "$major" in ''|*[!0-9]*) major=0 ;; esac
    case "$minor" in ''|*[!0-9]*) minor=0 ;; esac
    arch="$(_playwright_arch_suffix)"
    pw_ver="$(_playwright_installed_version)"

    case "$id" in
        ubuntu|linuxmint|pop|elementary|zorin)
            # Playwright 官方 Ubuntu 宿主：22.04 / 24.04；1.61+ 增加 26.04
            if [ "$major" -ge 28 ]; then
                # 尚未收录的更新发行版：优先用已支持的最新 LTS 构建
                if [ -n "$pw_ver" ] && _playwright_version_ge "$pw_ver" "1.61.0"; then
                    echo "ubuntu26.04${arch}"
                else
                    echo "ubuntu24.04${arch}"
                fi
                return 0
            fi
            if [ "$major" -ge 26 ]; then
                if [ -n "$pw_ver" ] && _playwright_version_ge "$pw_ver" "1.61.0"; then
                    echo ""  # 1.61+ 原生 ubuntu26.04
                else
                    echo "ubuntu24.04${arch}"
                fi
                return 0
            fi
            if [ "$major" -ge 22 ]; then
                echo ""
                return 0
            fi
            # 更老 Ubuntu：钉到 22.04 构建
            echo "ubuntu22.04${arch}"
            return 0
            ;;
        debian)
            # Playwright 对 Debian 有独立表；未知新版本回退到相近 Ubuntu 构建
            if [ "$major" -ge 14 ]; then
                if [ -n "$pw_ver" ] && _playwright_version_ge "$pw_ver" "1.61.0"; then
                    echo "ubuntu26.04${arch}"
                else
                    echo "ubuntu24.04${arch}"
                fi
                return 0
            fi
            echo ""
            return 0
            ;;
        *)
            echo ""
            return 0
            ;;
    esac
}

playwright_apply_host_platform() {
    # 安装 Chromium / install-deps 前调用：按系统版本选对 Playwright 依赖平台
    # deploy.env 显式设置的 OVERRIDE 优先；自动探测结果可在 uv sync 后随 Playwright 版本重算
    local auto reason_os reason_pw
    if [ -n "${PLAYWRIGHT_HOST_PLATFORM_OVERRIDE:-}" ] && [ "${PLAYWRIGHT_HOST_PLATFORM_AUTO:-0}" != "1" ]; then
        export PLAYWRIGHT_HOST_PLATFORM_OVERRIDE
        return 0
    fi
    [ "$(uname -s)" = "Linux" ] || return 0

    auto="$(_playwright_auto_platform_override)"
    if [ -z "$auto" ]; then
        unset PLAYWRIGHT_HOST_PLATFORM_OVERRIDE 2>/dev/null || true
        unset PLAYWRIGHT_HOST_PLATFORM_AUTO 2>/dev/null || true
        return 0
    fi

    export PLAYWRIGHT_HOST_PLATFORM_OVERRIDE="$auto"
    export PLAYWRIGHT_HOST_PLATFORM_AUTO=1
    reason_os="$(_playwright_os_id_version)"
    reason_pw="$(_playwright_installed_version)"
    if [ "${PLAYWRIGHT_PLATFORM_LOGGED:-0}" != "1" ] || [ "${PLAYWRIGHT_PLATFORM_LOGGED_VALUE:-}" != "$auto" ]; then
        log_special "Playwright 宿主平台: ${reason_os} → PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=${auto}（Playwright ${reason_pw:-未知}）"
        PLAYWRIGHT_PLATFORM_LOGGED=1
        PLAYWRIGHT_PLATFORM_LOGGED_VALUE="$auto"
    fi
}

playwright_export_env() {
    # 无论是否后台补装，运行时都要指向同一浏览器目录（关闭补装≠删除已装 Chromium）
    export PLAYWRIGHT_BROWSERS_PATH="$(resolve_playwright_browsers_path)"
    mkdir -p "$PLAYWRIGHT_BROWSERS_PATH"
    playwright_apply_host_platform
}

_playwright_fallback_platform_override() {
    case "$(uname -m)" in
        aarch64|arm64) echo "ubuntu24.04-arm64" ;;
        *) echo "ubuntu24.04-x64" ;;
    esac
}

_playwright_install_chromium_browser() {
    local uv_bin="$1"
    local override
    playwright_export_env
    if (cd "$BACKEND_DIR" && "$uv_bin" run --extra pdf python -m playwright install chromium); then
        return 0
    fi
    if [ "$(uname -s)" != "Linux" ]; then
        return 1
    fi
    # 自动探测仍失败时，再钉到 24.04 构建重试一次
    override="$(_playwright_fallback_platform_override)"
    if [ "${PLAYWRIGHT_HOST_PLATFORM_OVERRIDE:-}" = "$override" ]; then
        return 1
    fi
    log_warn "Playwright install chromium 失败，改用 PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=${override}"
    (cd "$BACKEND_DIR" && \
        PLAYWRIGHT_HOST_PLATFORM_OVERRIDE="$override" \
        "$uv_bin" run --extra pdf python -m playwright install chromium)
}

_playwright_install_system_deps() {
    # Linux：为 chrome-headless-shell 安装系统 .so（需 sudo）；无权限时只打印指引
    local uv_bin="$1"
    local override
    [ "$(uname -s)" = "Linux" ] || return 0
    playwright_export_env
    if ! _sudo_can_run; then
        log_warn "无免密 sudo，无法自动安装 Chromium 系统库"
        log_warn "请手动执行: cd ${BACKEND_DIR} && sudo env PLAYWRIGHT_BROWSERS_PATH=${PLAYWRIGHT_BROWSERS_PATH} ${PLAYWRIGHT_HOST_PLATFORM_OVERRIDE:+PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=$PLAYWRIGHT_HOST_PLATFORM_OVERRIDE} $(resolve_uv) run --extra pdf python -m playwright install-deps chromium"
        return 1
    fi
    log_info "安装 Chromium 系统依赖（playwright install-deps${PLAYWRIGHT_HOST_PLATFORM_OVERRIDE:+，平台 $PLAYWRIGHT_HOST_PLATFORM_OVERRIDE}）..."
    if (cd "$BACKEND_DIR" && "$uv_bin" run --extra pdf python -m playwright install-deps chromium); then
        log_ok "Chromium 系统依赖已安装"
        return 0
    fi
    override="$(_playwright_fallback_platform_override)"
    if [ "${PLAYWRIGHT_HOST_PLATFORM_OVERRIDE:-}" != "$override" ]; then
        log_warn "install-deps 失败，改用 PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=${override}"
        if (cd "$BACKEND_DIR" && \
            PLAYWRIGHT_HOST_PLATFORM_OVERRIDE="$override" \
            "$uv_bin" run --extra pdf python -m playwright install-deps chromium); then
            log_ok "Chromium 系统依赖已安装（平台回退 ${override}）"
            return 0
        fi
    fi
    log_warn "playwright install-deps 未完全成功，详见上方日志"
    return 1
}

playwright_uv_extra_args() {
    # 兼容旧调用：与 backend_uv_extra_args 一致
    backend_uv_extra_args
}

_playwright_chromium_probe() {
    # 0=可运行；1=浏览器未装；2=二进制在但系统共享库缺失（打印会 exit 127）
    # 探测用 --no-sync：禁止 uv 因 --extra pdf 静默拉包导致面板假死
    local uv_bin="$1"
    playwright_export_env
    (cd "$BACKEND_DIR" && export PYTHONPATH="$BACKEND_DIR/src" && \
        "$uv_bin" run --no-sync python - <<'PY'
import os
import subprocess
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    exe = p.chromium.executable_path
    if not exe or not os.path.isfile(exe):
        sys.exit(1)
    if sys.platform.startswith("linux"):
        try:
            out = subprocess.check_output(["ldd", exe], text=True, stderr=subprocess.STDOUT)
        except (OSError, subprocess.CalledProcessError) as exc:
            text = getattr(exc, "output", None) or str(exc)
            if "not found" in text:
                sys.exit(2)
            sys.exit(1)
        if "not found" in out:
            sys.exit(2)
sys.exit(0)
PY
    )
}

playwright_current_version() {
    local uv_bin
    uv_bin="$(resolve_uv)"
    playwright_export_env
    (cd "$BACKEND_DIR" && export PYTHONPATH="$BACKEND_DIR/src" && \
        "$uv_bin" run --extra pdf python -m playwright --version 2>/dev/null | head -1 | awk '{print $2}') || true
}

playwright_write_chromium_marker() {
    local marker="$LOGS_DIR/playwright-chromium.ready"
    local ver
    ver="$(playwright_current_version)"
    { echo "${ver:-unknown}"; date -u +%Y-%m-%dT%H:%M:%SZ; } > "$marker"
}

playwright_chromium_marker_stale() {
    local marker="$LOGS_DIR/playwright-chromium.ready"
    local cur marker_ver
    [ -f "$marker" ] || return 0
    cur="$(playwright_current_version)"
    marker_ver="$(head -1 "$marker" 2>/dev/null | tr -d '[:space:]')"
    [ -z "$cur" ] && return 0
    [ "$cur" != "$marker_ver" ]
}

_wait_playwright_install_job() {
    local pidf="$LOGS_DIR/playwright-install.pid"
    local timeout="${1:-600}"
    local waited=0
    while [ $waited -lt "$timeout" ]; do
        if [ ! -f "$pidf" ]; then
            return 0
        fi
        local pid
        pid="$(tr -d '[:space:]' < "$pidf" 2>/dev/null || true)"
        if [ -z "$pid" ] || ! kill -0 "$pid" 2>/dev/null; then
            rm -f "$pidf"
            return 0
        fi
        sleep 2
        waited=$((waited + 2))
    done
    log_warn "Playwright 补装等待超时（${timeout}s），详见 $LOGS_DIR/playwright-install.log"
    return 1
}

ensure_pyzbar_windows_native() {
    local dll="$BACKEND_DIR/.venv/Lib/site-packages/pyzbar/libzbar-64.dll"
    [ -f "$dll" ] && return 0
    log_warn "pyzbar 缺少 Windows 原生 DLL (libzbar-64.dll)，正在重装 pyzbar..."
    (
        cd "$BACKEND_DIR"
        "$(resolve_uv)" pip install --force-reinstall 'pyzbar>=0.1.9'
    ) || {
        log_warn "pyzbar 重装未成功，二维码图片解析不可用，但不影响后端启动"
        return 0
    }
    if [ -f "$dll" ]; then
        log_ok "pyzbar Windows 原生库已就绪"
    else
        log_warn "仍未找到 libzbar-64.dll，二维码图片解析不可用"
    fi
}

# Linux：发票 PDF 解析系统库 — zbar + libgomp + libGL（opencv/cv2）
_linux_has_shared_lib() {
    # $1 = 库名片段，如 libzbar / libgomp / libGL（不含 .so）
    local stem=$1
    if command -v ldconfig >/dev/null 2>&1; then
        if ldconfig -p 2>/dev/null | grep -F "${stem}.so" >/dev/null 2>&1; then
            return 0
        fi
    fi
    if find /usr/lib /usr/lib64 /lib /lib64 -maxdepth 3 -type f \( -name "${stem}.so*" -o -name "${stem}-*.so*" \) 2>/dev/null | grep -q .; then
        return 0
    fi
    # Debian/Ubuntu 包已装但 ldconfig 缓存未刷新时
    if command -v dpkg-query >/dev/null 2>&1; then
        case "$stem" in
            libzbar)
                dpkg-query -W -f='${Status}' libzbar0 2>/dev/null | grep -q 'install ok installed' && return 0
                ;;
            libgomp)
                dpkg-query -W -f='${Status}' libgomp1 2>/dev/null | grep -q 'install ok installed' && return 0
                ;;
            libGL)
                dpkg-query -W -f='${Status}' libgl1 2>/dev/null | grep -q 'install ok installed' && return 0
                dpkg-query -W -f='${Status}' libgl1-mesa-glx 2>/dev/null | grep -q 'install ok installed' && return 0
                ;;
        esac
    fi
    if command -v rpm >/dev/null 2>&1; then
        case "$stem" in
            libzbar)
                if rpm -q zbar >/dev/null 2>&1 || rpm -q zbar-libs >/dev/null 2>&1; then
                    return 0
                fi
                ;;
            libgomp)
                if rpm -q libgomp >/dev/null 2>&1; then
                    return 0
                fi
                ;;
            libGL)
                if rpm -q mesa-libGL >/dev/null 2>&1 || rpm -q libglvnd-glx >/dev/null 2>&1; then
                    return 0
                fi
                ;;
        esac
    fi
    return 1
}

_sudo_can_run() {
    # 非交互：已有缓存凭据或 NOPASSWD
    if sudo -n true >/dev/null 2>&1; then
        return 0
    fi
    return 1
}

# 向导/安装前预热 sudo：避免密码提示被重定向到日志后整段假死
ensure_sudo_ready() {
    if [ "$(id -u)" -eq 0 ]; then
        return 0
    fi
    command -v sudo >/dev/null 2>&1 || {
        log_error "未找到 sudo"
        return 1
    }
    if _sudo_can_run; then
        return 0
    fi
    if [ -t 0 ] && [ -t 2 ]; then
        log_info "需要 sudo 权限，请输入密码（之后约 15 分钟内免再输入）..."
        sudo -v || {
            log_error "sudo 认证失败"
            return 1
        }
        return 0
    fi
    log_error "需要 sudo 权限，但当前无免密/缓存凭据，且非交互终端无法输入密码"
    log_error "请先执行: sudo -v  后再重试安装"
    return 1
}

# 带超时的 curl，避免境外源/镜像无响应时无限卡住
curl_fsSL() {
    curl -fsSL --connect-timeout 10 --max-time 90 "$@"
}

# 非交互 apt-get：禁止 needrestart/配置交互；限制 Acquire 超时，避免 apt update 假死
apt_noninteractive() {
    export DEBIAN_FRONTEND=noninteractive
    export NEEDRESTART_MODE="${NEEDRESTART_MODE:-a}"
    # -E 保留上述环境变量进入 sudo
    sudo -E apt-get \
        -o Dpkg::Options::=--force-confdef \
        -o Dpkg::Options::=--force-confold \
        -o Acquire::Retries=2 \
        -o Acquire::http::Timeout=30 \
        -o Acquire::https::Timeout=30 \
        "$@"
}

check_zbar() {
    if is_windows_gitbash; then
        local dll="$BACKEND_DIR/.venv/Lib/site-packages/pyzbar/libzbar-64.dll"
        if [ -f "$dll" ]; then
            echo "ok"
        else
            echo "missing"
        fi
        return
    fi
    if [ "$(uname -s)" != "Linux" ]; then
        echo "ok"
        return
    fi
    if _linux_has_shared_lib libzbar; then
        echo "ok"
    else
        echo "missing"
    fi
}

check_invoice_parse_runtime() {
    # 系统侧：zbar + OpenMP + libGL（opencv-python 仍可能需要；headless 可不依赖但保留兼容）
    if is_windows_gitbash; then
        check_zbar
        return
    fi
    if [ "$(uname -s)" != "Linux" ]; then
        echo "ok"
        return
    fi
    if ! _linux_has_shared_lib libzbar; then
        echo "missing"
        return
    fi
    if ! _linux_has_shared_lib libgomp; then
        echo "missing"
        return
    fi
    # libGL：opencv-python 需要；若已切到 opencv-python-headless 可缺省，但仍建议安装
    if ! _linux_has_shared_lib libGL; then
        echo "missing"
        return
    fi
    echo "ok"
}

check_ocr() {
    # Python 侧：pymupdf + rapidocr（需 uv sync --extra ocr 之后）
    # 探测必须 --no-sync 且不带 --extra：否则刚启用 OPT 时 uv 会静默拉包，面板像卡住
    [ -d "$BACKEND_DIR" ] || { echo "missing"; return; }
    local uv_bin
    uv_bin="$(resolve_uv 2>/dev/null || true)"
    [ -n "$uv_bin" ] || { echo "missing"; return; }
    if (cd "$BACKEND_DIR" && export PYTHONPATH="$BACKEND_DIR/src" && \
        "$uv_bin" run --no-sync python - <<'PY' >/dev/null 2>&1
import fitz
from rapidocr_onnxruntime import RapidOCR
PY
    ); then
        echo "ok"
    else
        echo "missing"
    fi
}

install_invoice_parse_runtime() {
    if is_windows_gitbash; then
        ensure_pyzbar_windows_native
        return 0
    fi
    if [ "$(uname -s)" != "Linux" ]; then
        log_warn "当前平台无需安装发票解析系统运行库"
        return 0
    fi
    if [ "$(check_invoice_parse_runtime)" = "ok" ]; then
        log_special_ok "发票解析系统库已就绪（zbar + libgomp）"
        return 0
    fi
    log_info "安装发票解析系统库（zbar + libgomp + libGL）..."
    if ! _sudo_can_run; then
        log_error "需要 sudo 权限安装系统库（当前无免密/缓存凭据，apt 会卡住）"
        if [ -f /etc/debian_version ]; then
            log_error "请先手动执行: sudo apt-get update && sudo apt-get install -y libzbar0 libgomp1 libgl1"
        else
            log_error "请先手动执行: sudo dnf install -y zbar libgomp mesa-libGL  （或 yum）"
        fi
        log_error "装完后重新执行: ./fast-deploy/deploy.sh migrate"
        return 1
    fi
    export DEBIAN_FRONTEND=noninteractive
    if [ -f /etc/debian_version ]; then
        # Ubuntu 22.04+: libgl1；旧版兼容 libgl1-mesa-glx
        local deb_pkgs=(libzbar0 libgomp1 libgl1)
        if ! sudo -n apt-get install -y "${deb_pkgs[@]}"; then
            log_warn "直接安装失败，尝试 apt-get update 后重试（含 libgl1-mesa-glx 兼容）..."
            sudo -n apt-get update -y || true
            sudo -n apt-get install -y libzbar0 libgomp1 libgl1 \
                || sudo -n apt-get install -y libzbar0 libgomp1 libgl1-mesa-glx \
                || {
                    log_error "安装失败，请手动执行: sudo apt-get install -y libzbar0 libgomp1 libgl1"
                    return 1
                }
        fi
    elif is_linux_rhel_family || is_linux_fedora; then
        local pkg_mgr
        pkg_mgr="$(linux_pkg_manager)"
        [ -n "$pkg_mgr" ] || { log_error "未找到 dnf/yum"; return 1; }
        sudo -n "$pkg_mgr" install -y zbar libgomp mesa-libGL 2>/dev/null \
            || sudo -n "$pkg_mgr" install -y zbar-libs libgomp libglvnd-glx 2>/dev/null \
            || sudo -n "$pkg_mgr" install -y zbar zbar-libs libgomp mesa-libGL \
            || {
                log_error "安装失败，请手动执行: sudo $pkg_mgr install -y zbar libgomp mesa-libGL"
                return 1
            }
    else
        log_error "不支持的 Linux 发行版，请手动安装 libzbar0、libgomp1、libgl1"
        return 1
    fi
    if command -v ldconfig >/dev/null 2>&1; then
        sudo -n ldconfig >/dev/null 2>&1 || true
    fi
    if [ "$(check_invoice_parse_runtime)" = "ok" ]; then
        log_ok "发票解析系统库已就绪（zbar + libgomp + libGL）"
        return 0
    fi
    log_warn "包已尝试安装，但检测仍未通过。请检查: ldconfig -p | grep -E 'zbar|gomp|libGL'"
    log_warn "Debian/Ubuntu: dpkg -l libzbar0 libgomp1 libgl1"
    return 0
}

# 兼容旧函数名
install_zbar_runtime() {
    install_invoice_parse_runtime
}

ensure_linux_invoice_parse_runtime() {
    [ "$(uname -s)" = "Linux" ] || return 0
    if [ "$(check_invoice_parse_runtime)" = "ok" ]; then
        return 0
    fi
    log_warn "发票解析系统库不完整，正在补装（zbar + libgomp）..."
    if ! install_invoice_parse_runtime; then
        log_warn "发票解析系统库安装未成功，二维码/OCR 可能不可用，但不影响后端启动"
        return 0
    fi
}

ensure_linux_zbar_runtime() {
    ensure_linux_invoice_parse_runtime
}

# LibreOffice：Office 高级预览（Word/PPT → PDF；Excel 走前端 Univer Sheet）
resolve_libreoffice_binary() {
    if command -v soffice >/dev/null 2>&1; then
        command -v soffice
        return 0
    fi
    if command -v libreoffice >/dev/null 2>&1; then
        command -v libreoffice
        return 0
    fi
    local cand
    for cand in \
        "/usr/bin/soffice" \
        "/usr/bin/libreoffice" \
        "/usr/lib/libreoffice/program/soffice" \
        "/opt/libreoffice*/program/soffice" \
        "/c/Program Files/LibreOffice/program/soffice.exe" \
        "/c/Program Files (x86)/LibreOffice/program/soffice.exe"; do
        # shellcheck disable=SC2086
        for path in $cand; do
            if [ -x "$path" ]; then
                echo "$path"
                return 0
            fi
        done
    done
    if is_windows_gitbash; then
        local win
        for win in \
            "/c/Program Files/LibreOffice/program/soffice.exe" \
            "/c/Program Files (x86)/LibreOffice/program/soffice.exe"; do
            if [ -f "$win" ]; then
                echo "$win"
                return 0
            fi
        done
    fi
    return 1
}

check_libreoffice() {
    if resolve_libreoffice_binary >/dev/null 2>&1; then
        echo "ok"
        return
    fi
    echo "missing"
}

install_libreoffice_runtime() {
    if [ "$(check_libreoffice)" = "ok" ]; then
        log_special_ok "LibreOffice 已就绪（Office 高级预览）"
        return 0
    fi
    log_info "安装 LibreOffice（Office 文档高级预览：转 PDF）..."
    if is_windows_gitbash; then
        if command -v winget >/dev/null 2>&1; then
            winget install -e --id TheDocumentFoundation.LibreOffice \
                --accept-package-agreements --accept-source-agreements \
                || {
                    log_error "winget 安装 LibreOffice 失败，请手动安装后重试"
                    return 1
                }
        else
            log_error "未找到 winget，请手动安装 LibreOffice: https://www.libreoffice.org/download/"
            return 1
        fi
        refresh_windows_path 2>/dev/null || true
    elif [ -f /etc/debian_version ]; then
        ensure_sudo_ready || return 1
        sudo -n apt-get update \
            && sudo -n DEBIAN_FRONTEND=noninteractive apt-get install -y \
                libreoffice-writer libreoffice-calc libreoffice-impress libreoffice-java-common \
            || {
                log_error "请手动执行: sudo apt-get install -y libreoffice-writer libreoffice-calc libreoffice-impress"
                return 1
            }
    elif is_linux_rhel_family || is_linux_fedora; then
        ensure_sudo_ready || return 1
        local pkg_mgr=dnf
        command -v dnf >/dev/null 2>&1 || pkg_mgr=yum
        sudo -n "$pkg_mgr" install -y libreoffice-writer libreoffice-calc libreoffice-impress \
            || sudo -n "$pkg_mgr" install -y libreoffice \
            || {
                log_error "请手动执行: sudo $pkg_mgr install -y libreoffice"
                return 1
            }
    else
        log_error "不支持的平台，请手动安装 LibreOffice（需提供 soffice/libreoffice 命令）"
        return 1
    fi
    if [ "$(check_libreoffice)" = "ok" ]; then
        log_ok "LibreOffice 已就绪（Office 高级预览）"
        return 0
    fi
    log_warn "LibreOffice 包已尝试安装，但未检测到 soffice；请重新打开终端或检查 PATH"
    return 1
}

ensure_libreoffice_if_enabled() {
    if ! deploy_opt_libreoffice_enabled; then
        log_special "LibreOffice 选装未启用 (OPT_LIBREOFFICE=0)，Office 使用简易预览"
        return 0
    fi
    if [ "$(check_libreoffice)" = "ok" ]; then
        return 0
    fi
    install_libreoffice_runtime || {
        log_warn "LibreOffice 未就绪：Office 将回落简易预览（react-doc-viewer / 微软在线）"
        return 0
    }
}

check_playwright() {
    # 机上探测：不因 OPT_PDF_PRINT=0 而跳过（开关只决定是否强制 install）
    # --no-sync：只看当前 venv，禁止因 --extra pdf 静默拉包导致面板假死
    [ -d "$BACKEND_DIR" ] || { echo "missing"; return; }
    local uv_bin
    uv_bin="$(resolve_uv)"
    playwright_export_env
    if (cd "$BACKEND_DIR" && export PYTHONPATH="$BACKEND_DIR/src" && \
        "$uv_bin" run --no-sync python -m playwright --version >/dev/null 2>&1); then
        if playwright_postinstall_enabled; then
            echo "ok"
        else
            # 包仍在；仅后台补装开关关闭
            echo "skipped"
        fi
    else
        echo "missing"
    fi
}

check_playwright_chromium() {
    ensure_logs_dir
    local pidf="$LOGS_DIR/playwright-install.pid"
    if playwright_postinstall_enabled && [ -f "$pidf" ]; then
        local pid
        pid="$(tr -d '[:space:]' < "$pidf" 2>/dev/null || true)"
        if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
            echo "installing"
            return
        fi
    fi

    local uv_bin probe_rc=0 on_disk=0 deps_ok=0
    uv_bin="$(resolve_uv)"
    _playwright_chromium_probe "$uv_bin" || probe_rc=$?
    case "$probe_rc" in
        0) on_disk=1; deps_ok=1 ;;
        2) on_disk=1; deps_ok=0 ;;
        *) on_disk=0; deps_ok=0 ;;
    esac

    if ! playwright_postinstall_enabled; then
        if [ "$on_disk" -eq 1 ] && [ "$deps_ok" -eq 1 ]; then
            echo "disabled-present"
        elif [ "$on_disk" -eq 1 ]; then
            echo "deps-missing"
        else
            echo "disabled-missing"
        fi
        return
    fi

    local pw_st
    pw_st="$(check_playwright)"
    case "$pw_st" in
        ok|skipped) ;;
        installing|missing|old:*) echo "$pw_st"; return ;;
        *) echo "missing"; return ;;
    esac

    if [ "$on_disk" -eq 1 ] && [ "$deps_ok" -eq 1 ]; then
        if playwright_chromium_marker_stale; then
            playwright_write_chromium_marker
        fi
        echo "ok"
    elif [ "$on_disk" -eq 1 ]; then
        echo "deps-missing"
    else
        echo "missing"
    fi
}

ensure_playwright_chromium_sync() {
    if ! playwright_postinstall_enabled; then
        return 0
    fi
    ensure_logs_dir
    [ -d "$BACKEND_DIR" ] || return 0

    local st uv_bin
    uv_bin="$(resolve_uv)"
    st="$(check_playwright_chromium)"
    case "$st" in
        ok|skipped|disabled-present) return 0 ;;
        installing)
            log_info "等待 Playwright Chromium 补装完成..."
            _wait_playwright_install_job 600 || true
            st="$(check_playwright_chromium)"
            [ "$st" = "ok" ] && return 0
            ;;
        deps-missing)
            log_warn "Chromium 已下载但缺系统共享库，尝试 install-deps..."
            _playwright_install_system_deps "$uv_bin" || true
            st="$(check_playwright_chromium)"
            [ "$st" = "ok" ] && { log_ok "Playwright Chromium 已就绪"; return 0; }
            ;;
    esac

    local logf marker
    logf="$LOGS_DIR/playwright-install.log"
    marker="$LOGS_DIR/playwright-chromium.ready"
    playwright_export_env

    log_info "安装 Playwright Chromium（生产同步，路径: ${PLAYWRIGHT_BROWSERS_PATH}）..."
    (
        cd "$BACKEND_DIR" || exit 1
        export PYTHONPATH="$BACKEND_DIR/src"
        if ! "$uv_bin" run --extra pdf python -m playwright --version >>"$logf" 2>&1; then
            echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] skip: Playwright 模块不可用" >>"$logf"
            exit 1
        fi
        if [ "$(uname -s)" = "Linux" ]; then
            echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] start: playwright install-deps chromium" >>"$logf"
            _playwright_install_system_deps "$uv_bin" >>"$logf" 2>&1 || \
                echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] warn: install-deps 失败（可能缺 sudo）" >>"$logf"
        fi
        echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] start: playwright install chromium (sync)" >>"$logf"
        if _playwright_install_chromium_browser "$uv_bin" >>"$logf" 2>&1; then
            playwright_write_chromium_marker
            echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] ok: Playwright Chromium 安装完成" >>"$logf"
        else
            echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] fail: Playwright Chromium 安装失败" >>"$logf"
            exit 1
        fi
    ) || {
        log_error "Playwright Chromium 安装失败，详见 $logf"
        return 1
    }
    if [ "$(check_playwright_chromium)" = "deps-missing" ]; then
        log_warn "Chromium 仍缺系统库，再次尝试 install-deps..."
        _playwright_install_system_deps "$uv_bin" || true
    fi
    if [ "$(check_playwright_chromium)" != "ok" ]; then
        log_error "Chromium 仍不可用（状态: $(check_playwright_chromium)），详见 $logf"
        log_error "可手动: cd ${BACKEND_DIR} && sudo $(resolve_uv) run --extra pdf python -m playwright install-deps chromium"
        return 1
    fi
    log_ok "Playwright Chromium 已就绪"
    return 0
}

ensure_playwright_chromium_postinstall() {
    # 后台补装 Chromium，不阻塞 start / deploy 主流程（PDF 打印就绪前可能短暂不可用）
    if ! playwright_postinstall_enabled; then
        log_special "Playwright Chromium 已跳过（OPT_PDF_PRINT 未启用）"
        return 0
    fi
    ensure_logs_dir
    local marker="$LOGS_DIR/playwright-chromium.ready"
    local logf="$LOGS_DIR/playwright-install.log"
    local pidf="$LOGS_DIR/playwright-install.pid"
    [ -d "$BACKEND_DIR" ] || return 0

    local uv_bin probe_rc=0
    uv_bin="$(resolve_uv)"
    _playwright_chromium_probe "$uv_bin" || probe_rc=$?
    if [ "$probe_rc" -eq 0 ]; then
        if playwright_chromium_marker_stale; then
            playwright_write_chromium_marker
        fi
        log_special_ok "Playwright Chromium 已就绪"
        return 0
    fi
    if [ "$probe_rc" -eq 2 ]; then
        log_special "Chromium 已下载但缺系统库，尝试 install-deps..."
        if _playwright_install_system_deps "$uv_bin"; then
            probe_rc=0
            _playwright_chromium_probe "$uv_bin" || probe_rc=$?
            if [ "$probe_rc" -eq 0 ]; then
                playwright_write_chromium_marker
                log_special_ok "Playwright Chromium 已就绪"
                return 0
            fi
        fi
        log_warn "Chromium 系统库仍缺失；打印 PDF 会失败。请执行: cd ${BACKEND_DIR} && sudo $(resolve_uv) run --extra pdf python -m playwright install-deps chromium"
    fi

    if [ -f "$pidf" ]; then
        local pid
        pid="$(tr -d '[:space:]' < "$pidf" 2>/dev/null || true)"
        if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
            log_special "Playwright Chromium 后台补装进行中（PID $pid），详见 $logf"
            return 0
        fi
        rm -f "$pidf"
    fi

    rm -f "$marker"
    playwright_export_env

    log_special "补装 Playwright Chromium 运行时（后台执行）..."
    # 整个子 shell 必须自带重定向：只给内部命令重定向会让子 shell 继承调用方的 stdout，
    # 向导的 `cmd | tee` 因此收不到 EOF，收尾的完成面板永远打不出来
    (
        cd "$BACKEND_DIR" || exit 1
        export PYTHONPATH="$BACKEND_DIR/src"
        export PLAYWRIGHT_BROWSERS_PATH
        if ! "$uv_bin" run --extra pdf python -m playwright --version; then
            echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] skip: Playwright 模块不可用"
            exit 0
        fi
        if [ "$(uname -s)" = "Linux" ]; then
            echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] start: playwright install-deps chromium"
            _playwright_install_system_deps "$uv_bin" || \
                echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] warn: install-deps 失败（可能缺 sudo）"
        fi
        echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] start: playwright install chromium"
        if _playwright_install_chromium_browser "$uv_bin"; then
            playwright_write_chromium_marker
            echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] ok: Playwright Chromium 补装完成"
        else
            echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] fail: Playwright Chromium 补装失败"
        fi
        rm -f "$pidf"
    ) >>"$logf" 2>&1 </dev/null &
    echo $! > "$pidf"
    log_special "Playwright 补装已在后台运行（PID $(cat "$pidf")），详见 $logf"
    return 0
}

# 敏感词 lexicon.pack 不入库；部署机须生成，否则 SensitiveWordMiddleware 初始化失败、/health 500。
ensure_sensitive_lexicon_pack() {
    local pack="$BACKEND_DIR/src/core/data/sensitive_words/lexicon.pack"
    if [ "${FORCE_LEXICON_REPACK:-0}" != "1" ] && [ -f "$pack" ] && [ -s "$pack" ]; then
        log_special "敏感词 lexicon.pack 已存在"
        return 0
    fi
    if [ "${DEPLOY_SPECIAL_DEPS_QUIET:-0}" = "1" ]; then
        log_info "准备敏感词词库..."
    else
        log_info "生成敏感词 lexicon.pack（未入库，须部署机生成）..."
    fi
    (
        cd "$BACKEND_DIR"
        export PYTHONPATH="$BACKEND_DIR/src"
        backend_run_python python scripts/pack_sensitive_words.py
    ) || {
        log_error "生成 lexicon.pack 失败。检查出网或手动执行: cd riveredge-backend && uv run python scripts/pack_sensitive_words.py"
        return 1
    }
    if [ ! -f "$pack" ] || [ ! -s "$pack" ]; then
        log_error "lexicon.pack 未生成: $pack"
        return 1
    fi
    log_special_ok "敏感词 lexicon.pack 已就绪"
}

# update / migrate 后确保继电器行业包表存在（迁移 804；IF NOT EXISTS，可重复执行）
ensure_ind_relay_tables_804() {
    local out sql_file
    sql_file="${BACKEND_DIR}/migrations/models/804_20260925093000_ind_relay_tables.py"
    if [ ! -f "$sql_file" ]; then
        return 0
    fi
    out="$(app_db_psql -tAc "SELECT CASE
        WHEN to_regclass('public.apps_ind_relay_line_capacities') IS NOT NULL
         AND to_regclass('public.apps_ind_relay_changeover_matrix') IS NOT NULL
        THEN 1 ELSE 0 END" 2>/dev/null | tr -d '[:space:]')" || {
        log_warn "无法校验 ind_relay 表（跳过 804 兜底）"
        return 0
    }
    if [ "$out" = "1" ]; then
        log_special_ok "ind_relay 表已就绪（迁移 804）"
        return 0
    fi
    log_info "补建 ind_relay 表（迁移 804 兜底，aerich 后仍缺表）..."
    if ! app_db_psql -v ON_ERROR_STOP=1 <<'SQL'
        CREATE TABLE IF NOT EXISTS "apps_ind_relay_line_capacities" (
            "id" SERIAL PRIMARY KEY,
            "uuid" VARCHAR(36) NOT NULL,
            "tenant_id" INT NOT NULL,
            "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "created_by" INT,
            "created_by_name" VARCHAR(100),
            "updated_by" INT,
            "updated_by_name" VARCHAR(100),
            "production_line_id" INT NOT NULL,
            "production_line_code" VARCHAR(50),
            "production_line_name" VARCHAR(200),
            "takt_seconds" NUMERIC(12,2) NOT NULL DEFAULT 0,
            "daily_capacity_qty" NUMERIC(14,2) NOT NULL DEFAULT 0,
            "changeover_minutes_default" NUMERIC(10,2) NOT NULL DEFAULT 0,
            "is_active" BOOL NOT NULL DEFAULT TRUE,
            "remarks" TEXT,
            "deleted_at" TIMESTAMPTZ
        );
        CREATE INDEX IF NOT EXISTS "idx_ind_relay_line_cap_tenant"
            ON "apps_ind_relay_line_capacities" ("tenant_id");
        CREATE INDEX IF NOT EXISTS "idx_ind_relay_line_cap_line"
            ON "apps_ind_relay_line_capacities" ("production_line_id");
        CREATE INDEX IF NOT EXISTS "idx_ind_relay_line_cap_uuid"
            ON "apps_ind_relay_line_capacities" ("uuid");
        CREATE UNIQUE INDEX IF NOT EXISTS "uid_ind_relay_line_cap_active"
            ON "apps_ind_relay_line_capacities" ("tenant_id", "production_line_id")
            WHERE "deleted_at" IS NULL;
        COMMENT ON TABLE "apps_ind_relay_line_capacities" IS '继电器行业 - 产线节拍产能';

        CREATE TABLE IF NOT EXISTS "apps_ind_relay_changeover_matrix" (
            "id" SERIAL PRIMARY KEY,
            "uuid" VARCHAR(36) NOT NULL,
            "tenant_id" INT NOT NULL,
            "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "created_by" INT,
            "created_by_name" VARCHAR(100),
            "updated_by" INT,
            "updated_by_name" VARCHAR(100),
            "from_family" VARCHAR(100) NOT NULL,
            "to_family" VARCHAR(100) NOT NULL,
            "changeover_minutes" NUMERIC(10,2) NOT NULL DEFAULT 0,
            "forbid_same_line" BOOL NOT NULL DEFAULT FALSE,
            "remarks" TEXT,
            "deleted_at" TIMESTAMPTZ
        );
        CREATE INDEX IF NOT EXISTS "idx_ind_relay_chg_tenant"
            ON "apps_ind_relay_changeover_matrix" ("tenant_id");
        CREATE INDEX IF NOT EXISTS "idx_ind_relay_chg_family"
            ON "apps_ind_relay_changeover_matrix" ("from_family", "to_family");
        CREATE INDEX IF NOT EXISTS "idx_ind_relay_chg_uuid"
            ON "apps_ind_relay_changeover_matrix" ("uuid");
        CREATE UNIQUE INDEX IF NOT EXISTS "uid_ind_relay_chg_active"
            ON "apps_ind_relay_changeover_matrix" ("tenant_id", "from_family", "to_family")
            WHERE "deleted_at" IS NULL;
        COMMENT ON TABLE "apps_ind_relay_changeover_matrix" IS '继电器行业 - 换型矩阵';
SQL
    then
        log_error "ind_relay 表兜底建表失败（迁移 804）"
        return 1
    fi
    out="$(app_db_psql -tAc "SELECT CASE
        WHEN to_regclass('public.apps_ind_relay_line_capacities') IS NOT NULL
         AND to_regclass('public.apps_ind_relay_changeover_matrix') IS NOT NULL
        THEN 1 ELSE 0 END" 2>/dev/null | tr -d '[:space:]')" || true
    if [ "$out" != "1" ]; then
        log_error "ind_relay 表仍未就绪（迁移 804）"
        return 1
    fi
    log_ok "ind_relay 表已补建（迁移 804）"
    return 0
}

cmd_migrate() {
    local _prev_quiet="${DEPLOY_SPECIAL_DEPS_QUIET:-}"
    DEPLOY_SPECIAL_DEPS_QUIET=1
    sync_backend_deps
    ensure_timezone_env
    sync_deploy_optional_features_to_backend_env
    if deploy_opt_kuaiai_vector_enabled; then
        ensure_postgresql_pgvector || { log_error "pgvector 未就绪（OPT_KUAI_VECTOR=1）；请安装扩展或关闭选装"; DEPLOY_SPECIAL_DEPS_QUIET="${_prev_quiet}"; exit 1; }
        ensure_vector_extension_created || { log_error "无法在应用库创建 vector 扩展（需要超级用户）"; DEPLOY_SPECIAL_DEPS_QUIET="${_prev_quiet}"; exit 1; }
    else
        log_special "KU-AI 向量选装未启用 (OPT_KUAI_VECTOR=0)，跳过 pgvector"
    fi
    ensure_sensitive_lexicon_if_enabled || { log_error "敏感词 lexicon.pack 未就绪（OPT_SENSITIVE_LEXICON=1）"; DEPLOY_SPECIAL_DEPS_QUIET="${_prev_quiet}"; exit 1; }
    ensure_libreoffice_if_enabled
    log_info "执行数据库迁移（aerich upgrade，含 804 ind_relay）..."
    (
        cd "$BACKEND_DIR"
        export PYTHONPATH="$BACKEND_DIR/src"
        # 迁移控制台默认 INFO，避免插件 ORM 等 DEBUG 刷屏（DEPLOY_MIGRATE_VERBOSE=1 可保留原级别）
        if [ "${DEPLOY_MIGRATE_VERBOSE:-0}" != "1" ]; then
            export LOG_LEVEL=INFO
        fi
        # --no-sync：deps 已 sync；并显式带上当前 UV_INDEX_URL，避免旧脚本/环境残留阿里云
        log_info "aerich upgrade（no-sync, index=${UV_INDEX_URL:-unset}；Windows 直调 .venv python）"
        export PYTHONUNBUFFERED=1 AERICH_MIGRATE=1
        export UV_INDEX_URL="${UV_INDEX_URL:-https://pypi.tuna.tsinghua.edu.cn/simple/}"
        backend_run_python_no_sync python -m aerich.cli upgrade
    ) || { log_error "数据库迁移失败"; DEPLOY_SPECIAL_DEPS_QUIET="${_prev_quiet}"; exit 1; }
    if deploy_opt_kuaiai_vector_enabled; then
        ensure_kuaiai_vector_schema || { DEPLOY_SPECIAL_DEPS_QUIET="${_prev_quiet}"; exit 1; }
    fi
    ensure_ind_relay_tables_804 || { DEPLOY_SPECIAL_DEPS_QUIET="${_prev_quiet}"; exit 1; }
    DEPLOY_SPECIAL_DEPS_QUIET="${_prev_quiet}"
    log_ok "迁移完成"
}

host_mem_summary() {
    if command -v free >/dev/null 2>&1; then
        free -h | awk '/^Mem:/ {printf "已用 %s / 总计 %s (可用 %s)", $3, $2, $7}'
        return 0
    fi
    echo "—"
}

cmd_free_memory() {
    local before after
    before="$(host_mem_summary)"
    log_info "当前内存: ${before}"

    if is_windows_gitbash; then
        log_warn "Windows 不支持 Linux 式 drop_caches；可通过菜单 [6] 重启服务释放进程内存"
        return 0
    fi

    if [ ! -f /proc/sys/vm/drop_caches ]; then
        log_error "当前系统不支持 /proc/sys/vm/drop_caches"
        return 1
    fi

    sync
    if [ -w /proc/sys/vm/drop_caches ]; then
        echo 3 > /proc/sys/vm/drop_caches
    elif sudo -n true 2>/dev/null; then
        sudo -n sh -c 'sync; echo 3 > /proc/sys/vm/drop_caches' || {
            log_error "释放内存失败（sudo drop_caches 未成功）"
            return 1
        }
    else
        log_warn "需要 root 权限清理 pagecache / dentries / inodes"
        log_info "请执行: sudo sync && sudo sh -c 'echo 3 > /proc/sys/vm/drop_caches'"
        return 1
    fi

    after="$(host_mem_summary)"
    log_info "释放后内存: ${after}"
    log_ok "内存释放完成（仅清理可回收缓存，不影响运行中进程堆内存）"
}

ensure_frontend_deps() {
    apply_cn_mirrors
    if [ ! -d "$FRONTEND_DIR/node_modules" ]; then
        log_info "安装前端依赖..."
        (cd "$FRONTEND_DIR" && npm install --legacy-peer-deps)
    fi
}

cmd_build() {
    ensure_frontend_deps
    log_info "构建 Web 前端..."
    (
        cd "$FRONTEND_DIR"
        export NODE_OPTIONS="--max-old-space-size=${NODE_BUILD_MEM}"
        npm run sync:libredwg
        npm run build
    ) || { log_error "前端构建失败"; exit 1; }
    [ -f "$FRONTEND_DIR/dist/index.html" ] || { log_error "缺少 dist/index.html"; exit 1; }
    log_ok "前端构建完成"
}

# 生产 update/start 前确保 dist 可用：默认从 kuaigeyun-dist 同步到 riveredge-frontend/dist，跳过服务器构建。
# 显式 ALLOW_SERVER_BUILD=1 时强制 npm build；dist 缺失且无法同步则报错退出。
cmd_ensure_frontend_dist() {
    load_deploy_env
    local frontend_index="$FRONTEND_DIR/dist/index.html"

    if [ "${ALLOW_SERVER_BUILD:-0}" = "1" ]; then
        log_warn "ALLOW_SERVER_BUILD=1，执行服务器构建（内存占用高，不推荐）..."
        cmd_build
        return
    fi

    if [ ! -f "$frontend_index" ]; then
        if [ "${WEB_DIST_AUTO_SYNC:-1}" = "1" ]; then
            log_info "缺少 Web dist，正在从静态前端发布仓同步…"
            sync_web_dist_from_repo || exit 1
        else
            log_error "缺少 ${frontend_index}，且 WEB_DIST_AUTO_SYNC=0"
            log_error "请执行 ./fast-deploy/deploy.sh install-web-dist，或设置 ALLOW_SERVER_BUILD=1"
            exit 1
        fi
    fi

    if [ ! -f "$FRONTEND_DIR/dist/login.html" ]; then
        log_error "缺少 $FRONTEND_DIR/dist/login.html（登录 MPA）。请由发版机构建并发布静态前端，或执行 install-web-dist"
        exit 1
    fi
    log_ok "Web dist 就绪（含 login.html），跳过服务器构建"
}

# 主仓无 H5 时写入占位页，保证 Caddy /mobile 可挂载且不依赖私仓。
write_mobile_web_dist_placeholder() {
    mkdir -p "$MOBILE_WEB_DIR"
    cat >"$MOBILE_WEB_DIR/index.html" <<'EOF'
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>移动端 H5 未安装</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 2rem; line-height: 1.6; color: #222; }
    code { background: #f4f4f5; padding: 0.1em 0.35em; border-radius: 4px; }
  </style>
</head>
<body>
  <h1>移动端 H5 尚未安装</h1>
  <p>主仓已正常运行。手机端为可选扩展，需私仓 <code>kuaigeyun-client</code>。</p>
  <p>安装：<code>./fast-deploy/deploy.sh install-h5</code><br />
  或向导菜单 <strong>[4] 扩展应用 → [3] 安装 H5</strong></p>
</body>
</html>
EOF
    log_warn "已写入 H5 占位页 → $MOBILE_WEB_DIR（不影响主仓启动）"
}

# 确保 Caddy /mobile 可挂载：已有产物则跳过；可选从私仓安装；失败仅警告并写占位页。
# 绝不因扩展仓阻断主仓 install / update / start。
ensure_mobile_web_dist() {
    if [ -f "$MOBILE_WEB_DIR/index.html" ]; then
        return 0
    fi
    load_deploy_env
    local path client_en
    path="$(read_deploy_env_value CLIENT_REPO_PATH || true)"
    [ -n "$path" ] || path="$(_client_default_repo_path)"
    if _resolve_client_web_dist_dir "$path" >/dev/null 2>&1; then
        log_info "检测到私仓 H5 产物，正在安装到 ${MOBILE_WEB_DIR}…"
        if install_mobile_h5_from_client_repo "$path"; then
            return 0
        fi
        log_warn "从私仓安装 H5 失败，改用占位页（不阻断主仓）"
    fi
    client_en="$(read_deploy_env_value CLIENT_ENABLED || echo 0)"
    if [ "$client_en" = "1" ]; then
        log_info "CLIENT_ENABLED=1 且缺少 web-dist，尝试安装 H5…"
        if cmd_install_client_repo; then
            return 0
        fi
        log_warn "H5 私仓同步失败，改用占位页（不阻断主仓；可稍后 ./fast-deploy/deploy.sh install-h5）"
    else
        log_warn "未部署移动端 H5（可选扩展）。主仓继续启动；需要时执行 ./fast-deploy/deploy.sh install-h5"
    fi
    write_mobile_web_dist_placeholder
    return 0
}

# 解析单条额外反代：site->upstream（允许箭头两侧空格）
# 成功时把 site / upstream 写入同名变量（调用方需 local site upstream）
parse_caddy_extra_proxy_entry() {
    local entry="${1:-}"
    entry="$(printf '%s' "$entry" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')"
    [ -n "$entry" ] || return 1
    case "$entry" in
        *'->'*) ;;
        *)
            log_error "额外反代格式错误（缺 ->）: $entry"
            log_error "期望: http://host->ip:port 或 host->ip:port"
            return 1
            ;;
    esac
    site="$(printf '%s' "$entry" | sed -e 's/[[:space:]]*->.*$//' -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')"
    upstream="$(printf '%s' "$entry" | sed -e 's/^.*->[[:space:]]*//' -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's|/*$||')"
    if [ -z "$site" ] || [ -z "$upstream" ]; then
        log_error "额外反代格式错误: $entry"
        return 1
    fi
    # host:port（IPv4 / 主机名）；须带端口，禁止路径与空格
    if ! printf '%s' "$upstream" | grep -qE '^[A-Za-z0-9._-]+:[0-9]+$'; then
        log_error "额外反代上游无效（需 host:port）: $upstream"
        return 1
    fi
    return 0
}

# 将 CADDY_EXTRA_PROXIES / caddy-extra-proxies.list 追加为独立站点块（写在主站 :PROXY_PORT 之外）
append_caddy_extra_proxy_blocks() {
    local out="${1:-}"
    [ -n "$out" ] || return 1
    load_deploy_env

    local list_file="${CADDY_EXTRA_PROXIES_FILE:-$FAST_DEPLOY_DIR/config/caddy-extra-proxies.list}"
    local -a entries=()
    local line entry site upstream count=0

    if [ -f "$list_file" ]; then
        while IFS= read -r line || [ -n "$line" ]; do
            line="${line%%#*}"
            line="$(printf '%s' "$line" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')"
            [ -n "$line" ] || continue
            entries+=("$line")
        done < "$list_file"
    fi

    if [ -n "${CADDY_EXTRA_PROXIES:-}" ]; then
        local rest="${CADDY_EXTRA_PROXIES}"
        rest="$(printf '%s' "$rest" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
        while [ -n "$rest" ]; do
            case "$rest" in
                *,*)
                    entry="${rest%%,*}"
                    rest="${rest#*,}"
                    ;;
                *)
                    entry="$rest"
                    rest=""
                    ;;
            esac
            entry="$(printf '%s' "$entry" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')"
            [ -n "$entry" ] || continue
            entries+=("$entry")
        done
    fi

    [ "${#entries[@]}" -gt 0 ] || return 0

    {
        printf '\n'
        printf '%s\n' "# ----- 额外反向代理（CADDY_EXTRA_PROXIES / caddy-extra-proxies.list）-----"
    } >> "$out"

    for entry in "${entries[@]}"; do
        site=""
        upstream=""
        parse_caddy_extra_proxy_entry "$entry" || exit 1
        cat >> "$out" <<EOF

${site} {
	encode gzip zstd
	reverse_proxy ${upstream}
}
EOF
        count=$((count + 1))
        log_info "额外反代: ${site} -> ${upstream}"
    done
    log_ok "已追加 ${count} 条额外反向代理"
}

resolve_workbuddy_mcp_dir() {
    load_deploy_env
    local pro_path
    pro_path="$(read_deploy_env_value PRO_REPO_PATH || true)"
    pro_path="${pro_path//\\//}"
    if [ -z "$pro_path" ]; then
        log_error "WORKBUDDY MCP 需要 PRO_REPO_PATH（kuaigeyun-pro 克隆路径）"
        return 1
    fi
    local sidecar_dir="${pro_path%/}/tools/workbuddy-mcp"
    if [ ! -f "$sidecar_dir/server.py" ]; then
        log_error "未找到 Sidecar: $sidecar_dir（请先 pro-apps / 克隆 kuaigeyun-pro）"
        return 1
    fi
    printf '%s\n' "$sidecar_dir"
}

workbuddy_mcp_env_file() {
    load_deploy_env
    printf '%s\n' "${WORKBUDDY_MCP_ENV_FILE:-$FAST_DEPLOY_CONFIG_DIR/workbuddy-mcp.env}"
}

workbuddy_mcp_env_filled() {
    local env_file key missing=0
    env_file="$(workbuddy_mcp_env_file)"
    [ -f "$env_file" ] || return 1
    for key in RIVEREDGE_BASE_URL OPEN_API_ACCT_ID OPEN_API_APP_ID OPEN_API_APP_SECRET OPEN_API_TENANT_ID; do
        if ! grep -qE "^[[:space:]]*${key}=.+" "$env_file" 2>/dev/null; then
            missing=1
        fi
    done
    [ "$missing" -eq 0 ]
}

# 显式 WORKBUDDY_MCP_ENABLE=1，或生产已配公网域名且 workbuddy-mcp.env 凭证齐全
workbuddy_mcp_enabled() {
    load_deploy_env
    if deploy_env_flag_enabled "${WORKBUDDY_MCP_ENABLE:-0}"; then
        return 0
    fi
    if [ "$DEPLOY_MODE" = "prod" ] && [ -n "${CADDY_DOMAIN:-}" ] && workbuddy_mcp_env_filled; then
        return 0
    fi
    return 1
}

ensure_workbuddy_mcp_env_scaffold() {
    [ "$DEPLOY_MODE" = "prod" ] || return 0
    [ -n "${CADDY_DOMAIN:-}" ] || return 0
    local env_file example base_url
    env_file="$(workbuddy_mcp_env_file)"
    example="$FAST_DEPLOY_CONFIG_DIR/workbuddy-mcp.env.example"
    if [ -f "$env_file" ]; then
        return 0
    fi
    [ -f "$example" ] || return 0
    cp "$example" "$env_file"
    base_url="$(read_env_value BASE_URL 2>/dev/null || true)"
    if [ -z "$base_url" ]; then
        base_url="https://${CADDY_DOMAIN}"
    fi
    base_url="${base_url%/}"
    _env_file_set RIVEREDGE_BASE_URL "$base_url" "$env_file"
    log_warn "已生成 ${env_file}，请填写 OPEN_API_* 后再次 update/start，/mcp 才会反代 Sidecar"
}

sync_workbuddy_mcp_deploy_env_flag() {
    workbuddy_mcp_enabled || return 0
    if ! deploy_env_flag_enabled "${WORKBUDDY_MCP_ENABLE:-0}"; then
        set_deploy_env_value WORKBUDDY_MCP_ENABLE 1
        export WORKBUDDY_MCP_ENABLE=1
        log_info "已自动启用 WORKBUDDY_MCP_ENABLE（生产域名 + workbuddy-mcp.env 已就绪）"
    fi
}

ensure_workbuddy_mcp_systemd_unit() {
    workbuddy_mcp_enabled || return 0
    is_linux_systemd || return 0
    [ -f "$SYSTEMD_WORKBUDDY_MCP_UNIT_PATH" ] && return 0
    local service_user uv_bin caddy_bin prereq unit_content tmp
    service_user="$(resolve_service_user)" || return 1
    if ! sudo -n true 2>/dev/null && [ "$(id -u)" -ne 0 ]; then
        log_warn "缺少 ${SYSTEMD_WORKBUDDY_MCP_UNIT_PATH}，请 sudo ./fast-deploy/deploy.sh install-service 注册 Sidecar 单元"
        return 1
    fi
    prereq="$(prepare_systemd_prerequisites "$service_user")" || return 1
    uv_bin="${prereq%%|*}"
    caddy_bin="${prereq#*|}"
    unit_content="$(_render_systemd_unit_template "$SYSTEMD_WORKBUDDY_MCP_UNIT_TEMPLATE" "$service_user" "$uv_bin" "$caddy_bin")" || return 1
    tmp="$(mktemp)"
    printf '%s\n' "$unit_content" > "$tmp"
    sudo cp "$tmp" "$SYSTEMD_WORKBUDDY_MCP_UNIT_PATH"
    rm -f "$tmp"
    sudo systemctl daemon-reload
    sudo systemctl enable "$SYSTEMD_WORKBUDDY_MCP_UNIT_NAME" 2>/dev/null || true
    log_ok "已注册 ${SYSTEMD_WORKBUDDY_MCP_UNIT_NAME}"
}

start_workbuddy_mcp_prod() {
    workbuddy_mcp_enabled || return 0
    if ! workbuddy_mcp_env_filled; then
        log_warn "WorkBuddy MCP 未启动：workbuddy-mcp.env 凭证未填全（/mcp 仍可能走 SPA）"
        return 0
    fi
    ensure_workbuddy_mcp_sidecar_deps || return 1
    local port="${WORKBUDDY_MCP_PORT:-8765}"
    if systemd_managed_prod_stack && [ -f "$SYSTEMD_WORKBUDDY_MCP_UNIT_PATH" ]; then
        ensure_workbuddy_mcp_systemd_unit || true
        log_info "启动 ${SYSTEMD_WORKBUDDY_MCP_UNIT_NAME}..."
        if [ "$(id -u)" -eq 0 ]; then
            systemctl restart "$SYSTEMD_WORKBUDDY_MCP_UNIT_NAME"
        else
            sudo systemctl restart "$SYSTEMD_WORKBUDDY_MCP_UNIT_NAME"
        fi
        sleep 1
        if systemctl is-active --quiet "$SYSTEMD_WORKBUDDY_MCP_UNIT_NAME" 2>/dev/null \
            || sudo systemctl is-active --quiet "$SYSTEMD_WORKBUDDY_MCP_UNIT_NAME" 2>/dev/null; then
            log_ok "WorkBuddy MCP Sidecar 已运行（127.0.0.1:${port}/mcp）"
            return 0
        fi
        log_error "Sidecar 未就绪，查看: journalctl -u ${SYSTEMD_WORKBUDDY_MCP_UNIT_NAME} -n 40 --no-pager"
        return 1
    fi
    if pidfile_alive "$LOGS_DIR/workbuddy-mcp.pid"; then
        log_info "WorkBuddy MCP Sidecar 已在运行"
        return 0
    fi
    stop_service workbuddy-mcp
    log_info "启动 WorkBuddy MCP Sidecar（nohup，127.0.0.1:${port}）..."
    rm -f "$LOGS_DIR/workbuddy-mcp.pid"
    nohup "$SYSTEMD_WORKBUDDY_MCP_EXEC_SCRIPT" > "$LOGS_DIR/workbuddy-mcp.log" 2>&1 &
    echo $! > "$LOGS_DIR/workbuddy-mcp.pid"
    sleep 2
    if pidfile_alive "$LOGS_DIR/workbuddy-mcp.pid"; then
        log_ok "WorkBuddy MCP Sidecar 已启动"
        return 0
    fi
    log_error "Sidecar 启动失败，查看 $LOGS_DIR/workbuddy-mcp.log"
    [ -f "$LOGS_DIR/workbuddy-mcp.log" ] && tail -20 "$LOGS_DIR/workbuddy-mcp.log" >&2
    return 1
}

prepare_workbuddy_mcp_for_prod_deploy() {
    [ "$DEPLOY_MODE" = "prod" ] || return 0
    load_deploy_env
    ensure_workbuddy_mcp_env_scaffold
    workbuddy_mcp_enabled || {
        log_info "WorkBuddy MCP：未启用（设 WORKBUDDY_MCP_ENABLE=1 或填全 workbuddy-mcp.env + CADDY_DOMAIN）"
        return 0
    }
    sync_workbuddy_mcp_deploy_env_flag
    validate_workbuddy_mcp_production_config || {
        log_warn "WorkBuddy MCP 配置不完整，跳过 Sidecar（Caddy /mcp 反代需 Sidecar 就绪）"
        return 0
    }
    ensure_workbuddy_mcp_systemd_unit || true
    return 0
}

workbuddy_mcp_render_caddy_block() {
    if ! workbuddy_mcp_enabled; then
        cat <<'EOF'
    # WORKBUDDY_MCP_ENABLE=0：/mcp 未反代至 Sidecar（仍可能落入前端 SPA）
EOF
        return 0
    fi
    load_deploy_env
    local port="${WORKBUDDY_MCP_PORT:-8765}"
    cat <<EOF
    # KU-Bridge WorkBuddy MCP（Sidecar streamable-http；须在 SPA try_files 之前）
    handle /mcp* {
        reverse_proxy 127.0.0.1:${port} {
            transport http {
                read_timeout 300s
                write_timeout 300s
                response_header_timeout 300s
                keepalive 30s
            }
        }
    }
EOF
}

apply_workbuddy_mcp_caddy_placeholder() {
    local target_file=$1
    local snippet_file
    snippet_file="$(mktemp)"
    workbuddy_mcp_render_caddy_block > "$snippet_file"
    if ! grep -q '{{WORKBUDDY_MCP_CADDY_BLOCK}}' "$target_file"; then
        log_error "Caddy 模板缺少 {{WORKBUDDY_MCP_CADDY_BLOCK}}"
        return 1
    fi
    awk -v snippet="$snippet_file" '
        /\{\{WORKBUDDY_MCP_CADDY_BLOCK\}\}/ {
            while ((getline line < snippet) > 0) {
                print line
            }
            close(snippet)
            next
        }
        { print }
    ' "$target_file" > "${target_file}.wb" && mv "${target_file}.wb" "$target_file"
    rm -f "$snippet_file"
}

ensure_workbuddy_mcp_sidecar_deps() {
    workbuddy_mcp_enabled || return 0
    local sidecar_dir uv_bin
    sidecar_dir="$(resolve_workbuddy_mcp_dir)" || return 1
    uv_bin="$(resolve_uv)" || return 1
    log_info "同步 WorkBuddy MCP Sidecar 依赖 (uv sync)..."
    (cd "$sidecar_dir" && "$uv_bin" sync) || {
        log_error "Sidecar uv sync 失败: $sidecar_dir"
        return 1
    }
    log_ok "WorkBuddy MCP Sidecar 依赖已就绪"
}

validate_workbuddy_mcp_production_config() {
    workbuddy_mcp_enabled || return 0
    local env_file="${WORKBUDDY_MCP_ENV_FILE:-$FAST_DEPLOY_CONFIG_DIR/workbuddy-mcp.env}"
    resolve_workbuddy_mcp_dir >/dev/null || return 1
    if [ ! -f "$env_file" ]; then
        log_error "已启用 WORKBUDDY_MCP_ENABLE，但缺少 $env_file"
        log_error "请执行: cp fast-deploy/config/workbuddy-mcp.env.example fast-deploy/config/workbuddy-mcp.env"
        return 1
    fi
    local missing=0 key
    for key in RIVEREDGE_BASE_URL OPEN_API_ACCT_ID OPEN_API_APP_ID OPEN_API_APP_SECRET OPEN_API_TENANT_ID; do
        if ! grep -qE "^[[:space:]]*${key}=.+" "$env_file" 2>/dev/null; then
            log_error "workbuddy-mcp.env 缺少或未填写: ${key}"
            missing=1
        fi
    done
    [ "$missing" -eq 0 ] || return 1
    return 0
}

gen_caddyfile() {
    load_deploy_env
    sync_prod_app_urls
    mkdir -p "$CADDY_DIR"
    [ -f "$CADDY_TEMPLATE" ] || { log_error "缺少模板 $CADDY_TEMPLATE"; exit 1; }

    local addr backend_addr frontend_root mobile_web_root
    if bg_enabled; then
        bg_init_frontend_slots
        backend_addr="127.0.0.1:$(bg_active_port)"
        frontend_root="$(bg_get_frontend_root_for_caddy)"
        [ -f "$(bg_frontend_live_link)/index.html" ] || [ -f "$FRONTEND_DIR/dist/index.html" ] || {
            log_error "缺少前端 dist，请先 build"
            exit 1
        }
        [ -f "$(bg_frontend_live_link)/login.html" ] || [ -f "$FRONTEND_DIR/dist/login.html" ] || {
            log_error "缺少 login.html（登录 MPA），请先 build.web"
            exit 1
        }
    else
        backend_addr="127.0.0.1:${BACKEND_PORT}"
        frontend_root="$(caddy_native_path "$FRONTEND_DIR/dist")"
        [ -f "$FRONTEND_DIR/dist/index.html" ] || { log_error "缺少 $FRONTEND_DIR/dist/index.html，请先 build"; exit 1; }
        [ -f "$FRONTEND_DIR/dist/login.html" ] || { log_error "缺少 $FRONTEND_DIR/dist/login.html（登录 MPA），请先 build.web"; exit 1; }
    fi
    ensure_mobile_web_dist
    mobile_web_root="$(caddy_native_path "$MOBILE_WEB_DIR")"

    if [ -n "$CADDY_DOMAIN" ]; then
        addr="$(caddy_site_addr_for_domain "$CADDY_DOMAIN")"
    else
        addr=":${PROXY_PORT}"
    fi

    local client_release_root="${CLIENT_RELEASE_ROOT:-$PROJECT_ROOT/riveredge-backend/uploads/clients}"
    client_release_root="${client_release_root//\\//}"
    local file_upload_root="${FILE_UPLOAD_ROOT:-${client_release_root%/clients}}"
    file_upload_root="${file_upload_root//\\//}"

    sed -e "s|{{ADDR}}|${addr}|g" \
        -e "s|{{BACKEND_ADDR}}|${backend_addr}|g" \
        -e "s|{{FRONTEND_ROOT}}|${frontend_root}|g" \
        -e "s|{{MOBILE_WEB_ROOT}}|${mobile_web_root}|g" \
        -e "s|{{CLIENT_RELEASE_ROOT}}|${client_release_root}|g" \
        -e "s|{{FILE_UPLOAD_ROOT}}|${file_upload_root}|g" \
        "$CADDY_TEMPLATE" > "$CADDYFILE.tmp"

    apply_workbuddy_mcp_caddy_placeholder "$CADDYFILE.tmp" || {
        rm -f "$CADDYFILE.tmp"
        exit 1
    }

    append_caddy_extra_proxy_blocks "$CADDYFILE.tmp"

    if ! grep -qE '^[A-Za-z0-9.:_/-][^{]*\{' "$CADDYFILE.tmp"; then
        log_error "生成的 Caddyfile 无效"
        rm -f "$CADDYFILE.tmp"
        exit 1
    fi
    mv "$CADDYFILE.tmp" "$CADDYFILE"
    log_ok "已生成 Caddyfile"
}

stop_system_caddy() {
    if ! command -v systemctl >/dev/null 2>&1; then
        return 0
    fi
    # 勿用 list-unit-files（全量枚举可能极慢）；有单元文件或已加载即可
    if ! { [ -f /lib/systemd/system/caddy.service ] || [ -f /usr/lib/systemd/system/caddy.service ] \
        || [ -f /etc/systemd/system/caddy.service ] || systemctl cat caddy.service >/dev/null 2>&1; }; then
        return 0
    fi
    if systemctl is-active --quiet caddy 2>/dev/null || systemctl is-enabled --quiet caddy 2>/dev/null; then
        if [ "${RIVEREDGE_SYSTEMD:-0}" = "1" ]; then
            if systemctl is-active --quiet caddy 2>/dev/null; then
                log_error "系统 caddy.service 仍在运行，与项目 Caddy 冲突"
                log_error "请执行: sudo systemctl stop caddy && sudo systemctl disable caddy"
                log_error "然后: sudo systemctl restart riveredge"
                return 1
            fi
            log_warn "系统 caddy.service 仍 enabled，建议在注册开机自启时已 disable"
            return 0
        fi
        log_info "停止系统 caddy.service（apt 安装后会自启，与本项目 Caddyfile 冲突）..."
        if ! sudo systemctl stop caddy; then
            log_error "无法停止 caddy.service，请执行: sudo systemctl stop caddy"
            return 1
        fi
        if ! sudo systemctl disable caddy; then
            log_error "无法禁用 caddy.service 自启，请执行: sudo systemctl disable caddy"
            return 1
        fi
        sleep 1
        if systemctl is-active --quiet caddy 2>/dev/null; then
            log_error "caddy.service 仍在运行，请执行: sudo systemctl stop caddy && sudo systemctl disable caddy"
            return 1
        fi
        log_ok "系统 caddy.service 已停止并禁用自启"
    fi
    return 0
}

ensure_caddy_bind_caps() {
    local caddy_bin=$1
    [ -n "$caddy_bin" ] || return 1
    load_deploy_env
    if [ "$PROXY_PORT" -ge 1024 ] && { [ -z "$CADDY_DOMAIN" ] || [ "$CADDY_ENABLE_LETSENCRYPT" != "true" ]; }; then
        return 0
    fi
    local caps
    caps="$(getcap "$caddy_bin" 2>/dev/null || echo "")"
    if echo "$caps" | grep -q "cap_net_bind_service"; then
        return 0
    fi
    if [ "${RIVEREDGE_SYSTEMD:-0}" = "1" ]; then
        log_error "caddy 缺少 cap_net_bind_service，无法绑定 80/443 端口"
        log_error "请执行: sudo setcap 'cap_net_bind_service=+ep' $caddy_bin"
        log_error "然后: sudo systemctl restart riveredge"
        return 1
    fi
    if sudo -n setcap 'cap_net_bind_service=+ep' "$caddy_bin" 2>/dev/null; then
        log_ok "已为 caddy 配置 cap_net_bind_service"
        return 0
    fi
    log_error "caddy 需要 bind <1024 端口权限，请执行: sudo setcap 'cap_net_bind_service=+ep' $caddy_bin"
    return 1
}

ensure_linux_caddy_ready() {
    load_deploy_env
    stop_system_caddy || exit 1
    local caddy_bin
    caddy_bin="$(resolve_caddy)"
    if [ -z "$caddy_bin" ]; then
        log_error "未安装 Caddy，请运行: $0 install"
        if is_windows_gitbash; then
            log_error "或手工放置: $(caddy_windows_manual_path_hint)"
        fi
        exit 1
    fi
    ensure_caddy_bind_caps "$caddy_bin" || exit 1
}

start_backend_dev() {
    ensure_timezone_env
    sync_deploy_optional_features_to_backend_env
    ensure_sensitive_lexicon_if_enabled || { log_error "敏感词 lexicon.pack 未就绪（OPT_SENSITIVE_LEXICON=1）"; exit 1; }
    ensure_libreoffice_if_enabled
    if bg_enabled; then
        bg_init_state
        bg_start_backend_slot "$(bg_active_slot)" dev || exit 1
        bg_start_dev_api_proxy || exit 1
        return 0
    fi
    kill_port "$BACKEND_PORT"
    log_info "启动后端 (dev, :${BACKEND_PORT})..."
    (
        cd "$BACKEND_DIR"
        export PYTHONPATH="$BACKEND_DIR/src"
        export SETUPTOOLS_EGG_INFO_DIR="$LOGS_DIR"
        _backend_nohup "$LOGS_DIR/backend.log" "$LOGS_DIR/backend.pid" \
            python scripts/run_dev_server.py
    )
    local retries=0
    while [ $retries -lt "$BACKEND_START_TIMEOUT" ]; do
        check_port "$BACKEND_PORT" && break
        sleep 1
        retries=$((retries + 1))
    done
    check_port "$BACKEND_PORT" || { log_error "后端启动超时"; exit 1; }
    log_ok "后端就绪"
}

start_worker_dev() {
    log_info "启动 Taskiq Worker/Scheduler (dev)..."
    stop_service worker
    stop_service scheduler
    (
        cd "$BACKEND_DIR"
        export PYTHONPATH="$BACKEND_DIR/src"
        export SETUPTOOLS_EGG_INFO_DIR="$LOGS_DIR"
        _backend_nohup "$LOGS_DIR/worker.log" "$LOGS_DIR/worker.pid" \
            python -m taskiq worker core.tasks.taskiq_app:broker \
            --workers "$TASKIQ_WORKERS" \
            core.tasks.taskiq_app core.tasks.ai_tasks core.tasks.worker_bootstrap core.tasks.data_backup_handlers
        _backend_nohup "$LOGS_DIR/scheduler.log" "$LOGS_DIR/scheduler.pid" \
            python -m taskiq scheduler core.tasks.taskiq_app:scheduler \
            core.tasks.taskiq_app
    )
    log_ok "Taskiq 已启动"
}

start_frontend_dev() {
    kill_port "$FRONTEND_PORT"
    ensure_frontend_deps
    log_info "启动前端 (dev, :${FRONTEND_PORT})..."
    (
        cd "$FRONTEND_DIR"
        # 0.0.0.0：与 package.json dev / vite 默认一致，局域网可访问
        export VITE_BACKEND_HOST="${VITE_BACKEND_HOST:-127.0.0.1}"
        export VITE_BACKEND_PORT="${VITE_BACKEND_PORT:-$BACKEND_PORT}"
        nohup npx vite --port "$FRONTEND_PORT" --host 0.0.0.0 > "$LOGS_DIR/frontend.log" 2>&1 &
        echo $! > "$LOGS_DIR/frontend.pid"
    )
    log_info "等待前端就绪（最多 ${FRONTEND_START_TIMEOUT}s，首次依赖预构建可能较慢）..."
    if ! wait_for_frontend_ready; then
        log_error "前端启动超时或未响应 HTTP，查看 $LOGS_DIR/frontend.log"
        [ -f "$LOGS_DIR/frontend.log" ] && tail -30 "$LOGS_DIR/frontend.log" >&2
        exit 1
    fi
    log_ok "前端已启动"
}

start_backend_prod() {
    ensure_timezone_env
    sync_deploy_optional_features_to_backend_env
    ensure_sensitive_lexicon_if_enabled || { log_error "敏感词 lexicon.pack 未就绪（OPT_SENSITIVE_LEXICON=1）"; exit 1; }
    ensure_libreoffice_if_enabled
    if bg_enabled; then
        bg_init_state
        bg_start_backend_slot "$(bg_active_slot)" prod || exit 1
        return 0
    fi
    if [ "${FORCE_BACKEND_RESTART:-0}" != "1" ] \
        && [ -f "$LOGS_DIR/backend.pid" ] \
        && kill -0 "$(cat "$LOGS_DIR/backend.pid")" 2>/dev/null; then
        log_info "后端已在运行"
        return 0
    fi
    sync_backend_deps
    log_info "启动后端 (prod, :${BACKEND_PORT})..."
    (
        cd "$BACKEND_DIR"
        export PORT="$BACKEND_PORT"
        export HOST=127.0.0.1
        export ENVIRONMENT=production
        export DEBUG=false
        export SETUPTOOLS_EGG_INFO_DIR="$LOGS_DIR"
        export PYTHONPATH="$BACKEND_DIR/src"
        export_backend_dotenv
        playwright_export_env
        export_production_malloc_tuning
        backend_workers="${BACKEND_UVICORN_WORKERS:-1}"
        case "$backend_workers" in
            ''|*[!0-9]*|0) backend_workers=1 ;;
        esac
        _backend_nohup "$LOGS_DIR/backend.log" "$LOGS_DIR/backend.pid" \
            python -m uvicorn server.main:app \
            --host 127.0.0.1 --port "$BACKEND_PORT" --workers "$backend_workers"
    )
    log_info "等待后端就绪（最多 ${BACKEND_START_TIMEOUT}s，首次启动可能较慢）..."
    if ! wait_for_backend_health; then
        log_error "后端启动超时或未通过 /health 检查，查看 $LOGS_DIR/backend.log"
        [ -f "$LOGS_DIR/backend.log" ] && tail -30 "$LOGS_DIR/backend.log" >&2
        exit 1
    fi
    log_ok "后端已启动"
}

start_worker_prod() {
    sync_backend_deps
    if pidfile_alive "$LOGS_DIR/worker.pid"; then
        log_info "Worker 已在运行"
    else
        log_info "启动 Taskiq Worker..."
        rm -f "$LOGS_DIR/worker.pid"
        (
            cd "$BACKEND_DIR"
            export ENVIRONMENT=production
            export SETUPTOOLS_EGG_INFO_DIR="$LOGS_DIR"
            export PYTHONPATH="$BACKEND_DIR/src"
            export_backend_dotenv
            playwright_export_env
            export_production_malloc_tuning
            _backend_nohup "$LOGS_DIR/worker.log" "$LOGS_DIR/worker.pid" \
                python -m taskiq worker --app-dir src \
                --workers "$TASKIQ_WORKERS" \
                core.tasks.taskiq_app:broker \
                core.tasks.taskiq_app core.tasks.ai_tasks core.tasks.worker_bootstrap core.tasks.data_backup_handlers
        )
        wait_taskiq_service_ready "Worker" "$LOGS_DIR/worker.pid" "$LOGS_DIR/worker.log" \
            'Taskiq worker 已注册任务|Starting [0-9]+ worker processes' || exit 1
    fi
    if pidfile_alive "$LOGS_DIR/scheduler.pid"; then
        log_info "Scheduler 已在运行"
    else
        log_info "启动 Taskiq Scheduler..."
        rm -f "$LOGS_DIR/scheduler.pid"
        (
            cd "$BACKEND_DIR"
            export ENVIRONMENT=production
            export SETUPTOOLS_EGG_INFO_DIR="$LOGS_DIR"
            export PYTHONPATH="$BACKEND_DIR/src"
            export_backend_dotenv
            playwright_export_env
            export_production_malloc_tuning
            _backend_nohup "$LOGS_DIR/scheduler.log" "$LOGS_DIR/scheduler.pid" \
                python -m taskiq scheduler --app-dir src \
                core.tasks.taskiq_app:scheduler \
                core.tasks.taskiq_app
        )
        wait_taskiq_service_ready "Scheduler" "$LOGS_DIR/scheduler.pid" "$LOGS_DIR/scheduler.log" \
            'Startup completed|Starting scheduler' || exit 1
    fi
    log_ok "Taskiq 已启动"
}

reload_caddy_prod_config() {
    ensure_linux_caddy_ready
    gen_caddyfile
    load_deploy_env
    caddy_export_env
    ensure_caddy_data_migrated
    local caddy_bin caddy_config reload_err
    caddy_bin="$(resolve_caddy)"
    caddy_config="$(caddy_resolved_config_path)"
    if ! "$caddy_bin" validate --config "$caddy_config" >/dev/null 2>&1; then
        log_error "Caddyfile 校验失败"
        "$caddy_bin" validate --config "$caddy_config" 2>&1 | tail -20 >&2
        return 1
    fi
    if [ -f "$LOGS_DIR/caddy.pid" ] && kill -0 "$(cat "$LOGS_DIR/caddy.pid")" 2>/dev/null; then
        reload_err="$LOGS_DIR/caddy-reload.err"
        : >"$reload_err"
        if caddy_reload_with_admin "$caddy_bin" "$caddy_config" "$(caddy_prod_admin_address)" 2>"$reload_err"; then
            if verify_caddy_serving; then
                log_ok "Caddy 已 reload"
                return 0
            fi
            log_warn "Caddy reload 完成但服务校验未通过"
        else
            if [ -s "$reload_err" ]; then
                log_warn "Caddy reload 失败: $(tail -3 "$reload_err" | tr '\n' ' ')"
            else
                log_warn "Caddy reload 失败（无 stderr 输出）"
            fi
        fi
    fi
    log_info "正在重启 Caddy 以应用配置..."
    CADDY_START_FORCE=1 start_caddy_prod
}

start_caddy_prod() {
    ensure_linux_caddy_ready
    gen_caddyfile
    load_deploy_env
    caddy_export_env
    ensure_caddy_data_migrated
    local caddy_bin caddy_config listen_label
    caddy_bin="$(resolve_caddy)"
    caddy_config="$(caddy_resolved_config_path)"
    listen_label="$(caddy_listen_port_label)"
    if [ -f "$LOGS_DIR/caddy.pid" ] && kill -0 "$(cat "$LOGS_DIR/caddy.pid")" 2>/dev/null; then
        if [ "${CADDY_START_FORCE:-0}" = "1" ]; then
            log_info "强制重启 Caddy..."
            stop_service caddy
            kill_all_caddy_processes
            rm -f "$LOGS_DIR/caddy.pid"
        else
            log_info "Caddy 已在运行"
            verify_caddy_serving || return 1
            return 0
        fi
    fi
    stop_service caddy
    kill_all_caddy_processes
    caddy_prepare_listen_ports
    if ! "$caddy_bin" validate --config "$caddy_config" >/dev/null 2>&1; then
        log_error "Caddyfile 校验失败"
        "$caddy_bin" validate --config "$caddy_config" 2>&1 | tail -20 >&2
        return 1
    fi
    if caddy_https_enabled; then
        log_info "启动 Caddy (HTTPS :443 + HTTP :80, 域名 ${CADDY_DOMAIN}, 数据 ${XDG_DATA_HOME})..."
    else
        log_info "启动 Caddy (:${PROXY_PORT})..."
    fi
    nohup env XDG_DATA_HOME="$XDG_DATA_HOME" XDG_CONFIG_HOME="$XDG_CONFIG_HOME" \
        "$caddy_bin" run --config "$caddy_config" >> "$LOGS_DIR/caddy.log" 2>&1 &
    echo $! > "$LOGS_DIR/caddy.pid"
    if ! wait_for_caddy_listening; then
        if [ -f "$LOGS_DIR/caddy.pid" ] && kill -0 "$(cat "$LOGS_DIR/caddy.pid")" 2>/dev/null; then
            log_error "Caddy 进程在运行但未监听端口 ${listen_label}（等待 ${CADDY_START_TIMEOUT}s 超时）"
        else
            log_error "Caddy 启动失败"
        fi
        caddy_diagnose_start_failure "$caddy_bin" "$caddy_config"
        rm -f "$LOGS_DIR/caddy.pid"
        kill_all_caddy_processes
        return 1
    fi
    if ! verify_caddy_serving; then
        rm -f "$LOGS_DIR/caddy.pid"
        kill_all_caddy_processes
        return 1
    fi
    log_ok "Caddy 已启动"
}

rollback_partial_prod_start() {
    load_deploy_env
    log_warn "回滚已启动的生产服务..."
    stop_service caddy
    stop_service workbuddy-mcp
    stop_service backend
    if bg_enabled; then
        bg_stop_all_backends
    fi
    stop_service worker
    stop_service scheduler
    kill_all_caddy_processes
    kill_port "$BACKEND_PORT"
    kill_port "${WORKBUDDY_MCP_PORT:-8765}" 2>/dev/null || true
    if bg_enabled; then
        kill_port "$BACKEND_PORT_BLUE" 2>/dev/null || true
        kill_port "$BACKEND_PORT_GREEN" 2>/dev/null || true
    fi
    if caddy_https_enabled; then
        ensure_port_free 80 || true
        ensure_port_free 443 || true
    else
        ensure_port_free "$PROXY_PORT" || true
    fi
}

verify_caddy_serving() {
    load_deploy_env
    local code
    if caddy_https_enabled; then
        local apex
        apex="$(caddy_domain_apex "$CADDY_DOMAIN")"
        code="$(curl -s -o /dev/null -w '%{http_code}' -H "Host: ${apex}" "http://127.0.0.1/" 2>/dev/null || echo "000")"
        case "$code" in
            200|301|302|308)
                return 0
                ;;
        esac
        if caddy_check_listening; then
            log_warn "Caddy 已在 :443 监听，TLS 证书可能仍在申请中（HTTP ${code}）"
            return 0
        fi
        log_error "Caddy HTTPS 未就绪（Host: ${CADDY_DOMAIN} HTTP ${code}）"
    else
        code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${PROXY_PORT}/" 2>/dev/null || echo "000")"
        if [ "$code" = "200" ]; then
            return 0
        fi
        log_error "Web 入口 http://127.0.0.1:${PROXY_PORT}/ 返回 HTTP ${code}（期望 200）"
    fi
    log_error "Caddyfile: $CADDYFILE"
    log_error "前端 dist: $FRONTEND_DIR/dist/index.html"
    [ -f "$LOGS_DIR/caddy.log" ] && tail -20 "$LOGS_DIR/caddy.log" >&2
    return 1
}

cmd_start_dev() {
    local _prev_quiet="${DEPLOY_SPECIAL_DEPS_QUIET:-}"
    DEPLOY_SPECIAL_DEPS_QUIET=1
    ensure_logs_dir
    load_deploy_env
    cmd_migrate
    start_backend_dev
    start_worker_dev
    start_frontend_dev
    ensure_playwright_chromium_postinstall
    DEPLOY_SPECIAL_DEPS_QUIET="${_prev_quiet}"
    log_ok "RiverEdge 开发环境已就绪"
    print_special_deps_hint
    local lan_ip
    lan_ip="$(detect_server_ip)"
    echo "  Web:  http://127.0.0.1:${FRONTEND_PORT}  |  http://localhost:${FRONTEND_PORT}"
    echo "  API:  http://127.0.0.1:${BACKEND_PORT}  |  http://localhost:${BACKEND_PORT}"
    if [ -n "$lan_ip" ] && [ "$lan_ip" != "127.0.0.1" ]; then
        echo "  局域网 Web: http://${lan_ip}:${FRONTEND_PORT}"
        echo "  局域网 API: http://${lan_ip}:${BACKEND_PORT}"
    fi
    print_support_contact
}

cmd_start_prod() {
    local _prev_quiet="${DEPLOY_SPECIAL_DEPS_QUIET:-}"
    DEPLOY_SPECIAL_DEPS_QUIET=1
    ensure_logs_dir
    load_deploy_env
    ensure_production_swap || true
    [ -f "$FRONTEND_DIR/dist/index.html" ] || { log_error "缺少前端 dist，请先运行 build"; DEPLOY_SPECIAL_DEPS_QUIET="${_prev_quiet}"; exit 1; }
    if [ "${RIVEREDGE_SYSTEMD:-0}" = "1" ]; then
        wait_for_local_postgres_ready 120 || { DEPLOY_SPECIAL_DEPS_QUIET="${_prev_quiet}"; exit 1; }
        ensure_logs_dir_writable "$(id -un)" || { DEPLOY_SPECIAL_DEPS_QUIET="${_prev_quiet}"; exit 1; }
        if [ -f "$ENV_FILE" ] && [ ! -r "$ENV_FILE" ]; then
            log_error "无法读取 ${ENV_FILE}（可能被 root 占用）"
            log_error "请执行: sudo chown \$(whoami):\$(whoami) ${ENV_FILE} ${LOGS_DIR}"
            DEPLOY_SPECIAL_DEPS_QUIET="${_prev_quiet}"
            exit 1
        fi
    fi
    cmd_migrate
    record_deploy_release_metadata
    if systemd_managed_prod_stack; then
        ensure_low_memory_kernel_tuning || true
        if start_prod_via_systemd; then
            ensure_playwright_chromium_postinstall
            DEPLOY_SPECIAL_DEPS_QUIET="${_prev_quiet}"
            log_ok "RiverEdge 生产环境已就绪（systemd 托管）"
            print_special_deps_hint
            local access_ip="${SERVER_IP:-127.0.0.1}"
            local web_url
            web_url="$(resolve_prod_web_url "$access_ip")"
            echo "  访问: ${web_url}"
            print_support_contact
            return 0
        fi
        log_warn "systemd 启动失败，回退传统 nohup 模式"
    fi
    start_backend_prod
    start_worker_prod
    prepare_workbuddy_mcp_for_prod_deploy || true
    start_workbuddy_mcp_prod || {
        DEPLOY_SPECIAL_DEPS_QUIET="${_prev_quiet}"
        exit 1
    }
    if ! start_caddy_prod; then
        rollback_partial_prod_start
        DEPLOY_SPECIAL_DEPS_QUIET="${_prev_quiet}"
        exit 1
    fi
    ensure_playwright_chromium_postinstall
    DEPLOY_SPECIAL_DEPS_QUIET="${_prev_quiet}"
    log_ok "RiverEdge 生产环境已就绪"
    print_special_deps_hint
    local access_ip="${SERVER_IP:-127.0.0.1}"
    local web_url
    web_url="$(resolve_prod_web_url "$access_ip")"
    echo "  访问: ${web_url}"
    if [ -n "$CADDY_DOMAIN" ] && [ "$CADDY_ENABLE_LETSENCRYPT" = "true" ]; then
        echo "  备用 IP: http://${access_ip}:${PROXY_PORT}"
    elif [ -z "$CADDY_DOMAIN" ]; then
        echo "  本机: http://127.0.0.1:${PROXY_PORT}"
    fi
    print_support_contact
}

cmd_stop_dev() {
    load_deploy_env
    if bg_enabled; then
        bg_stop_dev_api_proxy
        bg_stop_all_backends
    else
        kill_port "$BACKEND_PORT"
    fi
    kill_port "$FRONTEND_PORT"
    stop_service worker
    stop_service scheduler
    log_ok "开发服务已停止"
}

cmd_stop_prod() {
    load_deploy_env
    if systemd_managed_prod_stack; then
        stop_prod_via_systemd
    fi
    stop_service caddy
    stop_service workbuddy-mcp
    stop_service worker
    stop_service scheduler
    stop_service backend
    if bg_enabled; then
        bg_stop_all_backends
    fi
    kill_all_caddy_processes
    load_deploy_env
    kill_port "${WORKBUDDY_MCP_PORT:-8765}" 2>/dev/null || true
    if caddy_https_enabled; then
        ensure_port_free 80 || true
        ensure_port_free 443 || true
    else
        ensure_port_free "$PROXY_PORT" || true
    fi
    kill_port "$BACKEND_PORT"
    if bg_enabled; then
        kill_port "$BACKEND_PORT_BLUE" 2>/dev/null || true
        kill_port "$BACKEND_PORT_GREEN" 2>/dev/null || true
    fi
    log_ok "生产服务已停止"
}

is_linux_systemd() {
    [ "$(uname -s)" = "Linux" ] && command -v systemctl >/dev/null 2>&1
}

boot_service_supported() {
    [ "$DEPLOY_MODE" = "prod" ] || return 1
    is_linux_systemd && return 0
    is_windows_gitbash && return 0
    return 1
}

is_windows_boot_enabled() {
    is_windows_gitbash || return 1
    powershell.exe -NoProfile -Command "
        \$t = Get-ScheduledTask -TaskName '${WINDOWS_BOOT_TASK_NAME}' -ErrorAction SilentlyContinue
        if (-not \$t) { exit 1 }
        if (\$t.State -eq 'Disabled') { exit 1 }
        exit 0
    " 2>/dev/null
}

is_boot_service_enabled() {
    if is_linux_systemd && [ -f "$SYSTEMD_UNIT_PATH" ]; then
        systemctl is-enabled --quiet "$SYSTEMD_UNIT_NAME" 2>/dev/null
        return
    fi
    if is_windows_gitbash; then
        is_windows_boot_enabled
        return
    fi
    return 1
}

is_boot_service_active() {
    local pidf="$LOGS_DIR/backend.pid" pid
    [ -f "$pidf" ] || return 1
    pid="$(tr -d '[:space:]' < "$pidf" 2>/dev/null || true)"
    [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null
}

windows_boot_status_label() {
    local mode_label=""
    if ! is_windows_boot_enabled; then
        echo "未配置"
        return 0
    fi
    if powershell.exe -NoProfile -Command "
        \$t = Get-ScheduledTask -TaskName '${WINDOWS_BOOT_TASK_NAME}' -ErrorAction SilentlyContinue
        foreach (\$tr in \$t.Triggers) {
            if (\$tr.CimClass.CimClassName -eq 'MSFT_TaskBootTrigger') { exit 0 }
        }
        exit 1
    " 2>/dev/null; then
        mode_label="开机启动"
    else
        mode_label="登录时启动"
    fi
    if is_boot_service_active; then
        echo "已启用 · ${mode_label} · 运行中"
    else
        echo "已启用 · ${mode_label} · 未运行"
    fi
}

boot_service_status_label() {
    if [ "$DEPLOY_MODE" != "prod" ]; then
        echo "仅生产模式可用"
        return 0
    fi
    if is_windows_gitbash; then
        windows_boot_status_label
        return 0
    fi
    if ! is_linux_systemd; then
        echo "不支持 (非 Linux systemd / Windows)"
        return 0
    fi
    systemd_boot_status_label
}

is_systemd_boot_enabled() {
    is_linux_systemd || return 1
    [ -f "$SYSTEMD_UNIT_PATH" ] || return 1
    systemctl is-enabled --quiet "$SYSTEMD_UNIT_NAME" 2>/dev/null
}

is_systemd_service_active() {
    is_linux_systemd || return 1
    systemctl is-active --quiet "$SYSTEMD_UNIT_NAME" 2>/dev/null
}

systemd_boot_status_label() {
    if ! is_linux_systemd; then
        echo "不支持 (非 Linux systemd)"
        return 0
    fi
    if [ "$DEPLOY_MODE" != "prod" ]; then
        echo "仅生产模式可用"
        return 0
    fi
    if [ ! -f "$SYSTEMD_UNIT_PATH" ]; then
        echo "未配置"
        return 0
    fi
    if is_systemd_boot_enabled; then
        if is_systemd_service_active; then
            echo "已启用 · 运行中"
        else
            echo "已启用 · 未运行（可能启动失败，见 journalctl -b -u riveredge）"
        fi
    else
        echo "已安装，未 enable"
    fi
}

# 合法的非 root 系统用户（存在于 passwd）
_is_valid_service_user() {
    local u="${1:-}"
    [ -n "$u" ] && [ "$u" != "root" ] && getent passwd "$u" >/dev/null 2>&1
}

# 从已安装的 systemd unit 读取 User=（root 直登且目录属主也是 root 时的回退）
_service_user_from_installed_unit() {
    local unit_file="" line="" u=""
    for unit_file in \
        "${SYSTEMD_UNIT_PATH:-/etc/systemd/system/riveredge-backend.service}" \
        /etc/systemd/system/riveredge-backend.service \
        /etc/systemd/system/riveredge.service
    do
        [ -f "$unit_file" ] || continue
        line="$(grep -E '^[[:space:]]*User=' "$unit_file" 2>/dev/null | head -n1 || true)"
        u="${line#User=}"
        u="${u%%[[:space:]]*}"
        u="${u%%#*}"
        if _is_valid_service_user "$u"; then
            echo "$u"
            return 0
        fi
    done
    if command -v systemctl >/dev/null 2>&1; then
        u="$(systemctl show -p User --value riveredge-backend.service 2>/dev/null || true)"
        if _is_valid_service_user "$u"; then
            echo "$u"
            return 0
        fi
    fi
    return 1
}

# 解析 systemd 运行用户。
# 优先级：deploy.env SERVICE_USER → SUDO_USER → 当前 USER → PROJECT_ROOT 属主 → 已安装 unit User=
# 传 --quiet 时失败静默（供向导探测）；否则打印可复制命令后 return 1
resolve_service_user() {
    local quiet=0 u="" owner=""
    [ "${1:-}" = "--quiet" ] && quiet=1
    load_deploy_env

    if _is_valid_service_user "${SERVICE_USER:-}"; then
        u="$SERVICE_USER"
    elif _is_valid_service_user "${SUDO_USER:-}"; then
        u="$SUDO_USER"
    elif _is_valid_service_user "${USER:-}"; then
        u="$USER"
    else
        owner="$(stat -c '%U' "$PROJECT_ROOT" 2>/dev/null || true)"
        if _is_valid_service_user "$owner"; then
            u="$owner"
            if [ "$quiet" != "1" ]; then
                log_info "root 会话：使用项目目录属主作为服务用户: ${u}"
            fi
        fi
    fi

    if ! _is_valid_service_user "$u"; then
        u="$(_service_user_from_installed_unit || true)"
        if _is_valid_service_user "$u"; then
            if [ "$quiet" != "1" ]; then
                log_info "root 会话：沿用已安装 systemd unit 的 User=${u}"
            fi
            # 写回 deploy.env，避免下次仍靠 unit 猜
            if [ -f "${DEPLOY_ENV_FILE:-}" ] && [ "${SERVICE_USER:-}" != "$u" ]; then
                set_deploy_env_value SERVICE_USER "$u" 2>/dev/null || true
                SERVICE_USER="$u"
                if [ "$quiet" != "1" ]; then
                    log_info "已写入 deploy.env: SERVICE_USER=${u}"
                fi
            fi
        fi
    fi

    if ! _is_valid_service_user "$u"; then
        if [ "$quiet" = "1" ]; then
            return 1
        fi
        log_error "无法解析非 root 部署用户（禁止用 root 跑业务服务）"
        log_error "当前是 root 直登，且 /opt 目录属主也是 root，脚本无法自动推断。"
        log_error "请先查出历史部署用户后写入 deploy.env，例如："
        log_error "  systemctl show -p User --value riveredge-backend.service"
        log_error "  # 或: grep '^User=' /etc/systemd/system/riveredge-backend.service"
        log_error "然后任选其一："
        log_error "  1) 在 ${DEPLOY_ENV_FILE:-fast-deploy/config/deploy.env} 设置 SERVICE_USER=<部署用户>"
        log_error "  2) su - <部署用户> && cd ${PROJECT_ROOT} && ./fast-deploy/deploy.sh install-service"
        log_error "  3) sudo -u <部署用户> bash -lc 'cd ${PROJECT_ROOT} && ./fast-deploy/deploy.sh install-service'"
        return 1
    fi
    echo "$u"
}

render_systemd_unit() {
    _render_systemd_unit_template "$SYSTEMD_UNIT_TEMPLATE" "$@"
}

_render_systemd_unit_template() {
    local template_path=$1
    local service_user=$2 uv_bin=$3 caddy_bin=$4
    local service_home service_group pw_path
    service_home="$(getent passwd "$service_user" | cut -d: -f6)"
    [ -n "$service_home" ] || { log_error "用户不存在: $service_user"; return 1; }
    service_group="$(id -gn "$service_user")"
    pw_path="$(resolve_playwright_browsers_path)"
    load_deploy_env
    local caddy_data="${CADDY_DATA_DIR:-$PROJECT_ROOT/.caddy-data}"
    local caddy_config_dir="${CADDY_CONFIG_DIR:-$PROJECT_ROOT/.caddy-config}"
    local workbuddy_wants_suffix="" workbuddy_dir workbuddy_env workbuddy_port
    if workbuddy_mcp_enabled; then
        workbuddy_wants_suffix=" riveredge-workbuddy-mcp.service"
        workbuddy_dir="$(resolve_workbuddy_mcp_dir)" || return 1
        workbuddy_env="${WORKBUDDY_MCP_ENV_FILE:-$FAST_DEPLOY_CONFIG_DIR/workbuddy-mcp.env}"
        workbuddy_port="${WORKBUDDY_MCP_PORT:-8765}"
    else
        workbuddy_dir=""
        workbuddy_env=""
        workbuddy_port="8765"
    fi
    sed \
        -e "s|{{SERVICE_USER}}|${service_user}|g" \
        -e "s|{{SERVICE_GROUP}}|${service_group}|g" \
        -e "s|{{SERVICE_HOME}}|${service_home}|g" \
        -e "s|{{PROJECT_ROOT}}|${PROJECT_ROOT}|g" \
        -e "s|{{SERVICE_SCRIPT}}|${SYSTEMD_SERVICE_SCRIPT}|g" \
        -e "s|{{UV_BIN}}|${uv_bin}|g" \
        -e "s|{{CADDY_BIN}}|${caddy_bin}|g" \
        -e "s|{{PLAYWRIGHT_BROWSERS_PATH}}|${pw_path}|g" \
        -e "s|{{CADDY_DATA_DIR}}|${caddy_data}|g" \
        -e "s|{{CADDY_CONFIG_DIR}}|${caddy_config_dir}|g" \
        -e "s|{{BACKEND_EXEC_SCRIPT}}|${SYSTEMD_BACKEND_EXEC_SCRIPT}|g" \
        -e "s|{{TASKIQ_WORKER_EXEC_SCRIPT}}|${SYSTEMD_TASKIQ_WORKER_EXEC_SCRIPT}|g" \
        -e "s|{{TASKIQ_SCHEDULER_EXEC_SCRIPT}}|${SYSTEMD_TASKIQ_SCHEDULER_EXEC_SCRIPT}|g" \
        -e "s|{{CADDY_EXEC_SCRIPT}}|${SYSTEMD_CADDY_EXEC_SCRIPT}|g" \
        -e "s|{{WORKBUDDY_MCP_WANTS_SUFFIX}}|${workbuddy_wants_suffix}|g" \
        -e "s|{{WORKBUDDY_MCP_DIR}}|${workbuddy_dir}|g" \
        -e "s|{{WORKBUDDY_MCP_ENV_FILE}}|${workbuddy_env}|g" \
        -e "s|{{WORKBUDDY_MCP_PORT}}|${workbuddy_port}|g" \
        -e "s|{{WORKBUDDY_MCP_EXEC_SCRIPT}}|${SYSTEMD_WORKBUDDY_MCP_EXEC_SCRIPT}|g" \
        "$template_path"
}

install_systemd_stack_units() {
    local service_user=$1 uv_bin=$2 caddy_bin=$3
    local templates=(
        "$SYSTEMD_UNIT_TEMPLATE|$SYSTEMD_UNIT_PATH"
        "$SYSTEMD_BACKEND_UNIT_TEMPLATE|$SYSTEMD_BACKEND_UNIT_PATH"
        "$SYSTEMD_TASKIQ_WORKER_UNIT_TEMPLATE|$SYSTEMD_TASKIQ_WORKER_UNIT_PATH"
        "$SYSTEMD_TASKIQ_SCHEDULER_UNIT_TEMPLATE|$SYSTEMD_TASKIQ_SCHEDULER_UNIT_PATH"
        "$SYSTEMD_CADDY_UNIT_TEMPLATE|$SYSTEMD_CADDY_UNIT_PATH"
    )
    if workbuddy_mcp_enabled; then
        templates+=("$SYSTEMD_WORKBUDDY_MCP_UNIT_TEMPLATE|$SYSTEMD_WORKBUDDY_MCP_UNIT_PATH")
    fi
    local pair template_path dest_path unit_content tmp
    for pair in "${templates[@]}"; do
        template_path="${pair%%|*}"
        dest_path="${pair##*|}"
        [ -f "$template_path" ] || { log_error "缺少模板 $template_path"; return 1; }
        unit_content="$(_render_systemd_unit_template "$template_path" "$service_user" "$uv_bin" "$caddy_bin")" || return 1
        tmp="$(mktemp)"
        printf '%s\n' "$unit_content" > "$tmp"
        sudo cp "$tmp" "$dest_path"
        rm -f "$tmp"
    done
}

show_systemd_start_failure() {
    log_error "服务启动失败，最近日志："
    if command -v journalctl >/dev/null 2>&1; then
        local journal_tail
        journal_tail="$(sudo journalctl -u "$SYSTEMD_UNIT_NAME" -u "$SYSTEMD_BACKEND_UNIT_NAME" -n 40 --no-pager 2>/dev/null || true)"
        printf '%s\n' "$journal_tail"
        if printf '%s\n' "$journal_tail" | grep -q 'deploy.env: Permission denied'; then
            local svc_user
            svc_user="$(resolve_service_user --quiet 2>/dev/null || true)"
            [ -z "$svc_user" ] && svc_user="${SUDO_USER:-${USER:-}}"
            log_error "服务用户无法读取 deploy.env（常见于 root 编辑后 chmod 600）"
            log_error "修复: sudo ./fast-deploy/deploy.sh install-service"
            if [ -n "$svc_user" ]; then
                log_error "或: sudo chown ${svc_user}:${svc_user} ${DEPLOY_ENV_FILE} ${FAST_DEPLOY_CONFIG_DIR} && sudo chmod u+rw ${DEPLOY_ENV_FILE}"
            fi
        elif printf '%s\n' "$journal_tail" | grep -q 'Permission denied'; then
            local run_user="${SUDO_USER:-${USER:-ubuntu}}"
            log_error "检测到权限问题：请勿使用 sudo 运行 deploy.sh start"
            log_error "修复命令: sudo chown -R ${run_user}:${run_user} ${LOGS_DIR} ${ENV_FILE} ${DEPLOY_ENV_FILE}"
        fi
    fi
    if [ -f "$LOGS_DIR/backend.log" ]; then
        log_error "backend.log 末尾："
        tail -20 "$LOGS_DIR/backend.log" >&2 || true
    fi
    if [ -f "$LOGS_DIR/caddy.log" ]; then
        log_error "caddy.log 末尾："
        tail -20 "$LOGS_DIR/caddy.log" >&2 || true
    fi
    log_error "完整日志: journalctl -u ${SYSTEMD_UNIT_NAME} -e"
}

resolve_systemd_tool_path() {
    local service_user=$1 tool=$2
    local service_home path
    service_home="$(getent passwd "$service_user" | cut -d: -f6)"
    [ -n "$service_home" ] || return 1
    path="$(sudo -u "$service_user" -H env \
        HOME="$service_home" \
        PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/snap/bin:${service_home}/.local/bin:${service_home}/.cargo/bin" \
        bash -c "command -v ${tool} 2>/dev/null || true")"
    if [ -n "$path" ]; then
        echo "$path"
        return 0
    fi
    if [ "$tool" = "uv" ] && [ -x "${service_home}/.local/bin/uv" ]; then
        echo "${service_home}/.local/bin/uv"
        return 0
    fi
    if [ "$tool" = "uv" ] && [ -x "${service_home}/.cargo/bin/uv" ]; then
        echo "${service_home}/.cargo/bin/uv"
        return 0
    fi
    return 1
}

# 以服务用户身份执行一行 bash（当前用户即本人时不强制 sudo）
_run_as_service_user() {
    local service_user=$1
    local service_home=$2
    shift 2
    local user_path="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/snap/bin:${service_home}/.local/bin:${service_home}/.cargo/bin"
    if [ "$(id -un 2>/dev/null || true)" = "$service_user" ]; then
        env HOME="$service_home" PATH="$user_path" bash -c "$*"
    else
        sudo -u "$service_user" -H env HOME="$service_home" PATH="$user_path" bash -c "$*"
    fi
}

# 为 systemd 运行用户安装 uv（不复用 root 的 uv 路径写入 unit）
ensure_uv_for_user() {
    local service_user=$1
    local service_home idx url
    service_home="$(getent passwd "$service_user" | cut -d: -f6)"
    [ -n "$service_home" ] || { log_error "用户不存在: $service_user"; return 1; }

    if resolve_systemd_tool_path "$service_user" uv >/dev/null 2>&1; then
        return 0
    fi

    log_info "用户 ${service_user} 未安装 uv，正在自动安装到其 home..."

    for idx in \
        "https://mirrors.aliyun.com/pypi/simple/" \
        "https://pypi.tuna.tsinghua.edu.cn/simple/"; do
        log_info "pip install uv (${service_user}): $idx"
        if _run_as_service_user "$service_user" "$service_home" \
            "python3 -m pip install --user uv -i '$idx' 2>/dev/null || pip3 install --user uv -i '$idx' 2>/dev/null"; then
            if resolve_systemd_tool_path "$service_user" uv >/dev/null 2>&1; then
                log_ok "uv 已为 ${service_user} 安装: $(resolve_systemd_tool_path "$service_user" uv)"
                return 0
            fi
        fi
    done

    for url in \
        "https://astral.sh/uv/install.sh" \
        "https://gh-proxy.com/https://raw.githubusercontent.com/astral-sh/uv/main/scripts/install.sh" \
        "https://ghproxy.net/https://raw.githubusercontent.com/astral-sh/uv/main/scripts/install.sh"; do
        log_info "install uv (${service_user}): $url"
        if _run_as_service_user "$service_user" "$service_home" \
            "curl -fsSL '$url' | sh"; then
            if resolve_systemd_tool_path "$service_user" uv >/dev/null 2>&1; then
                log_ok "uv 已为 ${service_user} 安装: $(resolve_systemd_tool_path "$service_user" uv)"
                return 0
            fi
            log_warn "uv 脚本执行后仍未检测到 ${service_user} 的 uv"
        else
            log_warn "uv 安装脚本失败: $url"
        fi
    done

    log_error "已尝试自动为 ${service_user} 安装 uv，仍不可用"
    log_error "请手动: su - ${service_user} -c 'python3 -m pip install --user uv -i https://mirrors.aliyun.com/pypi/simple/'"
    log_error "或: su - ${service_user} -c 'curl -LsSf https://astral.sh/uv/install.sh | sh'"
    log_error "确认: ls -l ${service_home}/.local/bin/uv 后重试 ./fast-deploy/deploy.sh install-service"
    return 1
}

prepare_systemd_prerequisites() {
    local service_user=$1
    local uv_bin caddy_bin
    load_deploy_env
    stop_system_caddy || return 1
    if caddy_https_enabled; then
        log_info "释放 80/443 端口（避免与系统 caddy 冲突）..."
        sudo fuser -k 443/tcp 80/tcp 2>/dev/null || true
        sleep 1
    fi
    caddy_bin="$(resolve_systemd_tool_path "$service_user" caddy)" || caddy_bin="$(resolve_caddy)"
    [ -n "$caddy_bin" ] || { log_error "未安装 Caddy，请先执行 install"; return 1; }
    ensure_caddy_bind_caps "$caddy_bin" || return 1
    uv_bin="$(resolve_systemd_tool_path "$service_user" uv)" || true
    if [ -z "$uv_bin" ]; then
        ensure_uv_for_user "$service_user" || return 1
        uv_bin="$(resolve_systemd_tool_path "$service_user" uv)" || true
    fi
    if [ -z "$uv_bin" ]; then
        log_error "未找到用户 ${service_user} 的 uv（自动安装后仍失败）"
        return 1
    fi
    if [ ! -x "$uv_bin" ]; then
        log_error "uv 不可执行: $uv_bin"
        return 1
    fi
    echo "${uv_bin}|${caddy_bin}"
}

cmd_install_service() {
    [ "$DEPLOY_MODE" = "prod" ] || { log_error "install-service 仅用于生产模式"; exit 1; }
    if is_windows_gitbash; then
        log_info "Windows 环境：注册计划任务开机自启..."
        run_windows_boot_task_action install || exit 1
        return 0
    fi
    is_linux_systemd || { log_error "install-service 仅支持 Linux (systemd) 或 Windows"; exit 1; }
    [ -f "$SYSTEMD_UNIT_TEMPLATE" ] || { log_error "缺少模板 $SYSTEMD_UNIT_TEMPLATE"; exit 1; }
    [ -f "$SYSTEMD_SERVICE_SCRIPT" ] || { log_error "缺少 $SYSTEMD_SERVICE_SCRIPT"; exit 1; }
    chmod +x "$SYSTEMD_SERVICE_SCRIPT" "$FAST_DEPLOY_DIR/linux/prod.sh" \
        "$SYSTEMD_BACKEND_EXEC_SCRIPT" "$SYSTEMD_TASKIQ_WORKER_EXEC_SCRIPT" \
        "$SYSTEMD_TASKIQ_SCHEDULER_EXEC_SCRIPT" "$SYSTEMD_CADDY_EXEC_SCRIPT" \
        "$SYSTEMD_WORKBUDDY_MCP_EXEC_SCRIPT" 2>/dev/null || true

    local service_user
    service_user="$(resolve_service_user)" || exit 1

    load_deploy_env
    validate_workbuddy_mcp_production_config || exit 1
    ensure_workbuddy_mcp_sidecar_deps || exit 1
    [ -f "$FRONTEND_DIR/dist/index.html" ] || {
        log_error "缺少前端 dist，请先执行: ./fast-deploy/deploy.sh build"
        exit 1
    }

    if ! sudo -v; then
        log_error "需要 sudo 权限写入 ${SYSTEMD_UNIT_PATH}"
        exit 1
    fi

    log_info "校验 systemd 包装脚本（+x / 无 CRLF / shebang）..."
    ensure_systemd_exec_scripts_ready || exit 1

    log_info "准备 systemd 运行前提（停止系统 caddy、检查端口权限）..."
    local prereq uv_bin caddy_bin
    prereq="$(prepare_systemd_prerequisites "$service_user")" || exit 1
    uv_bin="${prereq%%|*}"
    caddy_bin="${prereq#*|}"

    log_info "注册 systemd 生产栈 (${SYSTEMD_UNIT_NAME} + 子单元)，运行用户: ${service_user}"
    log_info "uv: ${uv_bin}"
    log_info "caddy: ${caddy_bin}"
    install_systemd_stack_units "$service_user" "$uv_bin" "$caddy_bin" || exit 1

    sudo systemctl daemon-reload
    sudo systemctl enable "$SYSTEMD_UNIT_NAME"
    if ! sudo systemctl is-enabled --quiet "$SYSTEMD_UNIT_NAME" 2>/dev/null; then
        log_error "systemctl enable 未成功，开机自启未注册"
        exit 1
    fi
    log_ok "开机自启已注册: $(systemctl is-enabled "$SYSTEMD_UNIT_NAME" 2>/dev/null || echo unknown)"
    fix_systemd_runtime_permissions "$service_user" || exit 1
    ensure_low_memory_kernel_tuning || true
    ensure_low_memory_postgresql || true
    if ! sudo systemctl is-active --quiet "$SYSTEMD_UNIT_NAME" 2>/dev/null; then
        log_info "正在启动 ${SYSTEMD_UNIT_NAME}..."
        if ! sudo systemctl start "$SYSTEMD_UNIT_NAME"; then
            show_systemd_start_failure
            log_error "可尝试: sudo systemctl reset-failed riveredge && sudo systemctl start riveredge"
            exit 1
        fi
    fi

    log_ok "服务已运行: ${SYSTEMD_UNIT_NAME}"
    echo "  子单元: ${SYSTEMD_BACKEND_UNIT_NAME} ${SYSTEMD_TASKIQ_WORKER_UNIT_NAME} ${SYSTEMD_TASKIQ_SCHEDULER_UNIT_NAME} ${SYSTEMD_CADDY_UNIT_NAME}"
    if workbuddy_mcp_enabled; then
        echo "           ${SYSTEMD_WORKBUDDY_MCP_UNIT_NAME}（/mcp → 127.0.0.1:${WORKBUDDY_MCP_PORT:-8765}）"
    fi
    echo "  开机自启: sudo systemctl is-enabled riveredge"
    echo "  立即启动: sudo systemctl start riveredge"
    echo "  查看状态: sudo systemctl status riveredge-backend"
    echo "  停止服务: sudo systemctl stop riveredge"
    echo "  后端日志: journalctl -u ${SYSTEMD_BACKEND_UNIT_NAME} -e"
    echo "  完整日志: journalctl -u riveredge -e"
    echo ""
    echo "  提示: 请勿使用 sudo ./fast-deploy/deploy.sh start（会导致 .logs/.env/deploy.env 归属 root）"
    echo "  提示: 启用 systemd 后，日常启停建议用 systemctl；若 journal 报 deploy.env Permission denied，重跑本命令即可收口权限"
}

cmd_uninstall_service() {
    if is_windows_gitbash; then
        run_windows_boot_task_action uninstall || exit 1
        return 0
    fi
    is_linux_systemd || { log_error "uninstall-service 仅支持 Linux (systemd) 或 Windows"; exit 1; }

    if [ ! -f "$SYSTEMD_UNIT_PATH" ]; then
        log_warn "未安装 ${SYSTEMD_UNIT_NAME}"
        return 0
    fi

    log_info "移除 systemd 生产栈..."
    if ! sudo -v; then
        log_error "需要 sudo 权限"
        exit 1
    fi
    sudo systemctl stop "$SYSTEMD_UNIT_NAME" 2>/dev/null || true
    sudo systemctl disable "$SYSTEMD_UNIT_NAME" 2>/dev/null || true
    sudo rm -f "$SYSTEMD_UNIT_PATH" "$SYSTEMD_BACKEND_UNIT_PATH" \
        "$SYSTEMD_TASKIQ_WORKER_UNIT_PATH" "$SYSTEMD_TASKIQ_SCHEDULER_UNIT_PATH" \
        "$SYSTEMD_CADDY_UNIT_PATH"
    sudo systemctl daemon-reload
    log_ok "已移除 ${SYSTEMD_UNIT_NAME} 开机自启"
}

_systemctl_restart_unit() {
    local unit=$1
    if [ "$(id -u)" -eq 0 ]; then
        systemctl restart "$unit"
    elif sudo -n true 2>/dev/null; then
        sudo systemctl restart "$unit"
    else
        log_error "需要 sudo 重启单元: sudo systemctl restart ${unit}"
        return 1
    fi
}

cmd_restart_backend() {
    load_deploy_env
    if [ "$DEPLOY_MODE" = "prod" ] && systemd_managed_prod_stack; then
        log_info "systemd 重启 ${SYSTEMD_BACKEND_UNIT_NAME}..."
        _systemctl_restart_unit "$SYSTEMD_BACKEND_UNIT_NAME" || return 1
        log_info "等待后端就绪（最多 ${BACKEND_START_TIMEOUT}s）..."
        if ! wait_for_backend_health; then
            log_error "后端重启后未通过 /health，查看: journalctl -u ${SYSTEMD_BACKEND_UNIT_NAME} -n 50 --no-pager"
            return 1
        fi
        log_ok "后端已重启"
        return 0
    fi
    stop_service backend
    kill_port "$BACKEND_PORT"
    if [ "$DEPLOY_MODE" = "dev" ]; then
        start_backend_dev
    else
        FORCE_BACKEND_RESTART=1 start_backend_prod
    fi
}

cmd_restart_frontend() {
    load_deploy_env
    if [ "$DEPLOY_MODE" = "dev" ]; then
        kill_port "$FRONTEND_PORT"
        rm -f "$LOGS_DIR/frontend.pid"
        start_frontend_dev
    else
        # 生产前端为静态 dist，由 Caddy 提供
        cmd_restart_caddy
    fi
}

cmd_restart_caddy() {
    load_deploy_env
    if [ "$DEPLOY_MODE" = "prod" ] && systemd_managed_prod_stack; then
        log_info "systemd 重启 ${SYSTEMD_CADDY_UNIT_NAME}..."
        _systemctl_restart_unit "$SYSTEMD_CADDY_UNIT_NAME" || return 1
        if ! verify_caddy_serving; then
            log_error "Caddy 重启后校验失败，查看: journalctl -u ${SYSTEMD_CADDY_UNIT_NAME} -n 50 --no-pager"
            return 1
        fi
        log_ok "Caddy 已重启"
        return 0
    fi
    stop_service caddy
    CADDY_START_FORCE=1 start_caddy_prod
}

cmd_restart_worker() {
    load_deploy_env
    if [ "$DEPLOY_MODE" = "prod" ] && systemd_managed_prod_stack; then
        log_info "systemd 重启 ${SYSTEMD_TASKIQ_WORKER_UNIT_NAME}..."
        _systemctl_restart_unit "$SYSTEMD_TASKIQ_WORKER_UNIT_NAME" || return 1
        log_ok "Worker 已重启"
        return 0
    fi
    stop_service worker
    if [ "$DEPLOY_MODE" = "dev" ]; then
        # 开发态 worker 启动脚本通常一并拉起 scheduler；单独停 worker 后走完整 start
        stop_service scheduler
        start_worker_dev
    else
        # 仅重启 worker：清 pid 后复用 start_worker_prod（scheduler 仍在则跳过）
        rm -f "$LOGS_DIR/worker.pid"
        start_worker_prod
    fi
}

cmd_restart_scheduler() {
    load_deploy_env
    if [ "$DEPLOY_MODE" = "prod" ] && systemd_managed_prod_stack; then
        log_info "systemd 重启 ${SYSTEMD_TASKIQ_SCHEDULER_UNIT_NAME}..."
        _systemctl_restart_unit "$SYSTEMD_TASKIQ_SCHEDULER_UNIT_NAME" || return 1
        log_ok "Scheduler 已重启"
        return 0
    fi
    stop_service scheduler
    rm -f "$LOGS_DIR/scheduler.pid"
    if [ "$DEPLOY_MODE" = "dev" ]; then
        start_worker_dev
    else
        start_worker_prod
    fi
}

cmd_restart_postgres() {
    load_deploy_env
    local db_target db_host psql_bin pg_ctl_bin data_dir native_data
    db_target="$(read_env_value DB_TARGET || echo local)"
    db_host="$(read_env_value DB_HOST || echo localhost)"
    case "$db_host" in
        localhost|127.0.0.1|"") ;;
        *)
            log_error "远程 PostgreSQL (${db_host}) 无法在本机重启"
            return 1
            ;;
    esac
    if [ "$db_target" = "remote" ]; then
        log_error "DB_TARGET=remote 时请在数据库服务器上重启 PostgreSQL"
        return 1
    fi

    if is_windows_gitbash; then
        psql_bin="$(resolve_psql)"
        pg_ctl_bin="$(dirname "$psql_bin")/pg_ctl.exe"
        data_dir="$(dirname "$(dirname "$psql_bin")")/data"
        if [ -x "$pg_ctl_bin" ] && [ -d "$data_dir" ]; then
            native_data="$(caddy_native_path "$data_dir")"
            log_info "正在重启 PostgreSQL..."
            if "$pg_ctl_bin" restart -D "$native_data" -m fast -t 60 >/dev/null 2>&1; then
                log_ok "PostgreSQL 已重启"
                return 0
            fi
        fi
        if powershell.exe -NoProfile -Command "
            \$s = Get-Service -Name 'postgresql*' -ErrorAction SilentlyContinue | Where-Object { \$_.Status -ne \$null } | Select-Object -First 1
            if (\$null -eq \$s) { exit 1 }
            Restart-Service \$s.Name -Force
        " >/dev/null 2>&1; then
            log_ok "PostgreSQL 服务已重启"
            return 0
        fi
        log_error "未能重启 PostgreSQL，请检查服务是否已安装"
        return 1
    fi

    if command -v pg_ctlcluster >/dev/null 2>&1; then
        local ver name cluster
        cluster="$(pg_lsclusters -h 2>/dev/null | awk 'NR>1 && $4=="online"{print $1" "$2; exit}')"
        if [ -n "$cluster" ]; then
            ver="${cluster%% *}"
            name="${cluster#* }"
            log_info "正在重启 PostgreSQL 集群 ${ver}/${name}..."
            if sudo pg_ctlcluster "$ver" "$name" restart; then
                log_ok "PostgreSQL 已重启"
                return 0
            fi
        fi
    fi
    if command -v systemctl >/dev/null 2>&1; then
        local unit
        for unit in postgresql postgresql@15-main postgresql@16-main; do
            if systemctl list-units --type=service --all 2>/dev/null | grep -q "$unit"; then
                log_info "正在重启 ${unit}..."
                if sudo systemctl restart "$unit"; then
                    log_ok "PostgreSQL 已重启"
                    return 0
                fi
            fi
        done
    fi
    if command -v brew >/dev/null 2>&1; then
        local svc
        for svc in postgresql@15 postgresql@16 postgresql; do
            if brew services list 2>/dev/null | awk '{print $1}' | grep -qx "$svc"; then
                log_info "正在重启 ${svc}..."
                if brew services restart "$svc"; then
                    log_ok "PostgreSQL 已重启"
                    return 0
                fi
            fi
        done
    fi
    log_error "未能重启 PostgreSQL，请手动重启本机 postgres 服务"
    return 1
}

cmd_details() {
    load_deploy_env
    cmd_status
    echo ""
    echo "=== 基线依赖 ==="
    cmd_check_baseline || true
    echo ""
    cmd_check_special || true
    if [ "$DEPLOY_MODE" = "prod" ]; then
        echo ""
        echo "=== 开机自启 ==="
        if is_windows_gitbash; then
            echo "  ${WINDOWS_BOOT_TASK_NAME}: $(boot_service_status_label)"
        else
            echo "  riveredge.service: $(boot_service_status_label)"
        fi
    fi
    echo ""
    echo "  选装开关: DEPLOY [5] 选装依赖"
    echo "  仅数据库迁移（不拉代码）: ./fast-deploy/deploy.sh migrate"
    echo "  日常发版请用菜单 [3] 更新系统，或 start（启动前会自动 migrate）"
}

print_special_deps_hint() {
    local st_cr st_pw
    st_cr="$(check_playwright_chromium 2>/dev/null || echo missing)"
    st_pw="$(check_playwright 2>/dev/null || echo missing)"
    case "$st_cr" in
        ok|disabled-present) ;;
        installing)
            echo "  可选依赖: Chromium 后台补装中 — DEPLOY [5] 选装 / OPS [6] 详情"
            ;;
        disabled-missing|skipped)
            if [ "$st_pw" = "skipped" ] || [ "$st_cr" = "disabled-missing" ]; then
                echo "  可选依赖: 打印 PDF 补装已关闭 — DEPLOY [5] 选装 / OPS [6] 详情"
            fi
            ;;
        *)
            echo "  可选依赖: 部分增强能力未就绪 — DEPLOY [5] 选装 / OPS [6] 详情"
            ;;
    esac
}

check_sensitive_lexicon() {
    local pack="$BACKEND_DIR/src/core/data/sensitive_words/lexicon.pack"
    if [ -f "$pack" ] && [ -s "$pack" ]; then
        echo "ok"
    else
        echo "missing"
    fi
}

check_pgvector() {
    if [ ! -f "$ENV_FILE" ]; then
        echo "pending"
        return
    fi
    local psql_bin
    psql_bin="$(resolve_psql 2>/dev/null || true)"
    if [ -z "$psql_bin" ]; then
        echo "pending"
        return
    fi
    if pgvector_available_in_app_db 2>/dev/null; then
        if vector_extension_installed_in_app_db 2>/dev/null; then
            echo "ok"
        else
            echo "missing"
        fi
    else
        echo "missing"
    fi
}

print_dep_check_line() {
    local name=$1 status=$2
    printf '  %-18s %s\n' "$name" "$(special_deps_status_label "$status")"
}

cmd_check_baseline() {
    is_windows_gitbash && refresh_windows_path
    local need_caddy=0 failed=0 st
    [ "$DEPLOY_MODE" = "prod" ] && need_caddy=1

    st="$(check_node)"; print_dep_check_line "Node.js" "$st"; [ "$st" = "ok" ] || failed=1
    st="$(check_python)"; print_dep_check_line "Python" "$st"; [ "$st" = "ok" ] || failed=1
    st="$(check_uv)"; print_dep_check_line "uv" "$st"; [ "$st" = "ok" ] || failed=1
    st="$(check_npm)"; print_dep_check_line "npm" "$st"; [ "$st" = "ok" ] || failed=1
    if db_target_is_remote; then
        st="$(check_postgres_deploy)"; print_dep_check_line "PostgreSQL(远程)" "$st"; [ "$st" = "ok" ] || failed=1
    else
        st="$(check_postgres)"; print_dep_check_line "PostgreSQL" "$st"; [ "$st" = "ok" ] || failed=1
    fi
    if [ "$need_caddy" -eq 1 ]; then
        st="$(check_caddy)"; print_dep_check_line "Caddy" "$st"
        if [ "$st" != "ok" ]; then
            failed=1
            if is_windows_gitbash; then
                echo "    便携 Caddy 落点: $(caddy_windows_canonical_path_display)"
            fi
        fi
    fi
    # Linux：包装脚本缺 +x / 含 CRLF → journalctl 203/EXEC，须在 install-service 前暴露
    if ! is_windows_gitbash && [ "$(uname -s 2>/dev/null || true)" = "Linux" ]; then
        st="$(check_systemd_exec_scripts)"
        print_dep_check_line "systemd包装脚本" "$st"
        if [ "$st" != "ok" ]; then
            failed=1
            case "$st" in
                not-executable|crlf)
                    echo "    修复: ./fast-deploy/deploy.sh install-service"
                    echo "         或 ./fast-deploy/deploy.sh start（启动前会自动去 CRLF 并 chmod +x）"
                    ;;
                missing)
                    echo "    缺少 fast-deploy/linux/systemd-exec-*.sh，请 git pull"
                    ;;
                no-shebang)
                    echo "    包装脚本首行须为 #!/usr/bin/env bash（勿用 CRLF）"
                    ;;
            esac
        fi
    fi
    return $failed
}

cmd_check_special() {
    local failed=0 st pw_st cr_st
    print_special_deps_header

    print_special_deps_group "打印 PDF（机上探测；OPT_PDF_PRINT=1 时 install/migrate 强制）"
    pw_st="$(check_playwright)"
    print_special_deps_item "Playwright Python 包" "$pw_st"
    cr_st="$(check_playwright_chromium)"
    print_special_deps_item "Chromium 浏览器" "$cr_st"
    if deploy_opt_pdf_print_enabled; then
        case "$pw_st" in ok|skipped) ;; *) failed=1 ;; esac
        case "$cr_st" in ok|skipped|installing|disabled-present) ;; *) failed=1 ;; esac
    else
        printf '      %-22s %s\n' "选装开关" "未启用（不强制安装）"
    fi
    echo ""

    print_special_deps_group "发票解析（机上探测；OPT_INVOICE_OCR=1 时强制）"
    st="$(check_invoice_parse_runtime)"
    print_special_deps_item "系统库 (zbar 等)" "$st"
    if deploy_opt_invoice_ocr_enabled; then
        [ "$st" = "ok" ] || failed=1
    fi
    st="$(check_ocr)"
    print_special_deps_item "OCR Python 包" "$st"
    if deploy_opt_invoice_ocr_enabled; then
        [ "$st" = "ok" ] || failed=1
    else
        printf '      %-22s %s\n' "选装开关" "未启用（不强制安装）"
    fi
    echo ""

    print_special_deps_group "KU-AI 向量（机上探测；OPT_KUAI_VECTOR=1 时强制）"
    st="$(check_pgvector)"
    print_special_deps_item "PostgreSQL pgvector" "$st"
    if deploy_opt_kuaiai_vector_enabled; then
        case "$st" in ok|pending) ;; *) failed=1 ;; esac
    else
        printf '      %-22s %s\n' "选装开关" "未启用（不强制安装）"
    fi
    echo ""

    print_special_deps_group "敏感词（机上探测；OPT_SENSITIVE_LEXICON=1 时强制）"
    st="$(check_sensitive_lexicon)"
    print_special_deps_item "词库 lexicon.pack" "$st"
    if deploy_opt_sensitive_lexicon_enabled; then
        [ "$st" = "ok" ] || failed=1
    else
        printf '      %-22s %s\n' "选装开关" "未启用（不强制安装）"
    fi
    echo ""

    print_special_deps_group "Office 高级预览（机上有 soffice 即高级预览；OPT_LIBREOFFICE=1 时 install）"
    st="$(check_libreoffice)"
    print_special_deps_item "LibreOffice (soffice)" "$st"
    if deploy_opt_libreoffice_enabled; then
        [ "$st" = "ok" ] || failed=1
    else
        printf '      %-22s %s\n' "选装开关" "未启用（不强制安装）"
    fi
    echo ""

    print_special_deps_footnotes "$pw_st" "$cr_st"
    return $failed
}

# 仅安装 deploy.env 中已启用的选装依赖（当场补齐，不跑全库 migrate / 不启服务）
cmd_install_optional_deps() {
    load_deploy_env
    apply_cn_mirrors
    sync_deploy_optional_features_to_backend_env

    local any=0 failed=0 need_py=0 need_sudo=0 st

    deploy_opt_invoice_ocr_enabled && any=1
    deploy_opt_pdf_print_enabled && any=1
    deploy_opt_kuaiai_vector_enabled && any=1
    deploy_opt_sensitive_lexicon_enabled && any=1
    deploy_opt_libreoffice_enabled && any=1

    if [ "$any" -eq 0 ]; then
        log_warn "当前无已启用的选装项。请先用 1–5 或 A 启用后再安装。"
        return 1
    fi

    if deploy_opt_invoice_ocr_enabled || deploy_opt_pdf_print_enabled; then
        need_py=1
    fi

    echo "=== 安装已启用的选装依赖 ==="
    echo "  仅处理 OPT_*=1 的项；Python extras / 系统库 / Chromium / pgvector / 词库 / LibreOffice。"
    echo "  不执行全库 migrate / start；KU-AI vector 列仍需另行 migrate。"
    echo ""

    if [ "$(uname -s)" = "Linux" ] && [ "$(id -u)" -ne 0 ]; then
        if deploy_opt_invoice_ocr_enabled && [ "$(check_invoice_parse_runtime)" != "ok" ]; then
            need_sudo=1
        fi
        if deploy_opt_libreoffice_enabled && [ "$(check_libreoffice)" != "ok" ]; then
            need_sudo=1
        fi
        if deploy_opt_kuaiai_vector_enabled; then
            need_sudo=1
        fi
        if deploy_opt_pdf_print_enabled; then
            st="$(check_playwright_chromium)"
            case "$st" in deps-missing|missing|disabled-missing) need_sudo=1 ;; esac
        fi
        if [ "$need_sudo" -eq 1 ]; then
            ensure_sudo_ready || {
                log_error "无法获取 sudo，部分系统依赖无法安装"
                return 1
            }
        fi
    fi

    if [ "$need_py" -eq 1 ]; then
        log_info "同步 Python 依赖（按已启用 OPT 带入 uv --extra）..."
        # 允许刚打开 OPT 后强制再 sync（避免沿用「无 extra」的旧同步标记）
        _BACKEND_DEPS_SYNCED=0
        sync_backend_deps || failed=1
    fi

    if deploy_opt_invoice_ocr_enabled; then
        log_info "[发票 OCR] 系统库..."
        st="$(check_invoice_parse_runtime)"
        if [ "$st" = "ok" ]; then
            log_ok "发票解析系统库已就绪"
        else
            run_install_component invoice-runtime "$st" || failed=1
        fi
        if [ "$(check_ocr)" = "ok" ]; then
            log_ok "OCR Python 包已就绪"
        else
            log_warn "OCR Python 包未就绪（需 uv sync --extra ocr 成功）"
            failed=1
        fi
    fi

    if deploy_opt_pdf_print_enabled; then
        log_info "[PDF 打印] Playwright Chromium（后台补装，不阻塞面板）..."
        if [ "$(check_playwright)" = "missing" ]; then
            log_warn "Playwright Python 包未就绪"
            failed=1
        else
            # 与 start/deploy 一致：后台装浏览器。同步 install 会卡在下载数分钟，面板假死。
            ensure_playwright_chromium_postinstall || failed=1
        fi
    fi

    if deploy_opt_kuaiai_vector_enabled; then
        log_info "[KU-AI 向量] PostgreSQL pgvector..."
        ensure_postgresql_pgvector || failed=1
        ensure_vector_extension_created || failed=1
        log_info "知识库 vector 列/索引请随后执行 migrate"
    fi

    if deploy_opt_sensitive_lexicon_enabled; then
        log_info "[敏感词] lexicon.pack..."
        ensure_sensitive_lexicon_pack || failed=1
    fi

    if deploy_opt_libreoffice_enabled; then
        log_info "[LibreOffice] soffice..."
        if [ "$(check_libreoffice)" = "ok" ]; then
            log_ok "LibreOffice 已就绪"
        else
            install_libreoffice_runtime || failed=1
        fi
    fi

    echo ""
    cmd_check_special || true
    if [ "$failed" -eq 0 ]; then
        log_ok "已启用选装依赖安装完成"
        return 0
    fi
    log_warn "部分选装依赖未完全就绪，见上方详情"
    return 1
}

cmd_status() {
    load_deploy_env
    local server_ip web_url
    echo "=== RiverEdge ${DEPLOY_MODE} 状态 ==="
    echo "  版本渠道: $(deploy_channel_label)"
    echo "  低配模式: $(low_spec_mode_status_label)"
    for name in backend frontend worker scheduler caddy; do
        local pidf="$LOGS_DIR/${name}.pid"
        local unit=""
        if [ -f "$pidf" ] && kill -0 "$(cat "$pidf")" 2>/dev/null; then
            echo "  $name: 运行中 (PID $(cat "$pidf"))"
            continue
        fi
        if [ "$DEPLOY_MODE" = "prod" ] && systemd_managed_prod_stack; then
            case "$name" in
                backend) unit="$SYSTEMD_BACKEND_UNIT_NAME" ;;
                worker) unit="$SYSTEMD_TASKIQ_WORKER_UNIT_NAME" ;;
                scheduler) unit="$SYSTEMD_TASKIQ_SCHEDULER_UNIT_NAME" ;;
                caddy|frontend) unit="$SYSTEMD_CADDY_UNIT_NAME" ;;
            esac
            if [ -n "$unit" ] && systemctl is-active --quiet "$unit" 2>/dev/null; then
                if [ "$name" = "frontend" ]; then
                    echo "  frontend: 静态 dist（由 Caddy/systemd 提供）"
                else
                    echo "  $name: 运行中 (systemd ${unit})"
                fi
                continue
            fi
        fi
        if [ "$name" = "frontend" ] && [ "$DEPLOY_MODE" = "prod" ]; then
            if [ -f "$FRONTEND_DIR/dist/index.html" ]; then
                echo "  frontend: 静态 dist（由 Caddy 提供，无需独立进程）"
            else
                echo "  frontend: 缺少 dist/index.html"
            fi
        else
            echo "  $name: 未运行"
        fi
    done
    echo ""
    check_port "$BACKEND_PORT" && echo "  端口 ${BACKEND_PORT}: 监听中" || echo "  端口 ${BACKEND_PORT}: 空闲"
    if [ "$DEPLOY_MODE" = "dev" ]; then
        check_port "$FRONTEND_PORT" && echo "  端口 ${FRONTEND_PORT}: 监听中" || echo "  端口 ${FRONTEND_PORT}: 空闲"
    elif caddy_https_enabled; then
        check_port 443 && echo "  端口 443 (HTTPS): 监听中" || echo "  端口 443 (HTTPS): 空闲"
        check_port 80 && echo "  端口 80 (HTTP 跳转): 监听中" || echo "  端口 80 (HTTP 跳转): 空闲"
    else
        check_port "$PROXY_PORT" && echo "  端口 ${PROXY_PORT}: 监听中" || echo "  端口 ${PROXY_PORT}: 空闲"
    fi
    if [ "$DEPLOY_MODE" = "prod" ]; then
        server_ip="$(read_deploy_env_value SERVER_IP || detect_server_ip)"
        web_url="$(resolve_prod_web_url "$server_ip")"
        echo "  访问地址: ${web_url}"
        if ! caddy_https_enabled; then
            echo "  说明: 当前未启用域名 HTTPS；浏览器请用上述地址（勿用未配置的 https://域名）"
            echo "  若要用域名 HTTPS: 向导配置开启 CADDY_DOMAIN + Let's Encrypt，或宝塔 Nginx 反代到 :${PROXY_PORT}"
        fi
    fi
    echo "  蓝绿部署: $(blue_green_deploy_status_label)"
    if bg_enabled; then
        echo ""
        bg_print_status
    fi
}

pgdg_apt_base_url() {
    if [ "${USE_MIRROR}" = "1" ]; then
        echo "https://mirrors.aliyun.com/postgresql/repos/apt"
    else
        echo "https://apt.postgresql.org/pub/repos/apt"
    fi
}

pgdg_yum_base_url() {
    if [ "${USE_MIRROR}" = "1" ]; then
        echo "https://mirrors.aliyun.com/postgresql/repos/yum"
    else
        echo "https://download.postgresql.org/pub/repos/yum"
    fi
}

# 应用库是否本机（远程库无法在本机 apt/源码装扩展）
is_app_db_local_host() {
    local host
    host="$(read_env_value DB_HOST 2>/dev/null || echo localhost)"
    [ -z "$host" ] && host=localhost
    case "$host" in
        localhost|127.0.0.1|::1) return 0 ;;
        *) return 1 ;;
    esac
}

# 用 .env 中的应用库执行 SQL（stdout 为查询结果）
app_db_psql() {
    local psql_bin host port user pass dbname
    psql_bin="$(resolve_psql)"
    host="$(read_env_value DB_HOST 2>/dev/null || echo localhost)"
    port="$(read_env_value DB_PORT 2>/dev/null || echo "$(detect_postgres_port)")"
    user="$(read_env_value DB_USER 2>/dev/null || echo postgres)"
    pass="$(read_env_value DB_PASSWORD 2>/dev/null || true)"
    dbname="$(read_env_value DB_NAME 2>/dev/null || echo riveredge)"
    export PGPASSWORD="$pass"
    "$psql_bin" -h "$host" -p "$port" -U "$user" -d "$dbname" -v ON_ERROR_STOP=1 "$@"
    local rc=$?
    unset PGPASSWORD
    return $rc
}

# 应用库中 vector 扩展是否已对 CREATE EXTENSION 可用
pgvector_available_in_app_db() {
    local out
    out="$(app_db_psql -tAc "SELECT 1 FROM pg_available_extensions WHERE name = 'vector'" 2>/dev/null | tr -d '[:space:]')" || return 1
    [ "$out" = "1" ]
}

# 检测应用库 PostgreSQL 主版本（供匹配包 / 编译）
detect_postgresql_server_major() {
    local ver major d best=""
    ver="$(app_db_psql -tAc "SHOW server_version" 2>/dev/null | head -1 | tr -d '[:space:]')"
    if [[ "$ver" =~ ^([0-9]+) ]]; then
        echo "${BASH_REMATCH[1]}"
        return 0
    fi
    if command -v sudo >/dev/null 2>&1 && getent passwd postgres >/dev/null 2>&1; then
        ver="$(sudo -u postgres psql -tAc "SHOW server_version" 2>/dev/null | head -1 | tr -d '[:space:]')"
        if [[ "$ver" =~ ^([0-9]+) ]]; then
            echo "${BASH_REMATCH[1]}"
            return 0
        fi
    fi
    if [ -x /www/server/pgsql/bin/pg_config ]; then
        ver="$(/www/server/pgsql/bin/pg_config --version 2>/dev/null | sed -n 's/.* \([0-9][0-9]*\)\..*/\1/p')"
        [ -n "$ver" ] && echo "$ver" && return 0
    fi
    if command -v psql >/dev/null 2>&1; then
        ver="$(psql -V 2>/dev/null | sed -n 's/^psql (PostgreSQL) \([0-9][0-9]*\).*/\1/p')"
        [ -n "$ver" ] && echo "$ver" && return 0
    fi
    for d in /www/server/pgsql /usr/share/postgresql/[0-9]* /usr/pgsql-[0-9]*; do
        [ -d "$d" ] || continue
        if [ "$d" = "/www/server/pgsql" ]; then
            continue
        fi
        major="$(basename "$d" | grep -oE '[0-9]+$' || true)"
        [ -n "$major" ] || continue
        if [ -z "$best" ] || [ "$major" -gt "$best" ]; then
            best="$major"
        fi
    done
    [ -n "$best" ] && echo "$best"
}

# 解析与应用库实例匹配的 pg_config（按 data_directory，避免误装到旁路 PG）
resolve_pg_config() {
    local major=${1:-} candidate datadir
    datadir="$(app_db_psql -tAc "SHOW data_directory" 2>/dev/null | head -1 | tr -d '[:space:]')"
    if [[ "$datadir" == /www/server/pgsql* ]] && [ -x /www/server/pgsql/bin/pg_config ]; then
        echo /www/server/pgsql/bin/pg_config
        return 0
    fi
    if [ -n "$major" ]; then
        if is_windows_gitbash; then
            for candidate in \
                "/c/Program Files/PostgreSQL/${major}/bin/pg_config.exe" \
                "/c/Program Files/PostgreSQL/${major}/bin/pg_config"
            do
                if [ -f "$candidate" ]; then
                    echo "$candidate"
                    return 0
                fi
            done
        fi
        for candidate in \
            "/usr/lib/postgresql/${major}/bin/pg_config" \
            "/usr/pgsql-${major}/bin/pg_config"
        do
            if [ -x "$candidate" ]; then
                echo "$candidate"
                return 0
            fi
        done
    fi
    # 未连上库时的兜底：本机仅宝塔 PG
    if [ -x /www/server/pgsql/bin/pg_config ]; then
        echo /www/server/pgsql/bin/pg_config
        return 0
    fi
    if command -v pg_config >/dev/null 2>&1; then
        command -v pg_config
        return 0
    fi
    return 1
}

postgresql_pgvector_control_for_pg_config() {
    local pg_config=$1 sharedir
    sharedir="$("$pg_config" --sharedir 2>/dev/null)" || return 1
    [ -n "$sharedir" ] || return 1
    if [ -f "${sharedir}/extension/vector.control" ]; then
        echo "${sharedir}/extension/vector.control"
        return 0
    fi
    return 1
}

# 确保 PGDG APT 源可用（不安装服务端，仅供扩展包）
ensure_pgdg_apt_repo() {
    local pgdg_base codename key_path
    [ -f /etc/debian_version ] || return 1
    # shellcheck disable=SC1091
    . /etc/os-release
    codename="${VERSION_CODENAME:-}"
    [ -n "$codename" ] || return 1
    key_path="/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc"
    if [ -f /etc/apt/sources.list.d/pgdg.list ] && [ -f "$key_path" ]; then
        return 0
    fi
    pgdg_base="$(pgdg_apt_base_url)"
    log_info "配置 PGDG 源以安装 pgvector: ${pgdg_base} (${codename}-pgdg)"
    apt_noninteractive update || return 1
    apt_noninteractive install -y ca-certificates curl gnupg postgresql-common || return 1
    sudo install -d /usr/share/postgresql-common/pgdg
    curl_fsSL "${pgdg_base}/ACCC4CF8.asc" | sudo tee "$key_path" > /dev/null || return 1
    echo "deb [signed-by=${key_path}] ${pgdg_base} ${codename}-pgdg main" | sudo tee /etc/apt/sources.list.d/pgdg.list > /dev/null
    apt_noninteractive update || return 1
}

# 确保 PGDG yum/dnf 源可用（不安装服务端）
ensure_pgdg_yum_repo() {
    local pkg_mgr pgdg_base arch repo_rpm el_ver
    is_linux_rhel_family || is_linux_fedora || return 1
    pkg_mgr="$(linux_pkg_manager)"
    [ "$pkg_mgr" = "dnf" ] || [ "$pkg_mgr" = "yum" ] || return 1
    if [ -f /etc/yum.repos.d/pgdg-redhat-all.repo ] || [ -f /etc/yum.repos.d/pgdg-fedora-all.repo ] \
        || ls /etc/yum.repos.d/pgdg*.repo >/dev/null 2>&1; then
        return 0
    fi
    pgdg_base="$(pgdg_yum_base_url)"
    arch="$(linux_machine_arch)"
    if is_linux_fedora; then
        load_os_release
        repo_rpm="${pgdg_base}/reporpms/F-${VERSION_ID}-${arch}/pgdg-fedora-repo-latest.noarch.rpm"
    else
        el_ver="$(get_rhel_el_version)"
        repo_rpm="${pgdg_base}/reporpms/EL-${el_ver}-${arch}/pgdg-redhat-repo-latest.noarch.rpm"
    fi
    log_info "配置 PGDG 源以安装 pgvector: ${repo_rpm}"
    sudo "$pkg_mgr" install -y "$repo_rpm" || return 1
}

install_pgvector_deb_package() {
    local major=$1 pkg
    pkg="postgresql-${major}-pgvector"
    if ! apt-cache show "$pkg" >/dev/null 2>&1; then
        ensure_pgdg_apt_repo || return 1
    fi
    sudo apt-get install -y "$pkg"
}

install_pgvector_rpm_package() {
    local major=$1 pkg pkg_mgr
    pkg="pgvector_${major}"
    pkg_mgr="$(linux_pkg_manager)"
    ensure_pgdg_yum_repo || true
    sudo "$pkg_mgr" install -y "$pkg"
}

# 按目标 pg_config 源码编译安装（宝塔 /www/server/pgsql 等无系统包时）
install_pgvector_from_source() {
    local pg_config=$1
    local work src_dir url rc=1
    local -a urls=()
    [ -x "$pg_config" ] || {
        log_error "pg_config 不可用: ${pg_config}"
        return 1
    }

    if [ -f /etc/debian_version ] || is_linux_debian_family; then
        sudo apt-get install -y build-essential git ca-certificates || return 1
    elif is_linux_rhel_family || is_linux_fedora; then
        sudo "$(linux_pkg_manager)" install -y gcc make git ca-certificates || return 1
    else
        log_error "当前平台无法自动编译 pgvector，请安装 gcc/make/git 后重试"
        return 1
    fi

    urls=(
        "https://github.com/pgvector/pgvector.git"
        "https://ghproxy.net/https://github.com/pgvector/pgvector.git"
        "https://mirror.ghproxy.com/https://github.com/pgvector/pgvector.git"
    )
    if [ "${USE_MIRROR}" = "1" ]; then
        urls=(
            "https://ghproxy.net/https://github.com/pgvector/pgvector.git"
            "https://mirror.ghproxy.com/https://github.com/pgvector/pgvector.git"
            "https://github.com/pgvector/pgvector.git"
        )
    fi

    work="$(mktemp -d /tmp/pgvector-build.XXXXXX)" || return 1
    src_dir="${work}/pgvector"
    for url in "${urls[@]}"; do
        log_info "克隆 pgvector: ${url}"
        rm -rf "$src_dir"
        if git clone --depth 1 "$url" "$src_dir" >/dev/null 2>&1; then
            log_info "编译安装 pgvector（PG_CONFIG=${pg_config}）..."
            if (
                cd "$src_dir" || exit 1
                make clean >/dev/null 2>&1 || true
                make PG_CONFIG="$pg_config" && sudo make PG_CONFIG="$pg_config" install
            ); then
                rc=0
                break
            fi
            log_warn "pgvector 编译失败（${url}）"
        else
            log_warn "克隆失败: ${url}"
        fi
    done
    rm -rf "$work"
    return $rc
}

# 安装与应用库匹配的 pgvector（迁移 517 CREATE EXTENSION vector 前置条件）
# 以应用库 pg_available_extensions 为准；宝塔路径用源码安装，勿仅看 apt 包 control 文件。
ensure_postgresql_pgvector() {
    local major pg_config sharedir control host
    if is_windows_gitbash; then
        if pgvector_available_in_app_db; then
            log_special_ok "应用库已具备 pgvector（pg_available_extensions）"
            return 0
        fi
        host="$(read_env_value DB_HOST 2>/dev/null || echo localhost)"
        if ! is_app_db_local_host; then
            log_error "应用库 ${host} 为远程主机，无法在本机安装 pgvector"
            log_error "请在 PostgreSQL 所在机器安装 vector 扩展后重试迁移"
            return 1
        fi
        log_info "安装数据库向量扩展（pgvector）..."
        if ! powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$FAST_DEPLOY_DIR/windows/install-pgvector.ps1" -FastDeployDir "$FAST_DEPLOY_DIR" -UseMirror "${USE_MIRROR:-1}"; then
            log_error "Windows pgvector 安装失败（需管理员权限写入 PostgreSQL 目录）"
            return 1
        fi
        if pgvector_available_in_app_db; then
            log_special_ok "pgvector 已对应用库可用"
            return 0
        fi
        log_error "pgvector 安装后应用库仍无 vector（请重启 PostgreSQL 后重试 migrate）"
        return 1
    fi
    if [[ "$(uname -s)" == "Darwin" ]]; then
        log_special_warn "macOS 请自行安装 pgvector（如 brew install pgvector）后再迁移"
        return 0
    fi

    if pgvector_available_in_app_db; then
        log_special_ok "应用库已具备 pgvector（pg_available_extensions）"
        return 0
    fi

    host="$(read_env_value DB_HOST 2>/dev/null || echo localhost)"
    if ! is_app_db_local_host; then
        log_error "应用库 ${host} 为远程主机，无法在本机安装 pgvector"
        log_error "请在 PostgreSQL 所在机器安装 vector 扩展后重试迁移"
        return 1
    fi

    major="$(detect_postgresql_server_major || true)"
    if [ -z "$major" ]; then
        log_error "无法检测 PostgreSQL 主版本，无法安装 pgvector"
        return 1
    fi

    if ! pg_config="$(resolve_pg_config "$major")"; then
        log_error "未找到 pg_config（已查宝塔 /www/server/pgsql 与系统路径）"
        return 1
    fi
    sharedir="$("$pg_config" --sharedir 2>/dev/null || true)"
    log_info "安装数据库向量扩展（pgvector，PostgreSQL ${major}）..."
    log_special "pg_config=${pg_config}, sharedir=${sharedir:-?}"

    # 系统包路径的 PG：优先 apt/yum；宝塔或 sharedir 已是自定义前缀则走源码
    if [[ "$pg_config" == /www/server/pgsql/* ]] || [[ "${sharedir}" == /www/server/pgsql* ]]; then
        install_pgvector_from_source "$pg_config" || {
            log_error "宝塔 PostgreSQL 源码安装 pgvector 失败"
            return 1
        }
    elif [ -f /etc/debian_version ] || is_linux_debian_family; then
        if ! install_pgvector_deb_package "$major"; then
            log_warn "系统包 postgresql-${major}-pgvector 安装失败，改源码编译"
            install_pgvector_from_source "$pg_config" || {
                log_error "pgvector 安装失败（KU-AI 向量列迁移需要）"
                return 1
            }
        fi
    elif is_linux_rhel_family || is_linux_fedora; then
        if ! install_pgvector_rpm_package "$major"; then
            log_warn "系统包 pgvector_${major} 安装失败，改源码编译"
            install_pgvector_from_source "$pg_config" || {
                log_error "pgvector 安装失败（KU-AI 向量列迁移需要）"
                return 1
            }
        fi
    else
        install_pgvector_from_source "$pg_config" || {
            log_error "当前平台 pgvector 安装失败"
            return 1
        }
    fi

    if control="$(postgresql_pgvector_control_for_pg_config "$pg_config")"; then
        log_info "已写入 ${control}"
    else
        log_warn "未在 sharedir 找到 vector.control，仍将校验应用库"
    fi

    if pgvector_available_in_app_db; then
        log_ok "pgvector 已对应用库可用 (PostgreSQL ${major})"
        return 0
    fi
    log_error "pgvector 安装后应用库仍无 vector（pg_available_extensions 无条目）"
    log_error "请确认 DB_HOST/DB_PORT 指向本机刚安装扩展的实例，并重试迁移"
    return 1
}

# 应用库是否已 CREATE EXTENSION vector
vector_extension_installed_in_app_db() {
    local out
    out="$(app_db_psql -tAc "SELECT 1 FROM pg_extension WHERE extname = 'vector'" 2>/dev/null | tr -d '[:space:]')" || return 1
    [ "$out" = "1" ]
}

# 以超级用户在应用库执行 SQL（业务用户通常无 CREATE EXTENSION 权限）
postgres_superuser_sql_on_app_db() {
    local sql=$1
    local db_name db_port pass psql_bin
    db_name="$(read_env_value DB_NAME 2>/dev/null || echo riveredge)"
    db_port="$(read_env_value DB_PORT 2>/dev/null || echo "$(detect_postgres_port)")"
    pass="$(read_env_value DB_PASSWORD 2>/dev/null || true)"

    if is_windows_gitbash; then
        psql_bin="$(resolve_psql)"
        export PGPASSWORD="$pass"
        "$psql_bin" -h localhost -p "$db_port" -U postgres -d "$db_name" -v ON_ERROR_STOP=1 -c "$sql"
        local rc=$?
        unset PGPASSWORD
        return $rc
    fi

    if [ -x /www/server/pgsql/bin/psql ]; then
        if sudo -u postgres /www/server/pgsql/bin/psql -p "$db_port" -d "$db_name" -v ON_ERROR_STOP=1 -c "$sql" >/dev/null 2>&1; then
            return 0
        fi
        if sudo -u postgres /www/server/pgsql/bin/psql -d "$db_name" -v ON_ERROR_STOP=1 -c "$sql" >/dev/null 2>&1; then
            return 0
        fi
    fi

    if sudo -u postgres psql -p "$db_port" -d "$db_name" -v ON_ERROR_STOP=1 -c "$sql" >/dev/null 2>&1; then
        return 0
    fi
    if sudo -u postgres psql -d "$db_name" -v ON_ERROR_STOP=1 -c "$sql" >/dev/null 2>&1; then
        return 0
    fi

    # 宝塔等环境 peer 失败时，用本机 TCP + postgres 口令（与 bootstrap 常为同一 DB_PASSWORD）
    psql_bin="$(resolve_psql)"
    if [ -x /www/server/pgsql/bin/psql ]; then
        psql_bin=/www/server/pgsql/bin/psql
    fi
    export PGPASSWORD="$pass"
    if "$psql_bin" -h 127.0.0.1 -p "$db_port" -U postgres -d "$db_name" -v ON_ERROR_STOP=1 -c "$sql" >/dev/null 2>&1; then
        unset PGPASSWORD
        return 0
    fi
    unset PGPASSWORD
    return 1
}

# 迁移前由超级用户创建 vector，避免业务账号 permission denied to create extension
ensure_vector_extension_created() {
    if is_windows_gitbash || [[ "$(uname -s)" == "Darwin" ]]; then
        if vector_extension_installed_in_app_db; then
            log_special_ok "应用库已启用 vector 扩展"
            return 0
        fi
        if ! pgvector_available_in_app_db; then
            log_error "应用库尚无 pgvector 系统扩展，无法 CREATE EXTENSION"
            return 1
        fi
        if ! is_app_db_local_host; then
            log_error "远程库需超级用户执行: CREATE EXTENSION IF NOT EXISTS vector;"
            return 1
        fi
        log_info "启用数据库向量扩展..."
        if ! postgres_superuser_sql_on_app_db "CREATE EXTENSION IF NOT EXISTS vector;"; then
            log_error "超级用户 CREATE EXTENSION vector 失败"
            log_error "请手动以 postgres 连接应用库执行: CREATE EXTENSION IF NOT EXISTS vector;"
            return 1
        fi
        if vector_extension_installed_in_app_db; then
            log_special_ok "已在应用库创建 vector 扩展"
            return 0
        fi
        log_error "CREATE EXTENSION 后应用库仍无 vector"
        return 1
    fi

    if vector_extension_installed_in_app_db; then
        log_special_ok "应用库已启用 vector 扩展"
        return 0
    fi

    if ! pgvector_available_in_app_db; then
        log_error "应用库尚无 pgvector 系统扩展，无法 CREATE EXTENSION"
        return 1
    fi

    if ! is_app_db_local_host; then
        log_error "远程库需超级用户执行: CREATE EXTENSION IF NOT EXISTS vector;"
        return 1
    fi

    log_info "启用数据库向量扩展..."
    if ! postgres_superuser_sql_on_app_db "CREATE EXTENSION IF NOT EXISTS vector;"; then
        log_error "超级用户 CREATE EXTENSION vector 失败"
        log_error "请手动以 postgres 连接应用库执行: CREATE EXTENSION IF NOT EXISTS vector;"
        return 1
    fi

    if vector_extension_installed_in_app_db; then
        log_special_ok "已在应用库创建 vector 扩展"
        return 0
    fi
    log_error "CREATE EXTENSION 后应用库仍无 vector"
    return 1
}

# OPT_KUAI_VECTOR=1 时补建迁移 517 的 vector 列（迁移在无 pgvector 时会跳过 DDL）
ensure_kuaiai_vector_schema() {
    local sql out
    if ! pgvector_available_in_app_db; then
        log_error "应用库尚无 pgvector，无法创建 KU-AI vector 列"
        return 1
    fi
    if ! vector_extension_installed_in_app_db; then
        ensure_vector_extension_created || return 1
    fi
    out="$(app_db_psql -tAc "SELECT 1 FROM information_schema.columns
        WHERE table_schema='public' AND table_name='apps_kuaiai_knowledge_chunks'
          AND column_name='embedding_vector'" 2>/dev/null | tr -d '[:space:]')" || true
    if [ "$out" = "1" ]; then
        log_special_ok "KU-AI embedding_vector 列已存在"
        return 0
    fi
    log_info "创建 KU-AI 知识库 pgvector 列与索引..."
    sql='DO $m$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = ''vector'') THEN
    CREATE EXTENSION IF NOT EXISTS vector;
    ALTER TABLE "apps_kuaiai_knowledge_chunks"
        ADD COLUMN IF NOT EXISTS "embedding_vector" vector(768);
    CREATE INDEX IF NOT EXISTS "idx_kuaiai_kchunk_tenant_hnsw"
        ON "apps_kuaiai_knowledge_chunks"
        USING hnsw ("embedding_vector" vector_cosine_ops)
        WHERE "deleted_at" IS NULL AND "embedding_vector" IS NOT NULL;
  END IF;
END $m$;'
    if ! postgres_superuser_sql_on_app_db "$sql"; then
        log_error "KU-AI vector 列创建失败"
        return 1
    fi
    log_special_ok "KU-AI pgvector 列已就绪"
    return 0
}

curl_pipe_bash_fallback() {
    local url
    for url in "$@"; do
        log_info "run setup script: $url"
        if curl -fsSL "$url" | sudo bash -; then
            return 0
        fi
        log_warn "setup script failed: $url"
    done
    return 1
}

curl_download_fallback() {
    local dest=$1
    shift
    local url
    for url in "$@"; do
        log_info "download: $url"
        if curl -fsSL "$url" -o "$dest"; then
            return 0
        fi
        log_warn "download failed: $url"
    done
    return 1
}

nodesource_setup_urls() {
    local kind=$1
    if [ "$kind" = "rpm" ]; then
        if [ "${USE_MIRROR}" = "1" ]; then
            # 国内优先，官方兜底
            printf '%s\n' \
                "https://mirrors.tuna.tsinghua.edu.cn/nodesource/rpm/setup_22.x" \
                "https://mirrors.huaweicloud.com/nodesource/setup_22.x" \
                "https://rpm.nodesource.com/setup_22.x"
        else
            echo "https://rpm.nodesource.com/setup_22.x"
        fi
        return
    fi
    if [ "${USE_MIRROR}" = "1" ]; then
        printf '%s\n' \
            "https://mirrors.tuna.tsinghua.edu.cn/nodesource/deb/setup_22.x" \
            "https://mirrors.huaweicloud.com/nodesource/setup_22.x" \
            "https://deb.nodesource.com/setup_22.x"
    else
        echo "https://deb.nodesource.com/setup_22.x"
    fi
}

install_node_nodesource_rpm() {
    local pkg_mgr urls node_major
    pkg_mgr="$(linux_pkg_manager)"
    [ "$pkg_mgr" = "dnf" ] || [ "$pkg_mgr" = "yum" ] || { log_error "未找到 dnf/yum"; return 1; }

    # CTyunOS / openEuler：NodeSource setup 常不识别发行版，优先系统源（需 Node ≥22）
    if is_linux_openeuler_family; then
        log_info "检测到 $(linux_platform_label)，优先尝试系统源安装 Node.js..."
        if sudo "$pkg_mgr" install -y nodejs npm 2>/dev/null || sudo "$pkg_mgr" install -y nodejs; then
            node_major="$(node -v 2>/dev/null | sed 's/^v//' | cut -d. -f1 || true)"
            if [ -n "$node_major" ] && [ "$node_major" -ge 22 ] 2>/dev/null; then
                log_ok "Node.js 已通过系统源安装: $(node -v 2>/dev/null || true)"
                return 0
            fi
            log_warn "系统源 Node.js 版本不足 ($(node -v 2>/dev/null || echo unknown)，需要 ≥22)，改用 NodeSource..."
        fi
    fi

    mapfile -t urls < <(nodesource_setup_urls rpm)
    curl_pipe_bash_fallback "${urls[@]}" || return 1
    sudo "$pkg_mgr" install -y nodejs || return 1
    log_ok "Node.js 已通过 NodeSource (dnf/yum) 安装"
}

install_node_nodesource_deb() {
    local urls
    mapfile -t urls < <(nodesource_setup_urls deb)
    curl_pipe_bash_fallback "${urls[@]}" || return 1
    apt_noninteractive update || return 1
    apt_noninteractive install -y nodejs || return 1
    log_ok "Node.js 已通过 NodeSource (apt) 安装"
}

install_python_rhel() {
    local pkg_mgr pip_urls tmp
    pkg_mgr="$(linux_pkg_manager)"
    [ "$pkg_mgr" = "dnf" ] || [ "$pkg_mgr" = "yum" ] || { log_error "未找到 dnf/yum"; return 1; }

    if is_linux_rhel_family; then
        local el_ver="${1:-$(get_rhel_el_version)}"
        if [ "$el_ver" -le 8 ] 2>/dev/null; then
            sudo "$pkg_mgr" config-manager --set-enabled powertools 2>/dev/null || \
                sudo "$pkg_mgr" config-manager --set-enabled crb 2>/dev/null || \
                sudo "$pkg_mgr" config-manager --set-enabled PowerTools 2>/dev/null || true
        fi
        # openEuler / CTyunOS：尽量打开 everything / EPOL（若存在）以便拿到 python3.12
        if is_linux_openeuler_family; then
            sudo "$pkg_mgr" config-manager --set-enabled everything 2>/dev/null || true
            sudo "$pkg_mgr" config-manager --set-enabled EPOL 2>/dev/null || \
                sudo "$pkg_mgr" config-manager --set-enabled epol 2>/dev/null || true
        fi
    fi

    sudo "$pkg_mgr" install -y python3.12 python3.12-devel 2>/dev/null || \
        sudo "$pkg_mgr" install -y python3.12 || {
        log_error "无法安装 python3.12，请确认系统为 EL 9+ / Fedora 38+ / CTyunOS V4·openEuler 22+ 或已启用 CRB/PowerTools/EPOL"
        return 1
    }

    if ! python3.12 -m pip --version >/dev/null 2>&1; then
        if [ "${USE_MIRROR}" = "1" ]; then
            pip_urls=(
                "https://npmmirror.com/mirrors/pypi/get-pip.py"
                "https://bootstrap.pypa.io/get-pip.py"
            )
        else
            pip_urls=(
                "https://bootstrap.pypa.io/get-pip.py"
                "https://npmmirror.com/mirrors/pypi/get-pip.py"
            )
        fi
        tmp="$(mktemp)"
        if curl_download_fallback "$tmp" "${pip_urls[@]}"; then
            python3.12 "$tmp"
        fi
        rm -f "$tmp"
    fi
    log_ok "Python 3.12 已通过 dnf/yum 安装"
}

install_uv_shell() {
    # 优先国内 PyPI（不依赖 GitHub）；再官方 install.sh；最后 GitHub 加速拉脚本
    local py=""
    if command -v python3 >/dev/null 2>&1; then
        py="python3"
    elif command -v python >/dev/null 2>&1; then
        py="python"
    fi
    if [ -n "$py" ]; then
        local idx
        for idx in \
            "https://mirrors.aliyun.com/pypi/simple/" \
            "https://pypi.tuna.tsinghua.edu.cn/simple/"; do
            log_info "pip install uv: $idx"
            if "$py" -m pip install --user uv -i "$idx" 2>/dev/null; then
                ensure_uv_path
                if [ "$(check_uv)" = "ok" ]; then
                    log_ok "uv 已安装: $(resolve_uv)"
                    return 0
                fi
            fi
        done
    fi
    local urls
    if [ "${USE_MIRROR}" = "1" ]; then
        urls=(
            "https://astral.sh/uv/install.sh"
            "https://gh-proxy.com/https://raw.githubusercontent.com/astral-sh/uv/main/scripts/install.sh"
            "https://gh.llkk.cc/https://raw.githubusercontent.com/astral-sh/uv/main/scripts/install.sh"
            "https://ghproxy.net/https://raw.githubusercontent.com/astral-sh/uv/main/scripts/install.sh"
        )
    else
        urls=(
            "https://astral.sh/uv/install.sh"
            "https://gh-proxy.com/https://raw.githubusercontent.com/astral-sh/uv/main/scripts/install.sh"
            "https://ghproxy.net/https://raw.githubusercontent.com/astral-sh/uv/main/scripts/install.sh"
        )
    fi
    local url
    for url in "${urls[@]}"; do
        log_info "install uv: $url"
        if curl_fsSL "$url" | sh; then
            ensure_uv_path
            if [ "$(check_uv)" = "ok" ]; then
                log_ok "uv 已安装: $(resolve_uv)"
                return 0
            fi
            log_warn "uv 脚本执行后未检测到 uv"
        else
            log_warn "uv 安装脚本失败: $url"
        fi
    done
    return 1
}

# 启动本机 PostgreSQL（带超时，避免 systemctl/pg_ctlcluster 永久卡住）
ensure_local_postgresql_running() {
    local ver name unit
    [ "$(uname -s)" = "Linux" ] || return 0
    if command -v pg_lsclusters >/dev/null 2>&1 && command -v pg_ctlcluster >/dev/null 2>&1; then
        while read -r ver name; do
            [ -n "$ver" ] || continue
            log_info "启动 PostgreSQL 集群 ${ver}/${name}..."
            if command -v timeout >/dev/null 2>&1; then
                timeout 60 sudo pg_ctlcluster "$ver" "$name" start >/dev/null 2>&1 || true
            else
                sudo pg_ctlcluster "$ver" "$name" start >/dev/null 2>&1 || true
            fi
        done < <(pg_lsclusters -h 2>/dev/null | awk '$1+0>=15 {print $1, $2}')
    fi
    for unit in postgresql postgresql@15-main postgresql@16-main postgresql-15 postgresql-16; do
        if systemctl cat "${unit}.service" >/dev/null 2>&1; then
            if command -v timeout >/dev/null 2>&1; then
                timeout 60 sudo systemctl start "$unit" >/dev/null 2>&1 || true
            else
                sudo systemctl start "$unit" >/dev/null 2>&1 || true
            fi
        fi
    done
}

# Debian/Ubuntu：已安装的 postgresql-15+ 服务端包名
debian_postgresql_server_pkg_installed() {
    local pkg
    for pkg in postgresql-16 postgresql-17 postgresql-15 postgresql-18; do
        if dpkg -s "$pkg" >/dev/null 2>&1; then
            echo "$pkg"
            return 0
        fi
    done
    return 1
}

# 系统源 postgresql 元包候选主版本（如 16）；无候选则失败
debian_postgresql_apt_candidate_major() {
    local ver
    ver="$(apt-cache policy postgresql 2>/dev/null | awk '/Candidate:/ {print $2; exit}')"
    [ -n "$ver" ] && [ "$ver" != "(none)" ] || return 1
    echo "$ver" | sed -n 's/^\([0-9][0-9]*\).*/\1/p'
}

# 若本机已有可用 PostgreSQL 15+：启动服务并确认，避免重复 apt / 假死
postgresql_reuse_if_ready() {
    if [ "$(check_postgres)" = "ok" ]; then
        ensure_local_postgresql_running
        if [ "$(check_postgres)" = "ok" ]; then
            log_ok "PostgreSQL 已就绪，跳过安装"
            return 0
        fi
    fi
    if [ -f /etc/debian_version ]; then
        local pkg
        if pkg="$(debian_postgresql_server_pkg_installed)"; then
            log_info "检测到已安装 ${pkg}，正在启动服务..."
            ensure_local_postgresql_running
            if [ "$(check_postgres)" = "ok" ]; then
                log_ok "PostgreSQL 已就绪（使用已安装的 ${pkg}）"
                return 0
            fi
            log_warn "已安装 ${pkg} 但客户端检测未通过，将继续安装/修复"
        fi
    fi
    if is_linux_rhel_family || is_linux_fedora; then
        if [ -x /usr/pgsql-15/bin/psql ] || [ -x /usr/pgsql-16/bin/psql ]; then
            log_info "检测到 PGDG PostgreSQL 二进制，正在启动服务..."
            ensure_local_postgresql_running
            if [ "$(check_postgres)" = "ok" ]; then
                log_ok "PostgreSQL 已就绪，跳过安装"
                return 0
            fi
        fi
    fi
    return 1
}

# CTyunOS / openEuler 等：优先系统源 PostgreSQL（≥15），避免硬依赖 PGDG 对发行版白名单
install_postgresql_system_rhel() {
    local pkg_mgr major
    pkg_mgr="$(linux_pkg_manager)"
    [ "$pkg_mgr" = "dnf" ] || [ "$pkg_mgr" = "yum" ] || return 1

    log_info "尝试系统源安装 PostgreSQL（postgresql-server / postgresql15-server）..."
    if ! sudo "$pkg_mgr" install -y postgresql15-server postgresql15-contrib 2>/dev/null \
        && ! sudo "$pkg_mgr" install -y postgresql-server postgresql-contrib; then
        return 1
    fi

    if [ -x /usr/pgsql-15/bin/postgresql-15-setup ]; then
        if [ ! -f /var/lib/pgsql/15/data/PG_VERSION ]; then
            sudo /usr/pgsql-15/bin/postgresql-15-setup initdb || return 1
        fi
        sudo systemctl enable postgresql-15 2>/dev/null || true
        if command -v timeout >/dev/null 2>&1; then
            timeout 90 sudo systemctl start postgresql-15 || true
        else
            sudo systemctl start postgresql-15 || true
        fi
    else
        if command -v postgresql-setup >/dev/null 2>&1; then
            sudo postgresql-setup --initdb 2>/dev/null \
                || sudo postgresql-setup initdb 2>/dev/null || true
        fi
        sudo systemctl enable postgresql 2>/dev/null || true
        if command -v timeout >/dev/null 2>&1; then
            timeout 90 sudo systemctl start postgresql || true
        else
            sudo systemctl start postgresql || true
        fi
    fi

    ensure_local_postgresql_running
    if [ "$(check_postgres)" != "ok" ]; then
        return 1
    fi
    major="$(detect_postgresql_server_major || true)"
    if [ -z "$major" ] || ! [ "$major" -ge 15 ] 2>/dev/null; then
        log_warn "系统源 PostgreSQL 主版本不足（${major:-未知}，需要 ≥15）"
        return 1
    fi
    # pgvector 尽力；migrate 阶段 ensure_postgresql_pgvector 再处理
    sudo "$pkg_mgr" install -y "pgvector_${major}" 2>/dev/null \
        || sudo "$pkg_mgr" install -y pgvector 2>/dev/null || true
    log_ok "PostgreSQL ${major} 已通过系统源安装"
    return 0
}

install_postgresql_pgdg_rhel() {
    local pkg_mgr pgdg_base arch repo_rpm el_ver
    is_linux_rhel_family || is_linux_fedora || {
        log_error "PostgreSQL PGDG (dnf/yum) 安装仅支持 RHEL/CentOS/Rocky/Alma/Fedora/CTyunOS/openEuler"
        return 1
    }
    if postgresql_reuse_if_ready; then
        return 0
    fi
    pkg_mgr="$(linux_pkg_manager)"
    [ "$pkg_mgr" = "dnf" ] || [ "$pkg_mgr" = "yum" ] || { log_error "未找到 dnf/yum"; return 1; }

    if is_linux_openeuler_family; then
        log_info "检测到 $(linux_platform_label)，优先系统源 PostgreSQL..."
        if install_postgresql_system_rhel; then
            return 0
        fi
        log_info "系统源不可用或不满足 PG≥15，改用 PGDG（EL$(get_rhel_el_version) 兼容映射）..."
    fi

    pgdg_base="$(pgdg_yum_base_url)"
    arch="$(linux_machine_arch)"

    if is_linux_fedora; then
        load_os_release
        repo_rpm="${pgdg_base}/reporpms/F-${VERSION_ID}-${arch}/pgdg-fedora-repo-latest.noarch.rpm"
    else
        el_ver="$(get_rhel_el_version)"
        repo_rpm="${pgdg_base}/reporpms/EL-${el_ver}-${arch}/pgdg-redhat-repo-latest.noarch.rpm"
    fi

    log_info "配置 PGDG 源 (dnf/yum): ${repo_rpm}"
    sudo "$pkg_mgr" install -y "$repo_rpm" || return 1
    if [ "$pkg_mgr" = "dnf" ]; then
        sudo dnf -qy module disable postgresql 2>/dev/null || true
    fi
    sudo "$pkg_mgr" install -y postgresql15-server postgresql15-contrib pgvector_15 || return 1

    if [ ! -f /var/lib/pgsql/15/data/PG_VERSION ]; then
        sudo /usr/pgsql-15/bin/postgresql-15-setup initdb || return 1
    fi
    sudo systemctl enable postgresql-15 || true
    if command -v timeout >/dev/null 2>&1; then
        timeout 90 sudo systemctl start postgresql-15 || return 1
    else
        sudo systemctl start postgresql-15 || return 1
    fi
    ensure_local_postgresql_running
    if [ "$(check_postgres)" != "ok" ]; then
        log_error "PostgreSQL 15 安装后检测仍未通过"
        return 1
    fi
    log_ok "PostgreSQL 15 已安装 (/usr/pgsql-15/bin，含 pgvector)"
}

caddy_rpm_repo_urls() {
    local distro=$1 codename=$2
    if [ "${USE_MIRROR}" = "1" ]; then
        printf '%s\n' \
            "https://mirrors.china.12306.work/repository/caddy/stable/config.rpm.txt?distro=${distro}&codename=${codename}" \
            "https://dl.cloudsmith.io/public/caddy/stable/config.rpm.txt?distro=${distro}&codename=${codename}"
    else
        echo "https://dl.cloudsmith.io/public/caddy/stable/config.rpm.txt?distro=${distro}&codename=${codename}"
    fi
}

# 默认跟高校镜像常见最新版；可用 CADDY_BINARY_VERSION 覆盖
caddy_binary_version() {
    echo "${CADDY_BINARY_VERSION:-2.11.7}"
}

caddy_linux_goarch() {
    case "$(linux_machine_arch)" in
        x86_64) echo amd64 ;;
        aarch64) echo arm64 ;;
        *) uname -m ;;
    esac
}

# GitHub Release 反代（与 windows/install-component.ps1 Get-GhProxyUrls 对齐；新增源须 HEAD 核实）
github_release_download_urls() {
    local url=$1
    if [ "${USE_MIRROR}" = "1" ]; then
        printf '%s\n' \
            "https://ghproxy.net/${url}" \
            "https://gh-proxy.com/${url}" \
            "https://gh.llkk.cc/${url}" \
            "https://ghfast.top/${url}" \
            "https://hub.gitmirror.com/${url}" \
            "$url"
    else
        printf '%s\n' \
            "$url" \
            "https://ghproxy.net/${url}" \
            "https://gh-proxy.com/${url}" \
            "https://gh.llkk.cc/${url}" \
            "https://ghfast.top/${url}"
    fi
}

caddy_binary_tarball_urls() {
    local ver goarch asset url
    ver="$(caddy_binary_version)"
    goarch="$(caddy_linux_goarch)"
    asset="caddy_${ver}_linux_${goarch}.tar.gz"
    url="https://github.com/caddyserver/caddy/releases/download/v${ver}/${asset}"
    github_release_download_urls "$url"
}

# Release 静态包下载：短连接超时，避免慢镜像挂死；单源最长 5 分钟
curl_download_release_fallback() {
    local dest=$1
    shift
    local url
    for url in "$@"; do
        log_info "download: $url"
        rm -f "$dest"
        if curl -fsSL --connect-timeout 15 --max-time 300 -A "riveredge-fast-deploy" -o "$dest" "$url" \
            && [ -s "$dest" ]; then
            return 0
        fi
        log_warn "download failed: $url"
        rm -f "$dest"
    done
    return 1
}

_disable_broken_caddy_rpm_repo() {
    local repo=/etc/yum.repos.d/caddy-stable.repo
    [ -f "$repo" ] || return 0
    if sudo mv "$repo" "${repo}.disabled" 2>/dev/null; then
        log_info "已禁用无效的 caddy-stable.repo（本发行版 Cloudsmith 无可用 caddy 包）"
        return 0
    fi
    sudo sed -i 's/^enabled=.*/enabled=0/' "$repo" 2>/dev/null || true
}

# 官方静态二进制：Cloudsmith EL rpm / COPR 在 CTyunOS·openEuler 上常「有源无包」
install_caddy_binary() {
    local ver goarch work tar_path dest bundled
    local -a urls=()
    if [ "$(check_caddy)" = "ok" ]; then
        stop_system_caddy || return 1
        log_ok "Caddy 已就绪，跳过安装"
        return 0
    fi
    ver="$(caddy_binary_version)"
    goarch="$(caddy_linux_goarch)"
    case "$goarch" in
        amd64|arm64) ;;
        *)
            log_error "当前架构 $(uname -m) 无预置 Caddy 静态包，请手动安装后重试"
            return 1
            ;;
    esac

    work="$(mktemp -d /tmp/caddy-install.XXXXXX)" || return 1
    tar_path="${work}/caddy.tar.gz"
    mapfile -t urls < <(caddy_binary_tarball_urls)
    if [ "${USE_MIRROR}" = "1" ]; then
        log_info "下载 Caddy 静态包 v${ver} (linux_${goarch})，优先国内镜像..."
    else
        log_info "下载 Caddy 官方静态包 v${ver} (linux_${goarch})..."
    fi
    if ! curl_download_release_fallback "$tar_path" "${urls[@]}"; then
        rm -rf "$work"
        log_error "下载 Caddy 失败，可手动: https://github.com/caddyserver/caddy/releases/tag/v${ver}"
        log_error "或设 USE_MIRROR=1 重试国内源；亦可 CADDY_BINARY_VERSION=版本号"
        return 1
    fi
    if ! tar -xzf "$tar_path" -C "$work"; then
        rm -rf "$work"
        log_error "解压 Caddy 失败"
        return 1
    fi
    if [ ! -f "${work}/caddy" ]; then
        rm -rf "$work"
        log_error "压缩包内未找到 caddy 可执行文件"
        return 1
    fi
    chmod +x "${work}/caddy"

    bundled="$FAST_DEPLOY_DIR/.tools/caddy"
    mkdir -p "$bundled"
    cp -f "${work}/caddy" "${bundled}/caddy"
    chmod +x "${bundled}/caddy"

    dest="/usr/local/bin/caddy"
    if [ "$(id -u)" -eq 0 ]; then
        install -m 755 "${work}/caddy" "$dest" || true
    elif command -v sudo >/dev/null 2>&1; then
        sudo install -m 755 "${work}/caddy" "$dest" 2>/dev/null \
            || log_warn "无法写入 ${dest}，将使用 ${bundled}/caddy"
    else
        log_warn "无 sudo，Caddy 仅安装到 ${bundled}/caddy"
    fi
    rm -rf "$work"

    _disable_broken_caddy_rpm_repo
    stop_system_caddy || return 1
    if [ "$(check_caddy)" = "ok" ]; then
        log_ok "Caddy 已通过官方静态包安装: $(resolve_caddy) (v${ver})"
        return 0
    fi
    log_error "Caddy 静态包安装后仍检测失败"
    return 1
}

install_caddy_dnf() {
    local pkg_mgr distro codename repo_urls url gpg_url keyring=/etc/pki/rpm-gpg/RPM-GPG-KEY-caddy
    is_linux_rhel_family || is_linux_fedora || {
        log_error "Caddy dnf/yum 安装仅支持 RHEL/CentOS/Rocky/Alma/Fedora/CTyunOS/openEuler"
        return 1
    }
    if [ "$(check_caddy)" = "ok" ]; then
        stop_system_caddy || return 1
        log_ok "Caddy 已就绪，跳过安装"
        return 0
    fi
    pkg_mgr="$(linux_pkg_manager)"
    [ "$pkg_mgr" = "dnf" ] || [ "$pkg_mgr" = "yum" ] || { log_error "未找到 dnf/yum"; return 1; }

    # 优先系统/EPEL 源，避免 Cloudsmith 拉取卡住
    log_info "优先尝试系统源安装 Caddy（dnf/yum install caddy）..."
    if sudo "$pkg_mgr" install -y caddy; then
        stop_system_caddy || return 1
        if command -v caddy >/dev/null 2>&1; then
            log_ok "Caddy 已通过系统源安装: $(command -v caddy)"
            return 0
        fi
    fi

    # CTyunOS / openEuler：Cloudsmith EL 源常「makecache 成功但 No match: caddy」
    if is_linux_openeuler_family; then
        log_info "系统源无 caddy；$(linux_platform_label) 改用官方静态包（跳过 Cloudsmith EL rpm）..."
        _disable_broken_caddy_rpm_repo
        install_caddy_binary || return 1
        return 0
    fi

    log_info "系统源无可用 caddy，改用官方 rpm 源..."

    if is_linux_fedora; then
        load_os_release
        distro=fedora
        codename="${VERSION_ID:-}"
    else
        distro=el
        codename="$(get_rhel_el_version)"
    fi
    [ -n "$codename" ] || { log_error "无法检测发行版版本号"; return 1; }

    mapfile -t repo_urls < <(caddy_rpm_repo_urls "$distro" "$codename")
    gpg_url="$(caddy_gpg_url)"
    sudo "$pkg_mgr" install -y "dnf-command(config-manager)" curl ca-certificates 2>/dev/null || \
        sudo "$pkg_mgr" install -y curl ca-certificates || return 1

    local configured=0
    for url in "${repo_urls[@]}"; do
        log_info "配置 Caddy dnf/yum 源: $url"
        if curl_fsSL "$url" | sudo tee /etc/yum.repos.d/caddy-stable.repo >/dev/null; then
            configured=1
            break
        fi
        log_warn "Caddy 源配置失败: $url"
    done
    if [ "$configured" -eq 0 ]; then
        log_info "尝试手动写入 Caddy 源 (备用)"
        local base
        if [ "${USE_MIRROR}" = "1" ]; then
            base="https://mirrors.china.12306.work/repository/caddy/stable/rpm/${distro}/${codename}/\$basearch"
        else
            base="https://dl.cloudsmith.io/public/caddy/stable/rpm/${distro}/${codename}/\$basearch"
        fi
        sudo tee /etc/yum.repos.d/caddy-stable.repo >/dev/null <<EOF
[caddy-stable]
name=Caddy Stable
baseurl=${base}
gpgcheck=1
gpgkey=${gpg_url}
enabled=1
EOF
    fi

    curl_fsSL "$gpg_url" | sudo tee "$keyring" >/dev/null || true
    sudo "$pkg_mgr" makecache -y 2>/dev/null || sudo "$pkg_mgr" makecache || true
    if sudo "$pkg_mgr" install -y caddy; then
        stop_system_caddy || return 1
        command -v caddy >/dev/null 2>&1 || { log_error "dnf/yum 安装后未找到 caddy"; return 1; }
        log_ok "Caddy 已通过 dnf/yum 安装: $(command -v caddy)"
        return 0
    fi

    log_warn "dnf/yum 安装 caddy 失败（No match 等），改用官方静态包..."
    _disable_broken_caddy_rpm_repo
    install_caddy_binary || return 1
}

install_postgresql_pgdg() {
    local pgdg_base codename key_path major
    if [ ! -f /etc/debian_version ]; then
        log_error "PostgreSQL PGDG 安装仅支持 Debian/Ubuntu"
        return 1
    fi
    if postgresql_reuse_if_ready; then
        return 0
    fi

    # Ubuntu 24.04+ / Debian 新版：系统源 postgresql 已是 15+，无需拉 PGDG（易卡）
    major="$(debian_postgresql_apt_candidate_major || true)"
    if [ -n "$major" ] && [ "$major" -ge 15 ] 2>/dev/null; then
        log_info "系统源 PostgreSQL 候选主版本 ${major}，直接 apt 安装（跳过 PGDG）..."
        apt_noninteractive update || return 1
        apt_noninteractive install -y postgresql postgresql-contrib || return 1
        # pgvector 尽力安装，失败不阻断（migrate 时 ensure_postgresql_pgvector 再处理）
        apt_noninteractive install -y "postgresql-${major}-pgvector" 2>/dev/null || true
        ensure_local_postgresql_running
        if [ "$(check_postgres)" = "ok" ]; then
            log_ok "PostgreSQL ${major} 已通过系统源安装"
            return 0
        fi
        log_warn "系统源安装后检测未通过，改尝试 PGDG 安装 PostgreSQL 15"
    fi

    # shellcheck disable=SC1091
    . /etc/os-release
    codename="${VERSION_CODENAME:-}"
    [ -n "$codename" ] || { log_error "无法检测 VERSION_CODENAME"; return 1; }

    pgdg_base="$(pgdg_apt_base_url)"
    key_path="/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc"
    log_info "配置 PGDG 源: ${pgdg_base} (${codename}-pgdg)"
    apt_noninteractive update || return 1
    apt_noninteractive install -y ca-certificates curl gnupg postgresql-common || return 1
    sudo install -d /usr/share/postgresql-common/pgdg
    if ! curl_fsSL "${pgdg_base}/ACCC4CF8.asc" | sudo tee "$key_path" > /dev/null; then
        log_error "下载 PGDG GPG 密钥失败（网络超时或镜像不可达）: ${pgdg_base}/ACCC4CF8.asc"
        return 1
    fi
    echo "deb [signed-by=${key_path}] ${pgdg_base} ${codename}-pgdg main" | sudo tee /etc/apt/sources.list.d/pgdg.list > /dev/null
    apt_noninteractive update || return 1
    apt_noninteractive install -y postgresql-15 postgresql-contrib-15 || return 1
    apt_noninteractive install -y postgresql-15-pgvector 2>/dev/null || \
        log_warn "postgresql-15-pgvector 暂未装上，迁移时将再尝试"
    ensure_local_postgresql_running
    if [ "$(check_postgres)" != "ok" ]; then
        log_error "PostgreSQL 15 安装后检测仍未通过（请检查: pg_lsclusters / systemctl status postgresql）"
        return 1
    fi
    log_ok "PostgreSQL 15 已安装（含 pgvector 尽力安装）"
}

caddy_apt_deb_base() {
    if [ "${USE_MIRROR}" = "1" ]; then
        echo "https://mirrors.china.12306.work/repository/caddy/stable/deb/debian"
    else
        echo "https://dl.cloudsmith.io/public/caddy/stable/deb/debian"
    fi
}

caddy_gpg_url() {
    if [ "${USE_MIRROR}" = "1" ]; then
        echo "https://getiot.tech/public/caddy/stable/gpg.key"
    else
        echo "https://dl.cloudsmith.io/public/caddy/stable/gpg.key"
    fi
}

install_caddy_apt() {
    local apt_base gpg_url keyring=/usr/share/keyrings/caddy-stable-archive-keyring.gpg
    if [ "$(check_caddy)" = "ok" ]; then
        stop_system_caddy || return 1
        log_ok "Caddy 已就绪，跳过安装"
        return 0
    fi

    # 与手动安装一致：优先系统源 apt install caddy（Ubuntu universe / Debian），避免 Cloudsmith 卡住
    log_info "优先使用系统源安装 Caddy（apt install caddy）..."
    apt_noninteractive update || true
    if apt-cache show caddy >/dev/null 2>&1; then
        if apt_noninteractive install -y caddy; then
            stop_system_caddy || return 1
            if command -v caddy >/dev/null 2>&1; then
                log_ok "Caddy 已通过系统源安装: $(command -v caddy)"
                return 0
            fi
        fi
        log_warn "系统源安装 caddy 未成功，改用官方 apt 源"
    else
        log_info "系统源无 caddy 包，改用官方 apt 源"
    fi

    apt_base="$(caddy_apt_deb_base)"
    gpg_url="$(caddy_gpg_url)"
    log_info "配置 Caddy apt 源: ${apt_base}"
    apt_noninteractive install -y debian-keyring debian-archive-keyring apt-transport-https curl ca-certificates gnupg || return 1
    if ! curl_fsSL "$gpg_url" | sudo gpg --dearmor -o "$keyring"; then
        log_error "下载 Caddy GPG 密钥失败（网络超时）: $gpg_url"
        log_error "也可手动执行: sudo apt-get install -y caddy"
        return 1
    fi
    sudo chmod o+r "$keyring"
    echo "deb [signed-by=${keyring}] ${apt_base} any-version main" | sudo tee /etc/apt/sources.list.d/caddy-stable.list > /dev/null
    sudo chmod o+r /etc/apt/sources.list.d/caddy-stable.list
    apt_noninteractive update || return 1
    apt_noninteractive install -y caddy || return 1
    stop_system_caddy || return 1
    command -v caddy >/dev/null 2>&1 || { log_error "apt 安装后未找到 caddy"; return 1; }
    log_ok "Caddy 已通过 apt 安装: $(command -v caddy)"
}

run_install_component() {
    local comp=$1 status=$2 portable
    [ "$status" = "ok" ] && return 0
    if [ "$comp" = "caddy" ] && is_windows_gitbash; then
        portable="$(windows_portable_caddy_exe)"
        if [ -f "$portable" ]; then
            if _caddy_executable_usable "$portable"; then
                return 0
            fi
            log_error "已存在 $portable 但无法执行 caddy version"
            log_error "脚本不会覆盖该文件；请替换为 Windows amd64 官方 caddy.exe 或设 RIVEREDGE_CADDY"
            return 1
        fi
    fi
    if is_windows_gitbash; then
        case "$comp" in
            node|python|uv|postgresql|caddy)
                run_windows_install_component "$comp" || {
                    log_error "$comp 安装失败，详见上方日志"
                    return 1
                }
                return 0
                ;;
        esac
    fi
    if [ "$comp" = "caddy" ]; then
        log_info "安装 caddy..."
        if is_windows_gitbash; then
            run_windows_install_component caddy || return 1
            return 0
        elif [ -f /etc/debian_version ]; then
            install_caddy_apt || return 1
            return 0
        elif is_linux_rhel_family || is_linux_fedora; then
            install_caddy_dnf || return 1
            return 0
        elif [[ "$(uname -s)" == "Darwin" ]]; then
            if command -v brew >/dev/null 2>&1; then
                brew install caddy || return 1
                log_ok "Caddy 已通过 Homebrew 安装"
                return 0
            fi
            log_error "macOS 请先安装 Homebrew 后执行: brew install caddy"
            return 1
        fi
        log_error "不支持的平台，请手动安装 Caddy"
        return 1
    fi
    if [ "$comp" = "postgresql" ] && ! is_windows_gitbash; then
        if [ -f /etc/debian_version ]; then
            log_info "安装 postgresql..."
            install_postgresql_pgdg || return 1
            return 0
        fi
        if is_linux_rhel_family || is_linux_fedora; then
            log_info "安装 postgresql..."
            install_postgresql_pgdg_rhel || return 1
            return 0
        fi
    fi
    if [ "$comp" = "node" ] && ! is_windows_gitbash; then
        if is_linux_rhel_family || is_linux_fedora; then
            log_info "安装 node..."
            install_node_nodesource_rpm || return 1
            return 0
        fi
        # Ubuntu/Debian 统一走可切换国内源的 NodeSource 安装（勿再走 install-scripts.json 硬编码官方 URL）
        if [ -f /etc/debian_version ]; then
            log_info "安装 node..."
            install_node_nodesource_deb || return 1
            return 0
        fi
    fi
    if [ "$comp" = "python" ] && ! is_windows_gitbash; then
        if is_linux_rhel_family || is_linux_fedora; then
            log_info "安装 python..."
            install_python_rhel || return 1
            return 0
        fi
    fi
    if [ "$comp" = "uv" ] && ! is_windows_gitbash; then
        log_info "安装 uv..."
        install_uv_shell || return 1
        return 0
    fi
    if [ "$comp" = "zbar" ] || [ "$comp" = "invoice-runtime" ]; then
        install_invoice_parse_runtime || return 1
        return 0
    fi
    if [ "$comp" = "libreoffice" ]; then
        install_libreoffice_runtime || return 1
        return 0
    fi
    local cmd
    cmd="$(get_install_command "$comp")"
    [ -n "$cmd" ] || { log_error "无 $comp 的安装命令"; return 1; }
    if [[ "$cmd" == *"fast-deploy"* ]] || [[ "$cmd" == *"从 https"* ]]; then
        log_error "请手动安装 $comp: $cmd"
        return 1
    fi
    log_info "安装 $comp..."
    log_info "执行: $cmd"
    bash -lc "$cmd" || {
        log_error "$comp 安装失败，请手动执行: $cmd"
        return 1
    }
}

cmd_check() {
    is_windows_gitbash && refresh_windows_path
    local failed=0

    echo "=== 基线依赖 ==="
    if ! cmd_check_baseline; then
        failed=1
    fi
    echo ""
    # 可选能力依赖不计入 check 失败：未装 Chromium 等不应阻断 install 复核
    cmd_check_special || true
    return $failed
}

cmd_install() {
    [ -f "$INSTALL_SCRIPTS_JSON" ] || { log_error "缺少 $INSTALL_SCRIPTS_JSON"; exit 1; }
    apply_cn_mirrors
    log_info "安装缺失依赖（可能需要 sudo / 管理员权限）..."
    if is_windows_gitbash; then
        log_info "Windows 环境：优先 winget，不可用时走官方安装包..."
    elif [ "$(uname -s)" = "Linux" ]; then
        log_info "Linux 发行版: $(linux_platform_label) · 平台标识: $(get_install_platform_key)"
        ensure_sudo_ready || exit 1
    fi
    run_install_component node "$(check_node)" || true
    run_install_component python "$(check_python)" || true
    run_install_component uv "$(check_uv)" || true
    if db_target_is_remote; then
        log_info "远程数据库模式 (DB_TARGET=remote)，跳过本地 PostgreSQL 安装"
    else
        local pg_st
        pg_st="$(check_postgres)"
        if [ "$pg_st" != "ok" ]; then
            run_install_component postgresql "$pg_st" || return 1
        fi
        if db_config_complete; then
            postgres_bootstrap_local || return 1
        fi
    fi
    if [ "$DEPLOY_MODE" = "prod" ]; then
        run_install_component caddy "$(check_caddy)" || return 1
    fi
    if deploy_opt_invoice_ocr_enabled; then
        run_install_component invoice-runtime "$(check_invoice_parse_runtime)" || true
    else
        log_info "发票 OCR 选装未启用 (OPT_INVOICE_OCR=0)，跳过 zbar 等系统库"
    fi
    if deploy_opt_libreoffice_enabled; then
        run_install_component libreoffice "$(check_libreoffice)" || true
    else
        log_info "LibreOffice 选装未启用 (OPT_LIBREOFFICE=0)，Office 使用简易预览"
    fi
    log_warn "若刚安装系统软件，请重新打开终端或刷新 PATH 后再次 check"
    cmd_check_baseline || exit 1
}

_git_clean_untracked_safe() {
    # Windows：不跑 git clean（便携 .tools/caddy.exe 等易被误删；与 Linux 行为分离）
    if is_windows_gitbash; then
        return 0
    fi
    local enabled="${GIT_CLEAN_ON_UPDATE:-}"
    if [ -z "$enabled" ]; then
        [ "$DEPLOY_MODE" = "prod" ] || return 0
    elif [ "$enabled" != "1" ]; then
        return 0
    fi
    log_info "清理未跟踪文件（保留 .env / uploads / .logs / 扩展组装产物）..."
    # workspace.yaml 与 compose 进 apps 的目录在 .gitignore 中；若不排除，
    # 主仓 update 的 git clean 会删掉它们，造成「扩展已启用但 manifest 不存在」。
    git clean -fd \
        -e '.logs' \
        -e '.logs/' \
        -e 'riveredge-backend/.env' \
        -e 'fast-deploy/config/deploy.env' \
        -e 'fast-deploy/.tools' \
        -e 'fast-deploy/.tools/' \
        -e 'fast-deploy/tools/workspace/workspace.yaml' \
        -e '.playwright-browsers' \
        -e '.playwright-browsers/' \
        -e '.caddy-data' \
        -e '.caddy-data/' \
        -e '.caddy-config' \
        -e '.caddy-config/' \
        -e 'riveredge-backend/uploads' \
        -e 'riveredge-backend/uploads/' \
        -e 'riveredge-backend/src/apps/haoligo' \
        -e 'riveredge-backend/src/apps/haoligo/' \
        -e 'riveredge-backend/src/apps/haolisales' \
        -e 'riveredge-backend/src/apps/haolisales/' \
        -e 'riveredge-backend/src/apps/funide_oa' \
        -e 'riveredge-backend/src/apps/funide_oa/' \
        -e 'riveredge-backend/src/apps/kuaiai' \
        -e 'riveredge-backend/src/apps/kuaiai/' \
        -e 'riveredge-backend/src/apps/kuaireport' \
        -e 'riveredge-backend/src/apps/kuaireport/' \
        -e 'riveredge-backend/src/apps/kuaiiot' \
        -e 'riveredge-backend/src/apps/kuaiiot/' \
        -e 'riveredge-frontend/src/apps/haoligo' \
        -e 'riveredge-frontend/src/apps/haoligo/' \
        -e 'riveredge-frontend/src/apps/haolisales' \
        -e 'riveredge-frontend/src/apps/haolisales/' \
        -e 'riveredge-frontend/src/apps/funide-oa' \
        -e 'riveredge-frontend/src/apps/funide-oa/' \
        -e 'riveredge-frontend/src/apps/kuaiai' \
        -e 'riveredge-frontend/src/apps/kuaiai/' \
        -e 'riveredge-frontend/src/apps/kuaireport' \
        -e 'riveredge-frontend/src/apps/kuaireport/' \
        -e 'riveredge-frontend/src/apps/kuaiiot' \
        -e 'riveredge-frontend/src/apps/kuaiiot/' \
        || true
}

# 扩展应用已启用时，与 update 同步拉取专业/定制私仓（避免生产后端仍跑旧 haoligo 等）
sync_extension_git_repos_if_enabled() {
    load_deploy_env
    local pro_en custom_en
    pro_en="$(read_deploy_env_value PRO_ENABLED || echo 0)"
    custom_en="$(read_deploy_env_value CUSTOM_ENABLED || echo 0)"
    if [ "$pro_en" != "1" ] && [ "$custom_en" != "1" ]; then
        return 0
    fi

    local pro_url pro_path pro_branch pro_token
    local custom_url custom_path custom_branch custom_token

    if [ "$pro_en" = "1" ]; then
        pro_url="$(_read_repo_url_or_default PRO_REPO_URL "$DEFAULT_PRO_REPO_URL")"
        pro_path="$(read_deploy_env_value PRO_REPO_PATH || true)"
        [ -n "$pro_path" ] || pro_path="$(_pro_default_repo_path)"
        pro_branch="${GIT_BRANCH:-prod}"
        pro_token="$(read_deploy_env_value PRO_GIT_TOKEN || true)"
        log_info "专业仓 ${pro_url}"
        _warn_missing_https_token "专业仓" "$pro_url" "$pro_token" "PRO_GIT_TOKEN"
        sync_sibling_git_repo "kuaigeyun-pro" "$pro_url" "$pro_path" "$pro_branch" "$pro_token" || return 1
    fi

    if [ "$custom_en" = "1" ]; then
        custom_url="$(_read_repo_url_or_default CUSTOM_REPO_URL "$DEFAULT_CUSTOM_REPO_URL")"
        custom_path="$(read_deploy_env_value CUSTOM_REPO_PATH || true)"
        [ -n "$custom_path" ] || custom_path="$(_custom_default_repo_path)"
        custom_branch="${GIT_BRANCH:-prod}"
        custom_token="$(read_deploy_env_value CUSTOM_GIT_TOKEN || true)"
        [ -n "$custom_token" ] || custom_token="$(read_deploy_env_value PRO_GIT_TOKEN || true)"
        _warn_missing_https_token "定制仓" "$custom_url" "$custom_token" "CUSTOM_GIT_TOKEN"
        sync_sibling_git_repo "kuaigeyun-custom" "$custom_url" "$custom_path" "$custom_branch" "$custom_token" || return 1
    fi
}

# 主仓 update 后若扩展开关已开，尝试同步私仓并 compose。
# 失败只告警：专业/定制仓不得阻断主仓拉取、迁移与重启（扩展请用菜单 [4]）。
recompose_extension_apps_if_enabled() {
    load_deploy_env
    local pro_en custom_en
    pro_en="$(read_deploy_env_value PRO_ENABLED || echo 0)"
    custom_en="$(read_deploy_env_value CUSTOM_ENABLED || echo 0)"
    if [ "$pro_en" != "1" ] && [ "$custom_en" != "1" ]; then
        return 0
    fi
    log_info "扩展应用已启用，同步私仓并重新组装（失败不阻断主仓更新）..."
    if ! sync_extension_git_repos_if_enabled; then
        log_warn "扩展仓同步失败，主仓更新继续。请用菜单 [4] 单独安装/更新专业包或定制包。"
        return 0
    fi
    # 主仓更新不得交互询问定制项目（缺 CUSTOM_PROJECTS 时跳过组装，由菜单 [4] 配置）
    COMPOSING_FROM_MAIN_UPDATE=1 run_workspace_compose all || {
        log_warn "扩展应用组装失败，主仓更新继续。请检查 CUSTOM_PROJECTS、私仓路径与 PyYAML，或菜单 [4] 重试。"
        return 0
    }
}

# 面板展示用：基于上次 fetch 的 origin/<branch> 比较（不额外 fetch）
git_sync_status_hint() {
    load_deploy_env
    local branch="${GIT_BRANCH:-prod}" remote="${GIT_REMOTE:-origin}"
    local behind ahead
    if ! git -C "$PROJECT_ROOT" rev-parse --verify "${remote}/${branch}" >/dev/null 2>&1; then
        echo " · 待 fetch"
        return 0
    fi
    behind="$(git -C "$PROJECT_ROOT" rev-list --count "HEAD..${remote}/${branch}" 2>/dev/null || echo 0)"
    ahead="$(git -C "$PROJECT_ROOT" rev-list --count "${remote}/${branch}..HEAD" 2>/dev/null || echo 0)"
    if [ "${behind:-0}" != "0" ]; then
        echo " · 滞后 ${behind}"
    elif [ "${ahead:-0}" != "0" ]; then
        echo " · 超前 ${ahead}"
    fi
}

sync_git_from_origin() {
    load_deploy_env
    local branch="${GIT_BRANCH:-prod}" remote="${GIT_REMOTE:-origin}"
    local old_head old_ref new_head remote_url

    if ! command -v git >/dev/null 2>&1 || [ ! -d "$PROJECT_ROOT/.git" ]; then
        log_error "当前目录不是 Git 仓库: $PROJECT_ROOT"
        return 1
    fi
    if ! git -C "$PROJECT_ROOT" remote get-url "$remote" >/dev/null 2>&1; then
        log_error "未配置 Git 远程 ${remote}，请先 git remote add ${remote} <url>"
        return 1
    fi

    remote_url="$(git -C "$PROJECT_ROOT" remote get-url "$remote" 2>/dev/null || echo "?")"
    old_head="$(git -C "$PROJECT_ROOT" rev-parse --short HEAD 2>/dev/null || echo "?")"
    old_ref="$(git -C "$PROJECT_ROOT" rev-parse --abbrev-ref HEAD 2>/dev/null || echo "?")"
    log_info "同步远程代码（等同手动: git fetch ${remote} && git reset --hard ${remote}/${branch}）"
    log_info "远程: ${remote} → ${remote_url}"
    log_info "当前: ${old_ref} @ ${old_head}"

    (
        cd "$PROJECT_ROOT" || exit 1
        # 1) 拉全量远程引用（含 prune），避免仅 fetch 单分支时 tracking 滞后
        git fetch "$remote" --prune --tags || exit 1
        # 2) 强制刷新 origin/<branch> 跟踪引用
        git fetch "$remote" "+refs/heads/${branch}:refs/remotes/${remote}/${branch}" || exit 1
        if ! git rev-parse --verify "${remote}/${branch}" >/dev/null 2>&1; then
            log_error "远程分支 ${remote}/${branch} 不存在，请检查 GIT_BRANCH 或是否已 push"
            exit 1
        fi
        # 3) 切到目标分支并硬对齐远程（与手动 reset --hard 一致，覆盖本地已跟踪改动）
        if git show-ref --verify --quiet "refs/heads/${branch}"; then
            git checkout "$branch" || exit 1
        else
            git checkout -B "$branch" "${remote}/${branch}" || exit 1
        fi
        git reset --hard "${remote}/${branch}" || exit 1
        _git_clean_untracked_safe
    ) || {
        log_error "同步远程代码失败 (${remote}/${branch})"
        log_error "可手动执行后重试更新:"
        log_error "  cd ${PROJECT_ROOT}"
        log_error "  git fetch ${remote} && git reset --hard ${remote}/${branch}"
        log_error "排查: git remote -v · 网络 · ${remote} 凭据 · deploy.env 中 GIT_REMOTE / GIT_BRANCH"
        return 1
    }

    new_head="$(git -C "$PROJECT_ROOT" rev-parse --short HEAD 2>/dev/null || echo "?")"
    if [ "$old_head" = "$new_head" ]; then
        log_ok "代码已是最新 (${new_head} = ${remote}/${branch})"
    else
        log_ok "代码已更新: ${old_head} → ${new_head}（已 reset --hard ${remote}/${branch}）"
    fi
}

# ---------- 专业 / 定制应用（私有仓 + workspace compose）----------

_pro_default_repo_path() {
    echo "$(cd "$PROJECT_ROOT/.." && pwd)/kuaigeyun-pro"
}

_custom_default_repo_path() {
    echo "$(cd "$PROJECT_ROOT/.." && pwd)/kuaigeyun-custom"
}

_client_default_repo_path() {
    echo "$(cd "$PROJECT_ROOT/.." && pwd)/kuaigeyun-client"
}

_dist_default_repo_path() {
    echo "$(cd "$PROJECT_ROOT/.." && pwd)/kuaigeyun-dist"
}

_web_dist_repo_token() {
    local token
    token="$(read_deploy_env_value WEB_DIST_GIT_TOKEN || true)"
    [ -n "$token" ] || token="$(read_deploy_env_value PRO_GIT_TOKEN || true)"
    [ -n "$token" ] || token="$(read_deploy_env_value CLIENT_GIT_TOKEN || true)"
    printf '%s\n' "$(_env_read_trim "$token")"
}

_resolve_web_dist_repo_root() {
    local repo_root="$1"
    if [ -f "$repo_root/index.html" ] && [ -f "$repo_root/login.html" ]; then
        printf '%s\n' "$repo_root"
        return 0
    fi
    return 1
}

install_web_dist_from_dist_repo() {
    local dist_repo_root="$1"
    local src_root dest_dist
    src_root="$(_resolve_web_dist_repo_root "$dist_repo_root")" || {
        log_error "dist 仓根目录缺少 index.html / login.html（方案 A：产物在仓根）"
        log_error "请先由发版机构建并发布 Web 静态前端，或执行 install-web-dist"
        return 1
    }
    dest_dist="$FRONTEND_DIR/dist"
    mkdir -p "$dest_dist"
    if command -v rsync >/dev/null 2>&1; then
        rsync -a --delete --exclude 'dist.meta.json' "$src_root/" "$dest_dist/" || {
            log_error "rsync Web dist 失败: ${src_root} → ${dest_dist}"
            return 1
        }
    else
        find "$dest_dist" -mindepth 1 -maxdepth 1 -exec rm -rf {} + 2>/dev/null || true
        cp -a "$src_root/." "$dest_dist/" || {
            log_error "复制 Web dist 失败: ${src_root} → ${dest_dist}"
            return 1
        }
    fi
    if [ -f "$dist_repo_root/dist.meta.json" ]; then
        cp -f "$dist_repo_root/dist.meta.json" "$dest_dist/dist.meta.json" 2>/dev/null || true
    fi
    [ -f "$dest_dist/index.html" ] && [ -f "$dest_dist/login.html" ] || {
        log_error "安装后缺少 ${dest_dist}/index.html 或 login.html"
        return 1
    }
    log_ok "Web dist 已安装 → ${dest_dist}（来自静态前端发布仓）"
}

sync_web_dist_from_repo() {
    load_deploy_env
    local url path branch token
    url="$(_read_repo_url_or_default WEB_DIST_REPO_URL "$DEFAULT_WEB_DIST_REPO_URL")"
    path="$(read_deploy_env_value WEB_DIST_REPO_PATH || true)"
    [ -n "$path" ] || path="$(_dist_default_repo_path)"
    branch="${GIT_BRANCH:-prod}"
    token="$(_web_dist_repo_token)"
    _warn_missing_https_token "Web dist 仓" "$url" "$token" "WEB_DIST_GIT_TOKEN"
    set_deploy_env_value WEB_DIST_REPO_URL "$url"
    set_deploy_env_value WEB_DIST_REPO_PATH "$path"
    sync_sibling_git_repo "kuaigeyun-dist" "$url" "$path" "$branch" "$token" || return 1
    install_web_dist_from_dist_repo "$path" || return 1
}

cmd_install_web_dist_repo() {
    sync_web_dist_from_repo || return 1
    # 蓝绿开启时 Caddy 根是 dist-live（或槽位）；必须同步槽位+刷新 live，否则只装 dist 线上仍旧
    if bg_enabled; then
        bg_sync_all_frontend_slots_from_dist || return 1
    fi
    # 未开蓝绿时若残留普通目录 dist-live，Caddy 仍可能读它 → 与刚装的 dist 脱节
    if ! bg_enabled && [ -d "$FRONTEND_DIR/dist-live" ] && [ ! -L "$FRONTEND_DIR/dist-live" ]; then
        log_warn "检测到非符号链接的 dist-live，覆盖为当前 dist（避免 Caddy 读旧包）"
        find "$FRONTEND_DIR/dist-live" -mindepth 1 -maxdepth 1 -exec rm -rf {} + 2>/dev/null || true
        cp -a "$FRONTEND_DIR/dist/." "$FRONTEND_DIR/dist-live/" || true
    fi
    log_ok "Web dist 源仓已同步并安装"
}

write_web_dist_meta_json() {
    local dest_file="$1" source_branch="$2" source_commit_full="$3" source_commit_short="$4"
    local built_at
    built_at="$(date '+%Y-%m-%dT%H:%M:%S%z' 2>/dev/null || date -u '+%Y-%m-%dT%H:%M:%SZ')"
    cat >"$dest_file" <<EOF
{
  "source_repo": "kuaigeyun",
  "source_branch": "${source_branch}",
  "source_commit": "${source_commit_full}",
  "source_commit_short": "${source_commit_short}",
  "built_at": "${built_at}"
}
EOF
}

# dist 仓未配置 user.* 时，用主仓最近一次提交作者（-c 单次生效，不写 dist 仓 git config）
_web_dist_git_commit_author_args() {
    local git_path="$1"
    if _git_cmd -C "$git_path" config --get user.email >/dev/null 2>&1; then
        return 0
    fi
    local root="${PROJECT_ROOT:-}"
    [ -n "$root" ] && [ -d "$root/.git" ] || return 0
    local main_git name email
    main_git="$(_git_native_path "$root")"
    name="$(_git_cmd -C "$main_git" log -1 --format=%an 2>/dev/null || true)"
    email="$(_git_cmd -C "$main_git" log -1 --format=%ae 2>/dev/null || true)"
    [ -n "$email" ] || return 0
    WEB_DIST_COMMIT_AUTHOR_ARGS=(-c "user.name=${name:-Web Dist Publish}" -c "user.email=${email}")
}

# 同级产物/认知仓：关掉 CRLF 与重命名检测，避免数千哈希文件每次发布做无用功。
_tune_sibling_git_perf() {
    local git_path="$1"
    [ -n "$git_path" ] || return 0
    _git_cmd -C "$git_path" config core.autocrlf false 2>/dev/null || true
    _git_cmd -C "$git_path" config core.safecrlf false 2>/dev/null || true
    _git_cmd -C "$git_path" config core.filemode false 2>/dev/null || true
    _git_cmd -C "$git_path" config diff.renames false 2>/dev/null || true
    _git_cmd -C "$git_path" config feature.manyFiles true 2>/dev/null || true
    _git_cmd -C "$git_path" config status.showUntrackedFiles no 2>/dev/null || true
}

# ---------- dist 仓历史裁剪 ----------
# dist 仓每次发布都是一份完整产物（文件名带内容哈希，几乎所有文件都变），提交逐次累积会让仓库体积
# 随发布次数线性膨胀。发布后只保留最近 WEB_DIST_KEEP_BUILDS（默认 1）次提交：超出时把这些提交重建成
# 一条无父的线性链（每个提交都是完整快照，重建后内容、作者、时间、说明不变），由调用方带 lease 强推；
# 旧产物在远端成为不可达对象，等待托管平台 GC 回收。部署机同步走 fetch + checkout -B + reset --hard，
# 不依赖历史连续，强推不影响。
# 只输出数字：调用方用 $() 取值，这里不能打日志（否则告警文本会混进返回值）
web_dist_keep_builds() {
    local n="${WEB_DIST_KEEP_BUILDS:-1}"
    if ! [[ "$n" =~ ^[1-9][0-9]*$ ]]; then
        n=1
    fi
    echo "$n"
}

# 返回 0 = 历史已改写（调用方须强推）；1 = 无需改写。分支须已检出，顶端为本次发布的提交。
web_dist_trim_history() {
    local git_path="$1" keep="$2"
    local total c new_tip msg
    total="$(_git_cmd -C "$git_path" rev-list --count HEAD)"
    [ "${total:-0}" -gt "$keep" ] || return 1
    new_tip=""
    while IFS= read -r c; do
        [ -n "$c" ] || continue
        msg="$(_git_cmd -C "$git_path" log -1 --format=%B "$c")"
        new_tip="$(
            GIT_AUTHOR_NAME="$(_git_cmd -C "$git_path" log -1 --format=%an "$c")" \
                GIT_AUTHOR_EMAIL="$(_git_cmd -C "$git_path" log -1 --format=%ae "$c")" \
                GIT_AUTHOR_DATE="$(_git_cmd -C "$git_path" log -1 --format=%aD "$c")" \
                _git_cmd -C "$git_path" ${WEB_DIST_COMMIT_AUTHOR_ARGS[@]+"${WEB_DIST_COMMIT_AUTHOR_ARGS[@]}"} \
                commit-tree "${c}^{tree}" ${new_tip:+-p "$new_tip"} -m "$msg"
        )" || return 1
    done < <(_git_cmd -C "$git_path" rev-list --topo-order --reverse HEAD | tail -n "$keep")
    [ -n "$new_tip" ] || return 1
    # 新链顶端与当前 HEAD 是同一棵树：软重置只移动分支指针，工作区与暂存区不变
    _git_cmd -C "$git_path" reset --soft "$new_tip" || return 1
    log_info "dist 仓历史只保留最近 ${keep} 次发布（原有 ${total} 个提交），旧产物已移出历史"
}

# 强推成功后回收本地克隆里已不可达的旧产物。backup/dist-prev 指向上一次发布的远端顶端，
# 仍可达故得以保留：需要回退上一版时可把它推回去，不必重新构建。
web_dist_reclaim_local_objects() {
    local git_path="$1" start=$SECONDS
    _git_cmd -C "$git_path" reflog expire --expire=now --all >/dev/null 2>&1 || true
    _git_cmd -C "$git_path" gc --prune=now --quiet >/dev/null 2>&1 || true
    log_info "dist 仓本地回收旧对象耗时 $((SECONDS - start))s"
}

# 发版机：将 riveredge-frontend/dist 发布到 kuaigeyun-dist 仓根（方案 A）。
# 发布分支 = 被构建的源码分支（develop 的产物进 dist develop，prod 的产物进 dist prod），
# 与发版机 deploy.env 的 GIT_BRANCH 无关：发版机本地按 develop 部署时仍可为 prod 发版。
# 发布后历史只保留最近 WEB_DIST_KEEP_BUILDS 次（默认 1），超出即改写并强推。
publish_web_dist_to_repo() {
    local web_dist_dir="$1" source_branch="$2" source_commit_full="$3" source_commit_short="$4" user_msg="$5"
    load_deploy_env
    local url path branch token repo_root git_path commit_msg old_tip keep
    local -a push_args=()
    url="$(_read_repo_url_or_default WEB_DIST_REPO_URL "$DEFAULT_WEB_DIST_REPO_URL")"
    path="$(read_deploy_env_value WEB_DIST_REPO_PATH || true)"
    [ -n "$path" ] || path="$(_dist_default_repo_path)"
    branch="$(_env_read_trim "$source_branch")"
    token="$(_web_dist_repo_token)"
    _warn_missing_https_token "Web dist 仓" "$url" "$token" "WEB_DIST_GIT_TOKEN"
    [ -n "$branch" ] || { log_error "未指定 dist 发布分支（应为源码分支）"; return 1; }
    [ -d "$web_dist_dir" ] || { log_error "缺少构建目录 ${web_dist_dir}"; return 1; }
    [ -f "$web_dist_dir/index.html" ] || { log_error "缺少 ${web_dist_dir}/index.html"; return 1; }
    [ -f "$web_dist_dir/login.html" ] || { log_error "缺少 ${web_dist_dir}/login.html"; return 1; }

    sync_sibling_git_repo "kuaigeyun-dist" "$url" "$path" "$branch" "$token" || return 1
    repo_root="$path"
    git_path="$(_git_native_path "$repo_root")"
    # 本次同步时的远端顶端：裁剪历史后用它做强推的 lease，远端若已被他人更新则拒绝覆盖
    old_tip="$(_git_cmd -C "$git_path" rev-parse "origin/${branch}" 2>/dev/null || true)"
    mkdir -p "$repo_root"
    _tune_sibling_git_perf "$git_path"

    log_info "发布 Web dist → ${repo_root}（仓根，不含 .git）"
    # 不要先删光再复制：产物按内容哈希命名，整树删除会让 Git 把全部文件当成删除+新增，
    # 文件一多就做重命名检测，发布越来越慢。rsync --delete 只换掉变了的文件。
    if command -v rsync >/dev/null 2>&1; then
        rsync -a --delete --exclude '.git' "$web_dist_dir/" "$repo_root/" || {
            log_error "rsync 构建产物到 dist 仓失败"
            return 1
        }
    else
        find "$repo_root" -mindepth 1 -maxdepth 1 ! -name '.git' -exec rm -rf {} + 2>/dev/null || true
        cp -a "$web_dist_dir/." "$repo_root/" || {
            log_error "复制构建产物到 dist 仓失败"
            return 1
        }
    fi
    write_web_dist_meta_json "$repo_root/dist.meta.json" "$source_branch" "$source_commit_full" "$source_commit_short"
    # 产物是哈希文件，禁止按文本做换行转换，否则 Windows 上每次 add 都重写全部 js。
    printf '%s\n' '* -text' >"$repo_root/.gitattributes"
    if [ ! -f "$repo_root/README.md" ]; then
        cat >"$repo_root/README.md" <<'EOF'
# kuaigeyun-dist

PC Web 静态产物（Vite `dist`）发布仓：**仓库根目录**即 `index.html` / `login.html` / `assets/`。

- 勿手工改产物；由主仓 `fast-deploy/build.web.sh` 构建并推送。
- 部署机：`./fast-deploy/deploy.sh install-web-dist` 或生产 `update` 自动同步到 `riveredge-frontend/dist/`。
- `dist.meta.json` 记录对应主仓源码 commit。
EOF
    fi

    if [ -n "$user_msg" ]; then
        commit_msg="${user_msg} (build-web @ ${source_commit_short})"
    else
        commit_msg="chore: build-web sync (build-web @ ${source_commit_short})"
    fi

    _git_cmd -C "$git_path" -c core.autocrlf=false -c core.safecrlf=false -c diff.renames=false add -A
    if _git_cmd -C "$git_path" -c diff.renames=false diff --staged --quiet; then
        log_error "dist 仓无变化，未提交（源码未影响前端产物？）"
        return 1
    fi
    _git_cmd -C "$git_path" -c diff.renames=false diff --staged --shortstat || true
    WEB_DIST_COMMIT_AUTHOR_ARGS=()
    _web_dist_git_commit_author_args "$git_path"
    _git_cmd -C "$git_path" -c core.autocrlf=false -c diff.renames=false "${WEB_DIST_COMMIT_AUTHOR_ARGS[@]}" commit -q -m "$commit_msg" || return 1
    local clean_url auth_url
    clean_url="$(_git_strip_auth_url "$url")"
    auth_url="$(_git_auth_url "$clean_url" "$token")"
    keep="$(web_dist_keep_builds)"
    if [ "${WEB_DIST_KEEP_BUILDS:-1}" != "$keep" ]; then
        log_warn "WEB_DIST_KEEP_BUILDS=${WEB_DIST_KEEP_BUILDS} 无效（须为 ≥1 的整数），按 ${keep} 处理"
    fi
    if web_dist_trim_history "$git_path" "$keep"; then
        # 历史已改写：仅当远端仍是本次同步时的 old_tip 才覆盖（显式期望值，推送目标是 URL 时同样生效）
        [ -n "$old_tip" ] && _git_cmd -C "$git_path" branch -f backup/dist-prev "$old_tip"
        push_args=(--force-with-lease="refs/heads/${branch}:${old_tip}")
    fi
    if ! _git_cmd -C "$git_path" push ${push_args[@]+"${push_args[@]}"} "$auth_url" "HEAD:refs/heads/${branch}"; then
        log_error "推送 kuaigeyun-dist 失败"
        if [ "${#push_args[@]}" -gt 0 ]; then
            log_error "若远端在本次同步后被他人发布过，lease 会拒绝覆盖：请重新执行 build.web.sh"
        fi
        return 1
    fi
    if [ "${#push_args[@]}" -gt 0 ]; then
        web_dist_reclaim_local_objects "$git_path"
    fi
    log_ok "Web dist 已推送 → kuaigeyun-dist (${branch}) @ $(_git_cmd -C "$git_path" rev-parse --short HEAD)（历史保留最近 ${keep} 次发布）"
}

# shellcheck source=aoci_repo.sh
source "$FAST_DEPLOY_DIR/lib/aoci_repo.sh"

_git_cmd() {
    # argv 里的 https://oauth2:token@host 在 Git Bash/MSYS 会被当成 Windows 路径，收成 "?"
    MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' GIT_TERMINAL_PROMPT=0 git "$@"
}

# _git_cmd 关闭了 argv 路径转换（保护鉴权 URL），因此传给它的本地路径必须自行转 Windows 形式：
# 原生 git.exe 会把 /d/foo 当成「当前盘根下的 \d\foo」，与 bash 的 /d/foo 是两个目录，
# 曾导致 clone 撞上 D:\d\kuaigeyun-pro 残留而 -e / rm 检查的却是 D:\kuaigeyun-pro。
_git_native_path() {
    local p="$1"
    if [ -n "$p" ] && is_windows_gitbash && command -v cygpath >/dev/null 2>&1; then
        cygpath -w "$p" 2>/dev/null || printf '%s\n' "$p"
    else
        printf '%s\n' "$p"
    fi
}

_git_userinfo_encode() {
    # 只编码 userinfo；未编码的 ? # @ 会截断 URL，git 报 '?' 不是仓库
    local s="$1" i c
    local LC_ALL=C
    for ((i = 0; i < ${#s}; i++)); do
        c="${s:i:1}"
        case "$c" in
            [a-zA-Z0-9._~-]) printf '%s' "$c" ;;
            *) printf '%%%02X' "'$c" ;;
        esac
    done
}

_git_strip_auth_url() {
    local url="$1" out
    url="$(_env_read_trim "$url")"
    out="$(printf '%s\n' "$url" | sed -E 's#(https?://)[^/@]+@#\1#' || true)"
    printf '%s\n' "$(_env_read_trim "$out")"
}

_git_auth_url() {
    # HTTPS 注入 oauth2:token（避免 insteadOf 把 https://gitee.com/ 改成 SSH）；SSH 原样
    local url="$1" token="$2" stripped encoded
    url="$(_env_read_trim "$url")"
    token="$(_env_read_trim "$token")"
    if [ -z "$token" ]; then
        printf '%s\n' "$url"
        return 0
    fi
    case "$url" in
        git@*|ssh://*)
            printf '%s\n' "$url"
            ;;
        https://*|http://*)
            stripped="$(_git_strip_auth_url "$url")"
            encoded="$(_git_userinfo_encode "$token")"
            case "$stripped" in
                https://*) printf 'https://oauth2:%s@%s\n' "$encoded" "${stripped#https://}" ;;
                http://*) printf 'http://oauth2:%s@%s\n' "$encoded" "${stripped#http://}" ;;
                *) printf '%s\n' "$url" ;;
            esac
            ;;
        *)
            printf '%s\n' "$url"
            ;;
    esac
}

_git_validate_repo_url() {
    local name="$1" url="$2"
    if _is_git_repo_url "$url"; then
        return 0
    fi
    log_error "${name}: 仓库 URL 无效: $(printf '%q' "$url")"
    log_error "${name}: 须为 https://gitee.com/kuaigeyun/${name}.git 或 git@gitee.com:kuaigeyun/${name}.git"
    return 1
}

_git_is_work_tree() {
    local dir="$1"
    [ -n "$dir" ] && [ -e "$dir" ] || return 1
    [ -d "$dir/.git" ] || [ -f "$dir/.git" ] && return 0
    _git_cmd -C "$(_git_native_path "$dir")" rev-parse --is-inside-work-tree >/dev/null 2>&1
}

_sync_sibling_git_repo_fetch() {
    local name="$1" path="$2" branch="$3" auth_url="$4" clean_url="$5" git_path
    git_path="$(_git_native_path "$path")"
    log_info "同步 ${name}: ${path}（分支 ${branch}）"
    if _git_cmd -C "$git_path" remote get-url origin >/dev/null 2>&1; then
        _git_cmd -C "$git_path" remote set-url origin "$clean_url"
    else
        _git_cmd -C "$git_path" remote add origin "$clean_url"
    fi
    if ! _git_cmd -C "$git_path" fetch --prune --tags "$auth_url" "+refs/heads/${branch}:refs/remotes/origin/${branch}"; then
        log_error "${name}: 拉取分支 ${branch} 失败"
        log_error "请检查 ${name} 的 origin（当前: $(_git_cmd -C "$git_path" remote get-url origin 2>/dev/null || echo 无)）与 Token（PRO_GIT_TOKEN / CLIENT_GIT_TOKEN）"
        log_error "同步 ${name} 失败"
        return 1
    fi
    if ! _git_cmd -C "$git_path" rev-parse --verify "origin/${branch}" >/dev/null 2>&1; then
        log_error "${name}: 远程无分支 ${branch}（主仓与各仓统一用 develop / prod，禁止回落到 main）"
        log_error "同步 ${name} 失败"
        return 1
    fi
    # 部署机私仓真源在远端：未跟踪残留（手工拷入等）会挡住 checkout
    if [ -n "$(_git_cmd -C "$git_path" status --porcelain 2>/dev/null || true)" ]; then
        log_warn "${name}: 工作区有本地残留，将重置为 origin/${branch}"
    fi
    _git_cmd -C "$git_path" clean -fd || {
        log_error "${name}: 清理未跟踪文件失败"
        log_error "同步 ${name} 失败"
        return 1
    }
    _git_cmd -C "$git_path" checkout -B "$branch" "origin/${branch}" || {
        log_error "同步 ${name} 失败"
        return 1
    }
    _git_cmd -C "$git_path" reset --hard "origin/${branch}" || {
        log_error "同步 ${name} 失败"
        return 1
    }
}

sync_sibling_git_repo() {
    # 参数: name url path branch token（branch 缺省跟随版本渠道）
    local name="$1" url="$2" path="$3" branch="${4:-${GIT_BRANCH:-prod}}" token="${5:-}"
    local auth_url clean_url git_path
    url="$(_env_read_trim "$url")"
    path="$(_env_read_trim "$path")"
    branch="$(_env_read_trim "$branch")"
    token="$(_env_read_trim "$token")"
    [ -n "$branch" ] || branch="${GIT_BRANCH:-prod}"
    [ -n "$path" ] || { log_error "${name}: 未配置本地路径"; return 1; }
    if [ -z "$url" ]; then
        log_error "${name}: 未配置仓库 URL"
        return 1
    fi
    clean_url="$(_git_strip_auth_url "$url")"
    _git_validate_repo_url "$name" "$clean_url" || return 1
    auth_url="$(_git_auth_url "$clean_url" "$token")"
    git_path="$(_git_native_path "$path")"

    if _git_is_work_tree "$path"; then
        _sync_sibling_git_repo_fetch "$name" "$path" "$branch" "$auth_url" "$clean_url" || return 1
    else
        if [ -e "$path" ] && [ -n "$(ls -A "$path" 2>/dev/null)" ]; then
            log_warn "${name}: ${path} 已存在且无 .git（上次克隆失败残留），清理后重新克隆..."
            rm -rf "$path" 2>/dev/null || true
            # Windows 下只读属性 / 被占用会让 rm 静默留下文件，clone 随后必然报 not empty
            if [ -e "$path" ]; then
                log_error "无法清理 ${path}（Windows 常见原因：文件只读、被编辑器或杀毒占用）"
                log_error "残留内容: $(ls -A "$path" 2>/dev/null | head -5 | tr '\n' ' ')"
                log_error "请手动删除该目录后重试，或改 ${name} 的 *_REPO_PATH 指向其它路径"
                return 1
            fi
        fi
        if [ "$git_path" = "$path" ]; then
            log_info "克隆 ${name}: ${clean_url} → ${path}（分支 ${branch}）"
        else
            log_info "克隆 ${name}: ${clean_url} → ${path} [git: ${git_path}]（分支 ${branch}）"
        fi
        mkdir -p "$(dirname "$path")"
        # 主仓 / 专业包 / 定制包 / 终端仓统一跟随 GIT_BRANCH（develop / prod）；禁止回落到 main
        # 鉴权 URL 只用于本次 clone，禁止 set-url 进 origin（否则 ? / CR 会写进 .git/config）
        if ! _git_cmd clone --branch "$branch" --single-branch "$auth_url" "$git_path"; then
            log_error "克隆 ${name} 失败：请确认私仓存在分支 ${branch}，以及 Token/SSH 权限"
            rm -rf "$path" 2>/dev/null || true
            return 1
        fi
        _git_cmd -C "$git_path" remote set-url origin "$clean_url"
    fi
    log_ok "${name} @ $(_git_cmd -C "$git_path" rev-parse --short HEAD 2>/dev/null || echo '?') [${branch}]"
}

_workspace_python_bin() {
    if [ -x "$PROJECT_ROOT/riveredge-backend/.venv/bin/python" ]; then
        echo "$PROJECT_ROOT/riveredge-backend/.venv/bin/python"
    elif [ -x "$PROJECT_ROOT/riveredge-backend/.venv/Scripts/python.exe" ]; then
        echo "$PROJECT_ROOT/riveredge-backend/.venv/Scripts/python.exe"
    elif command -v python3 >/dev/null 2>&1; then
        echo "python3"
    elif command -v python >/dev/null 2>&1; then
        echo "python"
    else
        return 1
    fi
}

_read_custom_projects_from_workspace_yaml() {
    local yaml="$1" py gen csv
    [ -f "$yaml" ] || return 0
    py="$(_workspace_python_bin)" || return 1
    gen="$PROJECT_ROOT/fast-deploy/tools/workspace/generate_workspace.py"
    [ -f "$gen" ] || return 1
    csv="$("$py" "$gen" --print-custom-projects "$yaml" 2>/dev/null || true)"
    printf '%s' "$csv"
}

prompt_custom_projects_selection() {
    # 交互选择 registry 中的定制项目 → 写入 deploy.env；结果写入 REPLY
    # 已有 CUSTOM_PROJECTS 时仍列出选项；回车默认保持当前（或仅一项时自动选中）
    local custom_path="${1:-}" py gen pid desc choice picked n i cur default_choice
    REPLY=""
    custom_path="${custom_path:-$(read_deploy_env_value CUSTOM_REPO_PATH || true)}"
    [ -n "$custom_path" ] || custom_path="$(_custom_default_repo_path)"
    py="$(_workspace_python_bin)" || return 1
    gen="$PROJECT_ROOT/fast-deploy/tools/workspace/generate_workspace.py"
    [ -f "$gen" ] || { log_error "缺少 ${gen}"; return 1; }
    if [ ! -f "$custom_path/projects/registry.yaml" ]; then
        log_error "定制仓未就绪或缺少 projects/registry.yaml: ${custom_path}"
        log_error "请先完成定制仓 sync，或菜单 [4]→配置 指定 CUSTOM_REPO_PATH"
        return 1
    fi

    local -a ids=() labels=()
    while IFS=$'\t' read -r pid desc; do
        [ -n "$pid" ] || continue
        ids+=("$pid")
        labels+=("$desc")
    done < <("$py" "$gen" --list-custom-projects "$custom_path")

    n="${#ids[@]}"
    if [ "$n" -eq 0 ]; then
        log_error "registry 中无可选定制项目: ${custom_path}/projects/registry.yaml"
        return 1
    fi

    cur="$(read_deploy_env_value CUSTOM_PROJECTS || true)"
    if [ "$n" -eq 1 ]; then
        picked="${ids[0]}"
        set_deploy_env_value CUSTOM_PROJECTS "$picked"
        { log_ok "仅有一个定制项目，已选择 CUSTOM_PROJECTS=${picked}（${labels[0]}）"; } >&2
        REPLY="$picked"
        return 0
    fi

    default_choice="1"
    if [ -n "$cur" ]; then
        i=0
        while [ "$i" -lt "$n" ]; do
            if [ "${ids[$i]}" = "$cur" ]; then
                default_choice="$((i + 1))"
                break
            fi
            # 当前为逗号全装时，默认 A
            if [ "$cur" = "$(IFS=,; echo "${ids[*]}")" ]; then
                default_choice="A"
                break
            fi
            i=$((i + 1))
        done
    fi

    {
        echo ""
        log_info "请选择本机要组装的定制项目（写入 deploy.env CUSTOM_PROJECTS）"
        if [ -n "$cur" ]; then
            printf '  当前已配置: %s（回车保持默认 %s）\n' "$cur" "$default_choice"
        fi
        printf '  A) 全装（组装 %s）\n' "$(IFS=,; echo "${ids[*]}")"
        i=0
        while [ "$i" -lt "$n" ]; do
            printf '  %d) %s — %s\n' "$((i + 1))" "${ids[$i]}" "${labels[$i]}"
            i=$((i + 1))
        done
    } >&2
    read -rp "请选择 [A/1-${n}]（默认 ${default_choice}）: " choice || true
    choice="${choice:-$default_choice}"
    case "${choice^^}" in
        A)
            picked="$(IFS=,; echo "${ids[*]}")"
            ;;
        *)
            if [[ "$choice" =~ ^[0-9]+$ ]] && [ "$choice" -ge 1 ] && [ "$choice" -le "$n" ]; then
                picked="${ids[$((choice - 1))]}"
            else
                log_error "无效选择: ${choice}（可选 A 全装，或 1-${n} 选装单项）"
                return 1
            fi
            ;;
    esac
    set_deploy_env_value CUSTOM_PROJECTS "$picked"
    { log_ok "已选择 CUSTOM_PROJECTS=${picked}"; } >&2
    REPLY="$picked"
    return 0
}

_ensure_custom_projects_for_compose() {
    # 回填 deploy.env 缺失的 CUSTOM_PROJECTS（workspace.yaml → 交互选 registry）；结果写入 REPLY
    local scope="${1:-all}" yaml projects from_yaml custom_en custom_path
    REPLY=""
    custom_en="$(read_deploy_env_value CUSTOM_ENABLED || echo 0)"
    projects="$(read_deploy_env_value CUSTOM_PROJECTS || true)"
    if [ -n "$projects" ]; then
        REPLY="$projects"
        return 0
    fi
    if [ "$custom_en" != "1" ]; then
        REPLY=""
        return 0
    fi

    yaml="$PROJECT_ROOT/fast-deploy/tools/workspace/workspace.yaml"
    from_yaml="$(_read_custom_projects_from_workspace_yaml "$yaml")"
    if [ -n "$from_yaml" ]; then
        set_deploy_env_value CUSTOM_PROJECTS "$from_yaml"
        REPLY="$from_yaml"
        return 0
    fi

    if [ "$scope" = "pro" ]; then
        REPLY=""
        return 0
    fi

    custom_path="$(read_deploy_env_value CUSTOM_REPO_PATH || true)"
    [ -n "$custom_path" ] || custom_path="$(_custom_default_repo_path)"
    # 主程序 update 路径：禁止弹「选择定制项目」；缺配置则跳过，勿打断主仓更新
    if [ "${COMPOSING_FROM_MAIN_UPDATE:-0}" = "1" ]; then
        log_warn "CUSTOM_ENABLED=1 但未设置 CUSTOM_PROJECTS，跳过本次扩展组装"
        log_warn "请在 deploy.env 写入 CUSTOM_PROJECTS，或用菜单 [4]→定制包 配置（与主程序更新无关）"
        return 1
    fi
    if [ -t 0 ]; then
        prompt_custom_projects_selection "$custom_path"
        return $?
    fi
    return 1
}

write_workspace_yaml_from_deploy_env() {
    local compose_scope="${1:-all}"
    load_deploy_env
    local mode pro_path custom_path yaml pro_en custom_en custom_projects py gen merge_from
    mode="$(read_deploy_env_value WORKSPACE_COMPOSE_MODE || echo copy)"
    pro_en="$(read_deploy_env_value PRO_ENABLED || echo 0)"
    custom_en="$(read_deploy_env_value CUSTOM_ENABLED || echo 0)"
    local projects_before
    projects_before="$(read_deploy_env_value CUSTOM_PROJECTS || true)"
    if ! _ensure_custom_projects_for_compose "$compose_scope"; then
        log_error "CUSTOM_ENABLED=1 但未设置 CUSTOM_PROJECTS，且无法交互选择"
        log_error "请在交互终端运行菜单 [4]→定制包，或于 deploy.env 写入 CUSTOM_PROJECTS"
        log_error "可选值见定制仓 projects/registry.yaml（如 haoligo / funide-oa）"
        return 1
    fi
    custom_projects="$REPLY"
    if [ -z "$projects_before" ] && [ -n "$custom_projects" ] && [ "$custom_en" = "1" ]; then
        log_info "已从 workspace.yaml 回填 CUSTOM_PROJECTS=${custom_projects} 到 deploy.env"
    fi
    pro_path="$(read_deploy_env_value PRO_REPO_PATH || true)"
    [ -n "$pro_path" ] || pro_path="$(_pro_default_repo_path)"
    custom_path="$(read_deploy_env_value CUSTOM_REPO_PATH || true)"
    [ -n "$custom_path" ] || custom_path="$(_custom_default_repo_path)"

    if [ "$pro_en" != "1" ] && [ "$custom_en" != "1" ]; then
        log_error "PRO_ENABLED / CUSTOM_ENABLED 均为未启用，无法生成 workspace.yaml"
        return 1
    fi

    py="$(_workspace_python_bin)" || {
        log_error "未找到 Python，无法生成 workspace.yaml"
        return 1
    }
    gen="$PROJECT_ROOT/fast-deploy/tools/workspace/generate_workspace.py"
    yaml="$PROJECT_ROOT/fast-deploy/tools/workspace/workspace.yaml"
    merge_from=""
    [ -f "$yaml" ] && merge_from="$yaml"
    [ -f "$gen" ] || { log_error "缺少 ${gen}"; return 1; }
    PRO_ENABLED="$pro_en" CUSTOM_ENABLED="$custom_en" COMPOSE_SCOPE="$compose_scope" \
        WORKSPACE_COMPOSE_MODE="$mode" \
        PRO_REPO_PATH="$pro_path" CUSTOM_REPO_PATH="$custom_path" \
        CUSTOM_PROJECTS="$custom_projects" \
        WORKSPACE_MERGE_FROM="$merge_from" \
        "$py" "$gen" --output "$yaml" --mode "$mode" \
        --pro-enabled "$pro_en" --custom-enabled "$custom_en" \
        --pro-repo "$pro_path" --custom-repo "$custom_path" \
        --custom-projects "$custom_projects" \
        --compose-scope "$compose_scope" \
        ${merge_from:+--merge-from "$merge_from"} || return 1
    log_ok "已写入 ${yaml}（定制项目: ${custom_projects:-沿用既有}）"
}

run_workspace_compose() {
    local compose_scope="${1:-all}"
    local py="$PROJECT_ROOT/fast-deploy/tools/workspace/compose.py" python_bin=""
    [ -f "$py" ] || { log_error "缺少 ${py}"; return 1; }
    python_bin="$(_workspace_python_bin)" || {
        log_error "未找到 Python，无法执行 compose"
        return 1
    }
    if ! "$python_bin" -c "import yaml" 2>/dev/null; then
        log_info "安装 PyYAML..."
        "$python_bin" -m pip install -q pyyaml || {
            log_error "请先安装 PyYAML: ${python_bin} -m pip install pyyaml"
            return 1
        }
    fi
    write_workspace_yaml_from_deploy_env "$compose_scope" || return 1
    log_info "执行 workspace compose（专业仓含行业包 ind-*）..."
    (cd "$PROJECT_ROOT" && "$python_bin" "$py") || return 1
    # 行业包与专业 APP 同仓组装；缺后端目录时应用中心启用会报「后端包未部署」
    if [ -f "$PROJECT_ROOT/fast-deploy/tools/workspace/workspace.yaml" ]; then
        if grep -qE 'ind-' "$PROJECT_ROOT/fast-deploy/tools/workspace/workspace.yaml" 2>/dev/null; then
            log_ok "workspace.yaml 已包含行业包清单"
        elif [ "$(read_deploy_env_value PRO_ENABLED || echo 0)" = "1" ]; then
            log_warn "workspace.yaml 未列出行业包；请确认专业仓含 frontend/apps/ind-* 后重跑 pro-apps pro"
        fi
    fi
}

cmd_pro_apps_status() {
    load_deploy_env
    local py="$PROJECT_ROOT/fast-deploy/tools/workspace/compose.py" python_bin="python3"
    local pro_en custom_en yaml
    pro_en="$(read_deploy_env_value PRO_ENABLED || echo 0)"
    custom_en="$(read_deploy_env_value CUSTOM_ENABLED || echo 0)"
    yaml="$PROJECT_ROOT/fast-deploy/tools/workspace/workspace.yaml"
    if [ -x "$PROJECT_ROOT/riveredge-backend/.venv/bin/python" ]; then
        python_bin="$PROJECT_ROOT/riveredge-backend/.venv/bin/python"
    elif [ -x "$PROJECT_ROOT/riveredge-backend/.venv/Scripts/python.exe" ]; then
        python_bin="$PROJECT_ROOT/riveredge-backend/.venv/Scripts/python.exe"
    elif command -v python >/dev/null 2>&1; then
        python_bin="python"
    fi
    if [ ! -f "$yaml" ]; then
        if [ "$pro_en" = "1" ] || [ "$custom_en" = "1" ]; then
            log_warn "扩展包已启用，但缺少 ${yaml}（未组装或曾被主仓 git clean 清掉）"
            log_warn "请执行: ./fast-deploy/deploy.sh pro-apps all   或向导扩展应用 → 更新"
        else
            log_warn "尚无 ${yaml}（扩展应用未组装；与主仓 install/update 无关）"
        fi
        return 1
    fi
    (cd "$PROJECT_ROOT" && "$python_bin" "$py" --status)
}

_warn_missing_https_token() {
    local label="$1" url="$2" token="$3" hint="$4"
    [ -n "$token" ] && return 0
    case "$url" in
        git@*|ssh://*) return 0 ;;
    esac
    log_warn "未配置 ${label} Token，且 URL 非 SSH；私仓可能拉取失败"
    log_warn "请先菜单 [4]→配置，或在 deploy.env 写入 ${hint}"
}

cmd_install_extension_apps() {
    # 参数: pro | custom | all（默认 all = 按已启用标志同步；若均未启用则装全部）
    load_deploy_env
    local scope="${1:-all}"
    local do_pro=0 do_custom=0
    local pro_url pro_path pro_branch pro_token
    local custom_url custom_path custom_branch custom_token

    case "$scope" in
        pro)
            do_pro=1
            ;;
        custom)
            do_custom=1
            ;;
        all)
            if [ "$(read_deploy_env_value PRO_ENABLED || echo 0)" = "1" ]; then
                do_pro=1
            fi
            if [ "$(read_deploy_env_value CUSTOM_ENABLED || echo 0)" = "1" ]; then
                do_custom=1
            fi
            # 首次「安装全部」或标志皆空：两仓都装
            if [ "$do_pro" = "0" ] && [ "$do_custom" = "0" ]; then
                do_pro=1
                do_custom=1
            fi
            ;;
        *)
            log_error "未知范围: ${scope}（可用 pro|custom|all）"
            return 1
            ;;
    esac

    pro_url="$(_read_repo_url_or_default PRO_REPO_URL "$DEFAULT_PRO_REPO_URL")"
    pro_path="$(read_deploy_env_value PRO_REPO_PATH || true)"
    [ -n "$pro_path" ] || pro_path="$(_pro_default_repo_path)"
    pro_branch="${GIT_BRANCH:-prod}"
    pro_token="$(read_deploy_env_value PRO_GIT_TOKEN || true)"
    custom_url="$(_read_repo_url_or_default CUSTOM_REPO_URL "$DEFAULT_CUSTOM_REPO_URL")"
    custom_path="$(read_deploy_env_value CUSTOM_REPO_PATH || true)"
    [ -n "$custom_path" ] || custom_path="$(_custom_default_repo_path)"
    custom_branch="${GIT_BRANCH:-prod}"
    custom_token="$(read_deploy_env_value CUSTOM_GIT_TOKEN || true)"
    [ -n "$custom_token" ] || custom_token="$pro_token"

    [ -n "$(read_deploy_env_value WORKSPACE_COMPOSE_MODE || true)" ] \
        || set_deploy_env_value WORKSPACE_COMPOSE_MODE "copy"

    if [ "$do_pro" = "1" ]; then
        _warn_missing_https_token "专业仓" "$pro_url" "$pro_token" "PRO_GIT_TOKEN"
        set_deploy_env_value PRO_REPO_URL "$pro_url"
        set_deploy_env_value PRO_REPO_PATH "$pro_path"
        sync_sibling_git_repo "kuaigeyun-pro" "$pro_url" "$pro_path" "$pro_branch" "$pro_token" || return 1
        set_deploy_env_value PRO_ENABLED "1"
    fi

    if [ "$do_custom" = "1" ]; then
        _warn_missing_https_token "定制仓" "$custom_url" "$custom_token" "CUSTOM_GIT_TOKEN"
        set_deploy_env_value CUSTOM_REPO_URL "$custom_url"
        set_deploy_env_value CUSTOM_REPO_PATH "$custom_path"
        sync_sibling_git_repo "kuaigeyun-custom" "$custom_url" "$custom_path" "$custom_branch" "$custom_token" || return 1
        set_deploy_env_value CUSTOM_ENABLED "1"
        # 安装/更新定制包：同步完 registry 后必弹项目选择（交互终端）；禁止静默沿用导致「没法选」
        # 主仓 update 路径不弹（COMPOSING_FROM_MAIN_UPDATE=1）
        if [ -t 0 ] && [ "${COMPOSING_FROM_MAIN_UPDATE:-0}" != "1" ]; then
            prompt_custom_projects_selection "$custom_path" || return 1
        fi
    fi

    # compose 时保留「先前已启用、本次未改」的另一侧（scope=pro 时不因缺 CUSTOM_PROJECTS 阻断）
    run_workspace_compose "$scope" || return 1
    log_ok "扩展应用已组装（scope=${scope}）。请重启后端/前端。"
}

# 兼容旧入口名
cmd_install_pro_apps() {
    cmd_install_extension_apps "${1:-all}"
}

# 从私仓 kuaigeyun-client 定位已入库的 Expo Web 产物目录
_resolve_client_web_dist_dir() {
    local client_root="$1" candidate
    for candidate in \
        "$client_root/riveredge-app-mobile/web-dist" \
        "$client_root/mobile/web-dist" \
        "$client_root/riveredge-app/mobile/web-dist"
    do
        if [ -f "$candidate/index.html" ]; then
            echo "$candidate"
            return 0
        fi
    done
    return 1
}

# 将私仓 web-dist 安装到主仓 Caddy 路径 riveredge-app/mobile/web-dist
install_mobile_h5_from_client_repo() {
    local client_root="$1"
    local src_dist dest_dist
    src_dist="$(_resolve_client_web_dist_dir "$client_root")" || {
        log_error "私仓中未找到 web-dist/index.html（期望 riveredge-app-mobile/web-dist）"
        log_error "请先在有 Node 的环境执行 ./fast-deploy/build.mobile.web.sh 并推送到 kuaigeyun-client"
        return 1
    }
    dest_dist="$MOBILE_WEB_DIR"
    mkdir -p "$(dirname "$dest_dist")"
    rm -rf "$dest_dist"
    mkdir -p "$dest_dist"
    if ! cp -a "$src_dist/." "$dest_dist/"; then
        log_error "复制 H5 失败: $src_dist → $dest_dist"
        return 1
    fi
    [ -f "$dest_dist/index.html" ] || {
        log_error "安装后缺少 $dest_dist/index.html"
        return 1
    }
    log_ok "移动端 H5 已安装 → $dest_dist（Caddy /mobile）"
}

cmd_install_client_repo() {
    load_deploy_env
    local url path branch token
    url="$(_read_repo_url_or_default CLIENT_REPO_URL "$DEFAULT_CLIENT_REPO_URL")"
    path="$(read_deploy_env_value CLIENT_REPO_PATH || true)"
    [ -n "$path" ] || path="$(_client_default_repo_path)"
    branch="${GIT_BRANCH:-prod}"
    token="$(read_deploy_env_value CLIENT_GIT_TOKEN || true)"
    [ -n "$token" ] || token="$(read_deploy_env_value PRO_GIT_TOKEN || true)"

    _warn_missing_https_token "移动端 H5 仓" "$url" "$token" "CLIENT_GIT_TOKEN"
    set_deploy_env_value CLIENT_REPO_URL "$url"
    set_deploy_env_value CLIENT_REPO_PATH "$path"
    sync_sibling_git_repo "kuaigeyun-client" "$url" "$path" "$branch" "$token" || return 1
    set_deploy_env_value CLIENT_ENABLED "1"
    install_mobile_h5_from_client_repo "$path" || return 1
    log_ok "移动端 H5 源仓已同步: ${path}"
}

run_update_dev() {
    load_deploy_env
    if prompt_update_blue_green; then
        bg_run_update_dev || return 1
        if ! pidfile_alive "$LOGS_DIR/frontend.pid" 2>/dev/null; then
            start_frontend_dev || return 1
        else
            log_info "Vite 仍在运行，跳过前端重启（蓝绿 update）"
        fi
        return 0
    fi
    # SKIP_GIT_SYNC=1：调用方已 sync（如向导拉取后 reload 脚本）
    if [ "${SKIP_GIT_SYNC:-0}" != "1" ]; then
        sync_git_from_origin || return 1
    fi
    recompose_extension_apps_if_enabled || return 1
    cmd_stop_dev || return 1
    cmd_migrate || return 1
    record_deploy_release_metadata || return 1
    ensure_backend_restarted_for_release
    cmd_start_dev || return 1
    unset FORCE_BACKEND_RESTART
    log_ok "开发环境更新已完成"
}

run_update_prod() {
    load_deploy_env
    if prompt_update_blue_green; then
        bg_run_update_prod || return 1
        return 0
    fi
    if [ "${SKIP_GIT_SYNC:-0}" != "1" ]; then
        sync_git_from_origin || return 1
    fi
    if [ "${ALLOW_SERVER_BUILD:-0}" != "1" ] && [ "${WEB_DIST_SYNC_ON_UPDATE:-1}" = "1" ]; then
        log_info "同步静态前端发布仓 → ${FRONTEND_DIR}/dist …"
        sync_web_dist_from_repo || return 1
    elif [ "${ALLOW_SERVER_BUILD:-0}" = "1" ]; then
        log_info "本机构建模式：update 不从发布仓拉取，按需在本机构建"
    fi
    recompose_extension_apps_if_enabled || return 1
    prepare_workbuddy_mcp_for_prod_deploy || true
    cmd_stop_prod || return 1
    cmd_migrate || return 1
    cmd_ensure_frontend_dist || return 1
    if bg_enabled; then
        bg_sync_all_frontend_slots_from_dist || return 1
    fi
    record_deploy_release_metadata || return 1
    ensure_backend_restarted_for_release
    cmd_start_prod || return 1
    unset FORCE_BACKEND_RESTART
    log_ok "生产环境更新已完成"
}

cmd_update_dev() {
    run_update_dev || exit 1
    log_ok "开发环境已更新"
}

cmd_update_prod() {
    run_update_prod || exit 1
    log_ok "生产环境已更新"
}

# 生产机排查：为何公网 /mcp 仍返回 SPA 的 text/html
cmd_diag_workbuddy_mcp() {
    load_deploy_env
    local env_file port caddy_cfg
    env_file="$(workbuddy_mcp_env_file)"
    port="${WORKBUDDY_MCP_PORT:-8765}"
    caddy_cfg="$(caddy_resolved_config_path 2>/dev/null || echo "$CADDYFILE")"

    echo ""
    echo "======== WorkBuddy MCP 诊断（须在 Linux 生产机执行）========"
    echo "说明: 公网 curl /mcp 若为 text/html + Content-Length≈8904，表示 Caddy 未反代 Sidecar。"
    echo ""
    echo "DEPLOY_MODE=${DEPLOY_MODE:-（未设）}"
    echo "CADDY_DOMAIN=${CADDY_DOMAIN:-（空，无法自动启用 MCP）}"
    echo "WORKBUDDY_MCP_ENABLE=${WORKBUDDY_MCP_ENABLE:-0}"
    echo "PRO_REPO_PATH=${PRO_REPO_PATH:-（空，Sidecar 代码在 pro 仓 tools/workbuddy-mcp）}"
    echo "workbuddy-mcp.env → ${env_file}"
    if [ -f "$env_file" ]; then
        if workbuddy_mcp_env_filled; then
            echo "  OPEN_API_* / RIVEREDGE_BASE_URL: 已填齐"
        else
            echo "  OPEN_API_* / RIVEREDGE_BASE_URL: 未填齐 ← 不会自动启用 /mcp 反代"
        fi
    else
        echo "  文件不存在 ← 先 prod update 生成模板，再填写后第二次 update"
    fi
    if workbuddy_mcp_enabled; then
        echo "workbuddy_mcp_enabled: 是（将生成 Caddy handle /mcp*）"
    else
        echo "workbuddy_mcp_enabled: 否 ← 当前公网 /mcp 会走前端 index.html"
        echo "  启用条件: WORKBUDDY_MCP_ENABLE=1，或 prod + CADDY_DOMAIN + workbuddy-mcp.env 填齐"
    fi
    echo "生效 Caddy 配置: ${caddy_cfg}"
    if [ -f "$caddy_cfg" ]; then
        if grep -qE 'handle /mcp\*' "$caddy_cfg" 2>/dev/null; then
            echo "Caddy: 已含 handle /mcp*"
        elif grep -q 'WORKBUDDY_MCP_ENABLE=0' "$caddy_cfg" 2>/dev/null; then
            echo "Caddy: 仅占位注释（MCP 未启用）"
        else
            echo "Caddy: 无 /mcp 块 ← 可能未 pull 含模板的代码或未执行 update 重生 Caddyfile"
        fi
    else
        echo "Caddy: 配置文件不存在"
    fi
    if command -v curl >/dev/null 2>&1; then
        local sidecar_code
        sidecar_code="$(curl -s -o /dev/null -w '%{http_code}' -m 3 "http://127.0.0.1:${port}/mcp" 2>/dev/null || echo "000")"
        echo "本机 Sidecar http://127.0.0.1:${port}/mcp → HTTP ${sidecar_code}（000=未监听）"
    fi
    if command -v systemctl >/dev/null 2>&1; then
        if systemctl is-active --quiet "$SYSTEMD_WORKBUDDY_MCP_UNIT_NAME" 2>/dev/null \
            || sudo systemctl is-active --quiet "$SYSTEMD_WORKBUDDY_MCP_UNIT_NAME" 2>/dev/null; then
            echo "systemd ${SYSTEMD_WORKBUDDY_MCP_UNIT_NAME}: active"
        else
            echo "systemd ${SYSTEMD_WORKBUDDY_MCP_UNIT_NAME}: 非 active（install-service + update/start）"
        fi
    fi
    echo ""
    echo "推荐步骤:"
    echo "  1. cd 项目根 && git pull origin ${GIT_BRANCH:-prod}"
    echo "  2. 编辑 fast-deploy/config/workbuddy-mcp.env（OPEN_API_* + 租户 ID）"
    echo "  3. ./fast-deploy/deploy.sh prod update"
    echo "  4. 本机: curl -sI http://127.0.0.1:${port}/mcp  公网: curl -sI https://\${CADDY_DOMAIN}/mcp"
    echo "     成功时不应再是 text/html; charset=utf-8"
    echo "============================================================"
    echo ""
}

cmd_default() {
    cmd_wizard
}

fd_dispatch() {
    local cmd="${1:-}"
    shift || true
    case "$cmd" in
        check)     cmd_check ;;
        install)
            cmd_install
            log_info "install 仅安装系统依赖；完整部署请执行: ./fast-deploy/deploy.sh"
            ;;
        install-optional|install-opt|install_optional)
            cmd_install_optional_deps
            ;;
        configure) cmd_configure ;;
        migrate)   cmd_migrate ;;
        free-memory|free_memory) cmd_free_memory ;;
        setup-swap|setup_swap|swap) cmd_setup_swap ;;
        low-spec-mode|low_spec_mode|lowspec) cmd_low_spec_mode_cli "${1:-status}" ;;
        build)     cmd_build ;;
        start)
            if [ "$DEPLOY_MODE" = "dev" ]; then cmd_start_dev; else cmd_start_prod; fi
            ;;
        stop)
            if [ "$DEPLOY_MODE" = "dev" ]; then cmd_stop_dev; else cmd_stop_prod; fi
            ;;
        status)    cmd_status ;;
        update)
            if [ "$DEPLOY_MODE" = "dev" ]; then cmd_update_dev; else cmd_update_prod; fi
            ;;
        restart-backend)   cmd_restart_backend ;;
        restart-frontend)  cmd_restart_frontend ;;
        restart-worker)    cmd_restart_worker ;;
        restart-scheduler) cmd_restart_scheduler ;;
        restart-caddy)     cmd_restart_caddy ;;
        install-service)   cmd_install_service ;;
        uninstall-service) cmd_uninstall_service ;;
        pro-apps|install-pro|ext-apps)
            cmd_install_extension_apps "${1:-all}"
            ;;
        install-custom)
            cmd_install_extension_apps custom
            ;;
        install-web-dist|install-dist)
            cmd_install_web_dist_repo
            ;;
        install-aoci|aoci-install)
            cmd_install_aoci_repo
            ;;
        install-client|install-h5)
            cmd_install_client_repo
            ;;
        pro-apps-status|ext-apps-status)
            cmd_pro_apps_status
            ;;
        diag-workbuddy-mcp|workbuddy-mcp-diag)
            cmd_diag_workbuddy_mcp
            ;;
        wizard|""|deploy) cmd_wizard ;;
        *)
            log_error "未知命令: $cmd"
            echo "用法: wizard | check | install | configure | migrate | low-spec-mode [on|off|status] | setup-swap | free-memory | build | start | stop | status | update | restart-backend | restart-frontend | restart-worker | restart-scheduler | restart-caddy | diag-workbuddy-mcp | pro-apps [pro|custom|all] | install-custom | install-service | uninstall-service"
            exit 1
            ;;
    esac
}

# shellcheck source=lib/wizard.sh
source "$FAST_DEPLOY_DIR/lib/wizard.sh"

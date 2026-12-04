# fast-deploy 快速部署

统一部署入口，支持 **Linux** 与 **Windows（Git Bash）**。

**完整部署说明**（向导、运维、故障排查、Windows/Linux 分章）：[`docs/部署指南.md`](../docs/部署指南.md)。下文为速查摘要。

<div style="padding:12px 16px;margin:12px 0;background-color:#fffbe6;border:1px solid #ffe58f;border-left:4px solid #faad14;border-radius:4px;color:#614700;">
<strong style="color:#d48806;">⚠️ 预览说明</strong><br/>
当前版本仍在开发中，API 与数据库结构可能随版本变化，<strong>不适合作为正式生产环境</strong>长期运行。
</div>

<div style="padding:12px 16px;margin:12px 0;background-color:#fff2f0;border:1px solid #ffccc7;border-left:4px solid #ff4d4f;border-radius:4px;color:#434343;">
<strong style="color:#cf1322;">⛔ 部署建议</strong><br/>
<ol style="margin:8px 0 0 0;padding-left:20px;">
<li><strong>部署环境</strong>：<strong>建议在空白服务器或虚拟机</strong>上完成首次部署与升级验证；<strong>不建议</strong>在已运行生产业务的服务器上进行试装或试升级，以免对现有系统造成影响。</li>
<li><strong>生产环境部署</strong>：若必须在已有业务的服务器上执行安装、<code>update</code> 或数据库迁移，<strong style="color:#cf1322;">须先完成完整备份</strong>（PostgreSQL 全库、<code>riveredge-backend/.env</code>、<code>fast-deploy/config/deploy.env</code>、上传目录等），并验证备份可还原；<strong style="color:#cf1322;">未备份即操作，相关风险由部署方自行承担。</strong></li>
</ol>
</div>

## 推荐入口

```bash
cd riveredge
./fast-deploy/deploy.sh              # 生产 · 8 阶段向导
./fast-deploy/deploy.sh dev            # 开发模式
./fast-deploy/deploy.sh wizard         # 显式进入向导
```

子命令 `check / install / configure / migrate / build / start / stop / status / update` 可用于单步操作。

`update` / 向导安装会在 `riveredge-backend/.env` 写入发版元数据（`GIT_SHA`、`INSTALL_INSTANCE_ID`、`BUILD_GIT_REMOTE` 等），供构建来源展示与可选实例统计。详见 [`docs/telemetry-disclosure.md`](../docs/telemetry-disclosure.md)；关闭登记：`INSTALL_TELEMETRY_ENABLED=false`。

## 脚本对照

| 场景 | 命令 |
|------|------|
| **统一入口（推荐）** | [`deploy.sh`](deploy.sh) |
| **本地快速启动**（开发机一键起停） | [`launch.dev.sh`](launch.dev.sh)（加 `with-h5` 同时起手机 Expo Web） |
| **构建并发布 Web**（推 `kuaigeyun-dist` 同名分支，主仓只保留源码；dist 每个分支只保留最近 `WEB_DIST_KEEP_BUILDS`（默认 1）次发布） | `BUILD_WEB_SKIP_HISTORY_REWRITE=1 ./fast-deploy/build.web.sh` |
| **部署机同步 Web dist** | `./fast-deploy/deploy.sh install-web-dist`（`update` 默认自动同步） |
| **发布 AOCI 索引** | `./fast-deploy/publish.aoci.sh` → `kuaigeyun-aoci` |
| **推送主仓源码** | `./fast-deploy/push.sh [remote] [branch]`（默认只推源码） |
| **源码 + AOCI 一次推** | `PUSH_WITH_AOCI=1 ./fast-deploy/push.sh [remote] [branch]` |
| **完整 AOCI/Git SOP** | [`docs/aoci-git-push-sop.md`](../docs/aoci-git-push-sop.md) |
| **克隆后安装 AOCI** | `./fast-deploy/deploy.sh install-aoci` |
| **移动端 H5**（本地构建 → `web-dist`） | [`build.mobile.web.sh`](build.mobile.web.sh) |
| **部署机安装 H5**（拉私仓并部署到 Caddy `/mobile`） | `./fast-deploy/deploy.sh install-h5`（向导扩展应用 → `[3] 安装 H5`；**可选**，缺省不阻断主仓 install/update） |
| **专业/定制应用组装** | [`tools/workspace/compose.py`](tools/workspace/compose.py)（说明见 [`tools/workspace/README.md`](tools/workspace/README.md)） |
| Linux | [`linux/dev.sh`](linux/dev.sh) / [`linux/prod.sh`](linux/prod.sh) |
| Windows PowerShell | [`windows/dev.ps1`](windows/dev.ps1) / [`windows/prod.ps1`](windows/prod.ps1) |
| Windows 组件安装 | [`windows/install-component.ps1`](windows/install-component.ps1) |

## 环境要求（摘要）

Node.js 22+ · Python 3.12+（系统）/ 3.11（uv 虚拟环境）· uv · npm · PostgreSQL 15+ · Caddy（生产）。**无需 Redis**（Taskiq + PostgreSQL）。

## 默认端口

| 模式 | Web | API |
|------|-----|-----|
| 开发 | :8100（Vite） | :8200 |
| 生产（IP） | :8080（Caddy） | 经 Caddy `/api` |
| 生产（域名 + HTTPS） | :443（Caddy 自动证书） | 经 Caddy `/api` |

生产向导 / `configure` 会询问：**仅 IP** 或 **域名 + 自动 HTTPS**（写入 `deploy.env` 的 `CADDY_DOMAIN`、`CADDY_ENABLE_LETSENCRYPT`）。

## 版本渠道（开发版 `develop` / 生产版 `prod`）

`deploy.env` 的 **`GIT_BRANCH`** 决定本机装哪一版：`prod` = 生产版（稳定，只接收验证后合入的发布；**默认**，不配置即 prod），`develop` = 开发版（最新功能与修复，须主动选择）。主仓、前端产物仓 `kuaigeyun-dist`、`kuaigeyun-aoci`、专业包、定制包、H5 仓**统一跟随同一分支**。

- **选择**：向导「全新安装 / 更新系统」在部署模式之后询问（`1` 生产版，`2` 开发版）；随时可在 **[2] 修改配置 → 4) 版本渠道** 切换。回车=生产版；已主动选过 develop 的机器回车保持 develop
- **生效**：执行 `update`（向导 [3]）拉取对应分支的代码与前端产物；`status` 与向导首页显示当前渠道
- **发版**：在哪个分支构建就发到 dist 的同名分支——`prod` 发版为 `git checkout prod` → 合入已验证提交 → `./fast-deploy/build.web.sh` → `./fast-deploy/push.sh`
- **注意**：develop 上已执行的数据库迁移不会随切回 `prod` 回滚

存量服务器首次切换与完整说明见 [docs/部署指南.md](../docs/部署指南.md#版本渠道开发版-develop--生产版-prod)。

## 蓝绿部署（可选，`update` 零停机）

**每次 update 时选择**（默认传统 stop-start），无需事先写配置：

```bash
./fast-deploy/deploy.sh update          # 生产：提示 [0] 传统 / [1] 蓝绿，回车=传统
./fast-deploy/deploy.sh dev update      # 开发
```

向导 **[3] 更新系统** 同样会先确认模式（dev/prod），再询问更新方式。

非交互脚本默认传统；要蓝绿：`UPDATE_BLUE_GREEN=1 ./fast-deploy/deploy.sh update`

**`deploy.env` 的 `BLUE_GREEN_DEPLOY=1`** 影响 start/stop/status（无 state 文件时强制双槽位）。与低配模式互斥：

| 模式 | 蓝绿 |
|------|------|
| **一般模式**（`low-spec-mode off`） | `BLUE_GREEN_DEPLOY=1` + `UPDATE_BLUE_GREEN=1`；`update`（含运维台非交互）默认蓝绿 |
| **低配模式**（`low-spec-mode on`） | `BLUE_GREEN_DEPLOY=0`、`UPDATE_BLUE_GREEN=0`，清除 `blue-green.state`，`update` 固定传统 |

也可手动编辑 `fast-deploy/config/deploy.env` 中的 `BLUE_GREEN_DEPLOY=1`（高级用法）。

- **生产**：新 backend 在 inactive 端口就绪 → Caddy reload 切流量 → 原子切换 `dist-live` → 再停旧 backend
- **开发**：`:8200` dev API 代理固定入口，Vite 无需重启；backend 在 `8201`/`8202` 双槽切换

| 变量 | 默认 | 说明 |
|------|------|------|
| `BLUE_GREEN_DEPLOY` | `0` | `1` 时 start/stop 走双槽位；update 仍可在交互时选蓝绿 |
| `BACKEND_PORT_BLUE` | `8201` | 蓝槽 backend |
| `BACKEND_PORT_GREEN` | `8202` | 绿槽 backend |
| `WORKER_DRAIN_TIMEOUT` | `60` | Worker 优雅退出秒数 |

**关闭蓝绿（回到原先部署方式）**：设 `BLUE_GREEN_DEPLOY=0` → `./fast-deploy/deploy.sh stop` → `start`。无需改数据库。

`./fast-deploy/deploy.sh status` 在启用后会显示 active 槽位与健康状态。`launch.dev.sh` 不经过蓝绿逻辑；需蓝绿时请用 `./fast-deploy/deploy.sh dev`。

详细说明与回滚边界见上文 [蓝绿部署（可选）](#蓝绿部署可选update-零停机)。

## Windows 要点

- Git Bash 运行 `./fast-deploy/deploy.sh`；依赖安装走 PowerShell
- winget 不可用时自动 fallback（MSI / 官方安装包 / 便携版）
- 本地 PostgreSQL 迁移前自动安装 pgvector（`windows/install-pgvector.ps1`）；**须管理员权限**写入 `Program Files\PostgreSQL`
- Caddyfile 使用 `C:/...` 原生路径，避免静态资源 404

详细故障排查与运维命令见 `./fast-deploy/deploy.sh` 各子命令说明（`status` / `doctor` 等）。

---
title: AOCI 何时维护、提交什么、与构建推送顺序
slug: aoci-git-commit
status: active
domain: principle
when: 要不要跑 AOCI、每次提交是否 maintain、构建推送前索引、提不提 aoci.txt
keywords:
  - aoci
  - aoci_maintain
  - aoci_update_entry
  - 提交前先索引
  - 构建推送
  - 要不要跑 AOCI
  - 勿排除索引
  - baseline.json
standard: 改了托管对象才 maintain；正式资产随变更提交；构建推送前 tip 索引须已对齐
---

# AOCI 正式资产与 Git 提交

- 写入：2026-10-09；澄清「非每次 push 都跑」：2026-10-10
- 规则真源：`.cursor/rules/aoci-git-commit.mdc`、`.cursor/rules/build-push-aoci.mdc`
- MCP 绑仓：`features/aoci-mcp-three-repos.md`

## 何时读

- 「每次提交推送要不要跑 AOCI？」
- 「提交时不要带 / 要不要提 aoci」
- 交付收尾、`build.web.sh` 因未跟踪 `aoci*.txt` 失败
- Web / H5 / 工位构建推送前

## 一句话

**不是每次 `git push` 都要跑 AOCI 索引。**  
**git 入库 ≠ 进 AOCI 索引。** 改了本仓 AOCI **托管（index）对象** → 稳定后 **先** `aoci_maintain`（有候选再 `aoci_update_entry`）**再** `git commit`。未改托管对象、或仅改 exclude/observe 路径（如 `.cursor/memory/**`）可跳过 maintain。

正式索引发布在 **kuaigeyun-aoci**；主仓 Git 不再跟踪 `aoci.txt` 等。工作区由 `install-aoci` 同步，MCP 仍绑主仓根。

## git 入库 vs AOCI 索引

| 路径 | 进 git？ | 进 AOCI Code Entry？ | 推送时 maintain？ |
|------|----------|----------------------|-------------------|
| `riveredge-backend/`、`riveredge-frontend/src`、`fast-deploy/` 等业务/部署代码 | 是 | 是（托管） | **要**（改了才跑） |
| `.cursor/rules/*.mdc` | 是 | 是（行为规则，宜索引） | 改了才跑 |
| `.cursor/memory/**` 永久记忆库 | **是**（Agent 检索真源） | **否**（scope `exclude`） | **不要**为每篇笔记写 Entry |
| `.cursor/mcp.json` | 否 | 否 | — |

记忆库用 README 关键词路由 + Grep 阅读，不靠 AOCI Overview 扫笔记。Scope 规则：`project-exclude-cursor-memory`（`.aoci/config.json` managed_scope）。

## 要跑 maintain（强制）

| 场景 | 动作 |
|------|------|
| 改了受管源码/配置后的业务/发版提交 | 稳定后 **一次** `aoci_maintain` → 有候选则 `aoci_update_entry` → 源码 commit → **`publish.aoci.sh`** |
| 「web端构建推送」等 | 推送前索引须已对齐；先 `publish.aoci.sh`（若改了托管对象）再 `build.web.sh` |
| Agent 交付改了托管对象 | 收尾 maintain + **`publish.aoci.sh`**；用户未禁 AOCI 时 |

要点：

- **对象已最终稳定再 maintain**，勿每改一个文件就调一次
- 三仓各自 MCP：主仓 `aoci` / client `aoci-client` / pro `aoci-pro`，任务落哪仓调哪套
- 有候选时保留机器签发的 `source_sha256`、`candidate_id`、`code_batch_id`

## 可跳过 maintain

| 场景 | 说明 |
|------|------|
| 未改任何托管对象的纯说明性提交 | 可跳过 maintain / publish |
| 新克隆主仓 | `deploy.sh install-aoci` 拉 kuaigeyun-aoci |
| 用户明确禁止改 AOCI / `.aoci` | 服从，并报告索引与源码不一致 |

## 与「构建推送」的关系

AOCI → commit → **源码 `git push`** 是一条路径。  
**产物构建**（`build.web.sh` / H5 / 工位 pack）是另一条路径，仅当对应 UI 源变更时才做。

完整分流见 `principles/code-push-routing.md` 与规则 `build-push-aoci.mdc`。

有产物构建时顺序（不可颠倒）：

1. 源码改到稳定（不含 dist / 工位 `release/`）
2. AOCI：`maintain` →（候选）`update_entry` → 必要时 verify
3. 源码 `git commit`（主仓不含 aoci 正式文件）
4. `./fast-deploy/publish.aoci.sh` → kuaigeyun-aoci
5. 再跑**对应**产物脚本（Web → `build.web.sh`）

禁止：索引未 publish 就宣称发版完成；用「构建后再补索引」跳过。

## 应发布 / 主仓仍入库

**发布到 kuaigeyun-aoci**

- `aoci.txt`、`aoci.meta.txt`、`aoci.code.txt`、`.aoci/config.json`、`baseline.json`、`curation.json` 等

**主仓 Git**

- `AGENTS.md` aoci 块、`.aoci/.gitignore`（运行时边界）
- `fast-deploy/publish.aoci.sh`、`lib/aoci_repo.sh`

**勿进 Git / 勿手改**

- `.aoci/` lock、ledger、batch；工作区 `aoci*.txt` 为 install 副本

## 给人 vs 给 Agent

- **你本人**：小改可先提交业务；至少在发版 / 构建推送前对齐一次，避免脏索引挡干净树检查
- **Agent**：改了托管对象则收尾默认跑 maintain 并提交正式资产（除非你明确禁止）

## 入库约定（主仓）

根 `.gitignore` **不得**再写整夹 `.cursor/`。应放行 `.cursor/memory/**` 与 `.cursor/rules/**`，仅忽略本机 `mcp.json` 等。否则「永久记忆库」只在本机、进不了 git，与 `dev-memory-library.mdc` 冲突。

## 关联

- `.cursor/rules/aoci-git-commit.mdc`、`.cursor/rules/build-push-aoci.mdc`
- `features/aoci-mcp-three-repos.md`、`features/fast-deploy-scripts.md`
- Vault：`web-build-push-sop.md`

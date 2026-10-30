# AOCI 与 Git 推送 SOP

## 仓库职责（分仓）

工作区默认是**兄弟目录**（以本机实际路径为准，不必固定盘符）：

| 目录 | 职责 |
|------|------|
| `…/kuaigeyun` | **主仓**：业务源码、`fast-deploy`、文档。推送到 `kuaigeyun` 远端。 |
| `…/kuaigeyun-aoci` | **AOCI 正式仓**：`aoci.*`、`.aoci/`、`.cursor/` 等认知资产。推送到 `kuaigeyun-aoci` 远端。 |
| `…/kuaigeyun-client` | **终端源码仓**：H5/工位等；不把其中的同步副本当 AOCI 正式来源。 |
| `…/kuaigeyun-dist` | **前端产物仓**：仅由 `build.web.sh` 发布；主仓不长期塞 dist。 |

主仓工作区里的 AOCI 文件只是 MCP 运行所需的**同步副本**；正式发布以 `kuaigeyun-aoci` 为准。  
**禁止**把 AOCI 正式资产混进主仓 `git commit`。

## 当前推送逻辑（以脚本为准）

入口：`./fast-deploy/push.sh [remote] [branch]`（默认 `origin` + 当前分支）

1. 检查目标远端分支存在。
2. **源码工作区必须干净**（有未提交改动直接失败）。
3. **默认只推主仓源码**，不自动发 AOCI（不挡发版热路径）。
4. 仅当显式设置 `PUSH_WITH_AOCI=1` 时：先跑 `publish.aoci.sh`，成功后再 `git push` 主仓。
5. 任一仓失败即停止；不要手工「半推」另一仓凑合。

AOCI 单独发布（可延后）：

```bash
./fast-deploy/publish.aoci.sh [提交说明]
```

从正式仓恢复主仓同步副本：

```bash
./fast-deploy/deploy.sh install-aoci
```

## 标准交付顺序

1. `git pull --no-rebase`，确认当前分支与远端一致（或已处理冲突）。
2. 完成业务修改和最小验证。
3. **只提交主仓业务改动**（不含 AOCI 正式文件）。
4. 推送源码：

   ```bash
   ./fast-deploy/push.sh origin develop
   ```

5. 若本次改了受管对象、需要更新认知索引，再执行（可当晚或发版后）：

   ```bash
   # 先 aoci_maintain / aoci_update_entry 对齐，再：
   ./fast-deploy/publish.aoci.sh
   ```

   或源码与 AOCI 一次做完：

   ```bash
   PUSH_WITH_AOCI=1 ./fast-deploy/push.sh origin develop
   ```

6. **只有 PC 前端产物源发生变化**时，源码提交后再执行 `build.web.sh`；纯后端、部署脚本、文档或仅 AOCI 变化**不构建 Web**。
7. H5 / 工位端按各自仓与发布脚本处理；它们做的是产物发布，不替代主仓或 AOCI 推送。

## 停止条件

- 主仓有未提交或未跟踪的源码文件 → 先 commit 或清理，再推。
- AOCI `maintain` 返回 `blocked` / `stopped` / `recovery_pending`，或仍有 missing / stale / unbaselined / orphan → 先对齐再 `publish.aoci.sh`。
- 正式仓推送成功但主仓失败，或反过来 → 记下两个远端 HEAD，修好后重新走统一入口（`push.sh` 或分步 `publish.aoci.sh` + `push.sh`）。
- 需要强推、改写历史、跳过验证或手工改 AOCI 基线 → **必须人工确认**，不在自动 SOP 内执行。

## 完成判据

- 主仓与目标远端 HEAD 相同，工作区干净。
- 若本次发了 AOCI：`kuaigeyun-aoci` 与其远端 HEAD 相同，工作区干净。
- 主仓 AOCI 同步副本可用 `install-aoci` 从正式仓恢复；不以主仓是否跟踪 AOCI 文件为准。
- 若改了受管对象：AOCI Verify / Check / Guide 报告 aligned。

## 常见误区

| 误区 | 正确做法 |
|------|----------|
| 以为 `push.sh` 一定会推 AOCI | 默认只推源码；要一起推加 `PUSH_WITH_AOCI=1` |
| 把 AOCI 改动 commit 进主仓 | AOCI 只进 `kuaigeyun-aoci` |
| 路径写死 `D:\kuaigeyun-pro\…` | 以本机兄弟目录为准（如 `E:\IDEA_Project\CompanyXZL\…`） |
| 源码未推就构建 dist | 先主仓 commit + push，再按需 `build.web.sh` |

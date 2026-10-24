# AOCI 与 Git 推送 SOP

## 仓库职责

- `D:\kuaigeyun-pro\kuaigeyun`：主仓，提交业务源码和部署脚本。
- `D:\kuaigeyun-pro\kuaigeyun-aoci`：AOCI 唯一正式仓，提交 `aoci.*`、`.aoci/`、`.cursor/` 等认知资产。
- `D:\kuaigeyun-pro\kuaigeyun-client`：终端源码仓；不把其中的同步副本当作 AOCI 正式来源。
- 主仓工作区的 AOCI 文件只是 MCP 运行所需的同步副本，正式发布以 `kuaigeyun-aoci` 为准。

## 标准交付顺序

1. 先 `git pull --no-rebase`，确认当前分支与远端一致。
2. 完成业务修改和最小验证。
3. 若修改了 AOCI 管理对象，等源码稳定后只执行一次 `aoci_maintain`；有候选时按机器批次完成 `aoci_update_entry`，直到 Verify/Check/Guide 对齐。
4. 提交主仓源码。AOCI 不进入主仓提交。
5. 用统一入口推送：

   ```bash
   ./fast-deploy/push.sh origin develop
   ```

   该入口会先把当前 AOCI 正式资产提交并推送到 `kuaigeyun-aoci`，再推送主仓源码；任一仓推送失败都必须停止，不手工补推另一仓。

6. 只有 PC 前端产物源发生变化时，源码提交后再执行 `build.web.sh`；纯后端、部署脚本、文档或 AOCI 变化不构建 Web。
7. H5 与工位端按各自仓库的发布脚本处理；它们完成的是产物发布，不替代主仓 AOCI 发布。

## AOCI 维护入口

- 只发布已稳定的正式资产：`./fast-deploy/publish.aoci.sh`。
- 源码与 AOCI 一起推送：`./fast-deploy/push.sh [remote] [branch]`。
- 从正式仓恢复主仓同步副本：`./fast-deploy/deploy.sh install-aoci`。
- 禁止直接编辑 `aoci.txt`、`aoci.code.txt`、`.aoci/baseline.json` 规避治理状态。

## 停止条件

- 主仓有未提交或未跟踪源码文件。
- AOCI `maintain` 返回 `blocked`、`stopped`、`recovery_pending` 或仍有 missing/stale/unbaselined/orphan。
- 正式仓推送成功但主仓推送失败，或反过来：记录两个远端 HEAD，修复后重新执行统一入口。
- 需要强推、改写历史、跳过验证或手工修改 AOCI 基线时，必须人工确认，不在自动 SOP 内执行。

## 完成判据

- 主仓与目标远端 HEAD 相同且工作区干净。
- `kuaigeyun-aoci` 与其远端 HEAD 相同且工作区干净。
- 主仓 AOCI 同步副本可由 `install-aoci` 从正式仓恢复；不以主仓是否跟踪 AOCI 文件作为判断依据。
- 若本次改动了受管对象，AOCI Verify/Check/Guide 必须报告 aligned。

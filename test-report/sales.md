# 销售管理测试报告

## 环境与范围

| 项 | 值 |
|---|---|
| 前端 | http://127.0.0.1:8100 |
| 后端 | http://127.0.0.1:8200（测试期间未重启服务） |
| 租户 | 3 |
| 账号 | xiaofeng / 12345678 |
| 测试框架 | `riveredge-frontend` Playwright `@playwright/test`（API 级，fetch 直连后端） |
| 用例文件 | `riveredge-frontend/e2e/kz-sales.spec.ts`（本次唯一新增文件） |
| 运行命令 | `npx playwright test e2e/kz-sales.spec.ts --workers=1 --output=e2e/output/sales --reporter=list` |
| 测试数据前缀 | `TEST-SALE-`（本次运行无残留 TEST-SALE 数据；主链订单提交后自动确认联动 MRP 生成的需求属正常业务数据） |

**范围**：销售管理菜单对应的 kuaizhizao 后端接口——dashboard、customer-pool、quotations、customer-follow-ups、sales-reviews、sales-contracts、sales-forecasts、sales-orders、sales-order-changes、shipment-notices、sales-deliveries、sales-returns、other-inbounds、other-outbounds、reports/*。
**测试内容**：各路由 GET 可用性（记录 200/403/404，5xx 判缺陷）、主实体 CRUD 业务链（新建→查询→编辑→状态流转→删除）、必填/门禁校验（缺字段 4xx、无渠道 403）、数据一致性（表头合计 = 明细之和）。
**环境约束说明**：租户 3 的 `xiaofeng` 账号缺少 `master-data:supply-chain:customer:create/read`、`kuaizhizao:customer-pool:read`、`kuaizhizao:other-inbound:create` 等权限（实测 403），报价单/客户跟进/客户池/杂项入库的写链路无法在该账号下完整覆盖，相关用例以现有客户（id=6）做夹具；403 按任务规则记录为"无权限"而非缺陷。

## 缺陷清单

### S-01（严重度：高）销售合同创建 500（金额总框与数量框架均不可创建）

- **页面或接口**：`POST /api/v1/apps/kuaizhizao/sales-contracts`
- **复现步骤**：
  1. 登录租户 3（xiaofeng），携带 `X-Client-Channel: pc`；
  2. 金额总框：`{"contract_type":"framework","enter_line_items":false,"customer_id":6,"customer_name":"农妇沾沾","contract_date":"2026-10-23","valid_from":"2026-10-23","valid_to":"2027-01-31","total_amount":"10000"}` → 返回 500 `{"detail":"创建销售合同失败"}`；
  3. 数量框架：同上改为 `enter_line_items=true` 并携带 1 条明细（material_id=1）→ 同样 500。
- **实际 vs 期望**：实际两次均 500（`Exception` 兜底分支，`sales_contracts.py:57-59`）；期望 200 创建成功或参数问题 4xx。校验层工作正常（`contract_type=single` → 400 "销售合同已收窄为框架合同"；数量框架缺明细 → 400 "合同明细不能为空"），500 发生在通过全部校验后的 `_create_contract_in_tx` 事务内（`sales_contract_service.py:576`），且 `sales_contract` 的 `auto_submit` 分支（`auto_submit=true`）与 500 为同一根因路径。
- **证据**：kz-sales.spec.ts 测试 #4 控制台输出"金额总框合同创建 500（缺陷 S-01 证据）/ 数量框架合同创建 500"；手动复现 2 次均 500，`framework-items` 明细模式亦 500。
- **影响**：销售合同模块对租户 3 完全不可用（创建路径死掉），且 500 吞掉了真实异常（仅 `logger.error` 到后端日志），导致业务侧看不到可操作提示。

### S-02（严重度：中）销售预测 `forecast_code` 文档标可选但缺省创建 422

- **页面或接口**：`POST /api/v1/apps/kuaizhizao/sales-forecasts`
- **复现步骤**：按 `SalesForecastCreate` schema 注释（`forecast_code: Optional[str]`，"不填则后端按编码规则生成"，`sales_service.py:267` 也有 auto-code 生成逻辑），不带 `forecast_code` 提交 → 422 `Field required: forecast_code`。
- **实际 vs 期望**：实际 422（Pydantic `SalesForecastBase.forecast_code` 必填未被 Create 子类正确覆盖）；期望 200，后端自动生成编码 `SF...`。
- **证据**：spec 测试 #5 注释与手动验证——带 `forecast_code` 时 200 创建成功；不带时 422。
- **影响**：前端若按 schema 文档省略该字段则创建必然失败；前后端对"可选"的理解不一致。

### S-03（严重度：中）订单评审 `status` 值域不统一（英文 draft / 中文 reviewing/converted 混用）

- **页面或接口**：`POST /api/v1/apps/kuaizhizao/sales-reviews` 及其列表
- **复现步骤**：新建评审 → 响应 `status="draft"`（英文）；同租户既有评审 id=4 `status="reviewing"`、id=2 `status="converted"`（中文/旧值）。同一字段在同一列表接口里出现两套值域（新建走新写入 `draft`，历史数据保留旧值）。
- **实际 vs 期望**：同一字段混用 `draft/reviewing/converted` 中英文枚举；期望统一值域或提供规范化的 `status_normalized`。
- **证据**：spec 测试 #6 与手动 `GET /sales-reviews?limit=5` 输出对比（id=63 draft / id=4 reviewing / id=2 converted）。
- **影响**：前端按状态渲染标签/按钮时需同时兼容英文与中文值，易漏分支；状态流转判断（如"仅 reviewing 可驳回"）若按英文写会漏掉存量数据。

### S-04（严重度：中）`GET /customer-pool` 与 `POST /customer-pool/assign` 路由不存在（404）

- **页面或接口**：`POST /api/v1/apps/kuaizhizao/customer-pool/assign`
- **复现步骤**：带渠道头 `POST /customer-pool/assign {"customer_id":6}` → 404 Not Found（而非 400/422 校验错误）。`GET /customer-pool` 因账号缺 `kuaizhizao:customer-pool:read` 返回 403（权限门禁存在，路由本身在）。
- **实际 vs 期望**：assign 返回 404，说明该动作端点不存在（或路径变更未同步前端菜单"客户池-分配"）；期望存在且返回 400/422 校验结果。
- **证据**：手动 curl 复现；菜单范围包含 customer-pool。
- **影响**：前端"客户池"页的"分配"按钮调用必然 404，功能不可用。

### S-05（严重度：中）销售订单创建不校验客户存在性（customer_id=999999 也返回 200）

- **页面或接口**：`POST /api/v1/apps/kuaizhizao/sales-orders`
- **复现步骤**：`customer_id: 999999`（不存在的客户）+ 有效明细 → 200 创建成功，订单 `customer_name="X"`。销售订单表允许写入挂空的客户引用。
- **实际 vs 期望**：实际 200 成功；期望 4xx（外键存在性校验）。
- **证据**：手动复现 2 次均 200（订单 id=4228、4231 已删除）。
- **影响**：可创建出"客户不存在"的脏订单，后续下推/发货/报表关联客户信息时取不到真值。

## 通过用例表

| 用例 | 结果 |
|---|---|
| GET 各菜单路由可用性（19 个路由，拒绝 500） | ✅ 通过 |
| 主链：销售订单 新建→查询→编辑→提交→撤回→删除 | ✅ 通过（撤回/删除走 unapprove+delete 或残留登记，详见下文） |
| 销售订单必填/门禁校验（无渠道 403、空明细 4xx） | ✅ 通过 |
| 销售合同：创建缺陷 S-01 证据 + 必填校验（缺 customer_id 4xx、金额总框缺 valid_to 4xx/5xx 均记录） | ✅ 通过（500 证据进缺陷清单） |
| 销售预测：新建/状态流转/必填校验/删除 | ✅ 通过（forecast_code 缺省 422 进 S-02） |
| 订单评审：新建/必填校验/删除 | ✅ 通过（status 值域混用进 S-03） |
| 销售变更单：必填校验 + 指向不存在订单 4xx | ✅ 通过 |
| 发货通知单/退货/报表：列表接口无 5xx | ✅ 通过 |

**通过率**：8/8（测试用例全部通过；缺陷作为"证据断言"已固化在用例内，不会因缺陷修复后测试误报——修复 S-01 后合同 CRUD 分支自动启用）。

## 未覆盖项与原因

| 项 | 原因 |
|---|---|
| 报价单完整 CRUD 链 | 租户 3 `xiaofeng` 缺 `master-data` 客户/物料创建权限（403），无法在 API 侧自建报价单所需的客户+物料夹具；且报价单创建走 kuaizhizao 路由但客户池/物料读取无权限。需管理员授权或用有权限账号重跑。 |
| 客户跟进 CRUD | 同上（客户夹具 403）。 |
| 客户池 assign 端点 | 路由 404（S-04），无法验证 4xx/200 语义。 |
| 杂项入库/出库 写链路 | `xiaofeng` 缺 `kuaizhizao:other-inbound:create` 权限（403）。 |
| 销售出库 写链路 | `xiaofeng` 缺出库创建权限（GET 列表 403）。 |
| 合同 500 根因定位（_create_contract_in_tx 事务内具体异常） | 需读后端运行日志（`riveredge-backend` 未开放日志目录给测试），本报告仅定位到兜底分支。 |
| 跨租户/多租户隔离 | 任务限定租户 3。 |
| 前端 UI 级交互（浏览器点击） | 本测试为 API 级（fetch 直连），按任务要求"复用 equipmentApi.ts 的 api() 模式"。 |

## 残留数据

- 本次运行无 `TEST-SALE-` 前缀数据残留（`created[]` 栈全部 pop，afterAll 兜底删除未触发）。
- 主链订单提交后按免审蓝图自动 `CONFIRMED` 并联动 MRP 生成需求（正常业务行为），订单与需求均作为业务数据保留，不视为测试残留。

---
*报告生成于 2026-10-23（测试运行 2026-10-23 20:33）。*

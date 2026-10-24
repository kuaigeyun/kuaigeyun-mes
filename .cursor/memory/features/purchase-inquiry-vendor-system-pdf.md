---
title: 采购询价按供应商生成系统 PDF
slug: purchase-inquiry-vendor-system-pdf
status: delivered
domain: kuaizhizao-purchase
when: 改采购询价新建/保存/发布附件、系统询价单 PDF、附件中心 kind=system 时
keywords:
  - 采购询价
  - 系统附件
  - purchase_inquiry_vendor
  - purchase_inquiry_vendor_pdf
  - 发布询价
  - 新建询价
  - 按供应商生成
  - 盖章
standard: create/update/publish → _sync_vendor_system_attachments → PDF → attachments kind=system
---

# 采购询价按供应商生成系统 PDF

## 目标

**新建或草稿保存**时（已有受邀供应商），按供应商份数生成固定版式询价单 PDF，进入附件中心，供下载盖章；支持预览、下载、再上传人工附件。发布时再同步一遍后改状态。

## 何时读 / 禁止另起

- 何时读：询价附件自动生成、系统附件不可删、上传盖章回传
- 禁止：另起「文档附件」Tab；登记打印模板码 `PURCHASE_INQUIRY_PRINT`；打开附件中心时懒生成；失败静默空附件；仅发布才生成（业务要求新建即有）

## 标准入口

| 层 | 标准 |
|----|------|
| BE 同步 | `PurchaseInquiryService._sync_vendor_system_attachments` |
| BE 生成 | `purchase_inquiry_vendor_pdf.generate_purchase_inquiry_vendor_attachments` |
| BE 新建/草稿保存 | `create_inquiry` / `update_inquiry` 事务提交后 sync（无供应商则只清系统附件） |
| BE 仅改附件 | 草稿 `model_fields_set <= {attachments}`：保留系统条目 + 合并人工，**不**重跑 PDF |
| BE 发布 | `publish_inquiry`：先 sync（require_vendors）再改 `QUOTING` |
| FE 附件中心 | `DocumentAttachmentCenterPane` + `isSystemDocumentAttachment` |
| FE 回填 | `mapAttachmentsToUploadList` 须带 `kind/source/supplier_id` |

## 关键文件

| 角色 | 路径 |
|------|------|
| PDF | `riveredge-backend/src/apps/kuaizhizao/services/purchase_inquiry_vendor_pdf.py` |
| 服务 | `.../services/purchase_inquiry_service.py` |
| 附件中心透传 | `document_attachment_center_service.py`、`schemas/document_relation.py` |
| FE 门禁 | `DocumentAttachmentCenterPane.tsx`、`documentAttachments.ts` |

## 扩展点

1. attachments JSON：`kind=system` + `source=purchase_inquiry_vendor` + `supplier_id`
2. 版式只改 `build_vendor_inquiry_html`

## 踩坑

- 新建：事务内只落人工附件，事务外 sync，避免 PDF 半成功回滚难
- 发布：必须先 sync 成功再改 `QUOTING`
- 编辑回填若丢 `kind/source`，保存会把系统附件当成人造；服务端仍会 keep_manual + 重生成，但仅改附件路径依赖标记

## 关联

- `features/purchase-inquiry-demand-party.md`
- 更新日志 `purchase-inquiry-create-system-pdf-r01`

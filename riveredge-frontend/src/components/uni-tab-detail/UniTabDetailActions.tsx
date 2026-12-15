/**
 * UniTabDetail 标准顶栏操作：编辑 → 下推（单据专属）→ 删除 → 提交 → 审核 → 打印。
 * 顺序与销售订单详情顶栏一致。不可操作的按钮直接不出现，不置灰。
 * 动作逻辑复杂的单据（如销售订单的下推预览）自己写整组操作，不必用本件。
 */

import React from 'react';
import { Button, Space } from 'antd';
import { DeleteOutlined, EditOutlined, PrinterOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { ActionConfirmPopconfirm } from '../action-confirm';
import { UniBatchMenuButton, type UniBatchMenuItem } from '../uni-batch';
import { useKuaizhizaoPrintModal } from '../../apps/kuaizhizao/hooks/useKuaizhizaoPrintModal';

export interface UniTabDetailPrintAction {
  documentType: string;
  documentId: number;
  disabled?: boolean;
  /** 下载打印件时的文件名；不传由打印模板定 */
  pdfDownloadFilename?: string;
  /** 预览确认打印后（报价单等记打印次数） */
  onAfterPrint?: () => void | Promise<void>;
  /** 实际出纸/下载后（销售订单等记打印次数） */
  onPrinted?: () => void | Promise<void>;
}

export interface UniTabDetailActionsProps {
  /** 点「编辑」；不可编辑（editDisabled）时不出按钮。不传不出按钮 */
  onEdit?: () => void;
  editDisabled?: boolean;
  /** 编辑与删除之间的单据专属按钮（如下推） */
  push?: React.ReactNode;
  /** 点「删除」（外面已做过二次确认）；不可删除时不出按钮。不传不出按钮 */
  onDelete?: () => void;
  deleteDisabled?: boolean;
  deleteTitle?: React.ReactNode;
  deleteDescription?: React.ReactNode;
  /** 「提交」「审核」下拉的当前单据（单张单据的 id） */
  selectedKeys?: React.Key[];
  /** 「提交」下拉的菜单项；全部不可用时整个下拉不出 */
  submitMenuItems?: UniBatchMenuItem[];
  /** 「审核」下拉的菜单项（组件会自动追加「审核详情」）；不传不出 */
  auditMenuItems?: UniBatchMenuItem[];
  /** 其余工作流按钮（单据自己的工作流控件、审核弹窗等），排在提交 / 审核之后 */
  workflow?: React.ReactNode;
  /** 打印；不可打印（disabled）时不出按钮。不传不出按钮 */
  print?: UniTabDetailPrintAction | null;
  /** 其余单据专属按钮，排在最后 */
  children?: React.ReactNode;
}

export function UniTabDetailActions({
  onEdit,
  editDisabled = false,
  push,
  onDelete,
  deleteDisabled = false,
  deleteTitle,
  deleteDescription,
  selectedKeys = [],
  submitMenuItems,
  auditMenuItems,
  workflow,
  print,
  children,
}: UniTabDetailActionsProps) {
  const { t } = useTranslation();
  const { openPrint, PrintModal } = useKuaizhizaoPrintModal({
    onAfterPrint: print?.onAfterPrint,
    onPrinted: print?.onPrinted,
  });

  const showSubmit = Boolean(submitMenuItems?.length) && !submitMenuItems!.every((item) => item.disabled === true);

  return (
    <>
      <Space size="small" wrap style={{ marginLeft: 'auto' }}>
        {onEdit && !editDisabled ? (
          <Button icon={<EditOutlined />} onClick={onEdit}>
            {t('common.edit')}
          </Button>
        ) : null}
        {push}
        {onDelete && !deleteDisabled ? (
          <ActionConfirmPopconfirm
            title={deleteTitle ?? t('common.confirmDelete')}
            description={deleteDescription}
            okType="danger"
            onConfirm={onDelete}
          >
            <Button danger icon={<DeleteOutlined />}>
              {t('common.delete')}
            </Button>
          </ActionConfirmPopconfirm>
        ) : null}
        {showSubmit ? (
          <UniBatchMenuButton
            selectedRowKeys={selectedKeys}
            menuItems={submitMenuItems!}
            buttonText={t('common.submit')}
          />
        ) : null}
        {auditMenuItems?.length ? (
          <UniBatchMenuButton
            selectedRowKeys={selectedKeys}
            menuItems={auditMenuItems}
            buttonText={t('components.uniAction.audit')}
          />
        ) : null}
        {workflow}
        {print && !print.disabled ? (
          <Button
            icon={<PrinterOutlined />}
            onClick={() =>
              openPrint({
                documentType: print.documentType,
                documentId: print.documentId,
                pdfDownloadFilename: print.pdfDownloadFilename,
              })
            }
          >
            {t('components.uniAction.print')}
          </Button>
        ) : null}
        {children}
      </Space>
      {PrintModal}
    </>
  );
}

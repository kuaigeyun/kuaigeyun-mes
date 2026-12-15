import React, { useEffect, useMemo, useState } from 'react';

import {

  Modal,

  Typography,

  Space,

  Tag,

  Input,

  Spin,

  Button,

  Empty,

  Row,

  Col,

  Divider,

  Descriptions,

  theme,

  Flex,

  Alert,
  Radio,
  message,

} from 'antd';

import {

  AuditOutlined,

  CheckCircleOutlined,

  CloseCircleOutlined,

  RollbackOutlined,

  UserOutlined,

  ClockCircleOutlined,

} from '@ant-design/icons';

import { getApprovalStatus, type ApprovalStatusResponse } from '../../services/approvalInstance';
import { getEditableFields, type EditableFieldOption } from '../../services/approvalProcess';
import {
  AuditInlineEditableFields,
  buildAuditDocumentUpdates,
  resolveEditableFieldKeys,
} from './auditInlineEditableFields';
import { DOCUMENT_STATUS_SEMANTIC_COLOR } from '../../constants/documentStatusColors';
import { MarkerTag, StatusTag } from '../../constants/statusBadges';
import { resolveAuditFlowExecutePermission } from '../../utils/auditFlowViewerGate';
import { MODAL_ISOLATE_POINTER_PROPS } from '../../utils/modalEventIsolation';
import { MODAL_CONFIG } from '../layout-templates/constants';
import ApprovalFlowPreview from './ApprovalFlowPreview';
import { formatApprovalExecutionComment } from './formatApprovalExecutionComment';
import UniAuditAdvancedActionModal, { type AdvancedActionState } from './UniAuditAdvancedActionModal';
import type { UniAuditAction } from './types';
import { documentCodeFromInstanceTitle } from './resolveRecordDocumentCode';
import { getSessionCurrentUser } from '../../utils/sessionCurrentUser';
import { isAdminBypass, resolveUserForMenuPermission } from '../../utils/permission';
import { useAdminRevokeAllDocuments } from '../../hooks/useAdminRevokeAllDocuments';
import { formatDateTimeBySiteSetting } from '../../utils/format';
import { useTranslation } from 'react-i18next';
import type { GlobalToken } from 'antd/es/theme/interface';



const { useToken } = theme;

const { Text, Title } = Typography;



export interface UniAuditHubAction {

  action: UniAuditAction;

  title: string;

  canExecute: boolean;

  danger?: boolean;

  primary?: boolean;

  /** 不可执行时的原因（如非当前节点待办人）；优先于通用「无权限」提示 */
  disabledReason?: string;

  /**
   * 模块 RBAC 是否允许该动作。弹窗内用 live viewer_actions 再裁剪执行权。
   * 缺省回退 canExecute（兼容旧调用）。
   */
  rbacAllowed?: boolean;

}



interface UniAuditModalProps {

  open: boolean;

  mode?: 'action' | 'hub';

  action?: UniAuditAction;

  entityName: string;

  /** 业务单号（采购申请号等）；缺省时可从 flowStatus.instance.title 兜底 */
  documentCode?: string;

  actionTitle?: string;

  actionDescription?: string;

  entityType?: string;

  entityId?: number;

  /** 审核 node_key；同 entity 多业务类型时用于草稿预览定位流程 */
  auditNodeKey?: string;

  canExecute?: boolean;

  hubActions?: UniAuditHubAction[];

  /** 模块审核 RBAC；列表未带出 approve 项时 reinject 仍须按此门禁 */
  rbacAllowed?: boolean;

  hubTitle?: string;

  onCancel: () => void;

  onConfirm?: (reason?: string, payload?: Record<string, unknown>) => Promise<void>;

  /**
   * 执行审核动作。返回 true 表示流程仍 pending、弹窗应保持打开并刷新状态
   * （多级审核同一人连续审下一级）。
   */
  onAction?: (
    action: UniAuditAction,
    reason?: string,
    payload?: Record<string, unknown>,
  ) => Promise<boolean | void>;

}



const ACTION_TAG_COLOR: Partial<Record<UniAuditAction, string>> = {

  submit: 'blue',

  withdraw: 'orange',

  approve: 'green',

  reject: 'red',

  revoke: 'volcano',

  transfer: 'cyan',

  add_sign: 'geekblue',

  delegate: 'lime',

  urge: 'gold',

  edit: 'volcano',

};



const NODE_STATUS_LABEL: Record<string, { color: string; text: string }> = {

  pending: { color: DOCUMENT_STATUS_SEMANTIC_COLOR.active, text: '进行中' },

  approved: { color: DOCUMENT_STATUS_SEMANTIC_COLOR.success, text: '已通过' },

  rejected: { color: DOCUMENT_STATUS_SEMANTIC_COLOR.danger, text: '已驳回' },

  waiting: { color: DOCUMENT_STATUS_SEMANTIC_COLOR.muted, text: '待到达' },

  /** 条件未走分支：从未进入，区别于空审批人「已跳过」、尚未轮到「待到达」 */
  not_triggered: { color: DOCUMENT_STATUS_SEMANTIC_COLOR.muted, text: '未触发' },

  skipped: { color: DOCUMENT_STATUS_SEMANTIC_COLOR.pending, text: '已跳过' },

};

function resolveNodeExecutionCardStyle(
  status: string,
  token: GlobalToken,
): { border: string; background: string } {
  switch (status) {
    case 'approved':
      return {
        border: `1px solid ${token.colorSuccessBorder}`,
        background: token.colorSuccessBg,
      };
    case 'rejected':
      return {
        border: `1px solid ${token.colorErrorBorder}`,
        background: token.colorErrorBg,
      };
    case 'pending':
      return {
        border: `1px solid ${token.colorPrimary}`,
        background: token.colorPrimaryBg,
      };
    case 'skipped':
      return {
        border: `1px solid ${token.colorWarningBorder}`,
        background: token.colorWarningBg,
      };
    case 'not_triggered':
      return {
        border: `1px solid ${token.colorBorderSecondary}`,
        background: token.colorFillAlter,
      };
    case 'waiting':
    default:
      return {
        border: `1px solid ${token.colorBorderSecondary}`,
        background: token.colorFillAlter,
      };
  }
}



const EXECUTION_ACTION_LABEL: Record<string, string> = {
  approve: '审核',
  approved: '审核',
  reject: '驳回',
  rejected: '驳回',
  cancel: '撤回提交',
  cancelled: '撤回提交',
  canceled: '撤回提交',
  transfer: '转交',
  transferred: '转交',
  withdraw: '撤回提交',
  withdrawn: '撤回提交',
  revoke: '撤销审核',
  revoked: '撤销审核',
  submit: '提交',
  submitted: '提交',
  pending: '待处理',
  unknown: '未知操作',
};

/** 执行动作徽章色：走单据语义色板，禁止 antd 预设 green/red（偏艳） */
const EXECUTION_ACTION_TAG_COLOR: Record<string, string> = {
  approve: DOCUMENT_STATUS_SEMANTIC_COLOR.success,
  approved: DOCUMENT_STATUS_SEMANTIC_COLOR.success,
  审核通过: DOCUMENT_STATUS_SEMANTIC_COLOR.success,
  reject: DOCUMENT_STATUS_SEMANTIC_COLOR.danger,
  rejected: DOCUMENT_STATUS_SEMANTIC_COLOR.danger,
  驳回: DOCUMENT_STATUS_SEMANTIC_COLOR.danger,
  cancel: DOCUMENT_STATUS_SEMANTIC_COLOR.pending,
  cancelled: DOCUMENT_STATUS_SEMANTIC_COLOR.pending,
  canceled: DOCUMENT_STATUS_SEMANTIC_COLOR.pending,
  withdraw: DOCUMENT_STATUS_SEMANTIC_COLOR.pending,
  withdrawn: DOCUMENT_STATUS_SEMANTIC_COLOR.pending,
  撤回: DOCUMENT_STATUS_SEMANTIC_COLOR.pending,
  撤回提交: DOCUMENT_STATUS_SEMANTIC_COLOR.pending,
  recall_own: DOCUMENT_STATUS_SEMANTIC_COLOR.pending,
  撤回本级: DOCUMENT_STATUS_SEMANTIC_COLOR.pending,
  revoke: DOCUMENT_STATUS_SEMANTIC_COLOR.danger,
  revoked: DOCUMENT_STATUS_SEMANTIC_COLOR.danger,
  撤销审核: DOCUMENT_STATUS_SEMANTIC_COLOR.danger,
  submit: DOCUMENT_STATUS_SEMANTIC_COLOR.active,
  submitted: DOCUMENT_STATUS_SEMANTIC_COLOR.active,
  提交: DOCUMENT_STATUS_SEMANTIC_COLOR.active,
  transfer: DOCUMENT_STATUS_SEMANTIC_COLOR.active,
  transferred: DOCUMENT_STATUS_SEMANTIC_COLOR.active,
  转交: DOCUMENT_STATUS_SEMANTIC_COLOR.active,
  condition_route: DOCUMENT_STATUS_SEMANTIC_COLOR.active,
  condition: DOCUMENT_STATUS_SEMANTIC_COLOR.active,
  条件分支: DOCUMENT_STATUS_SEMANTIC_COLOR.active,
  pending: DOCUMENT_STATUS_SEMANTIC_COLOR.muted,
  unknown: DOCUMENT_STATUS_SEMANTIC_COLOR.muted,
};

/** 结果类动作用 StatusTag（solid），信息类动作用 MarkerTag（filled） */
const EXECUTION_ACTION_STATUS_SOLID = new Set([
  'approve',
  'approved',
  '审核通过',
  'reject',
  'rejected',
  '驳回',
  'revoke',
  'revoked',
  '撤销审核',
]);

function formatDateTime(value?: string | null): string {
  return formatDateTimeBySiteSetting(value ?? null);
}

function formatExecutionAction(action?: string | null, actionLabel?: string | null): string {
  if (actionLabel) return actionLabel;
  const key = String(action ?? '').trim().toLowerCase();
  return EXECUTION_ACTION_LABEL[key] || '未知操作';
}

function resolveExecutionActionColorKey(
  action?: string | null,
  actionLabel?: string | null,
): string {
  const rawAction = String(action ?? '').trim();
  const rawLabel = String(actionLabel ?? '').trim();
  // 英文码用小写查；中文文案保持原样（表内有中文键）
  const candidates = [
    rawAction.toLowerCase(),
    rawAction,
    rawLabel.toLowerCase(),
    rawLabel,
  ].filter(Boolean);
  for (const key of candidates) {
    if (key in EXECUTION_ACTION_TAG_COLOR) return key;
  }
  return 'unknown';
}

function getExecutionActionTagColor(
  action?: string | null,
  actionLabel?: string | null,
): string {
  const key = resolveExecutionActionColorKey(action, actionLabel);
  return EXECUTION_ACTION_TAG_COLOR[key] ?? DOCUMENT_STATUS_SEMANTIC_COLOR.muted;
}

function isExecutionActionStatusSolid(
  action?: string | null,
  actionLabel?: string | null,
): boolean {
  const key = resolveExecutionActionColorKey(action, actionLabel);
  return EXECUTION_ACTION_STATUS_SOLID.has(key);
}

function AuditMetaLabel({
  icon,
  children,
  color,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
  color?: string;
}) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        color,
        lineHeight: 1.5,
        whiteSpace: 'nowrap',
      }}
    >
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          fontSize: 14,
          lineHeight: 1,
        }}
      >
        {icon}
      </span>
      <span>{children}</span>
    </span>
  );
}

function AuditHubDetailPanel({

  entityName,

  documentCode,

  flowStatus,

  flowLoading,

  /** Modal zoom 动画结束后再挂载 React Flow，避免父级 transform 导致连线偏移 */
  flowCanvasReady = false,

  hideDocumentHeading = false,

}: {

  entityName: string;

  documentCode?: string;

  flowStatus: ApprovalStatusResponse | null;

  flowLoading: boolean;

  flowCanvasReady?: boolean;

  hideDocumentHeading?: boolean;

}) {

  const { token } = useToken();

  const process = flowStatus?.process;

  const instance = flowStatus?.instance;

  const nodesOverview = flowStatus?.nodes_overview ?? [];

  const resolvedDocumentCode =
    String(documentCode || '').trim() || documentCodeFromInstanceTitle(instance?.title);



  if (flowLoading) {

    return (

      <div style={{ textAlign: 'center', padding: 48 }}>

        <Spin />

      </div>

    );

  }



  return (
    <Row
      className="uni-audit-hub-panel"
      gutter={16}
      wrap={false}
      align="stretch"
      style={{ minHeight: 0 }}
    >

      <Col
        flex="0 0 44%"
        style={{
          minWidth: 0,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          alignSelf: 'stretch',
          overflow: 'hidden',
        }}
      >

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            minHeight: 0,
            gap: 12,
            overflow: 'hidden',
          }}
        >

          <div style={{ flex: '0 0 auto' }}>

            <Title level={5} style={{ margin: 0 }}>

              {process?.name || '未绑定审批流程'}

            </Title>

          </div>

          <div style={{ height: 'min(360px, calc(100vh - 240px))', minHeight: 160, overflow: 'hidden' }}>
            {flowCanvasReady ? (
              <ApprovalFlowPreview
                graph={process?.nodes}
                nodesOverview={nodesOverview}
                height="100%"
              />
            ) : null}
          </div>

          {!process?.nodes?.nodes?.length && (

            <Text type="secondary">暂无流程图配置</Text>

          )}

        </div>

      </Col>



      <Col
        flex="1"
        style={{
          minWidth: 0,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          borderLeft: `1px solid ${token.colorBorderSecondary}`,
          paddingLeft: 16,
          overflow: 'hidden',
        }}
      >

        <div style={{ flex: '0 0 auto' }}>

          {hideDocumentHeading ? null : (
            <Title level={5} style={{ margin: 0 }}>
              {resolvedDocumentCode ? `${entityName} ${resolvedDocumentCode}` : entityName}
            </Title>
          )}

          <Descriptions
            column={2}
            size="small"
            colon={false}
            styles={{
              label: {
                paddingRight: 8,
                verticalAlign: 'middle',
                whiteSpace: 'nowrap',
              },
              content: {
                verticalAlign: 'middle',
              },
            }}
          >

            <Descriptions.Item
              label={
                <AuditMetaLabel icon={<UserOutlined />} color={token.colorTextSecondary}>
                  发起人员
                </AuditMetaLabel>
              }
            >

              {instance?.submitter_name || '-'}

            </Descriptions.Item>

            <Descriptions.Item
              label={
                <AuditMetaLabel icon={<ClockCircleOutlined />} color={token.colorTextSecondary}>
                  发起时间
                </AuditMetaLabel>
              }
            >

              {formatDateTime(instance?.submitted_at)}

            </Descriptions.Item>

          </Descriptions>



          <Divider style={{ margin: '8px 0' }} />



          <Text strong>节点执行记录</Text>
        </div>

          {nodesOverview.length === 0 ? (

            <Text type="secondary">暂无审批节点</Text>

          ) : (

            <div
              className="uni-audit-hub-scroll"
              style={{
                flex: 1,
                minHeight: 0,
                overflow: 'auto',
                marginTop: 12,
                paddingRight: 2,
              }}
            >

            <Space orientation="vertical" size={12} style={{ width: '100%' }}>

              {nodesOverview.map((node) => {

                const statusMeta = NODE_STATUS_LABEL[node.status] || NODE_STATUS_LABEL.waiting;
                const cardStyle = resolveNodeExecutionCardStyle(node.status, token);

                return (

                  <div

                    key={node.node_id}

                    style={{

                      padding: 12,

                      borderRadius: token.borderRadiusLG,

                      border: cardStyle.border,

                      background: cardStyle.background,

                    }}

                  >

                    <Space style={{ width: '100%', justifyContent: 'space-between' }} wrap>

                      <Text strong>{node.label}</Text>

                      <StatusTag color={statusMeta.color}>{statusMeta.text}</StatusTag>

                    </Space>



                    {node.eligible_approvers.length > 0 && (

                      <Flex align="flex-start" gap={8} style={{ marginTop: 10 }}>

                        <Text type="secondary" style={{ fontSize: 12, flexShrink: 0, lineHeight: '22px' }}>

                          可审核人员

                        </Text>

                        <Flex wrap gap={12} style={{ flex: 1, minWidth: 0 }}>

                          {node.eligible_approvers.map((u) => (

                            <span
                              key={u.user_id}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                fontSize: 13,
                                lineHeight: '22px',
                                color: token.colorText,
                              }}
                            >

                              <UserOutlined style={{ fontSize: 12, color: token.colorTextSecondary }} />

                              {u.name}

                            </span>

                          ))}

                        </Flex>

                      </Flex>

                    )}



                    {node.executions.length > 0 ? (

                      <div style={{ marginTop: 8, fontSize: 12 }}>

                        {node.executions.map((ex, idx) => {
                          const displayComment = formatApprovalExecutionComment(ex.comment);
                          return (
                          <div key={`${node.node_id}-ex-${idx}`} style={{ marginBottom: 4 }}>

                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                width: '100%',
                              }}
                            >

                              <Text style={{ fontWeight: 500 }}>

                                {ex.action_by_name || ex.action_by || '系统'}

                              </Text>

                              {isExecutionActionStatusSolid(ex.action, ex.action_label) ? (
                                <StatusTag
                                  color={getExecutionActionTagColor(ex.action, ex.action_label)}
                                  style={{ cursor: 'default', pointerEvents: 'none', marginInlineEnd: 0 }}
                                >
                                  {formatExecutionAction(ex.action, ex.action_label)}
                                </StatusTag>
                              ) : (
                                <MarkerTag
                                  color={getExecutionActionTagColor(ex.action, ex.action_label)}
                                  style={{ cursor: 'default', pointerEvents: 'none' }}
                                >
                                  {formatExecutionAction(ex.action, ex.action_label)}
                                </MarkerTag>
                              )}

                              <Text type="secondary" style={{ marginLeft: 'auto', flexShrink: 0 }}>

                                {formatDateTime(ex.action_at)}

                              </Text>

                            </div>

                            {displayComment ? (
                              <div>
                                <Text type="secondary">{displayComment}</Text>
                              </div>
                            ) : null}

                            {ex.field_changes && ex.field_changes.length > 0 && (

                              <ul style={{ margin: '4px 0 0', paddingLeft: 16, color: token.colorTextSecondary }}>

                                {ex.field_changes.map((fc, fi) => (

                                  <li key={fi}>

                                    {fc.label || fc.field}：{fc.from || '-'} → {fc.to || '-'}

                                  </li>

                                ))}

                              </ul>

                            )}

                          </div>
                          );
                        })}

                      </div>

                    ) : (

                      <Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 8 }}>

                        暂无执行记录

                      </Text>

                    )}

                  </div>

                );

              })}

            </Space>

            </div>

          )}

      </Col>

    </Row>
  );

}



export const UniAuditModal: React.FC<UniAuditModalProps> = ({

  open,

  mode = 'action',

  action,

  entityName,

  documentCode,

  actionTitle,

  actionDescription,

  entityType,

  entityId,

  auditNodeKey,

  canExecute = true,

  hubActions = [],

  rbacAllowed: rbacAllowedProp,

  hubTitle = '审核',

  onCancel,

  onConfirm,

  onAction,

}) => {

  const { t } = useTranslation();
  const [reason, setReason] = useState('');

  const [confirming, setConfirming] = useState(false);

  const [busyAction, setBusyAction] = useState<UniAuditAction | null>(null);

  const [flowLoading, setFlowLoading] = useState(false);

  const [flowStatus, setFlowStatus] = useState<ApprovalStatusResponse | null>(null);
  const [flowLoadError, setFlowLoadError] = useState<string | null>(null);

  const [advancedAction, setAdvancedAction] = useState<AdvancedActionState | null>(null);
  /** null=未选择；双分支条件必须显式选是/否，禁止默认跳边 */
  const [branchDecision, setBranchDecision] = useState<number | null>(null);
  const [rejectTarget, setRejectTarget] = useState<'previous' | 'submitter'>('previous');
  /** Hub：点「驳回」后再弹出落点与原因，避免底栏常驻占位 */
  const [rejectConfirmOpen, setRejectConfirmOpen] = useState(false);
  /** antd Modal 默认 zoom 动画期间父级有 transform；结束后再挂流程预览 */
  const [flowCanvasReady, setFlowCanvasReady] = useState(false);
  const [editableCatalog, setEditableCatalog] = useState<EditableFieldOption[]>([]);
  const [auditFieldValues, setAuditFieldValues] = useState<Record<string, unknown>>({});

  useEffect(() => {
    if (!open) setFlowCanvasReady(false);
  }, [open]);

  const sessionUser = resolveUserForMenuPermission(getSessionCurrentUser());
  const adminOpen = isAdminBypass(sessionUser);
  const adminRevokeAll = useAdminRevokeAllDocuments(false);
  const adminRevokeOpen = adminOpen && adminRevokeAll;
  const currentUserId = sessionUser?.id ?? null;

  const { effectiveHubActions, flowAssigneeBlockHint } = useMemo(() => {
    let items = [...hubActions];
    let assigneeBlockHint: string | undefined;
    const flowPending =
      flowStatus?.has_instance && flowStatus.status === 'pending';
    const viewerActions = flowStatus?.viewer_actions;
    const hasMyPendingTask =
      viewerActions?.has_my_pending_task ?? flowStatus?.has_my_pending_task ?? false;

    // live 未返回前：审核/驳回不可点；撤回提交亦不可点（避免列表态 withdraw 在概况返回前误点）
    if (flowLoading) {
      items = items.map((item) => {
        if (
          item.action !== 'approve'
          && item.action !== 'reject'
          && item.action !== 'withdraw'
          && item.action !== 'revoke'
          && item.action !== 'recall_own'
        ) {
          return item;
        }
        return {
          ...item,
          canExecute: false,
          disabledReason: t('components.uniAudit.flowStatusLoading'),
        };
      });
      return { effectiveHubActions: items, flowAssigneeBlockHint: assigneeBlockHint };
    }

    // 流程实例已结束：禁止审核/驳回/撤回提交；终审可反审时补「撤销审核」(revoke)
    // 禁止早退时原样保留列表态 withdraw——会把「撤回提交」误留给终审人点出「没有可撤回的审批流程」
    if (flowStatus?.has_instance && flowStatus.status !== 'pending') {
      const moduleRbacEnded =
        rbacAllowedProp
        ?? items.find((item) => item.action === 'approve' || item.action === 'reject' || item.action === 'revoke')
          ?.rbacAllowed
        ?? adminRevokeOpen;
      items = items.filter(
        (item) =>
          item.action !== 'approve'
          && item.action !== 'reject'
          && item.action !== 'withdraw'
          && item.action !== 'recall_own',
      );
      if (flowStatus.viewer_can_revoke) {
        if (!items.some((item) => item.action === 'revoke')) {
          items.push({
            action: 'revoke',
            title: t('components.uniAudit.revokeAction'),
            canExecute: true,
            rbacAllowed: Boolean(moduleRbacEnded),
            danger: true,
          });
        } else {
          items = items.map((item) =>
            item.action === 'revoke'
              ? { ...item, canExecute: true, rbacAllowed: Boolean(moduleRbacEnded) }
              : item,
          );
        }
      } else {
        items = items.filter((item) => item.action !== 'revoke');
      }
      return { effectiveHubActions: items, flowAssigneeBlockHint: assigneeBlockHint };
    }

    if (flowPending) {
      const caps = flowStatus.node_capabilities ?? {};
      const isSubmitter = flowStatus.instance?.submitter_id === currentUserId;
      const submitterAwaitingOthers =
        Boolean(isSubmitter) && !hasMyPendingTask && !adminOpen;
      const moduleRbac =
        rbacAllowedProp
        ?? items.find((item) => item.action === 'approve' || item.action === 'reject')?.rbacAllowed
        ?? adminOpen;

      // 已审过：即使 hub 未带 approve 项，也要展示「您已审核」提示
      if (viewerActions?.my_acted && viewerActions.block_reason) {
        assigneeBlockHint = viewerActions.block_reason;
      }

      // live 已返回但无 viewer_actions：默认不可审（禁止 fail-open）
      if (!viewerActions && !adminOpen) {
        const blockReason = t('components.uniAudit.notNodeAssignee');
        assigneeBlockHint = blockReason;
        items = items.map((item) => {
          if (item.action !== 'approve' && item.action !== 'reject') {
            return item;
          }
          return {
            ...item,
            canExecute: false,
            disabledReason: !moduleRbac
              ? t('components.uniAudit.missingReviewPermission')
              : blockReason,
          };
        });
        return { effectiveHubActions: items, flowAssigneeBlockHint: assigneeBlockHint };
      }

      items = items.map((item) => {
        if (item.action !== 'approve' && item.action !== 'reject') {
          return item;
        }
        const rbacAllowed = item.rbacAllowed ?? rbacAllowedProp ?? item.canExecute;
        const flowPerm = resolveAuditFlowExecutePermission(
          item.action === 'approve' ? 'approve' : 'reject',
          {
            adminBypass: adminOpen,
            rbacAllowed: Boolean(rbacAllowed),
            liveViewerActions: viewerActions ?? null,
            flowPending: true,
          },
        );
        const liveBlockReason =
          flowPerm.blockReason
          || viewerActions?.block_reason
          || (() => {
              const currentNode = (flowStatus.nodes_overview ?? []).find((n) => n.is_current);
              const names = (currentNode?.eligible_approvers ?? [])
                .map((u) => String(u.name || '').trim())
                .filter(Boolean);
              return names.length
                ? t('components.uniAudit.notNodeAssigneeWithNames', { names: names.join('、') })
                : t('components.uniAudit.notNodeAssignee');
            })();
        if (!flowPerm.canExecute && rbacAllowed && !assigneeBlockHint) {
          assigneeBlockHint = liveBlockReason;
        }
        const blockedAsSubmitter =
          submitterAwaitingOthers
          && (item.action === 'approve' || item.action === 'reject');
        return {
          ...item,
          canExecute: blockedAsSubmitter ? false : flowPerm.canExecute,
          // 流程已加载时禁止沿用列表态旧 block_reason（节点推进后会误显示上一节点待办人）
          disabledReason: !rbacAllowed
            ? t('components.uniAudit.missingReviewPermission')
            : blockedAsSubmitter
              ? t('components.uniAudit.submitterAwaitingOthers')
              : (flowPerm.canExecute ? undefined : liveBlockReason),
        };
      });
      // 仅当 live viewer 明确放行时补齐/抬升；管理员也不冒充待办人
      const liveCanApprove =
        Boolean(moduleRbac)
        && !submitterAwaitingOthers
        && Boolean(viewerActions?.approve);
      const liveCanReject =
        Boolean(moduleRbac)
        && !submitterAwaitingOthers
        && Boolean(viewerActions?.reject);
      if (liveCanApprove && !items.some((item) => item.action === 'approve')) {
        items.push({
          action: 'approve',
          title: t('components.uniAudit.approveAction'),
          canExecute: true,
          rbacAllowed: true,
          primary: true,
        });
      }
      if (liveCanReject && !items.some((item) => item.action === 'reject')) {
        items.push({
          action: 'reject',
          title: t('components.uniAudit.rejectAction'),
          canExecute: true,
          rbacAllowed: true,
          danger: true,
        });
      }
      if (liveCanApprove || liveCanReject) {
        items = items.map((item) => {
          if (item.action === 'approve' && liveCanApprove) {
            return { ...item, canExecute: true, rbacAllowed: true };
          }
          if (item.action === 'reject' && liveCanReject) {
            return { ...item, canExecute: true, rbacAllowed: true };
          }
          return item;
        });
      }
      // 撤回提交 ≠ 撤销审核：仅发起人且 live 放行时保留；否则从页脚移除，禁止置灰后仍可点
      if (!flowStatus.viewer_can_withdraw_submit) {
        items = items.filter((item) => item.action !== 'withdraw');
      } else if (!isSubmitter && !adminOpen) {
        items = items.filter((item) => item.action !== 'withdraw');
      }
      if (!flowStatus.viewer_can_recall_own) {
        items = items.filter((item) => item.action !== 'recall_own');
      }
      // 转交/加签/委托须本人持有当前待办；禁止管理员旁路伪装成待办人
      if (hasMyPendingTask && caps.allow_transfer) {
        items.push({ action: 'transfer', title: t('components.uniAudit.transfer'), canExecute: true });
      }
      if ((hasMyPendingTask || adminOpen) && caps.allow_add_sign) {
        items.push({ action: 'add_sign', title: t('components.uniAudit.addSign'), canExecute: true });
      }
      if (hasMyPendingTask || adminOpen) {
        items.push({ action: 'delegate', title: t('components.uniAudit.delegate'), canExecute: true });
      }
      if (isSubmitter) {
        items.push({ action: 'urge', title: t('components.uniAudit.urge'), canExecute: true });
      }
      if (flowStatus.viewer_can_recall_own && !items.some((item) => item.action === 'recall_own')) {
        items.push({
          action: 'recall_own',
          title: t('components.uniAudit.recallOwnAction'),
          canExecute: true,
          rbacAllowed: Boolean(moduleRbac),
        });
      }
      // 待审实例一般不反审整单；若 live 已放行 revoke（边界态）亦补按钮，文案与撤回提交区分
      if (flowStatus.viewer_can_revoke && !items.some((item) => item.action === 'revoke')) {
        items.push({
          action: 'revoke',
          title: t('components.uniAudit.revokeAction'),
          canExecute: true,
          rbacAllowed: Boolean(moduleRbac),
          danger: true,
        });
      }
    }
    return { effectiveHubActions: items, flowAssigneeBlockHint: assigneeBlockHint };
  }, [hubActions, flowStatus, flowLoading, currentUserId, adminOpen, rbacAllowedProp, t]);



  useEffect(() => {

    if (!open) {

      setReason('');

      setBusyAction(null);

      return;

    }

    if (!entityType || !entityId) {

      setFlowStatus(null);
      setFlowLoadError(t('components.uniAudit.flowStatusMissingEntity'));

      return;

    }

    let cancelled = false;

    setFlowLoading(true);
    setFlowLoadError(null);
    setFlowStatus(null);
    setReason('');

    getApprovalStatus(entityType, entityId, { nodeKey: auditNodeKey })

      .then((res) => {

        if (!cancelled) {
          setFlowStatus(res);
          setFlowLoadError(null);
        }

      })

      .catch((err: unknown) => {

        if (!cancelled) {
          setFlowStatus(null);
          const msg = err instanceof Error ? err.message : String(err || '');
          setFlowLoadError(msg || t('components.uniAudit.flowStatusLoadFailed'));
        }

      })

      .finally(() => {

        if (!cancelled) setFlowLoading(false);

      });

    return () => {

      cancelled = true;

    };

  }, [open, entityType, entityId, auditNodeKey, t]);

  useEffect(() => {
    if (!open || !entityType || !flowStatus?.can_edit_during_approval) {
      setEditableCatalog([]);
      setAuditFieldValues({});
      return;
    }
    let cancelled = false;
    getEditableFields(entityType)
      .then((res) => {
        if (cancelled) return;
        const catalog = res.fields || [];
        setEditableCatalog(catalog);
        const keys = resolveEditableFieldKeys(flowStatus.editable_fields, catalog);
        const next: Record<string, unknown> = {};
        keys.forEach((k) => {
          const meta = catalog.find((c) => c.field === k);
          if (meta?.type === 'boolean') {
            next[k] = false;
          }
        });
        setAuditFieldValues(next);
      })
      .catch(() => {
        if (!cancelled) {
          setEditableCatalog([]);
          setAuditFieldValues({});
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, entityType, flowStatus?.can_edit_during_approval, flowStatus?.editable_fields]);

  const nodeDecision = flowStatus?.current_node_decision;

  useEffect(() => {
    if (!nodeDecision?.field) {
      setBranchDecision(null);
      return;
    }
    // 须显式选择时保持未选；仅当配置了明确默认值时预填
    if (nodeDecision.requireExplicit !== false && nodeDecision.defaultValue == null) {
      setBranchDecision(null);
    } else if (typeof nodeDecision.defaultValue === 'number') {
      setBranchDecision(nodeDecision.defaultValue);
    } else {
      setBranchDecision(nodeDecision.defaultValue ? 0 : 1);
    }
  }, [nodeDecision?.field, nodeDecision?.defaultValue, nodeDecision?.requireExplicit, open]);

  const rejectOptions = flowStatus?.reject_options;
  useEffect(() => {
    const target = rejectOptions?.default_target;
    if (target === 'previous' || target === 'submitter') {
      setRejectTarget(target);
    }
  }, [rejectOptions?.default_target, open]);

  useEffect(() => {
    if (!open) {
      setRejectConfirmOpen(false);
      setReason('');
    }
  }, [open]);

  const buildRejectPayload = (): Record<string, unknown> => ({
    reject_target: rejectTarget,
  });

  const buildApprovePayload = (): Record<string, unknown> | undefined => {
    const patch: Record<string, unknown> = {};
    if (nodeDecision?.field && branchDecision !== null) {
      patch.instance_data_patch = {
        [nodeDecision.field]: branchDecision,
      };
    }
    const docUpdates = buildAuditDocumentUpdates(
      editableCatalog,
      flowStatus?.editable_fields,
      auditFieldValues,
    );
    if (docUpdates) {
      patch.document_updates = docUpdates;
    }
    return Object.keys(patch).length ? patch : undefined;
  };

  const openRejectConfirm = () => {
    const target = rejectOptions?.default_target;
    if (target === 'previous' || target === 'submitter') {
      setRejectTarget(target);
    } else if (rejectOptions?.allowed_targets?.includes('previous')) {
      setRejectTarget('previous');
    } else if (rejectOptions?.allowed_targets?.includes('submitter')) {
      setRejectTarget('submitter');
    }
    setReason('');
    setRejectConfirmOpen(true);
  };

  const handleOk = async () => {

    if (!onConfirm) return;

    setConfirming(true);

    try {

      const payload =
        action === 'reject'
          ? buildRejectPayload()
          : action === 'approve'
            ? buildApprovePayload()
            : undefined;
      await onConfirm(reason.trim() || undefined, payload);

    } finally {

      setConfirming(false);

    }

  };

  const executeHubReject = async () => {
    if (!onAction) return;
    setBusyAction('reject');
    try {
      const keepOpen = await onAction('reject', reason.trim() || undefined, buildRejectPayload());
      setRejectConfirmOpen(false);
      setReason('');
      if (keepOpen && entityType && entityId) {
        setBranchDecision(null);
        setFlowLoading(true);
        try {
          const res = await getApprovalStatus(entityType, entityId, { nodeKey: auditNodeKey });
          setFlowStatus(res);
        } catch {
          setFlowStatus(null);
        } finally {
          setFlowLoading(false);
        }
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleHubAction = async (item: UniAuditHubAction) => {

    if (!onAction) return;

    if (!item.canExecute) {
      message.warning(item.disabledReason || t('components.uniAudit.noPermission'));
      return;
    }

    if (item.action === 'transfer' || item.action === 'add_sign' || item.action === 'delegate') {
      setAdvancedAction({ action: item.action, open: true });
      return;
    }

    if (item.action === 'reject') {
      openRejectConfirm();
      return;
    }

    if (item.action === 'approve' && nodeDecision?.field && branchDecision === null) {
      message.warning(
        t('components.uniAudit.branchDecisionRequired', { label: nodeDecision.label }),
      );
      return;
    }

    setBusyAction(item.action);

    try {
      const payload = item.action === 'approve' ? buildApprovePayload() : undefined;
      const keepOpen = await onAction(
        item.action,
        item.action === 'urge' ? reason.trim() || undefined : undefined,
        payload,
      );
      if (keepOpen && entityType && entityId) {
        setBranchDecision(null);
        setFlowLoading(true);
        try {
          const res = await getApprovalStatus(entityType, entityId, { nodeKey: auditNodeKey });
          setFlowStatus(res);
        } catch {
          setFlowStatus(null);
        } finally {
          setFlowLoading(false);
        }
      }

    } finally {

      setBusyAction(null);

    }

  };



  const simpleFlowHint = useMemo(() => {

    if (flowLoading || flowStatus?.process?.nodes?.nodes?.length) return null;

    if (flowLoadError) {
      return flowLoadError;
    }

    if (flowStatus?.has_flow) {

      return '当前使用单据审核绑定流程；若未配置节点图，请在「审批流程」设计器中完善。';

    }

    return '当前单据未启用平台审批流，将执行单据审核生命周期操作。';

  }, [flowLoading, flowStatus, flowLoadError]);



  if (mode === 'hub') {
    // 不可审核/驳回时直接不展示（含加载中），避免非待办人仍看到可点入口
    const visibleHubActions = effectiveHubActions.filter((item) => {
      if (item.action !== 'approve' && item.action !== 'reject') return true;
      if (flowLoading) return false;
      return Boolean(item.canExecute);
    });
    const hasVisibleApprove = visibleHubActions.some((a) => a.action === 'approve');

    return (

      <Modal

        open={open}

        title={
          [
            hubTitle,
            [entityName, String(documentCode || '').trim() || documentCodeFromInstanceTitle(flowStatus?.instance?.title)]
              .filter(Boolean)
              .join(' '),
          ].filter(Boolean).join('  ')
        }

        onCancel={onCancel}

        footer={null}

        width={MODAL_CONFIG.XL}

        className="uni-audit-hub-modal"

        destroyOnHidden

        // 禁用 zoom：父级 transform 会破坏 React Flow 手柄坐标系（生产更易复现连线偏移）
        transitionName=""

        afterOpenChange={setFlowCanvasReady}

        maskProps={{ ...MODAL_ISOLATE_POINTER_PROPS }}

        wrapProps={{ ...MODAL_ISOLATE_POINTER_PROPS }}

        styles={{
          body: {
            display: 'flex',
            flexDirection: 'column',
            paddingTop: 12,
            paddingBottom: 0,
            height: 'min(720px, calc(100vh - 120px))',
            maxHeight: 'calc(100vh - 120px)',
            overflow: 'hidden',
          },
        }}

      >

        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>

          <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>

          <AuditHubDetailPanel

            entityName={entityName}

            documentCode={documentCode}

            flowStatus={flowStatus}

            flowLoading={flowLoading}

            flowCanvasReady={flowCanvasReady}

            hideDocumentHeading

          />

          </div>

          {simpleFlowHint && (

            <Text type="secondary" style={{ display: 'block', marginTop: 8, fontSize: 12, flex: '0 0 auto' }}>

              {simpleFlowHint}

            </Text>

          )}

        </div>

        <div
          className="uni-audit-hub-actions"
          style={{
            flex: '0 0 auto',
            marginTop: 12,
            paddingTop: 12,
            borderTop: '1px solid rgba(0, 0, 0, 0.06)',
            background: '#fff',
          }}
        >
          <div style={{ maxHeight: 220, overflowY: 'auto', overflowX: 'hidden' }}>

          {flowAssigneeBlockHint ? (

            <Alert

              type="info"

              showIcon

              title={flowAssigneeBlockHint}

              style={{ marginBottom: 12 }}

            />

          ) : null}

          {flowStatus?.can_edit_during_approval && hasVisibleApprove ? (
            <AuditInlineEditableFields
              catalog={editableCatalog}
              editableFields={flowStatus.editable_fields}
              values={auditFieldValues}
              onChange={setAuditFieldValues}
            />
          ) : null}

          {nodeDecision && hasVisibleApprove ? (
            <div
              style={{
                marginBottom: 12,
                padding: '10px 12px',
                border: '1px solid rgba(0, 0, 0, 0.06)',
                borderRadius: 6,
                background: '#f7f8fa',
              }}
            >
              <Text strong style={{ display: 'block', marginBottom: 8 }}>
                {nodeDecision.label}
              </Text>
              <Text type="secondary" style={{ display: 'block', marginBottom: 8, fontSize: 12 }}>
                {typeof nodeDecision.defaultValue === 'number'
                  ? t('components.uniAudit.branchDecisionDefaultHint')
                  : t('components.uniAudit.branchDecisionHint')}
              </Text>
              <Radio.Group
                value={branchDecision === null ? undefined : branchDecision}
                onChange={(e) => setBranchDecision(Number(e.target.value))}
                buttonStyle="solid"
              >
                {(nodeDecision.branches?.length
                  ? nodeDecision.branches
                  : [
                      { index: 0, label: nodeDecision.trueBranchLabel || t('common.yes'), targetLabel: '' },
                      { index: 1, label: nodeDecision.falseBranchLabel || t('common.no'), targetLabel: '' },
                    ]
                ).map((b) => {
                  const target = (b.targetLabel || '').trim();
                  const shown =
                    target && !b.label.includes(target) ? `${b.label} → ${target}` : b.label;
                  return (
                  <Radio.Button key={b.index} value={b.index}>
                    {b.isDefault
                      ? `${shown}（${t('pages.approval.branchDefaultMark')}）`
                      : shown}
                  </Radio.Button>
                  );
                })}
              </Radio.Group>
            </div>
          ) : null}

          </div>
          {visibleHubActions.length > 0 ? (

            <Flex justify="space-between" align="center" wrap="wrap" gap={8} style={{ flex: '0 0 auto', paddingTop: 12, paddingBottom: 16 }}>

              <Space wrap>

              {visibleHubActions.map((item) => {
                const approveNeedsBranch =
                  item.action === 'approve'
                  && Boolean(nodeDecision?.field)
                  && branchDecision === null;
                const actionDisabled = !item.canExecute || approveNeedsBranch;
                const actionLoading =
                  busyAction === item.action
                  || (flowLoading && (item.action === 'approve' || item.action === 'reject'));

                return (

                <Button

                  key={item.action}

                  type={item.primary ? 'primary' : 'default'}

                  danger={item.danger}

                  disabled={actionDisabled}

                  loading={actionLoading}

                  title={
                    approveNeedsBranch
                      ? t('components.uniAudit.branchDecisionRequired', { label: nodeDecision?.label })
                      : (item.canExecute ? undefined : (item.disabledReason || t('components.uniAudit.noPermission')))
                  }

                  icon={
                    item.action === 'approve' ? <CheckCircleOutlined />
                      : item.action === 'reject' ? <CloseCircleOutlined />
                        : item.action === 'withdraw'
                          || item.action === 'revoke'
                          || item.action === 'recall_own'
                          ? <RollbackOutlined />
                          : <AuditOutlined />
                  }

                  onClick={() => handleHubAction(item)}

                >

                  {item.title}

                </Button>

                );
              })}

              </Space>

              <Button onClick={onCancel}>{t('common.close')}</Button>

            </Flex>

          ) : (

            <>

              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前阶段没有可执行的审核操作" />

              <Flex justify="flex-end" style={{ marginTop: 12 }}>

                <Button onClick={onCancel}>{t('common.close')}</Button>

              </Flex>

            </>

          )}

        </div>

        <UniAuditAdvancedActionModal
          state={advancedAction}
          onClose={() => setAdvancedAction(null)}
          onConfirm={async (action, payload, cmt) => {
            if (!onAction) return;
            setBusyAction(action);
            try {
              await onAction(action, cmt, payload);
              if (entityType && entityId) {
                const res = await getApprovalStatus(entityType, entityId, { nodeKey: auditNodeKey });
                setFlowStatus(res);
              }
            } finally {
              setBusyAction(null);
            }
          }}
        />

        <Modal
          open={rejectConfirmOpen}
          title={t('components.uniAudit.rejectConfirmTitle')}
          onCancel={() => {
            setRejectConfirmOpen(false);
            setReason('');
          }}
          onOk={() => void executeHubReject()}
          okText={t('components.uniAudit.rejectConfirmOk')}
          cancelText={t('common.cancel')}
          okButtonProps={{ danger: true }}
          confirmLoading={busyAction === 'reject'}
          destroyOnHidden
          maskProps={{ ...MODAL_ISOLATE_POINTER_PROPS }}
          wrapProps={{ ...MODAL_ISOLATE_POINTER_PROPS }}
        >
          {(rejectOptions?.allowed_targets?.length ?? 0) > 1 ? (
            <div style={{ marginBottom: 12 }}>
              <Text type="secondary" style={{ display: 'block', marginBottom: 8, fontSize: 12 }}>
                {t('components.uniAudit.rejectTargetHint')}
              </Text>
              <Radio.Group
                value={rejectTarget}
                onChange={(e) => setRejectTarget(e.target.value)}
              >
                {rejectOptions?.allowed_targets?.includes('previous') ? (
                  <Radio value="previous">
                    {t('components.uniAudit.rejectTargetPrevious')}
                    {rejectOptions?.previous_node_label
                      ? ` (${rejectOptions.previous_node_label})`
                      : ''}
                  </Radio>
                ) : null}
                {rejectOptions?.allowed_targets?.includes('submitter') ? (
                  <Radio value="submitter">{t('components.uniAudit.rejectTargetSubmitter')}</Radio>
                ) : null}
              </Radio.Group>
            </div>
          ) : null}
          <Input.TextArea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            placeholder={t('components.uniAudit.rejectReasonPlaceholder')}
            autoFocus
          />
        </Modal>

      </Modal>

    );

  }



  return (

    <Modal

      open={open}

      title={canExecute ? actionTitle : `审核 - ${actionTitle}`}

      onCancel={onCancel}

      onOk={handleOk}

      okText={actionTitle}

      cancelText={canExecute ? '取消' : '关闭'}

      okButtonProps={{ disabled: !canExecute }}

      confirmLoading={confirming}

      width={MODAL_CONFIG.XL}

      destroyOnHidden

      transitionName=""

      afterOpenChange={setFlowCanvasReady}

      maskProps={{ ...MODAL_ISOLATE_POINTER_PROPS }}

      wrapProps={{ ...MODAL_ISOLATE_POINTER_PROPS }}

      styles={{
        body: {
          paddingTop: 12,
        },
      }}

    >

      <Space orientation="vertical" style={{ width: '100%', flex: 1, minHeight: 0 }} size={12}>

        <Space>

          <Typography.Text strong>{entityName}</Typography.Text>

          {action && <Tag color={ACTION_TAG_COLOR[action]} variant="solid">{actionTitle}</Tag>}

        </Space>

        {actionDescription && <Typography.Text type="secondary">{actionDescription}</Typography.Text>}

        {!canExecute && (

          <Typography.Text type="warning">{t('components.uniAudit.noPermission')}</Typography.Text>

        )}

        {canExecute && action === 'approve' && flowStatus?.can_edit_during_approval ? (
          <AuditInlineEditableFields
            catalog={editableCatalog}
            editableFields={flowStatus.editable_fields}
            values={auditFieldValues}
            onChange={setAuditFieldValues}
          />
        ) : null}

        {canExecute && action === 'reject' && (
          <>
            {(rejectOptions?.allowed_targets?.length ?? 0) > 1 ? (
              <div>
                <Text type="secondary" style={{ display: 'block', marginBottom: 8, fontSize: 12 }}>
                  {t('components.uniAudit.rejectTargetHint')}
                </Text>
                <Radio.Group
                  value={rejectTarget}
                  onChange={(e) => setRejectTarget(e.target.value)}
                  style={{ marginBottom: 12 }}
                >
                  {rejectOptions?.allowed_targets?.includes('previous') ? (
                    <Radio value="previous">
                      {t('components.uniAudit.rejectTargetPrevious')}
                      {rejectOptions?.previous_node_label
                        ? ` (${rejectOptions.previous_node_label})`
                        : ''}
                    </Radio>
                  ) : null}
                  {rejectOptions?.allowed_targets?.includes('submitter') ? (
                    <Radio value="submitter">{t('components.uniAudit.rejectTargetSubmitter')}</Radio>
                  ) : null}
                </Radio.Group>
              </div>
            ) : null}
            <Input.TextArea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={4}
              placeholder={t('components.uniAudit.rejectReasonPlaceholder')}
            />
          </>
        )}

        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <AuditHubDetailPanel

            entityName={entityName}

            documentCode={documentCode}

            flowStatus={flowStatus}

            flowLoading={flowLoading}

            flowCanvasReady={flowCanvasReady}

          />
        </div>

      </Space>

    </Modal>

  );

};



export default UniAuditModal;



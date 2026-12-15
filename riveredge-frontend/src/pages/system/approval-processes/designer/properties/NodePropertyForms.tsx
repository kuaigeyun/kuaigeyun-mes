import React from 'react';
import {
  ProFormCheckbox,
  ProFormSelect,
  ProFormSwitch,
  ProFormDependency,
  ProFormDigit,
  ProFormList,
  ProFormText,
  ProFormTreeSelect,
} from '@ant-design/pro-components';
import { Form, Tabs, theme } from 'antd';
import { useTranslation } from 'react-i18next';
import { resolveUserDisplay, searchUserDisplay } from '../../../../../services/user';
import { formatUserDisplayLabel } from '../../../../../utils/userDisplay';
import { getRoleList } from '../../../../../services/role';
import { getDepartmentTree, type DepartmentTreeItem } from '../../../../../services/department';
import { resolvePresetDepartmentName } from '../../../../../utils/presetEntityI18n';
import type { ConditionItem } from '../../../../../types/approvalFlowSchema';

function departmentTreeSelectData(
  items: DepartmentTreeItem[],
  t: (key: string) => string,
): Array<{ title: string; value: string; key: string; children?: ReturnType<typeof departmentTreeSelectData> }> {
  return items.map((item) => ({
    title: resolvePresetDepartmentName(item, t),
    value: item.uuid,
    key: item.uuid,
    children: item.children?.length ? departmentTreeSelectData(item.children, t) : undefined,
  }));
}

const APPROVER_OPTIONS = (t: (k: string) => string) => [
  { label: t('pages.approval.designer.approverTypeUser'), value: 'user' },
  { label: t('pages.approval.designer.approverTypeRole'), value: 'role' },
  { label: t('pages.approval.designer.approverTypeDept'), value: 'department' },
  { label: t('pages.approval.designer.approverTypeManager'), value: 'manager' },
  { label: t('pages.approval.designer.approverTypeMultiLevelManager'), value: 'multi_level_manager' },
  { label: t('pages.approval.designer.approverTypeOptional'), value: 'initiator_select' },
];

interface ApprovalNodeFormProps {
  conditionFieldOptions?: { label: string; value: string }[];
  editableFieldOptions?: { label: string; value: string }[];
}

async function loadApproverUserOptions(keyword: string | undefined, selectedUuids: string[]) {
  const res = await searchUserDisplay({
    page: 1,
    page_size: 20,
    is_active: true,
    keyword: keyword?.trim() || undefined,
  });
  const opts = (res.items || []).map((user) => ({
    label: formatUserDisplayLabel(user),
    value: user.uuid,
  }));
  const missing = selectedUuids.filter((uuid) => uuid && !opts.some((opt) => opt.value === uuid));
  if (!missing.length) return opts;
  const resolved = await resolveUserDisplay({ user_uuids: missing });
  for (const user of resolved) {
    if (!opts.some((opt) => opt.value === user.uuid)) {
      opts.unshift({ label: formatUserDisplayLabel(user), value: user.uuid });
    }
  }
  return opts;
}

function selectedApproverUuids(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.length > 0)
    : [];
}

function ApprovalNodeApproverFields({ t }: { t: (key: string) => string }) {
  const form = Form.useFormInstance();
  return (
    <>
      <ProFormSelect
        name="approvalType"
        label={t('pages.approval.designer.approvalType')}
        options={[
          { label: t('pages.approval.designer.approvalTypeAnd'), value: 'AND' },
          { label: t('pages.approval.designer.approvalTypeOr'), value: 'OR' },
        ]}
        initialValue="OR"
      />
      <ProFormSelect
        name="approverType"
        label={t('pages.approval.designer.approverType')}
        options={APPROVER_OPTIONS(t)}
        initialValue="user"
      />
      <ProFormDependency name={['approverType']}>
        {({ approverType }) => {
          if (approverType === 'user') {
            return (
              <ProFormSelect
                name="approvers"
                label={t('pages.approval.designer.selectUser')}
                request={async ({ keyWords }) =>
                  loadApproverUserOptions(keyWords, selectedApproverUuids(form.getFieldValue('approvers')))
                }
                fieldProps={{ showSearch: true, filterOption: false }}
                debounceTime={300}
                mode="multiple"
              />
            );
          }
          if (approverType === 'role') {
            return (
              <ProFormSelect
                name="roles"
                label={t('pages.approval.designer.selectRole')}
                request={async () => (await getRoleList({})).items.map((r) => ({ label: r.name, value: r.uuid }))}
                mode="multiple"
              />
            );
          }
          if (approverType === 'multi_level_manager') {
            return (
              <ProFormDigit
                name="managerLevel"
                label={t('pages.approval.designer.managerLevel')}
                tooltip={t('pages.approval.designer.managerLevelTip')}
                min={2}
                initialValue={2}
                fieldProps={{ precision: 0, style: { width: '100%' } }}
                rules={[{ required: true, message: t('pages.approval.designer.managerLevelRequired') }]}
              />
            );
          }
          if (approverType === 'department') {
            return (
              <>
                <ProFormSelect
                  name="departmentScope"
                  label={t('pages.approval.designer.departmentScope')}
                  options={[
                    {
                      label: t('pages.approval.designer.departmentScopeSubmitter'),
                      value: 'submitter',
                    },
                    {
                      label: t('pages.approval.designer.departmentScopeSpecified'),
                      value: 'specified',
                    },
                  ]}
                  initialValue="submitter"
                />
                <ProFormDependency name={['departmentScope']}>
                  {({ departmentScope }) =>
                    departmentScope === 'specified' ? (
                      <ProFormTreeSelect
                        name="departments"
                        label={t('pages.approval.designer.selectDepartment')}
                        request={async () => {
                          const res = await getDepartmentTree({ is_active: true });
                          return departmentTreeSelectData(res.items || [], t);
                        }}
                        fieldProps={{
                          treeCheckable: true,
                          showCheckedStrategy: 'SHOW_PARENT',
                          treeDefaultExpandAll: true,
                          multiple: true,
                        }}
                        rules={[
                          {
                            required: true,
                            message: t('pages.approval.designer.selectDepartmentRequired'),
                          },
                        ]}
                      />
                    ) : null
                  }
                </ProFormDependency>
              </>
            );
          }
          return null;
        }}
      </ProFormDependency>
    </>
  );
}

function ApprovalNodeActionFields({
  t,
  editableFieldOptions = [],
}: {
  t: (key: string) => string;
  editableFieldOptions?: { label: string; value: string }[];
}) {
  return (
    <>
      <ProFormSwitch
        name="allowEditDuringApproval"
        label={t('pages.approval.designer.allowEditDuringApproval')}
        initialValue
      />
      <ProFormDependency name={['allowEditDuringApproval']}>
        {({ allowEditDuringApproval }) =>
          allowEditDuringApproval ? (
            <>
              <ProFormSwitch
                name="editableFieldsUseAll"
                label={t('pages.approval.designer.editableFieldsUseAll')}
                tooltip={t('pages.approval.designer.editableFieldsModalTip')}
                initialValue={false}
              />
              <ProFormDependency name={['editableFieldsUseAll']}>
                {({ editableFieldsUseAll }) =>
                  editableFieldsUseAll ? null : (
                    <ProFormSelect
                      name="editableFields"
                      label={t('pages.approval.designer.editableFields')}
                      tooltip={t('pages.approval.designer.editableFieldsModalTip')}
                      mode="multiple"
                      options={editableFieldOptions}
                      fieldProps={{
                        optionFilterProp: 'label',
                        showSearch: true,
                        style: { width: '100%' },
                      }}
                    />
                  )
                }
              </ProFormDependency>
              <ProFormSwitch
                name="refreshContextOnEdit"
                label={t('pages.approval.designer.refreshContextOnEdit')}
                initialValue
              />
            </>
          ) : null
        }
      </ProFormDependency>
      <ProFormSwitch name="allowTransfer" label={t('pages.approval.designer.allowTransfer')} />
      <ProFormSwitch name="allowAddSign" label={t('pages.approval.designer.allowAddSign')} />
      <ProFormSelect
        name="emptyApproverPolicy"
        label={t('pages.approval.designer.emptyApproverPolicy')}
        options={[
          { label: t('pages.approval.designer.emptyApproverPolicyBlock'), value: 'block' },
          { label: t('pages.approval.designer.emptyApproverPolicyAutoPass'), value: 'auto_pass' },
          { label: t('pages.approval.designer.emptyApproverPolicyEscalate'), value: 'escalate_admin' },
          { label: t('pages.approval.designer.emptyApproverPolicyFallback'), value: 'fallback_user' },
        ]}
        initialValue="block"
        tooltip={t('pages.approval.designer.emptyApproverPolicyTip')}
      />
      <ProFormDigit
        name="timeoutHours"
        label={t('pages.approval.designer.timeoutHours')}
        min={0}
        fieldProps={{ precision: 0, style: { width: '100%' } }}
        tooltip={t('pages.approval.designer.timeoutHoursTip')}
      />
    </>
  );
}

function ApprovalNodeRecallRejectFields({ t }: { t: (key: string) => string }) {
  return (
    <>
      <ProFormSwitch
        name="allowSubmitterWithdraw"
        label={t('pages.approval.designer.allowSubmitterWithdraw')}
        initialValue
      />
      <ProFormSwitch
        name="submitterWithdrawOnlyBeforeAnyApprove"
        label={t('pages.approval.designer.submitterWithdrawOnlyBeforeAnyApprove')}
      />
      <ProFormSwitch
        name="allowApproverRecall"
        label={t('pages.approval.designer.allowApproverRecall')}
      />
      <ProFormCheckbox.Group
        name="rejectAllowedTargets"
        label={t('pages.approval.designer.rejectAllowedTargets')}
        initialValue={['previous', 'submitter']}
        options={[
          { label: t('pages.approval.designer.rejectTargetPrevious'), value: 'previous' },
          { label: t('pages.approval.designer.rejectTargetSubmitter'), value: 'submitter' },
        ]}
      />
      <ProFormSelect
        name="rejectDefaultTarget"
        label={t('pages.approval.designer.rejectDefaultTarget')}
        initialValue="previous"
        options={[
          { label: t('pages.approval.designer.rejectTargetPrevious'), value: 'previous' },
          { label: t('pages.approval.designer.rejectTargetSubmitter'), value: 'submitter' },
        ]}
      />
      <ProFormSwitch
        name="allowRevokeAfterApproved"
        label={t('pages.approval.designer.allowRevokeAfterApproved')}
        initialValue
      />
      <ProFormSelect
        name="revokeLanding"
        label={t('pages.approval.designer.revokeLanding')}
        initialValue="reopen_final"
        options={[
          { label: t('pages.approval.designer.revokeLandingReopenFinal'), value: 'reopen_final' },
          { label: t('pages.approval.designer.revokeLandingToDraft'), value: 'to_draft' },
        ]}
      />
    </>
  );
}

export const ApprovalNodeForm: React.FC<ApprovalNodeFormProps> = ({ editableFieldOptions }) => {
  const { t } = useTranslation();
  return (
    <Tabs
      destroyOnHidden={false}
      size="small"
      items={[
        {
          key: 'approver',
          label: t('pages.approval.designer.tab.approver'),
          children: <ApprovalNodeApproverFields t={t} />,
        },
        {
          key: 'actions',
          label: t('pages.approval.designer.tab.actions'),
          children: (
            <ApprovalNodeActionFields t={t} editableFieldOptions={editableFieldOptions} />
          ),
        },
        {
          key: 'recallReject',
          label: t('pages.approval.designer.tab.recallReject'),
          children: <ApprovalNodeRecallRejectFields t={t} />,
        },
      ]}
    />
  );
};

export const CcNodeForm: React.FC = () => {
  const { t } = useTranslation();
  const form = Form.useFormInstance();
  return (
    <>
      <ProFormSelect
        name="approverType"
        label={t('pages.approval.designer.ccTargetType')}
        options={[
          { label: t('pages.approval.designer.approverTypeUser'), value: 'user' },
          { label: t('pages.approval.designer.ccRoleOption'), value: 'role' },
          { label: t('pages.approval.designer.ccTargetInitiator'), value: 'initiator' },
        ]}
        initialValue="user"
      />
      <ProFormDependency name={['approverType']}>
        {({ approverType }) => {
          if (approverType === 'initiator') {
            // 抄送申请人：运行时按单据申请人解析，无需再点选人员
            return null;
          }
          if (approverType === 'user') {
            return (
              <ProFormSelect
                name="approvers"
                label={t('pages.approval.designer.ccSelectUser')}
                request={async ({ keyWords }) =>
                  loadApproverUserOptions(keyWords, selectedApproverUuids(form.getFieldValue('approvers')))
                }
                fieldProps={{ showSearch: true, filterOption: false }}
                debounceTime={300}
                mode="multiple"
              />
            );
          }
          return (
            <ProFormSelect
              name="roles"
              label={t('pages.approval.designer.ccSelectRole')}
              request={async () => (await getRoleList({})).items.map((r) => ({ label: r.name, value: r.uuid }))}
              mode="multiple"
            />
          );
        }}
      </ProFormDependency>
    </>
  );
};

interface ConditionBranchTarget {
  nodeId: string;
  label: string;
}

interface ConditionFieldOption {
  label: string;
  value: string;
  type?: string;
  operators?: string[];
}

interface ConditionNodeFormProps {
  branchCount: number;
  fieldOptions: ConditionFieldOption[];
  /** 与出边顺序一致，第 i 条分支名称对应第 i 个下游节点 */
  branchTargets?: ConditionBranchTarget[];
}

/**
 * 同一条件节点只保留一条默认分支。
 * 必须用 ProFormList 相对字段名 `isDefault` 注册；裸 Switch + 绝对路径 setFieldValue
 * 不会进 List 序列化，onValuesChange 写回节点后开关会弹回关闭。
 */
const ConditionDefaultBranchSwitch: React.FC<{ index: number }> = ({ index }) => {
  const { t } = useTranslation();
  const form = Form.useFormInstance();
  return (
    <ProFormSwitch
      name="isDefault"
      label={t('pages.approval.designer.branchDefault')}
      extra={t('pages.approval.designer.branchDefaultHint')}
      fieldProps={{
        onChange: (next: boolean) => {
          if (!next) return;
          const list = form.getFieldValue('conditions');
          if (!Array.isArray(list)) return;
          list.forEach((_, i) => {
            if (i !== index) {
              form.setFieldValue(['conditions', i, 'isDefault'], false);
            }
          });
        },
      }}
    />
  );
};

export const ConditionNodeForm: React.FC<ConditionNodeFormProps> = ({
  branchCount,
  fieldOptions,
  branchTargets = [],
}) => {
  const { t } = useTranslation();
  const { token } = theme.useToken();
  const form = Form.useFormInstance();
  const routeModeOptions = [
    { label: t('pages.approval.designer.routeModePreviousApprover'), value: 'previous_approver' },
    { label: t('pages.approval.designer.routeModeInitiator'), value: 'initiator' },
    { label: t('pages.approval.designer.routeModeFormula'), value: 'formula' },
  ];
  const opOptions = [
    { label: t('pages.approval.designer.opEqual'), value: '==' },
    { label: t('pages.approval.designer.opNotEqual'), value: '!=' },
    { label: t('pages.approval.designer.opStrictGreater'), value: '>' },
    { label: t('pages.approval.designer.opGreater'), value: '>=' },
    { label: t('pages.approval.designer.opLess'), value: '<' },
    { label: t('pages.approval.designer.opContains'), value: 'contains' },
  ];
  return (
    <>
      <style>{`
        .approval-condition-rule-card .ant-form-item {
          margin-bottom: 12px;
        }
        .approval-condition-rule-card .ant-form-item:last-child {
          margin-bottom: 0;
        }
        .approval-condition-rule-card .ant-pro-form-list-action {
          margin: 0;
        }
      `}</style>
      {branchCount > 1 ? (
        <ProFormSelect
          name="routeMode"
          label={t('pages.approval.designer.routeMode')}
          options={routeModeOptions}
          rules={[{ required: true, message: t('pages.approval.designer.routeModeRequired') }]}
          initialValue="previous_approver"
        />
      ) : null}
      <ProFormDependency name={['routeMode']}>
        {({ routeMode }) => {
          const mode = branchCount > 1 ? routeMode || 'formula' : 'formula';
          const isManual = mode === 'previous_approver' || mode === 'initiator';
          return (
            <ProFormList
              name="conditions"
              label={
                isManual
                  ? t('pages.approval.designer.branchList')
                  : t('pages.approval.designer.conditions')
              }
              creatorButtonProps={
                isManual
                  ? false
                  : { creatorButtonText: t('pages.approval.designer.addConditionRule') }
              }
              copyIconProps={false}
              min={branchCount > 1 ? branchCount : 0}
              max={Math.max(branchCount, 1)}
              initialValue={Array.from({ length: Math.max(branchCount, 1) }, (_, i) => ({
                label: t('pages.approval.designer.branchLabel', { index: i + 1 }),
                operator: '>=',
              }))}
              itemRender={({ listDom, action }, { index }) => (
                <div
                  className="approval-condition-rule-card"
                  key={index}
                  style={{
                    position: 'relative',
                    padding: token.paddingSM,
                    marginBottom: token.marginSM,
                    backgroundColor: token.colorFillQuaternary,
                    borderRadius: token.borderRadiusLG,
                    border: `1px solid ${token.colorBorderSecondary}`,
                  }}
                >
                  {action && !isManual ? (
                    <div
                      style={{
                        position: 'absolute',
                        top: token.paddingXS,
                        right: token.paddingXS,
                        zIndex: 1,
                      }}
                    >
                      {action}
                    </div>
                  ) : null}
                  <div style={{ paddingRight: action && !isManual ? 28 : 0 }}>{listDom}</div>
                </div>
              )}
            >
              {(_meta, index) =>
                isManual ? (
                  <>
                    <ProFormText
                      name="label"
                      label={t('pages.approval.designer.branchName')}
                      rules={[{ required: true, message: t('pages.approval.designer.branchNameRequired') }]}
                    />
                    <div style={{ marginBottom: token.marginSM }}>
                      <div style={{ marginBottom: 4, color: token.colorTextSecondary }}>
                        {t('pages.approval.designer.branchTarget')}
                      </div>
                      <div>{branchTargets[index]?.label || ''}</div>
                    </div>
                    <ConditionDefaultBranchSwitch index={index} />
                  </>
                ) : (
                  <>
                    <ProFormText name="label" label={t('pages.approval.designer.branchName')} />
                    <div style={{ marginBottom: token.marginSM }}>
                      <div style={{ marginBottom: 4, color: token.colorTextSecondary }}>
                        {t('pages.approval.designer.branchTarget')}
                      </div>
                      <div>{branchTargets[index]?.label || ''}</div>
                    </div>
                    <ProFormSwitch
                      name="else"
                      label={t('pages.approval.designer.conditionElseBranch')}
                    />
                    <ProFormDependency name={['else']}>
                      {({ else: elseBranch }) =>
                        elseBranch ? null : (
                          <>
                            <ProFormSelect
                              name="field"
                              label={t('pages.approval.designer.field')}
                              options={fieldOptions}
                              rules={[
                                { required: true, message: t('pages.approval.designer.fieldRequired') },
                              ]}
                              fieldProps={{
                                onChange: (next: string) => {
                                  const picked = fieldOptions.find((item) => item.value === next);
                                  if (picked?.type !== 'string') return;
                                  const current = form.getFieldValue(['conditions', index, 'operator']);
                                  if (!picked.operators?.includes(current)) {
                                    form.setFieldValue(['conditions', index, 'operator'], '==');
                                  }
                                },
                              }}
                            />
                            <ProFormDependency name={['field']}>
                              {({ field }) => {
                                const meta = fieldOptions.find((item) => item.value === field);
                                const operators = meta?.operators?.length
                                  ? opOptions.filter((item) => meta.operators?.includes(item.value))
                                  : opOptions;
                                const textValue = meta?.type === 'string';
                                return (
                                  <>
                                    <ProFormSelect
                                      name="operator"
                                      label={t('pages.approval.designer.operator')}
                                      options={operators}
                                    />
                                    {textValue ? (
                                      <ProFormText
                                        name="value"
                                        label={t('pages.approval.designer.valueText')}
                                        rules={[
                                          { required: true, message: t('pages.approval.designer.valueRequired') },
                                        ]}
                                      />
                                    ) : (
                                      <ProFormDigit
                                        name="value"
                                        label={t('pages.approval.designer.value')}
                                        rules={[
                                          { required: true, message: t('pages.approval.designer.valueRequired') },
                                        ]}
                                        fieldProps={{ style: { width: '100%' } }}
                                      />
                                    )}
                                  </>
                                );
                              }}
                            </ProFormDependency>
                          </>
                        )
                      }
                    </ProFormDependency>
                  </>
                )
              }
            </ProFormList>
          );
        }}
      </ProFormDependency>
    </>
  );
};

export function mergeFormToNodeData(
  nodeType: string,
  values: Record<string, unknown>,
): Record<string, unknown> {
  const v = { ...values };
  if (nodeType === 'approval' || nodeType === 'cc') {
    const approverType = v.approverType as string;
    // 必须用 `'approvers' in v`：空数组是合法清空；且不能让残留的旧 approvers 覆盖已写入的 approverIds
    if (approverType === 'user' && 'approvers' in v) {
      const raw = v.approvers;
      v.approverIds = (Array.isArray(raw) ? raw : raw != null ? [raw] : [])
        .map((x) => String(x ?? '').trim())
        .filter(Boolean);
    } else if (approverType === 'role' && 'roles' in v) {
      const raw = v.roles;
      v.approverIds = (Array.isArray(raw) ? raw : raw != null ? [raw] : [])
        .map((x) => String(x ?? '').trim())
        .filter(Boolean);
    } else if (approverType === 'department') {
      if (v.departmentScope === 'specified' && 'departments' in v) {
        const raw = v.departments;
        v.approverIds = (Array.isArray(raw) ? raw : raw != null ? [raw] : [])
          .map((x) => String(x ?? '').trim())
          .filter(Boolean);
      } else if (v.departmentScope !== 'specified') {
        v.departmentScope = 'submitter';
        delete v.approverIds;
      }
      delete v.departments;
    }
    // 表单临时字段不得残留进 nodeDataMap，否则保存时旧 approvers 会盖掉新 approverIds
    delete v.approvers;
    delete v.roles;
  }
  if (nodeType === 'approval' && 'editableFieldsUseAll' in v) {
    // 关「全部」时必须显式写出 editableFields 数组，否则 merge 盖不掉节点上残留的 '*'
    if (v.editableFieldsUseAll === true) {
      v.editableFields = '*';
    } else {
      const raw = v.editableFields;
      v.editableFields = Array.isArray(raw)
        ? raw.map(String).filter((x) => x && x !== '*')
        : [];
    }
    delete v.editableFieldsUseAll;
  }
  return v;
}

export type { ConditionItem };

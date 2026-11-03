/**
 * 工程图纸新建/编辑弹窗
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
  ProFormUploadDragger,
  ProFormInstance,
} from '@ant-design/pro-components';
import { App, Upload } from 'antd';
import { InboxOutlined } from '@ant-design/icons';
import type { UploadChangeParam, UploadFile } from 'antd/es/upload/interface';
import { useDebounceFn } from 'ahooks';
import { FormModalTemplate } from '../../../components/layout-templates';
import { MODAL_CONFIG } from '../../../components/layout-templates/constants';
import { drawingApi, DRAWING_TYPE_DICTIONARY_CODE, type EngineeringDrawing, type EngineeringDrawingCreate } from '../services/drawing';
import { DictionarySelect } from '../../../components/dictionary-select';
import type { DrawingFolder } from '../services/drawingFolder';
import { FolderTreeSelectField } from '../pages/process/drawings/drawingFolderModals';
import { DrawingProjectRefSelect } from './DrawingProjectRefSelect';
import { formatProjectRefLabel, resolveProjectRefPick } from '../utils/projectRefLabel';
import { materialApi } from '../services/material';
import { operationApi, processRouteApi, unwrapProcessPagedList } from '../services/process';
import { uploadMultipleFiles, buildImageUploadFileUrls } from '../../../services/file';
import {
  getBusinessConfig,
  resolveDrawingMaxUploadBytes,
  resolveDrawingMaxUploadSizeMb,
  type BusinessConfig,
} from '../../../services/businessConfig';
import { generateCode, getCodeRulePageConfig, testGenerateCode } from '../../../services/codeRule';
import { isAutoGenerateEnabled, getPageRuleCode } from '../../../utils/codeRulePage';
import { useCustomFields } from '../../../hooks/useCustomFields';
import { CustomFieldsFormSection } from '../../../components/custom-fields';
import {
  extractUploadFileUuids,
  normalizeUploadFileList,
} from '../../../components/custom-fields/customFieldFileUtils';
import {
  MATERIAL_SELECT_OPTION_ITEM_HEIGHT,
  MaterialSelectOptionContent,
  formatMaterialSelectLabel,
} from '../../../components/uni-material-select/materialSelectOption';

type DrawingMaterialOption = {
  label: string;
  value: string;
  material?: Record<string, unknown>;
};

const PAGE_CODE = 'master-data-process-drawing';
const CUSTOM_FIELD_TABLE = 'apps_master_data_engineering_drawings';
const DRAWING_ACCEPT =
  '.pdf,.dwg,.dxf,.step,.stp,.STEP,.STP,.png,.jpg,.jpeg,.pcbdoc,.schdoc';
const DRAWING_CATEGORY = 'engineering_drawing';

async function uuidsToUploadFiles(uuids: string[]): Promise<UploadFile[]> {
  const files: UploadFile[] = [];
  for (const uuid of uuids) {
    try {
      const urls = await buildImageUploadFileUrls(uuid);
      files.push({
        uid: uuid,
        name: uuid,
        status: 'done',
        url: urls.url,
        thumbUrl: urls.thumbUrl,
      });
    } catch {
      files.push({ uid: uuid, name: uuid, status: 'done' });
    }
  }
  return files;
}

export interface DrawingFormModalProps {
  open: boolean;
  onClose: () => void;
  editUuid: string | null;
  onSuccess: (drawing: EngineeringDrawing) => void;
  folders?: DrawingFolder[];
  defaultFolderUuid?: string | null;
  /** 页内 Tab 固定类型（L33 产品规格书 Tab） */
  fixedDrawingType?: EngineeringDrawingCreate['drawingType'];
  /** 升版草稿：备注作为更改明细必填 */
  requireChangeSummary?: boolean;
}

export const DrawingFormModal: React.FC<DrawingFormModalProps> = ({
  open,
  onClose,
  editUuid,
  onSuccess,
  folders = [],
  defaultFolderUuid,
  fixedDrawingType,
  requireChangeSummary = false,
}) => {
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const formRef = useRef<ProFormInstance>();
  const projectRefIdMapRef = useRef(new Map<string, number>());
  const [formLoading, setFormLoading] = useState(false);
  const [previewCode, setPreviewCode] = useState<string | null>(null);
  const [effectiveRuleCode, setEffectiveRuleCode] = useState<string | null>(null);
  const [materialOptions, setMaterialOptions] = useState<DrawingMaterialOption[]>([]);
  const [materialsLoading, setMaterialsLoading] = useState(false);
  const materialsRef = useRef<DrawingMaterialOption[]>([]);
  const materialSearchAbortRef = useRef<AbortController | null>(null);
  const [routeOptions, setRouteOptions] = useState<{ label: string; value: string }[]>([]);
  const [operationOptions, setOperationOptions] = useState<{ label: string; value: string }[]>([]);
  const [businessConfig, setBusinessConfig] = useState<BusinessConfig | null>(null);

  const toMaterialOption = useCallback((m: {
    uuid: string;
    mainCode?: string;
    code?: string;
    name?: string;
    [key: string]: unknown;
  }): DrawingMaterialOption => ({
    label: formatMaterialSelectLabel(m as Record<string, unknown>),
    value: m.uuid,
    material: m as Record<string, unknown>,
  }), []);

  /** 仅补齐已选回显，不冲掉当前搜索结果 */
  const mergeMaterialOptions = useCallback((items: DrawingMaterialOption[]) => {
    if (!items.length) return;
    const byUuid = new Map(materialsRef.current.map((m) => [m.value, m]));
    for (const item of items) {
      if (item.value) byUuid.set(item.value, item);
    }
    const next = Array.from(byUuid.values());
    materialsRef.current = next;
    setMaterialOptions(next);
  }, []);

  /**
   * 关键字远程搜索：用本次结果替换下拉（保留已选），才能逐步缩小范围。
   * 禁止把历次搜索结果合并在一起。
   */
  const searchMaterialsForSelect = useCallback(
    async (keyword?: string) => {
      materialSearchAbortRef.current?.abort();
      const ac = new AbortController();
      materialSearchAbortRef.current = ac;
      setMaterialsLoading(true);
      try {
        const res = await materialApi.list({
          limit: 50,
          isActive: true,
          mastersOnly: true,
          ...(keyword?.trim() ? { keyword: keyword.trim() } : {}),
        });
        if (ac.signal.aborted) return;
        const items = Array.isArray(res?.items) ? res.items : [];
        const next = items.filter((m) => m?.uuid).map((m) => toMaterialOption(m));
        const selected = (formRef.current?.getFieldValue('materialUuids') as string[] | undefined) || [];
        const keep = materialsRef.current.filter(
          (m) => selected.includes(m.value) && !next.some((n) => n.value === m.value),
        );
        const merged = keep.length ? [...keep, ...next] : next;
        materialsRef.current = merged;
        setMaterialOptions(merged);
      } catch {
        if (ac.signal.aborted) return;
        /* non-blocking */
      } finally {
        if (!ac.signal.aborted) setMaterialsLoading(false);
      }
    },
    [toMaterialOption],
  );

  const { run: debounceSearchMaterials } = useDebounceFn(
    (keyword: string) => {
      void searchMaterialsForSelect(keyword);
    },
    { wait: 300 },
  );

  const ensureMaterialsByUuids = useCallback(
    async (uuids: string[]) => {
      const unique = [...new Set((uuids || []).filter(Boolean))];
      if (!unique.length) return;
      const missing = unique.filter((u) => !materialsRef.current.some((m) => m.value === u));
      if (!missing.length) return;
      const loaded = await Promise.all(
        missing.map(async (uuid) => {
          try {
            return toMaterialOption(await materialApi.get(uuid));
          } catch {
            return null;
          }
        }),
      );
      mergeMaterialOptions(loaded.filter(Boolean) as DrawingMaterialOption[]);
    },
    [mergeMaterialOptions, toMaterialOption],
  );

  const isEdit = Boolean(editUuid);
  const drawingMaxUploadMb = resolveDrawingMaxUploadSizeMb(businessConfig);
  const drawingMaxUploadBytes = resolveDrawingMaxUploadBytes(businessConfig);

  const {
    customFields,
    customFieldValues,
    loadFieldValues,
    extractFormValues,
    saveCustomFieldValues,
    resetFieldValues,
  } = useCustomFields({ tableName: CUSTOM_FIELD_TABLE, loadWhenOpen: true, open });

  const defaultType = fixedDrawingType ?? 'part';

  useEffect(() => {
    if (!open) {
      setBusinessConfig(null);
      return;
    }
    void getBusinessConfig()
      .then(setBusinessConfig)
      .catch(() => setBusinessConfig(null));
  }, [open]);

  /** 超限则忽略；合格必须放行（勿 return false，否则会跳过 customRequest、列表有文件却无 uuid） */
  const rejectOversizedDrawingFile = (file: File) => {
    if (file.size > drawingMaxUploadBytes) {
      messageApi.error(
        t('components.fileUpload.sizeExceeded', { size: drawingMaxUploadMb }),
      );
      return Upload.LIST_IGNORE;
    }
    return true;
  };

  const loadRelationOptions = async () => {
    try {
      const [routesRes, opsRes] = await Promise.all([
        processRouteApi.list({ limit: 500 }),
        operationApi.list({ limit: 500 }),
      ]);
      const routes = unwrapProcessPagedList(routesRes);
      setRouteOptions(routes.map((r) => ({ label: `${r.code} ${r.name}`, value: r.uuid })));
      const ops = unwrapProcessPagedList(opsRes);
      setOperationOptions(ops.map((o) => ({ label: `${o.code} ${o.name}`, value: o.uuid })));
    } catch {
      /* non-blocking */
    }
  };

  useEffect(() => {
    if (!open) return;
    projectRefIdMapRef.current = new Map();
    materialsRef.current = [];
    setMaterialOptions([]);
    void loadRelationOptions();
    void searchMaterialsForSelect();
    formRef.current?.resetFields();
    formRef.current?.setFieldsValue({
      revision: 'A',
      drawingType: defaultType,
      securityLevel: 'internal',
      folderUuid: defaultFolderUuid ?? undefined,
    });
    resetFieldValues();

    if (!editUuid) {
      (async () => {
        let ruleCode = getPageRuleCode(PAGE_CODE);
        let autoGenerate = isAutoGenerateEnabled(PAGE_CODE);
        try {
          const pageConfig = await getCodeRulePageConfig(PAGE_CODE);
          if (pageConfig?.ruleCode) {
            ruleCode = pageConfig.ruleCode;
            autoGenerate = !!pageConfig.autoGenerate;
          }
        } catch {
          /* ignore */
        }
        if (autoGenerate && ruleCode) {
          setEffectiveRuleCode(ruleCode);
          testGenerateCode({ rule_code: ruleCode })
            .then((res) => {
              setPreviewCode(res.code);
              formRef.current?.setFieldsValue({
                code: res.code,
                revision: 'A',
                drawingType: defaultType,
                securityLevel: 'internal',
                folderUuid: defaultFolderUuid ?? undefined,
              });
            })
            .catch(() => setPreviewCode(null));
        } else {
          setPreviewCode(null);
          setEffectiveRuleCode(null);
        }
      })();
      return;
    }

    setPreviewCode(null);
    setEffectiveRuleCode(null);
    drawingApi
      .get(editUuid)
      .then(async (detail) => {
        const mainFiles = detail.fileUuid ? await uuidsToUploadFiles([detail.fileUuid]) : [];
        const suppFiles = detail.supplementaryFileUuids?.length
          ? await uuidsToUploadFiles(detail.supplementaryFileUuids)
          : [];
        if (detail.projectId != null) {
          const label = formatProjectRefLabel(detail.projectCode, detail.projectName);
          if (label) projectRefIdMapRef.current.set(label, detail.projectId);
        }
        await ensureMaterialsByUuids(detail.materialUuids ?? []);
        formRef.current?.setFieldsValue({
          code: detail.code,
          name: detail.name,
          revision: detail.revision,
          drawingType: detail.drawingType,
          securityLevel: detail.securityLevel || 'internal',
          mainFile: mainFiles,
          supplementaryFiles: suppFiles,
          projectRef: detail.projectId
            ? formatProjectRefLabel(detail.projectCode, detail.projectName)
            : detail.projectCode || undefined,
          materialUuids: detail.materialUuids ?? [],
          processRouteUuids: detail.processRouteUuids ?? [],
          operationUuids: detail.operationUuids ?? [],
          folderUuid: detail.folderUuid ?? undefined,
          drawingFormat: detail.drawingFormat ?? undefined,
          description: detail.description,
        });
        const fieldFormValues = await loadFieldValues(detail.id);
        formRef.current?.setFieldsValue(fieldFormValues);
      })
      .catch((err: Error) => {
        messageApi.error(err?.message || t('app.master-data.drawings.getDetailFailed'));
      });
  }, [open, editUuid, defaultFolderUuid, resetFieldValues]);

  const syncUploadField =
    (fieldName: 'mainFile' | 'supplementaryFiles') => (info: UploadChangeParam) => {
      formRef.current?.setFieldValue(fieldName, info.fileList);
      // 保存触发的校验错误需在上传完成（或移除）后重验，否则红字会残留
      if (
        fieldName === 'mainFile' &&
        info.fileList.every((file) => file.status !== 'uploading')
      ) {
        void formRef.current?.validateFields([fieldName]).catch(() => undefined);
      }
    };

  const makeUploadFieldProps = (
    multiple: boolean,
    fieldName: 'mainFile' | 'supplementaryFiles',
  ) => ({
    accept: DRAWING_ACCEPT,
    multiple,
    maxCount: multiple ? undefined : 1,
    style: { width: '100%' },
    beforeUpload: rejectOversizedDrawingFile,
    onChange: syncUploadField(fieldName),
    customRequest: async (options: any) => {
      try {
        const res = await uploadMultipleFiles([options.file as File], { category: DRAWING_CATEGORY });
        options.onSuccess?.(res[0], options.file);
      } catch (err) {
        options.onError?.(err);
      }
    },
  });

  const resolveUploadFieldList = (
    fieldName: 'mainFile' | 'supplementaryFiles',
    values: Record<string, unknown>,
  ) =>
    normalizeUploadFileList(
      (formRef.current?.getFieldValue(fieldName) as UploadFile[] | undefined) ??
        (values[fieldName] as UploadFile[] | undefined),
    );

  const handleSubmit = async (values: Record<string, unknown>) => {
    const { customData, standardValues } = extractFormValues(values);
    const mainFileList = resolveUploadFieldList('mainFile', standardValues);
    const mainUuids = extractUploadFileUuids(mainFileList);
    if (!mainUuids.length) {
      if (mainFileList.some((file) => file.status === 'uploading')) {
        messageApi.error(t('app.master-data.drawings.fileUploading'));
      } else {
        messageApi.error(t('app.master-data.drawings.fileRequired'));
      }
      return;
    }
    const suppUuids = extractUploadFileUuids(
      resolveUploadFieldList('supplementaryFiles', standardValues),
    );
    const projectPick = resolveProjectRefPick(
      standardValues.projectRef,
      projectRefIdMapRef.current,
    );

    try {
      setFormLoading(true);
      if (isEdit && editUuid) {
        await drawingApi.update(editUuid, {
          name: standardValues.name as string,
          drawingType: standardValues.drawingType as EngineeringDrawingCreate['drawingType'],
          fileUuid: mainUuids[0],
          supplementaryFileUuids: suppUuids.length ? suppUuids : [],
          projectId: projectPick.project_id ?? null,
          projectCode: projectPick.project_code ?? null,
          materialUuids: (standardValues.materialUuids as string[]) ?? [],
          processRouteUuids: (standardValues.processRouteUuids as string[]) ?? [],
          operationUuids: (standardValues.operationUuids as string[]) ?? [],
          folderUuid: (standardValues.folderUuid as string | undefined) ?? null,
          securityLevel: standardValues.securityLevel as EngineeringDrawingCreate['securityLevel'],
          drawingFormat: (standardValues.drawingFormat as EngineeringDrawingCreate['drawingFormat']) ?? null,
          description: standardValues.description as string | undefined,
        });
        messageApi.success(t('common.updateSuccess'));
        const updated = await drawingApi.get(editUuid);
        await saveCustomFieldValues(updated.id, customData);
        onSuccess(updated);
      } else {
        let code = standardValues.code as string;
        const ruleCodeToUse = effectiveRuleCode || getPageRuleCode(PAGE_CODE);
        if (
          ruleCodeToUse &&
          (isAutoGenerateEnabled(PAGE_CODE) || effectiveRuleCode) &&
          (code === previewCode || !code)
        ) {
          try {
            const codeResponse = await generateCode({ rule_code: ruleCodeToUse });
            code = codeResponse.code;
          } catch {
            /* keep form code */
          }
        }
        const created = await drawingApi.create({
          code,
          name: standardValues.name as string,
          revision: (standardValues.revision as string) || 'A',
          drawingType: (standardValues.drawingType as EngineeringDrawingCreate['drawingType']) || 'part',
          fileUuid: mainUuids[0],
          supplementaryFileUuids: suppUuids.length ? suppUuids : undefined,
          projectId: projectPick.project_id ?? null,
          projectCode: projectPick.project_code ?? null,
          materialUuids: (standardValues.materialUuids as string[]) ?? undefined,
          processRouteUuids: (standardValues.processRouteUuids as string[]) ?? undefined,
          operationUuids: (standardValues.operationUuids as string[]) ?? undefined,
          folderUuid: (standardValues.folderUuid as string | undefined) ?? defaultFolderUuid ?? null,
          securityLevel: (standardValues.securityLevel as EngineeringDrawingCreate['securityLevel']) || 'internal',
          drawingFormat: (standardValues.drawingFormat as EngineeringDrawingCreate['drawingFormat']) ?? undefined,
          description: standardValues.description as string | undefined,
        });
        await saveCustomFieldValues(created.id, customData);
        messageApi.success(t('common.createSuccess'));
        onSuccess(created);
      }
      onClose();
      formRef.current?.resetFields();
      setPreviewCode(null);
      resetFieldValues();
    } catch (err: any) {
      messageApi.error(err?.message || (isEdit ? t('common.updateFailed') : t('common.createFailed')));
    } finally {
      setFormLoading(false);
    }
  };

  const handleClose = () => {
    onClose();
    formRef.current?.resetFields();
    setPreviewCode(null);
    resetFieldValues();
  };

  return (
    <FormModalTemplate
      title={isEdit ? t('app.master-data.drawings.editTitle') : t('app.master-data.drawings.createTitle')}
      open={open}
      onClose={handleClose}
      onFinish={handleSubmit}
      isEdit={isEdit}
      loading={formLoading}
      width={MODAL_CONFIG.STANDARD_WIDTH}
      formRef={formRef as React.RefObject<ProFormInstance>}
      layout="vertical"
      grid
      initialValues={{
        revision: 'A',
        drawingType: defaultType,
        securityLevel: 'internal',
        folderUuid: defaultFolderUuid ?? undefined,
      }}
    >
      <ProFormText
        name="code"
        label={t('app.master-data.drawings.code')}
        rules={[{ required: true }]}
        disabled={isEdit}
        fieldProps={{ maxLength: 50 }}
        colProps={{ span: 12 }}
      />
      <ProFormText
        name="name"
        label={t('app.master-data.drawings.name')}
        rules={[{ required: true }]}
        fieldProps={{ maxLength: 200 }}
        colProps={{ span: 12 }}
      />
      <ProFormText
        name="revision"
        label={t('app.master-data.drawings.revision')}
        rules={[{ required: true }]}
        disabled={isEdit}
        fieldProps={{ maxLength: 20 }}
        colProps={{ span: 12 }}
      />
      {fixedDrawingType ? (
        <ProFormText name="drawingType" hidden initialValue={fixedDrawingType} />
      ) : (
        <DictionarySelect
          name="drawingType"
          label={t('app.master-data.drawings.type')}
          dictionaryCode={DRAWING_TYPE_DICTIONARY_CODE}
          required
          simpleQuickCreate
          formRef={formRef}
          hostResource="master-data:process:drawing"
          colProps={{ span: 12 }}
        />
      )}
      <ProFormSelect
        name="securityLevel"
        label={t('app.master-data.drawings.securityLevel')}
        options={[
          { label: t('app.master-data.drawings.securityLevel.public'), value: 'public' },
          { label: t('app.master-data.drawings.securityLevel.internal'), value: 'internal' },
          { label: t('app.master-data.drawings.securityLevel.secret'), value: 'secret' },
          { label: t('app.master-data.drawings.securityLevel.confidential'), value: 'confidential' },
        ]}
        rules={[{ required: true }]}
        colProps={{ span: 12 }}
      />
      <FolderTreeSelectField folders={folders} />
      <ProFormSelect
        name="drawingFormat"
        label={t('app.master-data.drawings.drawingFormat')}
        allowClear
        options={[
          { label: t('app.master-data.drawings.drawingFormat.2d'), value: '2d' },
          { label: t('app.master-data.drawings.drawingFormat.3d'), value: '3d' },
        ]}
        colProps={{ span: 12 }}
      />
      <CustomFieldsFormSection customFields={customFields} customFieldValues={customFieldValues} gridColumns={2} />
      <ProFormUploadDragger
        name="mainFile"
        label={t('app.master-data.drawings.uploadMain')}
        max={1}
        icon={<InboxOutlined />}
        title={t('app.master-data.drawings.uploadDragHint')}
        description={t('app.master-data.drawings.uploadDragSubHintWithLimit', {
          maxMb: drawingMaxUploadMb,
        })}
        fieldProps={makeUploadFieldProps(false, 'mainFile')}
        rules={[
          {
            validator: async (_, value) => {
              const list = normalizeUploadFileList(value);
              if (!list.length) {
                throw new Error(t('app.master-data.drawings.fileRequired'));
              }
              if (list.some((file) => file.status === 'uploading')) {
                throw new Error(t('app.master-data.drawings.fileUploading'));
              }
              if (!extractUploadFileUuids(list).length) {
                throw new Error(t('app.master-data.drawings.fileRequired'));
              }
            },
          },
        ]}
        colProps={{ span: 12 }}
      />
      <ProFormUploadDragger
        name="supplementaryFiles"
        label={t('app.master-data.drawings.uploadSupplementary')}
        icon={<InboxOutlined />}
        title={t('app.master-data.drawings.uploadDragHint')}
        description={t('app.master-data.drawings.uploadSupplementaryDragSubHintWithLimit', {
          maxMb: drawingMaxUploadMb,
        })}
        fieldProps={makeUploadFieldProps(true, 'supplementaryFiles')}
        colProps={{ span: 12 }}
      />
      <DrawingProjectRefSelect
        name="projectRef"
        label={t('app.master-data.drawings.project')}
        allowManualProjectCode
        idByLabelRef={projectRefIdMapRef}
        placeholder={t('app.master-data.drawings.projectPlaceholder')}
        colProps={{ span: 12 }}
      />
      <ProFormSelect
        name="materialUuids"
        label={t('app.master-data.drawings.materials')}
        mode="multiple"
        options={materialOptions.map(({ label, value }) => ({ label, value }))}
        showSearch
        fieldProps={{
          showSearch: true,
          loading: materialsLoading,
          filterOption: false,
          autoClearSearchValue: false,
          placeholder: t('app.master-data.drawings.materialsPlaceholder', {
            defaultValue: '输入编码或名称搜索物料',
          }),
          onSearch: (keyword: string) => {
            debounceSearchMaterials(keyword);
          },
          onOpenChange: (visible: boolean) => {
            if (visible) {
              void searchMaterialsForSelect();
            }
          },
          listItemHeight: MATERIAL_SELECT_OPTION_ITEM_HEIGHT,
          popupMatchSelectWidth: 480,
          optionRender: (option: { value?: string | number; label?: React.ReactNode }) => {
            const hit = materialOptions.find((m) => m.value === option.value);
            return (
              <MaterialSelectOptionContent
                material={hit?.material}
                fallbackLabel={option.label}
              />
            );
          },
        }}
        colProps={{ span: 12 }}
      />
      <ProFormSelect
        name="processRouteUuids"
        label={t('app.master-data.drawings.routes')}
        mode="multiple"
        options={routeOptions}
        showSearch
        fieldProps={{ optionFilterProp: 'label' }}
        colProps={{ span: 12 }}
      />
      <ProFormSelect
        name="operationUuids"
        label={t('app.master-data.drawings.operations')}
        mode="multiple"
        options={operationOptions}
        showSearch
        fieldProps={{ optionFilterProp: 'label' }}
        colProps={{ span: 12 }}
      />
      {requireChangeSummary || isEdit ? (
        <ProFormTextArea
          name="description"
          label={
            requireChangeSummary
              ? t('app.master-data.drawings.fields.changeSummary')
              : t('common.remark')
          }
          rules={
            requireChangeSummary
              ? [
                  {
                    required: true,
                    message: t('app.master-data.drawings.fields.changeSummaryRequired'),
                  },
                ]
              : undefined
          }
          fieldProps={{ rows: 3 }}
          colProps={{ span: 24 }}
        />
      ) : null}
    </FormModalTemplate>
  );
};

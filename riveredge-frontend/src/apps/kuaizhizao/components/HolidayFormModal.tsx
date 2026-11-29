/**
 * 假期新建/编辑弹窗
 */

import React, { useRef, useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ProForm, ProFormInstance } from '@ant-design/pro-components';
import { App } from 'antd';
import dayjs from 'dayjs';
import { FormModalTemplate } from '../../../components/layout-templates';
import { MODAL_CONFIG } from '../../../components/layout-templates/constants';
import { holidayApi } from '../services/performance';
import type { Holiday, HolidayCreate, HolidayUpdate } from '../types/performance';
import { SchemaFormRenderer } from '../../../components/schema-form';
import { holidayFormSchema } from '../schemas/holiday';
import { useCustomFields } from '../../../hooks/useCustomFields';
import { CustomFieldsFormSection } from '../../../components/custom-fields';
import { PERFORMANCE_FORM_MODAL_CLASS } from '../utils/performanceFormLayout';

const CUSTOM_FIELD_TABLE = 'master_data_holidays';

export interface HolidayFormModalProps {
  /** UniTab：只渲染 ProForm，壳由 DocumentFormPageLayout 提供 */
  embedded?: boolean;
  open: boolean;
  formRef?: React.MutableRefObject<ProFormInstance | undefined>;
  onClose: () => void;
  editUuid: string | null;
  onSuccess: (holiday: Holiday) => void;
  onSubmittingChange?: (loading: boolean) => void;
}

export const HolidayFormModal: React.FC<HolidayFormModalProps> = ({
  embedded = false,
  open,
  formRef: formRefProp,
  onClose,
  editUuid,
  onSuccess,
  onSubmittingChange,
}) => {
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const innerFormRef = useRef<ProFormInstance>();
  const formRef = formRefProp ?? innerFormRef;
  const formActive = embedded || open;
  const [formLoading, setFormLoading] = useState(false);

  const setFormLoadingState = (loading: boolean) => {
    setFormLoading(loading);
    onSubmittingChange?.(loading);
  };

  const {
    customFields,
    customFieldValues,
    loadFieldValues,
    extractFormValues,
    saveCustomFieldValues,
    resetFieldValues,
  } = useCustomFields({ tableName: CUSTOM_FIELD_TABLE, loadWhenOpen: true, open: formActive });

  const isEdit = Boolean(editUuid);

  useEffect(() => {
    if (!formActive) return;
    formRef.current?.resetFields();
    formRef.current?.setFieldsValue({ isActive: true });
    resetFieldValues();
    if (!editUuid) return;
    holidayApi
      .get(editUuid)
      .then(async (detail) => {
        formRef.current?.setFieldsValue({
          name: detail.name,
          holidayDate: detail.holidayDate ? dayjs(detail.holidayDate) : undefined,
          holidayType: detail.holidayType,
          description: detail.description,
          isActive: detail.isActive ?? true,
        });
        const fieldFormValues = await loadFieldValues(detail.id);
        formRef.current?.setFieldsValue(fieldFormValues);
      })
      .catch((err: any) => {
        messageApi.error(err?.message || t('app.master-data.holidays.getDetailFailed'));
      });
  }, [editUuid, formActive, loadFieldValues, messageApi, resetFieldValues, t]);

  const handleSubmit = async (values: any) => {
    try {
      setFormLoadingState(true);
      const { customData, standardValues } = extractFormValues(values);
      const payload = { ...standardValues };
      if (payload.holidayDate && dayjs.isDayjs(payload.holidayDate)) {
        payload.holidayDate = payload.holidayDate.format('YYYY-MM-DD');
      }
      if (isEdit && editUuid) {
        await holidayApi.update(editUuid, payload as HolidayUpdate);
        messageApi.success(t('common.updateSuccess'));
        const updated = await holidayApi.get(editUuid);
        await saveCustomFieldValues(updated.id, customData);
        onSuccess(updated);
      } else {
        if (payload.isActive === undefined) {
          payload.isActive = true;
        }
        const created = await holidayApi.create(payload as HolidayCreate);
        await saveCustomFieldValues(created.id, customData);
        messageApi.success(t('common.createSuccess'));
        onSuccess(created);
      }
      onClose();
      formRef.current?.resetFields();
      resetFieldValues();
    } catch (error: any) {
      messageApi.error(error?.message || (isEdit ? t('common.updateFailed') : t('common.createFailed')));
    } finally {
      setFormLoadingState(false);
    }
  };

  const handleClose = () => {
    onClose();
    formRef.current?.resetFields();
    resetFieldValues();
  };

  const formBody = (
    <SchemaFormRenderer
      schema={holidayFormSchema}
      isEdit={isEdit}
      modalHalfWidthLayout
      slots={{
        customFields: (
          <CustomFieldsFormSection
            customFields={customFields}
            customFieldValues={customFieldValues}
            gridColumns={2}
          />
        ),
      }}
    />
  );

  if (embedded) {
    return (
      <ProForm
        formRef={formRef}
        layout="vertical"
        grid={false}
        submitter={false}
        initialValues={{ isActive: true }}
        onFinish={handleSubmit}
        className={PERFORMANCE_FORM_MODAL_CLASS}
        loading={formLoading}
        onFinishFailed={({ errorFields }) => {
          const first = errorFields?.[0];
          const errText = first?.errors?.filter(Boolean)[0];
          messageApi.error(errText || t('components.layoutTemplates.formModal.checkFormHint'));
        }}
        scrollToFirstError={{ behavior: 'smooth', block: 'center' }}
      >
        {formBody}
      </ProForm>
    );
  }

  return (
    <FormModalTemplate
      title={isEdit ? t('field.holiday.editTitle') : t('field.holiday.createTitle')}
      open={open}
      onClose={handleClose}
      onFinish={handleSubmit}
      isEdit={isEdit}
      loading={formLoading}
      width={MODAL_CONFIG.STANDARD_WIDTH}
      className={PERFORMANCE_FORM_MODAL_CLASS}
      formRef={formRef as React.RefObject<ProFormInstance>}
      initialValues={{ isActive: true }}
      layout="vertical"
      grid={false}
    >
      {formBody}
    </FormModalTemplate>
  );
};

import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { FormInstance } from 'antd';
import { Col, Form, Row } from 'antd';
import {
  ProFormDependency,
  ProFormSelect,
  ProFormSwitch,
  ProFormText,
} from '@ant-design/pro-components';
import CodeField from '../../../../../components/code-field';
import {
  defaultValueSpec,
  normalizeSamplingSpec,
  normalizeValueType,
} from '../../../types/inspectionStepSpec';
import { InspectionStepValueSpecFields, InspectionStepCommonFlagFields, valueTypeOptions } from '../../../components/InspectionStepValueSpecFields';
import { InspectionSamplingSpecFields } from '../../../components/InspectionSamplingSpecFields';
import type { QualityInspectionItemRecord } from '../../../utils/qualityInspectionItemSnapshot';

const P = 'app.kuaizhizao.quality.inspectionItem';

export interface QualityInspectionItemFormFieldsProps {
  form: FormInstance;
  formRef: React.MutableRefObject<any>;
  isCreate: boolean;
  editingId?: number | null;
  current?: QualityInspectionItemRecord | null;
  createCodeSessionKey: number;
}

export const QualityInspectionItemFormFields: React.FC<QualityInspectionItemFormFieldsProps> = ({
  form,
  formRef,
  isCreate,
  editingId,
  current,
  createCodeSessionKey,
}) => {
  const { t } = useTranslation();
  const watchedValueType = Form.useWatch('value_type', form) || 'boolean';
  const watchedValueSpec = Form.useWatch('value_spec', form);
  const samplingTypeOptions = useMemo(
    () => [
      { label: t('app.kuaizhizao.quality.plans.step.fullInspection'), value: 'full' },
      { label: t('app.kuaizhizao.quality.plans.step.sampling'), value: 'sampling' },
    ],
    [t],
  );

  return (
    <Row gutter={16}>
      <Col span={12}>
        <CodeField
          key={
            isCreate
              ? `qii-code-create-${createCodeSessionKey}`
              : `qii-code-edit-${current?.id ?? editingId ?? 'none'}`
          }
          pageCode="kuaizhizao-quality-inspection-item"
          name="item_code"
          label={t(`${P}.col.code`)}
          required={false}
          autoGenerateOnCreate={isCreate}
          showGenerateButton={false}
          documentId={!isCreate ? current?.id ?? editingId : undefined}
          formRef={formRef}
          generateSessionKey={createCodeSessionKey}
        />
      </Col>
      <Col span={12}>
        <ProFormText name="item_name" label={t(`${P}.col.name`)} rules={[{ required: true }]} />
      </Col>
      <Col span={8}>
        <ProFormSelect
          name="value_type"
          label={t('app.kuaizhizao.quality.plans.stepSpec.valueType')}
          rules={[{ required: true }]}
          options={valueTypeOptions(t)}
          fieldProps={{
            onChange: (vt: string) =>
              form.setFieldsValue({ value_spec: defaultValueSpec(normalizeValueType(vt), t) }),
          }}
        />
      </Col>
      <Col span={16}>
        <Form.Item label=" " colon={false}>
          <InspectionStepCommonFlagFields
            value={watchedValueSpec}
            onChange={(partial) => {
              const vt = normalizeValueType(watchedValueType);
              const currentSpec = { ...defaultValueSpec(vt, t), ...(watchedValueSpec || {}) };
              form.setFieldsValue({ value_spec: { ...currentSpec, ...partial } });
            }}
          />
        </Form.Item>
      </Col>
      <Col span={24}>
        <Form.Item name="value_spec" label={t('app.kuaizhizao.quality.plans.stepSpec.specSection')}>
          <InspectionStepValueSpecFields valueType={watchedValueType} formulaRefOptions={[]} />
        </Form.Item>
      </Col>
      <Col span={12}>
        <ProFormText name="inspection_method" label={t('app.kuaizhizao.quality.plans.step.inspectionMethod')} />
      </Col>
      <Col span={12}>
        <ProFormSelect
          name="sampling_type"
          label={t('app.kuaizhizao.quality.plans.step.samplingType')}
          options={samplingTypeOptions}
          fieldProps={{
            onChange: (st: string) => {
              if (st === 'full') {
                form.setFieldsValue({ sampling_spec: normalizeSamplingSpec(undefined) });
              }
            },
          }}
        />
      </Col>
      <Col span={24}>
        <ProFormText
          name="criteria_supplement"
          label={t('app.kuaizhizao.quality.plans.stepSpec.criteriaSupplement')}
        />
      </Col>
      <ProFormDependency name={['sampling_type']}>
        {({ sampling_type }) =>
          sampling_type === 'sampling' ? (
            <Col span={24}>
              <Form.Item name="sampling_spec" label={t('app.kuaizhizao.quality.plans.stepSpec.samplingSection')}>
                <InspectionSamplingSpecFields />
              </Form.Item>
            </Col>
          ) : null
        }
      </ProFormDependency>
      <Col span={24}>
        <ProFormText name="remarks" label={t('common.remark')} />
      </Col>
      <Col span={12}>
        <ProFormSwitch name="is_active" label={t('common.enabled')} />
      </Col>
    </Row>
  );
};
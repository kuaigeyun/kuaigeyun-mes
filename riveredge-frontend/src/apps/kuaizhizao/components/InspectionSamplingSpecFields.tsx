import React, { useEffect } from 'react';
import { Form, InputNumber, Select, Space } from 'antd';
import { useTranslation } from 'react-i18next';
import { normalizeSamplingSpec, type SamplingSpec } from '../types/inspectionStepSpec';

type Props = {
  value?: SamplingSpec;
  onChange?: (spec: SamplingSpec) => void;
};

export const InspectionSamplingSpecFields: React.FC<Props> = ({ value, onChange }) => {
  const { t } = useTranslation();
  const spec = normalizeSamplingSpec(value);

  useEffect(() => {
    onChange?.(normalizeSamplingSpec(value));
    // 挂载时将默认 n/Ac/Re 写入 Form，避免仅展示默认值却未注册字段
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅首次挂载同步
  }, []);

  const patch = (partial: Partial<SamplingSpec>) => {
    onChange?.({ ...spec, ...partial });
  };

  const isLotRatio = spec.mode === 'lot_ratio';

  return (
    <Space wrap align="start">
      <Form.Item
        label={t('app.kuaizhizao.quality.plans.stepSpec.samplingMode')}
        style={{ marginBottom: 0 }}
      >
        <Select
          style={{ width: 160 }}
          value={spec.mode ?? 'fixed'}
          options={[
            {
              value: 'fixed',
              label: t('app.kuaizhizao.quality.plans.stepSpec.samplingModeFixed'),
            },
            {
              value: 'lot_ratio',
              label: t('app.kuaizhizao.quality.plans.stepSpec.samplingModeLotRatio'),
            },
          ]}
          onChange={(mode: 'fixed' | 'lot_ratio') => patch({ mode })}
        />
      </Form.Item>
      {isLotRatio ? (
        <Form.Item
          label={t('app.kuaizhizao.quality.plans.stepSpec.lotSampleRatio')}
          style={{ marginBottom: 0 }}
        >
          <InputNumber
            min={0.01}
            max={100}
            step={1}
            value={spec.lot_sample_ratio ?? 10}
            onChange={(v) => patch({ lot_sample_ratio: v ?? 10 })}
            addonAfter="%"
            style={{ width: 120 }}
          />
        </Form.Item>
      ) : (
        <Form.Item
          label={t('app.kuaizhizao.quality.plans.stepSpec.sampleSize')}
          style={{ marginBottom: 0 }}
        >
          <InputNumber
            min={1}
            value={spec.sample_size}
            onChange={(v) => patch({ sample_size: v ?? 1 })}
            style={{ width: 100 }}
          />
        </Form.Item>
      )}
      <Form.Item
        label={t('app.kuaizhizao.quality.plans.stepSpec.acceptNum')}
        style={{ marginBottom: 0 }}
      >
        <InputNumber
          min={0}
          value={spec.accept_num}
          onChange={(v) => patch({ accept_num: v ?? 0 })}
          style={{ width: 100 }}
        />
      </Form.Item>
      <Form.Item
        label={t('app.kuaizhizao.quality.plans.stepSpec.rejectNum')}
        style={{ marginBottom: 0 }}
      >
        <InputNumber
          min={0}
          value={spec.reject_num}
          onChange={(v) => patch({ reject_num: v ?? 1 })}
          style={{ width: 100 }}
        />
      </Form.Item>
    </Space>
  );
};

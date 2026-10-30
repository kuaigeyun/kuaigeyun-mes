import React, { type ReactNode } from 'react';
import { Row, theme } from 'antd';
import { FormModalGridBlock } from '../../../../../components/layout-templates';
import { FORM_LAYOUT } from '../../../../../components/layout-templates/constants';
import './financeFormFieldGroup.less';

/** 往来账款弹窗内字段分组（四周边框浅底，无左侧色条） */
export function FinanceFormFieldGroup({ title, children }: { title: ReactNode; children: ReactNode }) {
  const { token } = theme.useToken();
  const panelStyle: React.CSSProperties = {
    border: `1px solid ${token.colorBorderSecondary}`,
    borderRadius: token.borderRadiusLG,
    background: token.colorFillTertiary,
    padding: '10px 16px 12px',
  };
  const titleStyle: React.CSSProperties = {
    fontWeight: 500,
    fontSize: token.fontSize,
    lineHeight: token.lineHeight,
    marginBottom: 8,
    color: token.colorText,
  };

  return (
    <FormModalGridBlock style={{ marginBottom: 8 }}>
      <div className="finance-form-field-group" style={panelStyle}>
        <div style={titleStyle}>{title}</div>
        <Row gutter={FORM_LAYOUT.GRID_GUTTER} className="finance-form-field-group__row" wrap>
          {children}
        </Row>
      </div>
    </FormModalGridBlock>
  );
}

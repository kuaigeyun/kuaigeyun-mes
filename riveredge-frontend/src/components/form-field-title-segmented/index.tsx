import React from 'react';

/** 标题专用分段的识别类。ThemedSegmented 见到它就用标题档，高度略高于字段标题文字。 */
export const FORM_FIELD_TITLE_SEGMENTED_CLASS = 'form-field-segmented-sm';

export type FormFieldTitleSegmentedRowProps = {
  title: React.ReactNode;
  children: React.ReactNode;
  className?: string;
};

export function FormFieldTitleSegmentedRow({ title, children, className }: FormFieldTitleSegmentedRowProps) {
  return (
    <span className={['form-field-title-segmented-row', className].filter(Boolean).join(' ')}>
      <span className="form-field-title-segmented-row__text">{title}</span>
      {children}
    </span>
  );
}
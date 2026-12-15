import type { CSSProperties, ReactNode } from 'react';
import { Card } from 'antd';
import {
  DOCUMENT_FORM_PAGE_BODY_STYLE,
  DOCUMENT_FORM_PAGE_HEADER_STYLE,
  DOCUMENT_FORM_PAGE_ROOT_STYLE,
  PAGE_SPACING,
  uniTabsChildPageVerticalInsetStyle,
} from './constants';

export interface DocumentFormPageLayoutProps {
  /** 页头：标题 + 操作按钮 */
  header: ReactNode;
  children: ReactNode;
  style?: CSSProperties;
  headerStyle?: CSSProperties;
  bodyStyle?: CSSProperties;
  /** 追加到可滚动内容区，用于本页需要可见滚动条时 */
  bodyClassName?: string;
}

/**
 * 独立新建/编辑页布局：顶栏固定，表单内容区单独滚动。
 * 内容区统一包一层白底 Card，与各列表页卡片视觉一致。
 */
export function DocumentFormPageLayout({
  header,
  children,
  style,
  headerStyle,
  bodyStyle,
  bodyClassName,
}: DocumentFormPageLayoutProps) {
  return (
    <div
      className="document-form-page-layout"
      style={{
        ...uniTabsChildPageVerticalInsetStyle(),
        ...DOCUMENT_FORM_PAGE_ROOT_STYLE,
        ...style,
      }}
    >
      <div
        className="document-form-page-header"
        style={{ ...DOCUMENT_FORM_PAGE_HEADER_STYLE, ...headerStyle }}
      >
        {header}
      </div>
      <div
        className={['document-form-page-body', bodyClassName].filter(Boolean).join(' ')}
        style={{ ...DOCUMENT_FORM_PAGE_BODY_STYLE, ...bodyStyle }}
      >
        <Card
          className="document-form-page-body-card"
          styles={{ body: { padding: PAGE_SPACING.PADDING } }}
          style={{ marginBottom: 0 }}
        >
          {children}
        </Card>
      </div>
    </div>
  );
}

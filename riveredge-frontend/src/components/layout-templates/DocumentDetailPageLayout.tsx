import type { CSSProperties, ReactNode } from 'react';
import { theme } from 'antd';
import {
  DOCUMENT_FORM_PAGE_HEADER_STYLE,
  DOCUMENT_FORM_PAGE_ROOT_STYLE,
  uniTabsChildPageVerticalInsetStyle,
} from './constants';

const DOCUMENT_DETAIL_PANE_CHROME: CSSProperties = {
  minHeight: 0,
  border: '1px solid var(--ant-color-border-secondary)',
  background: 'var(--ant-color-bg-container)',
};

export interface DocumentDetailPageLayoutProps {
  header: ReactNode;
  /** 换标签仍可见的摘要 */
  summary?: ReactNode;
  main: ReactNode;
  /** 右栏操作记录 / 评论；不传则主栏通栏（timeconfig 关闭操作记录且无评论时） */
  rail?: ReactNode;
  style?: CSSProperties;
}

/**
 * 业务单据详情页：顶栏固定，左栏主体，右栏操作历史与评论。
 */
export function DocumentDetailPageLayout({
  header,
  summary,
  main,
  rail,
  style,
}: DocumentDetailPageLayoutProps) {
  const { token } = theme.useToken();
  const paneRadius = token.borderRadiusLG;

  return (
    <div
      className="document-detail-page-layout"
      style={{
        ...uniTabsChildPageVerticalInsetStyle(),
        ...DOCUMENT_FORM_PAGE_ROOT_STYLE,
        ...style,
      }}
    >
      <div className="document-detail-page-header" style={DOCUMENT_FORM_PAGE_HEADER_STYLE}>
        {header}
      </div>
      {summary ? (
        <div style={{ flexShrink: 0, marginBottom: 12 }}>{summary}</div>
      ) : null}
      <div
        style={{
          flex: '1 1 auto',
          minHeight: 0,
          display: 'flex',
          gap: 16,
          alignItems: 'stretch',
        }}
      >
        <div
          className="document-detail-page-main"
          style={{
            flex: '1 1 auto',
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            borderRadius: paneRadius,
            ...DOCUMENT_DETAIL_PANE_CHROME,
          }}
        >
          {main}
        </div>
        {rail != null && rail !== false ? (
          <div
            className="document-detail-page-rail"
            style={{
              width: 320,
              flex: '0 0 320px',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              minHeight: 0,
              borderRadius: paneRadius,
              ...DOCUMENT_DETAIL_PANE_CHROME,
            }}
          >
            {rail}
          </div>
        ) : null}
      </div>
    </div>
  );
}

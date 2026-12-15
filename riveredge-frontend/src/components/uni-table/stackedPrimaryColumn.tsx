/**
 * UniTable 标准「主从堆叠列」：上行主信息（正常字号、略加重）、下行次信息（小号 + 次要色，可复制）。
 *
 * 与 UniTable 列宽策略配合：
 * - 列上设 `uniTablePrimaryFlex: true` + `minWidth` + 可选 `uniTablePrimaryFlexMaxWidth`；
 * - 带「开始/结束」徽章的日期列用 `UNI_TABLE_STACKED_BADGE_DATE_COLUMN_DEFAULTS`（196px）；
 * - 带徽章的日期时间列用 `UNI_TABLE_STACKED_BADGE_DATETIME_COLUMN_DEFAULTS`（240px）；
 * - 工序步骤轴列用 `UNI_TABLE_OPERATION_STEPS_COLUMN_DEFAULTS`（360px，单元格内横滚）；
 * - 更新人/时间列用 `UNI_TABLE_STACKED_AUDIT_COLUMN_DEFAULTS`（120px）；
 */

import React from 'react';
import { CopyOutlined } from '@ant-design/icons';
import { Typography, theme } from 'antd';
import { EMPTY_VALUE_PLACEHOLDER } from '../../utils/format';
import { LinkedDocumentCode } from '../linked-document-code/LinkedDocumentCode';
import { resolveStackedSecondaryLinkedDocument } from '../../apps/kuaizhizao/utils/linkedDocumentAutoLink';

/** 文档文件夹风格复制图标色（固定淡黄，不随主题色漂移） */
const DOC_FOLDER_COPY_ICON_COLOR = '#d48806';

/**
 * 次行（单号 / 编码 + 复制 + 徽章）测量锚点：UniTable 用 scrollWidth 估 primaryFlex 列宽下界。
 * 展示层列宽不足时主行、次行均省略号截断（title 悬停看全文），禁止压邻列。
 */
export const UNI_TABLE_STACKED_IDENTITY_CLASS = 'uni-table-stacked-identity';
/** 堆叠主列根容器：配合 uni-table.less 裁剪，禁止长文案压邻列 */
export const UNI_TABLE_STACKED_PRIMARY_CELL_CLASS = 'uni-table-stacked-primary-cell';
export const UNI_TABLE_STACKED_PRIMARY_LINE_CLASS = 'uni-table-stacked-primary-line';
export const UNI_TABLE_STACKED_SECONDARY_LINE_CLASS = 'uni-table-stacked-secondary-line';
export const UNI_TABLE_STACKED_PRIMARY_TEXT_CLASS = 'uni-table-stacked-primary-text';
export const UNI_TABLE_STACKED_SECONDARY_TEXT_CLASS = 'uni-table-stacked-secondary-text';

/** 堆叠主列默认列属性（与 uniTableLayoutEngine.resolveLayoutPlan 配对） */
export const UNI_TABLE_STACKED_PRIMARY_COLUMN_DEFAULTS = {
  minWidth: 200,
  uniTablePrimaryFlex: true,
  /** UniTable 分配剩余宽度时的上限，避免主列吃掉整表 */
  uniTablePrimaryFlexMaxWidth: 280,
  resizable: false,
  ellipsis: false,
} as const;

/** 行内「开始/结束」徽章 + 日期 + 可选逾期徽章的最小列宽（table-layout:fixed 下须一次到位） */
export const UNI_TABLE_STACKED_BADGE_DATE_COLUMN_WIDTH = 196;

export const UNI_TABLE_STACKED_BADGE_DATE_COLUMN_DEFAULTS = {
  width: UNI_TABLE_STACKED_BADGE_DATE_COLUMN_WIDTH,
  uniTableKeepWidth: true,
  uniTableStackedBadgeDateColumn: true,
  resizable: false,
  ellipsis: false,
} as const;

/** 行内「开始/结束」徽章 + 日期时间（YYYY-MM-DD HH:mm:ss）+ 可选逾期徽章 */
export const UNI_TABLE_STACKED_BADGE_DATETIME_COLUMN_WIDTH = 240;

export const UNI_TABLE_STACKED_BADGE_DATETIME_COLUMN_DEFAULTS = {
  width: UNI_TABLE_STACKED_BADGE_DATETIME_COLUMN_WIDTH,
  uniTableKeepWidth: true,
  uniTableStackedBadgeDateColumn: true,
  resizable: false,
  ellipsis: false,
} as const;

/** 工单等「工序步骤轴」列：最小宽度 + 单元格内横向滚动，避免节点条带压邻列 */
export const UNI_TABLE_OPERATION_STEPS_COLUMN_MIN_WIDTH = 360;

export const UNI_TABLE_OPERATION_STEPS_COLUMN_DEFAULTS = {
  width: UNI_TABLE_OPERATION_STEPS_COLUMN_MIN_WIDTH,
  minWidth: UNI_TABLE_OPERATION_STEPS_COLUMN_MIN_WIDTH,
  uniTableKeepWidth: true,
  resizable: false,
  ellipsis: false,
} as const;

/** 更新人 + 更新时间堆叠列宽 */
export const UNI_TABLE_STACKED_AUDIT_COLUMN_WIDTH = 120;

export const UNI_TABLE_STACKED_AUDIT_COLUMN_DEFAULTS = {
  width: UNI_TABLE_STACKED_AUDIT_COLUMN_WIDTH,
  uniTableKeepWidth: true,
  uniTableAuditStackedColumn: true,
  hideInSearch: true,
} as const;

/** 与「开始/结束」行前徽章同尺寸（高 16 / 字号 10） */
const STACKED_LINE_BADGE_BOX: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '0 6px',
  width: 36,
  height: 16,
  borderRadius: 10,
  fontSize: 10,
  lineHeight: '16px',
  flexShrink: 0,
  boxSizing: 'border-box',
};

export type UniTableStackedLineBadgeTone = 'neutral' | 'danger';

/** 堆叠列行内紧凑徽章：开始/结束、逾期等同尺寸对齐 */
export function UniTableStackedLineBadge({
  children,
  tone = 'neutral',
}: {
  children: React.ReactNode;
  tone?: UniTableStackedLineBadgeTone;
}) {
  const { token } = theme.useToken();
  const isDanger = tone === 'danger';
  return (
    <span
      style={{
        ...STACKED_LINE_BADGE_BOX,
        border: `1px solid ${isDanger ? token.colorError : token.colorBorderSecondary}`,
        color: isDanger ? '#fff' : token.colorTextSecondary,
        background: isDanger ? token.colorError : token.colorFillTertiary,
      }}
    >
      {children}
    </span>
  );
}

export interface UniTableStackedPrimaryCellProps {
  /** 上行主文案（如客户名、物料名） */
  primary: string;
  /** 上行自定义展示（如客商名权限脱敏）；有值时替代 primary 文本行 */
  primaryContent?: React.ReactNode;
  /** 下行次文案（如单号、编码） */
  secondary: string;
  /** 传入后次行按全局 *_code + *_id 约定自动挂关联抽屉，无需页面写 onSecondaryClick */
  record?: Record<string, unknown>;
  /** 次行对应字段（如 purchase_receipt_code）；缺省则用次行文案匹配 record 上的 *_code */
  secondaryKeys?: string[];
  /** 退出叠列次行自动挂链 */
  skipLinkedDocumentLink?: boolean;
  /** 次行是否显示复制按钮，默认 true；自动挂链时由 LinkedDocumentCode 自带复制 */
  secondaryCopyable?: boolean;
  /** 次行可点（仅本行跳转等非关联单据；关联单号走 record 自动挂链） */
  onSecondaryClick?: () => void;
  /** @deprecated 请用 secondaryExtra；复制按钮前的插槽（历史兼容） */
  secondaryLeadingExtra?: React.ReactNode;
  /** 次行末尾附加内容（如逾期：须用 UniTableStackedLineBadge tone="danger"，与开始/结束同尺寸） */
  secondaryExtra?: React.ReactNode;
  /** 主行末尾附加内容（如拆分工单标签） */
  primaryExtra?: React.ReactNode;
  /** 两行使用相同字号与字重（如计划开始/结束时间） */
  uniformText?: boolean;
  /** 主行是否强调字重（非 uniformText 时生效），默认 true */
  primaryBold?: boolean;
  /** 主行行前徽章（如“开始”） */
  primaryBadge?: React.ReactNode;
  /** 次行行前徽章（如“结束”） */
  secondaryBadge?: React.ReactNode;
  /**
   * inline：主次同一行。stack：上下两行。缺省为 stack。
   * 上下两行只允许用在工单列表（2026-12-11 用户定，物料管理主列表已改为单行）；
   * 其余列表 / 取单表一律单行——名/码、人/时等拆成独立列（`flatListCell.tsx`），不要再用本组件。
   */
  layout?: 'inline' | 'stack';
}

export function UniTableStackedPrimaryCell({
  primary,
  primaryContent,
  secondary,
  record,
  secondaryKeys,
  skipLinkedDocumentLink = false,
  secondaryCopyable = true,
  onSecondaryClick,
  secondaryLeadingExtra,
  secondaryExtra,
  primaryExtra,
  uniformText = false,
  primaryBold = true,
  primaryBadge,
  secondaryBadge,
  layout = 'stack',
}: UniTableStackedPrimaryCellProps) {
  const { token } = theme.useToken();
  const primaryText = String(primary ?? '').trim() || EMPTY_VALUE_PLACEHOLDER;
  const secondaryText = String(secondary ?? '').trim() || EMPTY_VALUE_PLACEHOLDER;
  const linkedDoc =
    skipLinkedDocumentLink || !record
      ? null
      : resolveStackedSecondaryLinkedDocument(record, secondaryText, secondaryKeys);
  const rowGap = 6;
  const copyIconStyle: React.CSSProperties = { color: DOC_FOLDER_COPY_ICON_COLOR, fontSize: 11 };
  const primaryLineStyle: React.CSSProperties = uniformText
    ? { fontSize: token.fontSize, fontWeight: 400, lineHeight: 1.25, maxWidth: '100%' }
    : { fontSize: token.fontSize, fontWeight: primaryBold ? 500 : 400, lineHeight: 1.25, maxWidth: '100%' };
  const primaryRowHeight = Math.round(token.fontSize * 1.25);
  const secondaryLineStyle: React.CSSProperties = uniformText
    ? { fontSize: token.fontSize, fontWeight: 400, lineHeight: 1.25, whiteSpace: 'nowrap' }
    : { fontSize: token.fontSizeSM, lineHeight: 1.2, whiteSpace: 'nowrap' };

  const primaryTextStyle: React.CSSProperties = {
    ...primaryLineStyle,
    margin: 0,
    lineHeight: `${primaryRowHeight}px`,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    ...(primaryExtra
      ? { flex: '0 1 auto', maxWidth: '100%' }
      : { flex: '1 1 auto', width: '100%' }),
  };

  const secondaryTextEllipsisStyle: React.CSSProperties = {
    ...secondaryLineStyle,
    minWidth: 0,
    flex: '1 1 auto',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    maxWidth: '100%',
  };
  const inline = layout !== 'stack';

  return (
    <div
      className={UNI_TABLE_STACKED_PRIMARY_CELL_CLASS}
      style={{
        display: 'flex',
        flexDirection: inline ? 'row' : 'column',
        alignItems: inline ? 'center' : undefined,
        columnGap: inline ? rowGap : undefined,
        gap: 0,
        minWidth: 0,
        maxWidth: '100%',
        width: '100%',
        overflow: 'hidden',
      }}
    >
      <div
        className={UNI_TABLE_STACKED_PRIMARY_LINE_CLASS}
        style={{
          display: 'flex',
          alignItems: 'center',
          columnGap: rowGap,
          flexWrap: 'nowrap',
          minWidth: 0,
          minHeight: primaryRowHeight,
          width: inline ? undefined : '100%',
          flex: inline ? '0 1 auto' : undefined,
          maxWidth: inline ? '58%' : '100%',
          overflow: 'hidden',
        }}
      >
        {primaryBadge ? <UniTableStackedLineBadge>{primaryBadge}</UniTableStackedLineBadge> : null}
        <span
          className={UNI_TABLE_STACKED_PRIMARY_TEXT_CLASS}
          title={primaryText}
          style={primaryTextStyle}
        >
          {primaryContent ?? primaryText}
        </span>
        {primaryExtra}
      </div>
      <div
        className={`${UNI_TABLE_STACKED_SECONDARY_LINE_CLASS} ${UNI_TABLE_STACKED_IDENTITY_CLASS}`}
        style={{
          display: 'flex',
          alignItems: 'center',
          columnGap: rowGap,
          marginTop: inline ? 0 : 1,
          flexWrap: 'nowrap',
          minWidth: 0,
          maxWidth: inline ? undefined : '100%',
          width: inline ? undefined : '100%',
          flex: inline ? '1 1 auto' : undefined,
          overflow: 'hidden',
        }}
      >
        {secondaryBadge ? <UniTableStackedLineBadge>{secondaryBadge}</UniTableStackedLineBadge> : null}
        {linkedDoc ? (
          <LinkedDocumentCode
            documentType={linkedDoc.documentType}
            documentId={linkedDoc.documentId}
            code={linkedDoc.code}
            copyable={secondaryCopyable}
            ellipsis
            style={secondaryLineStyle}
          />
        ) : secondaryCopyable && secondaryText !== '-' ? (
          <span className="uni-table-copyable" style={{ flex: '0 1 auto', maxWidth: '100%', minWidth: 0 }}>
            {onSecondaryClick ? (
              <Typography.Link
                onClick={(e) => {
                  e.stopPropagation();
                  onSecondaryClick();
                }}
                className={`uni-table-copyable-text ${UNI_TABLE_STACKED_SECONDARY_TEXT_CLASS}`}
                title={secondaryText}
                style={secondaryLineStyle}
              >
                {secondaryText}
              </Typography.Link>
            ) : (
              <span
                className={`uni-table-copyable-text ${UNI_TABLE_STACKED_SECONDARY_TEXT_CLASS}`}
                title={secondaryText}
                style={{
                  ...secondaryLineStyle,
                  ...(uniformText ? {} : { color: token.colorTextSecondary }),
                }}
              >
                {secondaryText}
              </span>
            )}
            {secondaryLeadingExtra}
            <Typography.Text
              className="uni-table-copyable-icon"
              copyable={{
                text: secondaryText,
                icon: [
                  <CopyOutlined key="copy" style={copyIconStyle} />,
                  <CopyOutlined key="copied" style={{ ...copyIconStyle, color: '#52c41a' }} />,
                ],
                tooltips: ['复制', '已复制'],
              }}
              style={{ flex: 'none', margin: 0, width: 'auto', padding: 0 }}
            />
          </span>
        ) : onSecondaryClick && secondaryText !== '-' ? (
          <Typography.Link
            onClick={(e) => {
              e.stopPropagation();
              onSecondaryClick();
            }}
            className={UNI_TABLE_STACKED_SECONDARY_TEXT_CLASS}
            title={secondaryText}
            style={secondaryTextEllipsisStyle}
          >
            {secondaryText}
          </Typography.Link>
        ) : (
          <Typography.Text
            {...(uniformText ? {} : { type: 'secondary' as const })}
            className={UNI_TABLE_STACKED_SECONDARY_TEXT_CLASS}
            title={secondaryText}
            style={secondaryTextEllipsisStyle}
          >
            {secondaryText}
          </Typography.Text>
        )}
        {linkedDoc || !(secondaryCopyable && secondaryText !== '-') ? secondaryLeadingExtra : null}
        {secondaryExtra}
      </div>
    </div>
  );
}

/** 物料次行：编号 - 规格（无规格则仅编号） */
export function formatMaterialCodeSpecLine(code?: string | null, spec?: string | null): string {
  const c = code?.trim() ?? '';
  const s = spec?.trim() ?? '';
  if (c && s) return `${c} - ${s}`;
  return c || s || EMPTY_VALUE_PLACEHOLDER;
}

/**
 * 按容器像素宽做中间省略（保留首尾）。悬停 title 仍为全文。
 * 用于物料次行规格等「可截断」段；编号等标识段勿用本组件。
 */
export function UniTableMiddleEllipsisText({
  text,
  style,
  className,
}: {
  text: string;
  style?: React.CSSProperties;
  className?: string;
}) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const [display, setDisplay] = React.useState(text);

  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    const measure = (sample: string): number => {
      if (!ctx) return sample.length * 8;
      const cs = window.getComputedStyle(el);
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`.trim();
      return ctx.measureText(sample).width;
    };

    const fit = () => {
      const available = el.clientWidth;
      if (!(available > 0)) {
        setDisplay(text);
        return;
      }
      if (measure(text) <= available) {
        setDisplay(text);
        return;
      }
      let lo = 0;
      let hi = Math.floor(text.length / 2);
      let best = '…';
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (mid <= 0) {
          hi = mid - 1;
          continue;
        }
        const candidate = `${text.slice(0, mid)}…${text.slice(text.length - mid)}`;
        if (measure(candidate) <= available) {
          best = candidate;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      setDisplay(best);
    };

    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => fit()) : null;
    if (ro) ro.observe(el);
    return () => ro?.disconnect();
  }, [text]);

  return (
    <span
      ref={ref}
      className={className}
      title={text}
      style={{
        minWidth: 0,
        flex: '1 1 auto',
        overflow: 'hidden',
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      {display}
    </span>
  );
}

export interface MaterialStackedCellProps {
  material_name?: string | null;
  material_code?: string | null;
  material_spec?: string | null;
  secondaryCopyable?: boolean;
  primaryExtra?: React.ReactNode;
  /** inline：名称与编号规格同一行。stack：上下两行。默认 inline。 */
  layout?: 'inline' | 'stack';
}

/** 物料主从堆叠单元格：名称 / 编号·规格（规格过长时中间省略，编号不截断） */
export function MaterialStackedCell({
  material_name,
  material_code,
  material_spec,
  secondaryCopyable = true,
  primaryExtra,
  layout = 'stack',
}: MaterialStackedCellProps) {
  const { token } = theme.useToken();
  const name = String(material_name ?? '').trim() || EMPTY_VALUE_PLACEHOLDER;
  const code = String(material_code ?? '').trim();
  const spec = String(material_spec ?? '').trim();
  const copyIconStyle: React.CSSProperties = { color: DOC_FOLDER_COPY_ICON_COLOR, fontSize: 11 };
  const primaryRowHeight = Math.round(token.fontSize * 1.25);
  const secondaryLineStyle: React.CSSProperties = {
    fontSize: token.fontSizeSM,
    lineHeight: 1.2,
    whiteSpace: 'nowrap',
    color: token.colorTextSecondary,
  };
  const inline = layout !== 'stack';

  return (
    <div
      className={UNI_TABLE_STACKED_PRIMARY_CELL_CLASS}
      style={{
        display: 'flex',
        flexDirection: inline ? 'row' : 'column',
        alignItems: inline ? 'center' : undefined,
        columnGap: inline ? 6 : undefined,
        gap: 0,
        minWidth: 0,
        maxWidth: '100%',
        width: '100%',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          columnGap: 6,
          flexWrap: 'nowrap',
          minWidth: 0,
          minHeight: primaryRowHeight,
          width: inline ? undefined : '100%',
          flex: inline ? '0 1 auto' : undefined,
          maxWidth: inline ? '46%' : '100%',
        }}
      >
        <span
          className={UNI_TABLE_STACKED_PRIMARY_TEXT_CLASS}
          title={name}
          style={{
            margin: 0,
            fontSize: token.fontSize,
            fontWeight: 500,
            lineHeight: `${primaryRowHeight}px`,
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            ...(primaryExtra
              ? { flex: '0 1 auto', maxWidth: '100%' }
              : { flex: '1 1 auto', width: '100%' }),
          }}
        >
          {name}
        </span>
        {primaryExtra}
      </div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          columnGap: 6,
          marginTop: inline ? 0 : 1,
          flexWrap: 'nowrap',
          minWidth: 0,
          maxWidth: inline ? undefined : '100%',
          overflow: 'hidden',
          width: inline ? undefined : '100%',
          flex: inline ? '1 1 auto' : undefined,
        }}
      >
        {code ? (
          <span className={UNI_TABLE_STACKED_IDENTITY_CLASS} style={{ ...secondaryLineStyle, flexShrink: 0 }}>
            {code}
          </span>
        ) : null}
        {secondaryCopyable && code ? (
          <Typography.Text
            copyable={{
              text: code,
              icon: [
                <CopyOutlined key="copy" style={copyIconStyle} />,
                <CopyOutlined key="copied" style={{ ...copyIconStyle, color: '#52c41a' }} />,
              ],
              tooltips: ['复制', '已复制'],
            }}
            style={{ margin: 0, flexShrink: 0 }}
          />
        ) : null}
        {code && spec ? <span style={{ ...secondaryLineStyle, flexShrink: 0 }}>-</span> : null}
        {spec ? (
          <UniTableMiddleEllipsisText text={spec} style={secondaryLineStyle} />
        ) : !code ? (
          <Typography.Text type="secondary" style={secondaryLineStyle}>
            -
          </Typography.Text>
        ) : null}
      </div>
    </div>
  );
}

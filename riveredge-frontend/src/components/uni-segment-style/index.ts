/**
 * 分段选择器四档。样式见同目录 `uni-segment-style.less`（入口在 main.tsx 引入）。
 * 一档一个类，不要再叠高度类和宽度类。
 */
export const UNI_SEGMENT_STYLE_NAMES = [
  'standard-container',
  'standard-text',
  'compact-text',
  'title',
] as const;

export type UniSegmentStyleName = (typeof UNI_SEGMENT_STYLE_NAMES)[number];

/** 标准大小适应容器 */
export const UNI_SEGMENT_STYLE_STANDARD_CONTAINER_CLASS = 'uni-segment-style-standard-container';

/** 标准大小适应文字 */
export const UNI_SEGMENT_STYLE_STANDARD_TEXT_CLASS = 'uni-segment-style-standard-text';

/** 紧凑大小适应文字 */
export const UNI_SEGMENT_STYLE_COMPACT_TEXT_CLASS = 'uni-segment-style-compact-text';

/** 标题专用：略高于字段标题文字 */
export const UNI_SEGMENT_STYLE_TITLE_CLASS = 'uni-segment-style-title';

const UNI_SEGMENT_STYLE_CLASS_BY_NAME: Record<UniSegmentStyleName, string> = {
  'standard-container': UNI_SEGMENT_STYLE_STANDARD_CONTAINER_CLASS,
  'standard-text': UNI_SEGMENT_STYLE_STANDARD_TEXT_CLASS,
  'compact-text': UNI_SEGMENT_STYLE_COMPACT_TEXT_CLASS,
  title: UNI_SEGMENT_STYLE_TITLE_CLASS,
};

export function uniSegmentStyleClass(name: UniSegmentStyleName): string {
  return UNI_SEGMENT_STYLE_CLASS_BY_NAME[name];
}

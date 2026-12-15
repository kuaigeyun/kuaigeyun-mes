/** 内置税率下拉。百分比整数：13、9、6、3、1、0。 */
export const BUILTIN_TAX_RATE_OPTIONS: { label: string; value: number }[] = [
  { label: '13%', value: 13 },
  { label: '9%', value: 9 },
  { label: '6%', value: 6 },
  { label: '3%', value: 3 },
  { label: '1%', value: 1 },
  { label: '0%', value: 0 },
];

/** 同一组税率，标签由调用方决定（物料默认值用说明文案）。 */
export function builtinTaxRateSelectOptions(
  labelOf: (value: number, shortLabel: string) => string,
): { label: string; value: number }[] {
  return BUILTIN_TAX_RATE_OPTIONS.map((opt) => ({
    value: opt.value,
    label: labelOf(opt.value, opt.label),
  }));
}

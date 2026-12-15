/** 失焦时按业务 precision 量化落值。编辑框展示不补零，见 patchedAntdInputNumber。 */
export function roundInputNumberPrecision(value: number, precision: number): number {
  if (!Number.isFinite(value)) {
    return value;
  }
  if (precision <= 0) {
    return Math.round(value);
  }
  const factor = 10 ** precision;
  return Math.round(value * factor + Number.EPSILON) / factor;
}

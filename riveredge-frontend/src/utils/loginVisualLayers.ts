/** 登录页左栏视觉层：装饰图、动画装饰、装饰线条、背景图 */

export type LoginDecorationKind = 'image' | 'lottie';
export type LoginDecorationMode = 'off' | LoginDecorationKind;

export function resolveLoginDecorationKind(args: {
  decorationEnabled: boolean;
  lottieEnabled: boolean;
  hasImage: boolean;
  hasLottie: boolean;
}): LoginDecorationKind {
  if (args.decorationEnabled && !args.lottieEnabled) return 'image';
  if (args.lottieEnabled && !args.decorationEnabled) return 'lottie';
  if (args.hasImage && !args.hasLottie) return 'image';
  if (args.hasLottie && !args.hasImage) return 'lottie';
  return 'image';
}

export function resolveLoginDecorationMode(args: {
  decorationEnabled: boolean;
  lottieEnabled: boolean;
}): LoginDecorationMode {
  if (args.decorationEnabled && !args.lottieEnabled) return 'image';
  if (args.lottieEnabled && !args.decorationEnabled) return 'lottie';
  if (!args.decorationEnabled && !args.lottieEnabled) return 'off';
  return 'image';
}

/** 同时关闭装饰图与动画装饰后，是否仍至少保留一层左栏视觉 */
export function canDisableLoginPageDecoration(getFieldValue: (name: LoginVisualLayerField) => unknown): boolean {
  const flags = readLoginVisualLayerFlags(getFieldValue);
  const after = { ...flags, decoration: false, decorationLottie: false };
  return anyLoginVisualLayerEnabled(after);
}

export type LoginVisualLayerField =
  | 'login_decoration_enabled'
  | 'login_decoration_lottie_enabled'
  | 'login_background_lines_enabled'
  | 'login_background_enabled';

export type LoginVisualLayerFlags = {
  decoration: boolean;
  decorationLottie: boolean;
  backgroundLines: boolean;
  background: boolean;
};

/** 未配置时默认开启 */
export function isLoginVisualLayerEnabled(value: unknown, defaultEnabled = true): boolean {
  if (value === null || value === undefined) return defaultEnabled;
  return value !== false;
}

export function readLoginVisualLayerFlags(
  getFieldValue: (name: LoginVisualLayerField) => unknown,
): LoginVisualLayerFlags {
  return {
    decoration: isLoginVisualLayerEnabled(getFieldValue('login_decoration_enabled')),
    decorationLottie: isLoginVisualLayerEnabled(getFieldValue('login_decoration_lottie_enabled')),
    backgroundLines: isLoginVisualLayerEnabled(getFieldValue('login_background_lines_enabled')),
    background: isLoginVisualLayerEnabled(getFieldValue('login_background_enabled')),
  };
}

export function anyLoginVisualLayerEnabled(flags: LoginVisualLayerFlags): boolean {
  return flags.decoration || flags.decorationLottie || flags.backgroundLines || flags.background;
}

export function validateLoginVisualLayers(flags: LoginVisualLayerFlags): void {
  if (!anyLoginVisualLayerEnabled(flags)) {
    throw new Error('LOGIN_VISUAL_LAYER_AT_LEAST_ONE');
  }
}

const FIELD_TO_FLAG: Record<LoginVisualLayerField, keyof LoginVisualLayerFlags> = {
  login_decoration_enabled: 'decoration',
  login_decoration_lottie_enabled: 'decorationLottie',
  login_background_lines_enabled: 'backgroundLines',
  login_background_enabled: 'background',
};

/** 关闭某一视觉层时：若会导致四层全部关闭则返回 false */
export function guardLoginVisualLayerDisable(args: {
  getFieldValue: (name: LoginVisualLayerField) => unknown;
  field: LoginVisualLayerField;
  nextEnabled: boolean;
}): boolean {
  if (args.nextEnabled) return true;
  const flags = readLoginVisualLayerFlags(args.getFieldValue);
  const key = FIELD_TO_FLAG[args.field];
  const after = { ...flags, [key]: false };
  return anyLoginVisualLayerEnabled(after);
}
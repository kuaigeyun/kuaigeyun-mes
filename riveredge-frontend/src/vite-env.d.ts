/// <reference types="vite/client" />

declare module '*.svg' {
  const src: string;
  export default src;
}

declare module '*.png' {
  const src: string;
  export default src;
}

declare const __BUILD_TIME__: string;
declare const __MODE__: string;
declare const __IS_MONOLITHIC__: boolean;
declare const __IS_SAAS__: boolean;

declare module 'virtual:ui-locales' {
  const loaders: Record<string, () => Promise<Record<string, string>>>;
  export default loaders;
}

declare module 'virtual:ui-locale/zh-CN/core' {
  const dictionary: Record<string, string>;
  export default dictionary;
}

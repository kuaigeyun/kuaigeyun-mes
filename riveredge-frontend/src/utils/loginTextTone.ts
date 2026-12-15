/**
 * 登录页左栏文字深浅。
 * auto：有背景图时按画面平均亮度，否则按主题色，选对比更高的深色或浅色文字。
 */

export type LoginTextTone = 'auto' | 'light' | 'dark';

/** 未填写时的文字颜色。自动、深色须显式选择。 */
export const LOGIN_TEXT_TONE_DEFAULT: LoginTextTone = 'light';

export interface LoginTextPalette {
  color: string;
  muted: string;
  heading: string;
  link: string;
}

const LIGHT_PALETTE: LoginTextPalette = {
  color: '#ffffff',
  muted: 'rgba(255, 255, 255, 0.8)',
  heading: '#ffffff',
  link: 'rgba(255, 255, 255, 0.95)',
};

const DARK_PALETTE: LoginTextPalette = {
  color: 'rgba(0, 0, 0, 0.88)',
  muted: 'rgba(0, 0, 0, 0.65)',
  heading: 'rgba(0, 0, 0, 0.88)',
  link: 'rgba(0, 0, 0, 0.88)',
};

/** 未单独设置左栏背景色时，左栏仍用主题色。 */
export function resolveLoginLeftBackgroundColor(value: unknown, themeColor: string): string {
  const text = String(value ?? '').trim();
  return text || themeColor;
}

export function normalizeLoginTextTone(value: unknown): LoginTextTone {
  const text = String(value ?? '').trim().toLowerCase();
  if (text === 'auto' || text === 'light' || text === 'dark') return text;
  return LOGIN_TEXT_TONE_DEFAULT;
}

function channelToLinear(channel: number): number {
  const s = channel / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(r: number, g: number, b: number): number {
  return 0.2126 * channelToLinear(r) + 0.7152 * channelToLinear(g) + 0.0722 * channelToLinear(b);
}

/** 深色字与浅色字谁对比更高，用谁。分界约在相对亮度 0.179。 */
export function textToneFromLuminance(luminance: number): 'light' | 'dark' {
  const darkContrast = (luminance + 0.05) / 0.05;
  const lightContrast = 1.05 / (luminance + 0.05);
  return darkContrast >= lightContrast ? 'dark' : 'light';
}

export function luminanceFromCssColor(color: string): number | null {
  const text = color.trim();
  const hex = text.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) {
      h = h.split('').map((part) => part + part).join('');
    }
    const n = Number.parseInt(h, 16);
    return relativeLuminance((n >> 16) & 255, (n >> 8) & 255, n & 255);
  }
  const rgb = text.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!rgb) return null;
  return relativeLuminance(Number(rgb[1]), Number(rgb[2]), Number(rgb[3]));
}

export function textToneFromCssColor(color: string): 'light' | 'dark' {
  const luminance = luminanceFromCssColor(color);
  if (luminance == null) return 'light';
  return textToneFromLuminance(luminance);
}

export function loginTextPalette(tone: 'light' | 'dark'): LoginTextPalette {
  return tone === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;
}

export function loginTextPaletteStyle(palette: LoginTextPalette): Record<string, string> {
  return {
    '--login-text-color': palette.color,
    '--login-text-muted': palette.muted,
    '--login-text-heading': palette.heading,
    '--login-text-link': palette.link,
  };
}

/** 背景图无法读像素时返回 null，调用方改用主题色。 */
export function sampleImageLuminance(url: string): Promise<number | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const size = 24;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        let r = 0;
        let g = 0;
        let b = 0;
        let count = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 16) continue;
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
          count += 1;
        }
        if (count === 0) {
          resolve(null);
          return;
        }
        resolve(relativeLuminance(r / count, g / count, b / count));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

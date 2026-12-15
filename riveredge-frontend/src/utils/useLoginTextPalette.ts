import { useEffect, useState } from 'react';
import {
  loginTextPalette,
  normalizeLoginTextTone,
  sampleImageLuminance,
  textToneFromCssColor,
  textToneFromLuminance,
  type LoginTextPalette,
} from './loginTextTone';

export function useLoginTextPalette(options: {
  tone: unknown;
  themeColor?: string;
  backgroundImageUrl?: string | null;
  backgroundImageEnabled?: boolean;
}): LoginTextPalette {
  const tone = normalizeLoginTextTone(options.tone);
  const themeColor = options.themeColor || '#1890ff';
  const imageUrl =
    options.backgroundImageEnabled && options.backgroundImageUrl
      ? options.backgroundImageUrl
      : null;
  const [imageTone, setImageTone] = useState<'light' | 'dark' | null>(null);

  useEffect(() => {
    if (tone !== 'auto' || !imageUrl) {
      setImageTone(null);
      return undefined;
    }
    let cancelled = false;
    void sampleImageLuminance(imageUrl).then((luminance) => {
      if (cancelled) return;
      setImageTone(luminance == null ? null : textToneFromLuminance(luminance));
    });
    return () => {
      cancelled = true;
    };
  }, [tone, imageUrl]);

  if (tone === 'light' || tone === 'dark') return loginTextPalette(tone);
  if (imageTone) return loginTextPalette(imageTone);
  return loginTextPalette(textToneFromCssColor(themeColor));
}

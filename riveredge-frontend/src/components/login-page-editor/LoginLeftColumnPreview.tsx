import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';

import LoginLogoMark, {
  resolveLoginLogoAspect,
  resolveLoginLogoHeight,
  resolveLoginLogoShowBackground,
} from '../login-logo-mark';

import { sanitizeHtml, looksLikeHtml } from '../../utils/sanitizeHtml';
import { resolveLoginContentWidth } from '../../utils/loginContentWidth';
import { loginTextPaletteStyle, resolveLoginLeftBackgroundColor } from '../../utils/loginTextTone';
import { useLoginTextPalette } from '../../utils/useLoginTextPalette';

import {
  DEFAULT_SITE_LOGO_URL,
  nextSiteLogoUrlAfterImageError,
} from '../../constants/siteAssets';
import { isLoginVisualLayerEnabled } from '../../utils/loginVisualLayers';
import {
  fetchLoginDecorationLottieJson,
  prepareLoginDecorationAnimation,
} from '../../utils/loginDecorationLottie';
import { prepareLoginDecorationLottie } from '../../utils/lottieTheme';

import './login-page-editor.less';

const LottiePlayer = lazy(() => import('lottie-react').then((m) => ({ default: m.default })));



export interface LoginLeftColumnPreviewProps {

  themeColor?: string;

  /** 左栏纯色背景；空则用主题色 */
  leftBackgroundColor?: string;

  /** 无背景图时是否叠四角暗影 */
  leftGradientEnabled?: boolean;

  platformName?: string;

  loginTitle?: string;

  loginContent?: string;

  contentWidth?: number;

  textTone?: string;

  logoUrl?: string;

  logoShowBackground?: boolean;

  logoAspect?: string;

  logoHeight?: number;

  decorationUrl?: string;

  /** 动画装饰：Lottie JSON 的 URL 或文件 UUID */
  decorationLottieJson?: string;

  backgroundUrl?: string;

  decorationEnabled?: boolean;

  decorationLottieEnabled?: boolean;

  backgroundEnabled?: boolean;

  backgroundLinesEnabled?: boolean;

  locale?: 'zh-CN' | 'en-US';

  /** 站点设置左栏预览：宽高铺满预览容器 */
  variant?: 'default' | 'editor-fill';

}



const LoginLeftColumnPreview: React.FC<LoginLeftColumnPreviewProps> = ({

  themeColor = '#1890ff',

  leftBackgroundColor,

  leftGradientEnabled = true,

  platformName,

  loginTitle,

  loginContent,

  contentWidth,

  textTone,

  logoUrl,

  logoShowBackground,

  logoAspect,

  logoHeight,

  decorationUrl,
  decorationLottieJson,

  backgroundUrl,

  decorationEnabled = true,

  decorationLottieEnabled = true,

  backgroundEnabled = true,

  backgroundLinesEnabled = true,

  locale = 'zh-CN',

  variant = 'default',

}) => {

  const showDecorationImage = isLoginVisualLayerEnabled(decorationEnabled);

  const showDecorationLottie = isLoginVisualLayerEnabled(decorationLottieEnabled);

  const showBackgroundImage = isLoginVisualLayerEnabled(backgroundEnabled);

  const showBackgroundLines = isLoginVisualLayerEnabled(backgroundLinesEnabled);

  const panelBackground = resolveLoginLeftBackgroundColor(leftBackgroundColor, themeColor);

  const textPalette = useLoginTextPalette({
    tone: textTone,
    themeColor: panelBackground,
    backgroundImageUrl: backgroundUrl,
    backgroundImageEnabled: showBackgroundImage,
  });



  const contentHtml = useMemo(() => {

    const raw = (loginContent || '').trim();

    if (!raw) return '';

    if (looksLikeHtml(raw)) {

      return sanitizeHtml(raw);

    }

    return sanitizeHtml(`<p>${raw.replace(/\n/g, '<br>')}</p>`);

  }, [loginContent]);



  const displayTitle = loginTitle || platformName || (locale === 'en-US' ? 'Platform Name' : '平台名称');

  const displayPlatformName = platformName || (locale === 'en-US' ? 'Platform' : '平台');

  const showDecorationLayer = showDecorationImage || showDecorationLottie;

  const effectiveLogoSrc = useMemo(() => {
    const raw = typeof logoUrl === 'string' ? logoUrl.trim() : '';
    return raw || DEFAULT_SITE_LOGO_URL;
  }, [logoUrl]);

  const [logoSrc, setLogoSrc] = useState(effectiveLogoSrc);
  const [logoBroken, setLogoBroken] = useState(false);

  useEffect(() => {
    setLogoSrc(effectiveLogoSrc);
    setLogoBroken(false);
  }, [effectiveLogoSrc]);

  const [decorationLottieData, setDecorationLottieData] = useState<object | null>(null);

  useEffect(() => {
    if (!showDecorationLottie) {
      setDecorationLottieData(null);
      return;
    }
    let cancelled = false;
    const load = async () => {
      try {
        const builtin = (await import('../../../static/lottie/login.json')).default as object;
        const preparedBuiltin = prepareLoginDecorationLottie(builtin);
        const raw = typeof decorationLottieJson === 'string' ? decorationLottieJson.trim() : '';
        if (!raw) {
          if (!cancelled) {
            setDecorationLottieData(preparedBuiltin);
          }
          return;
        }
        const custom = await fetchLoginDecorationLottieJson(raw);
        if (!cancelled) {
          setDecorationLottieData(
            prepareLoginDecorationAnimation(custom, preparedBuiltin) as object,
          );
        }
      } catch {
        if (!cancelled) {
          setDecorationLottieData(null);
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [showDecorationLottie, decorationLottieJson]);

  const brandRow = (
    <div className="login-left-column-preview-logo">
      <LoginLogoMark
        src={logoBroken ? undefined : logoSrc}
        alt={displayPlatformName}
        broken={logoBroken}
        showBackground={resolveLoginLogoShowBackground(logoShowBackground)}
        aspect={resolveLoginLogoAspect(logoAspect)}
        height={resolveLoginLogoHeight(logoHeight)}
        onError={() => {
          const next = nextSiteLogoUrlAfterImageError(logoSrc);
          if (next === logoSrc) {
            setLogoBroken(true);
            return;
          }
          setLogoSrc(next);
        }}
      />
      <p className="login-left-column-preview-platform-name">{displayPlatformName}</p>
    </div>
  );

  const decorationBlock =
    showDecorationLayer ? (
      <div className="login-left-column-preview-decoration">
        {decorationUrl && showDecorationImage ? (
          <img src={decorationUrl} alt="" />
        ) : showDecorationImage ? (
          <div className="login-left-column-preview-decoration-image-placeholder" aria-hidden />
        ) : showDecorationLottie ? (
          decorationLottieData ? (
            <Suspense
              fallback={<div className="login-left-column-preview-decoration-lottie-placeholder" aria-hidden />}
            >
              <LottiePlayer animationData={decorationLottieData} loop />
            </Suspense>
          ) : (
            <div className="login-left-column-preview-decoration-lottie-placeholder" aria-hidden />
          )
        ) : null}
      </div>
    ) : null;

  const titleAndContent = (
    <>
      <h3 className="login-left-column-preview-title">{displayTitle}</h3>
      {contentHtml ? (
        <div
          className="login-left-column-preview-content"
          dangerouslySetInnerHTML={{ __html: contentHtml }}
        />
      ) : (
        <div className="login-left-column-preview-content" style={{ opacity: 0.55 }}>
          {locale === 'en-US'
            ? 'Login page content will appear here.'
            : '登录页内容将显示在此处。'}
        </div>
      )}
    </>
  );

  return (

    <div

      className={`login-left-column-preview${locale === 'en-US' ? ' lang-en' : ''}${variant === 'editor-fill' ? ' login-left-column-preview--editor-fill' : ''}`}

      style={{
        background: panelBackground,
        ['--login-content-ref-width' as string]: resolveLoginContentWidth(contentWidth),
        ...loginTextPaletteStyle(textPalette),
      }}

    >

      {showBackgroundImage && backgroundUrl ? (

        <div className="login-left-column-preview-bg" aria-hidden>

          <img src={backgroundUrl} alt="" />

        </div>

      ) : null}

      {showBackgroundLines && !backgroundUrl ? (
        <div className="login-left-column-preview-lines" aria-hidden />
      ) : null}

      {(showBackgroundImage && backgroundUrl) || (leftGradientEnabled && showBackgroundLines && !backgroundUrl) ? (
        <div className="login-left-column-preview-bg-overlay" aria-hidden />
      ) : null}



      {brandRow}
      <div className="login-left-column-preview-body">
        {decorationBlock}
        {titleAndContent}
      </div>

    </div>

  );

};



export default LoginLeftColumnPreview;



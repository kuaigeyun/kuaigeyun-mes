import React from 'react';
import { AppstoreOutlined } from '@ant-design/icons';
import './login-logo-mark.less';

export type LoginLogoAspect = 'original' | 'square';

export function resolveLoginLogoShowBackground(value: unknown): boolean {
  return value !== false;
}

export function resolveLoginLogoAspect(value: unknown): LoginLogoAspect {
  return value === 'original' ? 'original' : 'square';
}

export const LOGIN_LOGO_HEIGHT_DEFAULT = 48;
export const LOGIN_LOGO_HEIGHT_MIN = 24;
export const LOGIN_LOGO_HEIGHT_MAX = 160;

export function resolveLoginLogoHeight(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return LOGIN_LOGO_HEIGHT_DEFAULT;
  return Math.min(LOGIN_LOGO_HEIGHT_MAX, Math.max(LOGIN_LOGO_HEIGHT_MIN, Math.round(parsed)));
}

type LoginLogoMarkProps = {
  src?: string;
  alt: string;
  broken?: boolean;
  showBackground?: boolean;
  aspect?: LoginLogoAspect;
  height?: number;
  onLoad?: React.ReactEventHandler<HTMLImageElement>;
  onError?: React.ReactEventHandler<HTMLImageElement>;
};

const LoginLogoMark: React.FC<LoginLogoMarkProps> = ({
  src,
  alt,
  broken = false,
  showBackground = true,
  aspect = 'square',
  height,
  onLoad,
  onError,
}) => {
  const size = resolveLoginLogoHeight(height);
  const className = [
    'login-logo-mark',
    showBackground ? 'login-logo-mark--plate' : 'login-logo-mark--plain',
    aspect === 'original' ? 'login-logo-mark--original' : 'login-logo-mark--square',
  ].join(' ');

  return (
    <span className={className} style={{ ['--login-logo-size' as string]: `${size}px` }}>
      {broken || !src ? (
        <span className="login-logo-mark-fallback" aria-hidden>
          <AppstoreOutlined />
        </span>
      ) : (
        <img
          key={src}
          className="login-logo-mark-image"
          src={src}
          alt={alt}
          loading="eager"
          decoding="async"
          onLoad={onLoad}
          onError={onError}
        />
      )}
    </span>
  );
};

export default LoginLogoMark;

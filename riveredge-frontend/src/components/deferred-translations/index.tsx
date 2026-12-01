import React, { useEffect, useState } from 'react';
import { Alert, Button, Spin } from 'antd';
import { useTranslation } from 'react-i18next';
import { ensureDeferredTranslations, hasDeferredTranslations } from '../../config/i18n';

type Props = { scope: string; children: React.ReactNode };

/** Gate children before their translation hooks build help trees or log text. */
export default function DeferredTranslations({ scope, children }: Props) {
  const { i18n, t } = useTranslation();
  const language = i18n.language;
  const [readyKey, setReadyKey] = useState('');
  const [errorKey, setErrorKey] = useState('');
  const [attempt, setAttempt] = useState(0);
  const key = `${language}/${scope}`;

  useEffect(() => {
    let cancelled = false;
    setErrorKey('');
    void ensureDeferredTranslations(scope, language).then(
      () => { if (!cancelled) setReadyKey(key); },
      () => { if (!cancelled) setErrorKey(key); },
    );
    return () => { cancelled = true; };
  }, [scope, language, key, attempt]);

  if (readyKey === key || hasDeferredTranslations(scope, language)) return <>{children}</>;
  if (errorKey === key) {
    return (
      <Alert
        type="error"
        title={t('common.loadFailed')}
        action={<Button onClick={() => setAttempt((value) => value + 1)}>{t('common.retry')}</Button>}
      />
    );
  }
  return <div style={{ minHeight: 120, display: 'grid', placeItems: 'center' }}><Spin /></div>;
}

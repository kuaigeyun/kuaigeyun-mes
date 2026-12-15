import React from 'react';
import DeferredTranslations from '../deferred-translations';

export function withHelpTranslations<P extends object>(
  Component: React.ComponentType<P>,
  prefix: string | ((props: P) => string),
): React.FC<P> {
  return function LocalizedHelp(props: P) {
    const key = typeof prefix === 'function' ? prefix(props) : prefix;
    return <DeferredTranslations scope={key}><Component {...props} /></DeferredTranslations>;
  };
}

/** Keep ordinary UI labels eager; defer only independently opened content. */
export function getDeferredLocaleScope(key: string): string | null {
  if (key.startsWith('pages.dashboard.updateLog.entries.')) return 'update-log';
  if (!key.startsWith('help.') || key.startsWith('help.common.')) return null;
  const parts = key.split('.');
  const depth = parts[1] === 'listPage' ? 4 :
    ['document', 'moduleCenter', 'report'].includes(parts[1]) ? 3 : 2;
  return parts.slice(0, depth).join('.');
}

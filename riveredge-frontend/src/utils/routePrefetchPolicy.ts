type PrefetchConnection = { saveData?: boolean; effectiveType?: string };

export function canPrefetchRoutes(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (navigator.onLine === false || document.visibilityState === 'hidden') return false;
  const connection = (navigator as Navigator & { connection?: PrefetchConnection }).connection;
  return !connection?.saveData && !['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? '');
}

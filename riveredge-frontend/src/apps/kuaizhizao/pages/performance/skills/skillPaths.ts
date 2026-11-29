export const SKILL_LIST_PATH = '/apps/kuaioa/hr/skills';

export const skillCreatePath = () => `${SKILL_LIST_PATH}/new`;

export const skillEditPath = (uuid: string) =>
  `${SKILL_LIST_PATH}/${encodeURIComponent(String(uuid).trim())}/edit`;
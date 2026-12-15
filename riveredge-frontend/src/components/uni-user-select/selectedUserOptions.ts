/**
 * 人员下拉每次只取一页，和「按已选 uuid 解析展示名」各发各的请求、谁后返回谁生效。
 * 整页替换列表时，已选的人不在这一页就要保留它已解析出的条目，否则回显成原始 UUID。
 */
export function keepSelectedUsersOutOfPage<T extends { uuid: string }>(
  previous: T[],
  page: T[],
  selectedUuids: string[],
): T[] {
  if (!selectedUuids.length) return page;
  const fetched = new Set(page.map((item) => item.uuid));
  const selectedKept = previous.filter(
    (item) => selectedUuids.includes(item.uuid) && !fetched.has(item.uuid),
  );
  return selectedKept.length ? [...page, ...selectedKept] : page;
}

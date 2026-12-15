import { describe, expect, it } from 'vitest';
import { keepSelectedUsersOutOfPage } from './selectedUserOptions';

type Row = { uuid: string; name: string };

const u = (uuid: string, name = uuid): Row => ({ uuid, name });

describe('keepSelectedUsersOutOfPage', () => {
  it('已选的人不在取回的这一页时，保留它已解析出的条目', () => {
    // 第一页 20 人里没有已选的人；展示名是另一个请求解析出来的
    const page = Array.from({ length: 20 }, (_, i) => u(`u${i}`));
    const previous = [u('uuid-zhang', '张三')];
    const result = keepSelectedUsersOutOfPage(previous, page, ['uuid-zhang']);

    expect(result).toHaveLength(21);
    expect(result[0]).toEqual(page[0]);
    expect(result[20]).toEqual(u('uuid-zhang', '张三'));
  });

  it('已选的人就在这一页时不重复', () => {
    const page = [u('a', '甲'), u('b', '乙')];
    const result = keepSelectedUsersOutOfPage([u('b', '乙')], page, ['b']);

    expect(result).toEqual(page);
  });

  it('没有选中任何人时就是这一页', () => {
    const page = [u('a', '甲')];

    expect(keepSelectedUsersOutOfPage([u('x', '旧')], page, [])).toEqual(page);
  });

  it('以前解析过、但现在没被选中的人不带回来', () => {
    const page = [u('a', '甲')];

    expect(keepSelectedUsersOutOfPage([u('x', '旧')], page, ['b'])).toEqual(page);
  });

  it('多选时每个不在本页的已选人都保留', () => {
    const page = [u('a', '甲')];
    const previous = [u('x', '旧'), u('m', '明'), u('n', '宁')];

    expect(keepSelectedUsersOutOfPage(previous, page, ['m', 'n', 'a']).map((r) => r.uuid)).toEqual(['a', 'm', 'n']);
  });
});

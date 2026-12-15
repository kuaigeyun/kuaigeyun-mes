/**
 * UniTabDetail 右栏员工评论：列表 + @提到同事（从销售订单详情页抽出）。
 * 走通用单据评论接口，可评论的单据类型由后端注册表登记；外协账号不可见。
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpOutlined } from '@ant-design/icons';
import { App, Button, Mentions, Typography } from 'antd';
import { useDebounceFn } from 'ahooks';
import { useTranslation } from 'react-i18next';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import {
  createDocumentStaffComment,
  deleteDocumentStaffComment,
  listDocumentStaffComments,
  type DocumentStaffComment,
} from '../../apps/kuaizhizao/services/documentStaffComment';
import { searchUserDisplay, type UserDisplayItem } from '../../services/user';
import { userIsExternalPartner } from '../../utils/externalPartner';
import { formatDateTimeBySiteSetting } from '../../utils/format';
import { formatUserDisplayLabel } from '../../utils/userDisplay';
import './UniTabDetail.less';

function mentionToken(item: UserDisplayItem): string {
  const name = String(item.full_name ?? '').trim();
  if (name && !/\s/.test(name)) return name;
  const login = String(item.username ?? '').trim();
  if (login && !/\s/.test(login)) return login;
  return `user${item.id}`;
}

function mentionMenuOpen(): boolean {
  return Array.from(document.querySelectorAll('.ant-mentions-dropdown')).some(
    (node) => !node.classList.contains('ant-mentions-dropdown-hidden'),
  );
}

function mentionIdsInText(text: string, picked: Map<string, number>): number[] {
  const ids: number[] = [];
  for (const [token, id] of picked) {
    if (text.includes(`@${token}`)) ids.push(id);
  }
  return [...new Set(ids)];
}

const COMMENT_MAX_LENGTH = 2000;

export function UniTabDetailComments({
  documentType,
  documentId,
  /** @提到时检索同事所用的资源前缀，如 kuaizhizao:sales-order */
  mentionHostResource,
}: {
  documentType: string;
  documentId: number;
  mentionHostResource?: string;
}) {
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const currentUser = useCurrentUser();
  const [rows, setRows] = useState<DocumentStaffComment[]>([]);
  const [loading, setLoading] = useState(false);
  /** 列表没取到：内联报错并可重试，不能显示成「还没有评论」 */
  const [loadFailed, setLoadFailed] = useState(false);
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [mentionOptions, setMentionOptions] = useState<{ value: string; key: string; label: string }[]>([]);
  const pickedMentions = useRef(new Map<string, number>());
  const listRef = useRef<HTMLDivElement>(null);

  const external = userIsExternalPartner(currentUser);
  const userReady = currentUser != null;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listDocumentStaffComments(documentType, documentId);
      setRows(Array.isArray(list) ? list : []);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [documentId, documentType]);

  const { run: searchMentions } = useDebounceFn(async (keyword: string) => {
    try {
      const res = await searchUserDisplay({
        keyword: keyword.trim() || undefined,
        page: 1,
        page_size: 20,
        is_active: true,
        host_resource: mentionHostResource,
      });
      setMentionOptions(
        (res.items ?? []).map((item) => ({
          value: mentionToken(item),
          key: String(item.id),
          label: formatUserDisplayLabel(item),
        })),
      );
    } catch {
      setMentionOptions([]);
      messageApi.error(t('components.uniTabDetail.commentMentionSearchFailed'));
    }
  }, { wait: 200 });

  useEffect(() => {
    if (!userReady || external) return;
    void load();
  }, [external, load, userReady]);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [rows]);

  if (!userReady || external) return null;

  const submit = async () => {
    const text = draft.trim();
    if (!text) {
      messageApi.warning(t('components.uniTabDetail.commentRequired'));
      return;
    }
    setPosting(true);
    try {
      const created = await createDocumentStaffComment(
        documentType,
        documentId,
        text,
        mentionIdsInText(text, pickedMentions.current),
      );
      setRows((prev) => [...prev, created]);
      setDraft('');
      pickedMentions.current.clear();
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : t('components.uniTabDetail.commentPostFailed');
      messageApi.error(msg);
    } finally {
      setPosting(false);
    }
  };

  const remove = async (commentId: number) => {
    try {
      await deleteDocumentStaffComment(documentType, documentId, commentId);
      setRows((prev) => prev.filter((row) => row.id !== commentId));
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : t('components.uniTabDetail.commentDeleteFailed');
      messageApi.error(msg);
    }
  };

  return (
    <div className="uni-tab-detail-comment-panel">
      <div className="uni-tab-detail-comment-list" ref={listRef}>
        {loading && rows.length === 0 ? (
          <Typography.Text type="secondary">{t('common.loading')}</Typography.Text>
        ) : null}
        {!loading && rows.length === 0 ? (
          loadFailed ? (
            <Typography.Text type="secondary">
              {t('components.uniTabDetail.commentLoadFailed')}
              <Button type="link" size="small" onClick={() => void load()}>
                {t('common.retry')}
              </Button>
            </Typography.Text>
          ) : (
            <Typography.Text type="secondary">{t('components.uniTabDetail.commentEmpty')}</Typography.Text>
          )
        ) : null}
        {rows.map((row) => (
          <div className="uni-tab-detail-comment-item" key={row.id}>
            <div className="uni-tab-detail-comment-meta">
              <span className="uni-tab-detail-comment-author">{row.created_by_name || ''}</span>
              <span className="uni-tab-detail-comment-time">{formatDateTimeBySiteSetting(row.created_at)}</span>
              {row.created_by != null && row.created_by === currentUser.id ? (
                <Button
                  type="link"
                  danger
                  size="small"
                  className="uni-tab-detail-comment-delete"
                  onClick={() => void remove(row.id)}
                >
                  {t('common.delete')}
                </Button>
              ) : null}
            </div>
            <div className="uni-tab-detail-comment-body">{row.body}</div>
          </div>
        ))}
      </div>
      <div className="uni-tab-detail-comment-composer">
        <Mentions
          className="uni-tab-detail-comment-mentions"
          variant="borderless"
          value={draft}
          onChange={setDraft}
          onSearch={(text) => void searchMentions(text)}
          onSelect={(option) => {
            const id = Number(option.key);
            if (Number.isFinite(id) && id > 0) pickedMentions.current.set(String(option.value), id);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
            if (mentionMenuOpen()) return;
            event.preventDefault();
            if (!draft.trim() || posting) return;
            void submit();
          }}
          options={mentionOptions}
          prefix="@"
          filterOption={false}
          rows={2}
          maxLength={COMMENT_MAX_LENGTH}
          placeholder={t('components.uniTabDetail.commentPlaceholder')}
          getPopupContainer={() => document.body}
        />
        <Button
          type="primary"
          shape="circle"
          className="uni-tab-detail-comment-send"
          icon={<ArrowUpOutlined />}
          aria-label={t('components.uniTabDetail.commentSubmit')}
          loading={posting}
          disabled={!draft.trim() || posting}
          onClick={() => void submit()}
        />
      </div>
    </div>
  );
}

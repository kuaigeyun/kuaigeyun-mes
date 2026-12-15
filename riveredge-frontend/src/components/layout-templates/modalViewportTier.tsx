/**
 * 全站 Modal 垂直间距：S / M / L。
 * 量标题、正文自然高度、底栏，写入 wrap 的 data-modal-v-tier。
 * L 靠上留大顶距，M 与 S 上下相等，S 再压缩正文。
 */
import { useEffect } from 'react';
import { MODAL_CONFIG } from './constants';

const TIER_ATTR = 'data-modal-v-tier';
const OPT_OUT_CLASS = 'modal-no-limit-height';
type ModalVTier = 's' | 'm' | 'l';

function naturalHeight(modal: HTMLElement): number {
  const container = modal.querySelector('.ant-modal-container');
  if (!(container instanceof HTMLElement)) return modal.scrollHeight;
  const header = container.querySelector('.ant-modal-header');
  const body = container.querySelector('.ant-modal-body');
  const footer = container.querySelector('.ant-modal-footer');
  const style = getComputedStyle(container);
  const pad = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
  const border = (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.borderBottomWidth) || 0);
  return (
    (header instanceof HTMLElement ? header.offsetHeight : 0)
    + (body instanceof HTMLElement ? body.scrollHeight : 0)
    + (footer instanceof HTMLElement ? footer.offsetHeight : 0)
    + pad
    + border
  );
}

const TIER_RANK: Record<ModalVTier, number> = { s: 0, m: 1, l: 2 };
/** 升档要多出这段余量，避免贴着分界时高度来回变、宽度跟着跳 */
const TIER_UP_SLACK = 8;

function tierFor(natural: number, viewport: number, current: ModalVTier | null): ModalVTier {
  const lNeed = natural + MODAL_CONFIG.V_L + MODAL_CONFIG.V_L_MIN_BOTTOM;
  const mNeed = natural + MODAL_CONFIG.V_M * 2;
  const next: ModalVTier = lNeed <= viewport ? 'l' : mNeed <= viewport ? 'm' : 's';
  if (!current || TIER_RANK[next] <= TIER_RANK[current]) return next;
  const need = next === 'l' ? lNeed : mNeed;
  if (viewport - need < TIER_UP_SLACK) return current;
  return next;
}

function applyTier(wrap: HTMLElement) {
  if (getComputedStyle(wrap).display === 'none') return;
  const modal = wrap.querySelector('.ant-modal');
  if (!(modal instanceof HTMLElement) || modal.classList.contains(OPT_OUT_CLASS)) {
    wrap.removeAttribute(TIER_ATTR);
    return;
  }
  const raw = wrap.getAttribute(TIER_ATTR);
  const current = raw === 's' || raw === 'm' || raw === 'l' ? raw : null;
  const next = tierFor(naturalHeight(modal), window.innerHeight, current);
  if (current !== next) {
    wrap.setAttribute(TIER_ATTR, next);
  }
}

function observeInner(wrap: HTMLElement, ro: ResizeObserver) {
  wrap.querySelectorAll('.ant-modal, .ant-modal-container, .ant-modal-body').forEach((node) => {
    if (node instanceof HTMLElement) ro.observe(node);
  });
}

export function installModalViewportTier(): () => void {
  const observed = new Set<HTMLElement>();
  const ro = new ResizeObserver((entries) => {
    entries.forEach((entry) => {
      const el = entry.target;
      if (!(el instanceof HTMLElement)) return;
      const wrap = el.classList.contains('ant-modal-wrap') ? el : el.closest('.ant-modal-wrap');
      if (wrap instanceof HTMLElement) applyTier(wrap);
    });
  });

  const watch = (wrap: HTMLElement) => {
    observeInner(wrap, ro);
    applyTier(wrap);
    if (observed.has(wrap)) return;
    observed.add(wrap);
    ro.observe(wrap);
  };

  const scan = (root: ParentNode) => {
    root.querySelectorAll('.ant-modal-wrap').forEach((node) => {
      if (node instanceof HTMLElement) watch(node);
    });
  };

  scan(document.body);

  const mo = new MutationObserver((records) => {
    records.forEach((record) => {
      record.addedNodes.forEach((node) => {
        if (!(node instanceof HTMLElement)) return;
        if (node.classList.contains('ant-modal-wrap')) watch(node);
        scan(node);
        const host = node.closest('.ant-modal-wrap');
        if (host instanceof HTMLElement) watch(host);
      });
      record.removedNodes.forEach((node) => {
        if (!(node instanceof HTMLElement)) return;
        const wraps = node.classList.contains('ant-modal-wrap')
          ? [node]
          : Array.from(node.querySelectorAll('.ant-modal-wrap'));
        wraps.forEach((wrap) => {
          if (!(wrap instanceof HTMLElement)) return;
          observed.delete(wrap);
          ro.unobserve(wrap);
        });
      });
    });
  });
  mo.observe(document.body, { childList: true, subtree: true });

  const onResize = () => {
    observed.forEach((wrap) => applyTier(wrap));
  };
  window.addEventListener('resize', onResize);

  return () => {
    mo.disconnect();
    ro.disconnect();
    window.removeEventListener('resize', onResize);
    observed.clear();
  };
}

export function ModalViewportTierHost() {
  useEffect(() => installModalViewportTier(), []);
  return null;
}

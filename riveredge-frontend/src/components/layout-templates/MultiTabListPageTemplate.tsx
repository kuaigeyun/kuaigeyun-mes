/**
 * 多标签页列表页面布局模板
 *
 * 结合了 ListPageTemplate 的统计卡片功能和 Ant Design Card 的标签页切换功能
 * 专门用于像“计划排程”这样需要在同一个页面内切换多个相关列表布局的场景
 *
 * Author: Antigravity
 * Date: 2026-02-02
 */

import React, { ReactNode, useLayoutEffect } from 'react';
import { Card } from 'antd';
import ListPageTemplate, { StatCard } from './ListPageTemplate';
import { MULTI_TAB_LIST_PAGE_CONTENT_PADDING_PX, MULTI_TAB_PAGE_CONTAINER } from './constants';
import { useMultiTabPageContainerHeight } from './useMultiTabPageContainerHeight';
import { notifyResizeBus } from '../../hooks/useResizeBus';
import {
  MULTI_TAB_LIST_PAGE_CARD_BODY_CLASS,
  MULTI_TAB_LIST_PAGE_CARD_CLASS,
  MULTI_TAB_LIST_PAGE_CONTAINER_CLASS,
  MULTI_TAB_LIST_PAGE_DOCUMENT_SCROLL_CLASS,
  MULTI_TAB_LIST_PAGE_ROOT_CLASS,
  MULTI_TAB_LIST_PAGE_TAB_HOST_CLASS,
  MULTI_TAB_LIST_PAGE_TAB_PANE_CLASS,
} from './multiTabListPageTemplate.classes';
import './multiTabListPageTemplate.less';

export {
  MULTI_TAB_LIST_PAGE_ROOT_CLASS,
  MULTI_TAB_LIST_PAGE_CONTAINER_CLASS,
} from './multiTabListPageTemplate.classes';

export interface TabItem {
    /** 标签唯一标识 */
    key: string;
    /** 标签标题 */
    label: ReactNode;
    /** 标签页内容 */
    children: ReactNode;
}

export interface MultiTabListPageTemplateProps {
    /** 统计卡片数据（可选） */
    statCards?: StatCard[];
    /** 当前激活的标签 Key */
    activeTabKey: string;
    /** 标签切换时的回调 */
    onTabChange: (key: string) => void;
    /** 标签页配置 */
    tabs: TabItem[];
    /** 自定义样式类名（作用于视口高度容器，如 config-center-page） */
    className?: string;
    /** 自定义样式（作用于 ListPageTemplate 内层） */
    style?: React.CSSProperties;
    /** 卡片主体内边距，默认为 16 */
    padding?: number | string;
    /** 页面头部内容（如图标、标题、操作按钮等），显示在卡片上方 */
    header?: ReactNode;
    /** 标签栏右侧附加内容（如操作按钮），显示在 Tab 标题栏右侧 */
    tabBarExtraContent?: ReactNode;
    /**
     * 为 true 时保留所有标签内容挂载（仅隐藏非当前项），避免切换时子树卸载导致列表状态丢失。
     * 默认 false，保持仅渲染当前标签（兼容既有页面性能）。
     */
    preserveMounted?: boolean;
    /** 透传 ListPageTemplate：主内容优先挂载，见 ListPageTemplate 说明 */
    prioritizeMainContentPaint?: boolean;
    /**
     * 表单类页：内容高出视口时由 UniTabs 内容区滚动。
     * 默认 false，列表页仍锁在卡片内滚动。
     */
    documentScroll?: boolean;
    /**
     * 页签栏固定，当前页签内容在卡片内滚动，不显示滚动条。
     * 默认 false。列表页不要开，避免和表格滚动口抢高度。
     */
    tabBodyScroll?: boolean;
    /** 隐藏页签栏（单页签独立页面用），默认 false */
    hideTabBar?: boolean;
}

function MultiTabListPageTabHost({ children }: { children: ReactNode }) {
  return <div className={MULTI_TAB_LIST_PAGE_TAB_HOST_CLASS}>{children}</div>;
}

/**
 * 多标签页列表页面布局模板
 */
export const MultiTabListPageTemplate: React.FC<MultiTabListPageTemplateProps> = ({
    statCards,
    activeTabKey,
    onTabChange,
    tabs,
    className,
    style,
    padding = MULTI_TAB_LIST_PAGE_CONTENT_PADDING_PX,
    header,
    tabBarExtraContent,
    preserveMounted = false,
    prioritizeMainContentPaint,
    documentScroll = false,
    tabBodyScroll = false,
    hideTabBar = false,
}) => {
    const { containerRef, containerHeight } = useMultiTabPageContainerHeight([activeTabKey, header]);
    const currentTab = tabs.find(tab => tab.key === activeTabKey);

    const tabPanePadding = typeof padding === 'number' ? { padding } : { padding };
    const headerPaddingInline = typeof padding === 'number' ? padding : MULTI_TAB_LIST_PAGE_CONTENT_PADDING_PX;

    /**
     * preserveMounted 时非当前 Tab 为 display:none，UniTable 滚动口 clientWidth=0；
     * 切换后须触发全局 resize 总线，使操作列 scroll.x 与右固定重新预算。
     */
    useLayoutEffect(() => {
        notifyResizeBus();
    }, [activeTabKey]);

    const bodyInner = preserveMounted ? (
        <>
            {tabs.map((tab) => (
                <div
                    key={tab.key}
                    className={MULTI_TAB_LIST_PAGE_TAB_PANE_CLASS}
                    style={{
                        display: tab.key === activeTabKey ? 'flex' : 'none',
                        flexDirection: 'column',
                        height: '100%',
                        minHeight: 0,
                        boxSizing: 'border-box',
                        ...tabPanePadding,
                    }}
                >
                    <MultiTabListPageTabHost>{tab.children}</MultiTabListPageTabHost>
                </div>
            ))}
        </>
    ) : (
        <MultiTabListPageTabHost>{currentTab?.children}</MultiTabListPageTabHost>
    );

    return (
        <div
            ref={containerRef}
            className={[
                MULTI_TAB_LIST_PAGE_CONTAINER_CLASS,
                documentScroll ? MULTI_TAB_LIST_PAGE_DOCUMENT_SCROLL_CLASS : '',
                tabBodyScroll ? 'multi-tab-list-page-tab-scroll' : '',
                className,
            ].filter(Boolean).join(' ')}
            style={
                documentScroll
                    ? undefined
                    : {
                          height: containerHeight,
                          minHeight: MULTI_TAB_PAGE_CONTAINER.MIN_HEIGHT_PX,
                          overflow: 'hidden',
                      }
            }
        >
            <ListPageTemplate
                statCards={statCards}
                className={MULTI_TAB_LIST_PAGE_ROOT_CLASS}
                style={{ height: '100%', ...style }}
                prioritizeMainContentPaint={prioritizeMainContentPaint}
                fillMain
                tableScrollLayout="multiTab"
            >
                {header ? <div style={{ marginBottom: 16, flexShrink: 0 }}>{header}</div> : null}
                <Card
                    className={MULTI_TAB_LIST_PAGE_CARD_CLASS}
                    style={{ flex: 1, minHeight: 0, minWidth: 0 }}
                    tabList={hideTabBar ? undefined : tabs.map(tab => ({ key: tab.key, tab: tab.label }))}
                    activeTabKey={activeTabKey}
                    onTabChange={onTabChange}
                    tabBarExtraContent={tabBarExtraContent}
                    tabProps={{ size: 'middle' }}
                    classNames={{ body: `scrollbar-like-modal ${MULTI_TAB_LIST_PAGE_CARD_BODY_CLASS}` }}
                    styles={{
                      header: { paddingInline: headerPaddingInline },
                      body: preserveMounted ? { padding: 0 } : { padding },
                    }}
                >
                    {bodyInner}
                </Card>
            </ListPageTemplate>
        </div>
    );
};

export default MultiTabListPageTemplate;
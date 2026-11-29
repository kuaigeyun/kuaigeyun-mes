import React, { Children } from 'react';
import { Col, Grid } from 'antd';
import { MODULE_CENTER_GUTTER, MODULE_MASONRY_ACTION_CARD_MIN_HEIGHT } from './constants';
import './module-center.less';

export interface ModuleActionMasonryProps {
  children: React.ReactNode;
  /** 大屏列数，默认 2 */
  columns?: number;
}

function chunkPairs(items: React.ReactNode[]): React.ReactNode[][] {
  const pairs: React.ReactNode[][] = [];
  for (let i = 0; i < items.length; i += 2) {
    pairs.push(items.slice(i, i + 2));
  }
  return pairs;
}

function MasonryStretchChild({ child }: { child: React.ReactNode }) {
  return (
    <div
      className="module-action-masonry-pair__slot"
      style={{
        minHeight: MODULE_MASONRY_ACTION_CARD_MIN_HEIGHT,
      }}
    >
      {child}
    </div>
  );
}

/**
 * 事项区瀑布流：按 JSX 声明序左右成对；同行 flex 拉伸等高。小屏单列堆叠。
 * 禁止 CSS column-count；禁止量 DOM 重排。
 */
export function ModuleActionMasonry({
  children,
  columns = 2,
}: ModuleActionMasonryProps) {
  const screens = Grid.useBreakpoint();
  const items = Children.toArray(children).filter(Boolean);
  if (items.length === 0) return null;

  const columnCount = screens.lg && items.length > 1 ? columns : 1;

  if (columnCount === 1) {
    return (
      <Col span={24}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: MODULE_CENTER_GUTTER,
          }}
        >
          {items.map((child, index) => (
            <MasonryStretchChild key={index} child={child} />
          ))}
        </div>
      </Col>
    );
  }

  const pairs = chunkPairs(items);

  return (
    <Col span={24}>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: MODULE_CENTER_GUTTER,
        }}
      >
        {pairs.map((pair, pairIndex) => (
          <div
            key={pairIndex}
            className="module-action-masonry-pair"
            style={{ gap: MODULE_CENTER_GUTTER }}
          >
            {pair.map((child, childIndex) => (
              <MasonryStretchChild key={childIndex} child={child} />
            ))}
          </div>
        ))}
      </div>
    </Col>
  );
}

export default ModuleActionMasonry;
ModuleActionMasonry.displayName = 'ModuleActionMasonry';
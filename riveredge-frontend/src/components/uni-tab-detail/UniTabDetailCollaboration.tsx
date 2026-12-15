/**
 * UniTabDetail 生命周期：主阶段 + 子阶段两条步骤条（从销售订单详情页抽出）。
 * 异常态时上方出阶段徽章；下一步建议不为空时步骤条内不再重复展示。
 */

import React from 'react';
import { LifecycleStageBadge, UniLifecycleStepper } from '../uni-lifecycle';
import type { LifecycleResult } from '../uni-lifecycle';

export function UniTabDetailCollaboration({ lifecycle }: { lifecycle: LifecycleResult | null }) {
  if (!lifecycle) return null;
  const mainStages = lifecycle.mainStages ?? [];
  const subStages = lifecycle.subStages ?? [];
  const hideStepperNext = Boolean(lifecycle.nextStepSuggestions?.length);
  const showExceptionBadge =
    lifecycle.status === 'exception' && Boolean(lifecycle.stageName) && lifecycle.stageName !== '-';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {showExceptionBadge ? (
        <LifecycleStageBadge
          stageName={lifecycle.stageName}
          status={lifecycle.status}
          percent={lifecycle.percent}
        />
      ) : null}
      {mainStages.length > 0 && (
        <UniLifecycleStepper
          steps={mainStages}
          status={lifecycle.status}
          showLabels
          nextStepSuggestions={lifecycle.nextStepSuggestions}
          hideNextStepSuggestions={hideStepperNext}
        />
      )}
      {subStages.length > 0 && (
        <UniLifecycleStepper
          steps={subStages}
          status={lifecycle.status}
          showLabels
          nodeSize={36}
          connectorWidth={36}
          stepLabelMaxWidth={120}
        />
      )}
    </div>
  );
}

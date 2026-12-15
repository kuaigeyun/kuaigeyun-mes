/**
 * 把不影响首屏的工作推迟到浏览器空闲时执行（`requestIdleCallback`，不支持时退回 `setTimeout`）。
 *
 * 返回取消函数：回调尚未执行前调用即取消，已执行后调用无副作用。
 *
 * @example
 * const cancel = runWhenIdle(() => prefetchNextPage(), { timeout: 3000 })
 * // 发起了新的列表请求或组件卸载：
 * cancel()
 */
export interface RunWhenIdleOptions {
  /** 即使一直不空闲，最晚这么久也要执行（毫秒） */
  timeout?: number;
  /** 不支持 requestIdleCallback 时的退避延迟（毫秒） */
  fallbackDelay?: number;
}

export function runWhenIdle(task: () => void, options?: RunWhenIdleOptions): () => void {
  if (typeof window === 'undefined') {
    task();
    return () => undefined;
  }
  const request = window.requestIdleCallback;
  const cancel = window.cancelIdleCallback;
  if (typeof request === 'function') {
    const id = request.call(window, task, { timeout: options?.timeout ?? 2000 });
    return () => {
      if (typeof cancel === 'function') cancel.call(window, id);
    };
  }
  const timer = window.setTimeout(task, options?.fallbackDelay ?? 800);
  return () => {
    window.clearTimeout(timer);
  };
}

export default runWhenIdle;

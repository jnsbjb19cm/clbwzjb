function isAttackVisualState(state) {
  const key = String(state ?? '');
  return key === 'attacking'
    || key.startsWith('attacking_')
    || key.startsWith('attack_');
}

/**
 * 当前运行时允许“越过人物稳定边界”的动画状态。
 * 这是纯策略函数，避免回归测试为了检查裁切策略而加载浏览器 renderer/JSON 资源。
 */
export function isOverflowAnimationState(state) {
  const key = String(state ?? '');
  return isAttackVisualState(key)
    || key === 'secondAttackStatus';
}

export function isAttackAnimationState(state) {
  return isAttackVisualState(state);
}

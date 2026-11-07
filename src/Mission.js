// 遭遇战任务：纯数据与规则，不持有实体引用，便于完整存档。
export const OUTPOST_REWARD = 1500;

export function createMission(outposts, finalBaseId, difficulty) {
  return {
    version: 1,
    phase: 'outposts',
    difficulty: difficulty || 'normal',
    finalBaseId: finalBaseId,
    counterattacks: 0,
    outposts: outposts.map(function(o) {
      return {
        id: o.id,
        label: o.label,
        entityId: o.entityId,
        destroyed: false,
        reward: OUTPOST_REWARD
      };
    })
  };
}

export function getMissionEntity(gameState, entityId) {
  for (var i = 0; i < gameState.entities.length; i++) {
    var e = gameState.entities[i];
    if (e.id === entityId && !e.dead) return e;
  }
  return null;
}

export function isFinalBaseLocked(gameState, target) {
  var m = gameState.mission;
  if (!m || !target || target.id !== m.finalBaseId || m.phase === 'complete') return false;
  // 护盾是否在线以「前哨实体是否仍存活」为准，不能只看 phase：
  // phase 只在 damageEntity 的死亡分支推进，一旦前哨被变卖/直接移除/读档后
  // entityId 失效而 phase 仍是 outposts，主基地会永久免疫，整局无法通关。
  for (var i = 0; i < m.outposts.length; i++) {
    var o = m.outposts[i];
    if (!o.destroyed && getMissionEntity(gameState, o.entityId)) return true;
  }
  return false;
}

/**
 * 修正任务状态与实体世界的偏差。变卖、编辑器删除、损坏/跨版本存档等路径
 * 可能让前哨实体消失却不经过 damageEntity，此时只靠 phase 判护盾会永久软锁。
 * 只对齐状态，不发放奖励、不触发反扑（那是 handleMissionDestroyed 的职责）。
 * 返回是否发生了修正。
 */
export function reconcileMission(gameState) {
  var m = gameState.mission;
  if (!m || m.phase === 'complete') return false;
  // 主基地本身已不在世界里：任务自然结束，避免护盾与目标标记悬空
  if (!getMissionEntity(gameState, m.finalBaseId)) {
    m.phase = 'complete';
    return true;
  }
  var changed = false;
  for (var i = 0; i < m.outposts.length; i++) {
    var o = m.outposts[i];
    if (o.destroyed || getMissionEntity(gameState, o.entityId)) continue;
    o.destroyed = true;
    changed = true;
  }
  if (changed && m.outposts.every(function(item) { return item.destroyed; })) {
    m.phase = 'finalBase';
  }
  return changed;
}

export function isMissionObjective(gameState, target) {
  var m = gameState.mission;
  if (!m || !target) return false;
  if (target.id === m.finalBaseId) return true;
  for (var i = 0; i < m.outposts.length; i++) {
    if (m.outposts[i].entityId === target.id && !m.outposts[i].destroyed) return true;
  }
  return false;
}

/** 前哨销毁只结算一次；返回事件由 main.js 转成提示和敌军反扑。 */
export function handleMissionDestroyed(gameState, target) {
  var m = gameState.mission;
  if (!m || !target) return null;
  for (var i = 0; i < m.outposts.length; i++) {
    var o = m.outposts[i];
    if (o.entityId !== target.id || o.destroyed) continue;
    o.destroyed = true;
    m.counterattacks++;
    gameState.playerCredits += o.reward;
    var unlocked = m.outposts.every(function(item) { return item.destroyed; });
    if (unlocked) m.phase = 'finalBase';
    return {
      type: 'outpostDestroyed',
      objectiveId: o.id,
      label: o.label,
      x: target.x,
      y: target.y,
      reward: o.reward,
      unlocked: unlocked,
      wave: m.counterattacks,
      difficulty: m.difficulty
    };
  }
  return null;
}

// 侧边栏建造队列（红警2 流程）
//
// 原版：点一下条目 → 条目上的时钟开始转、资金随进度逐帧扣除 → 「建造完成」
// （条目闪烁"就绪"）→ 再点一下进入放置模式 → 点地图落地。
// 低电力时时钟转得慢一半；资金断了时钟停转（进度保留，不退款）。
//
// 每个「阵营 × 类别（建筑/防御）」各有一条队列，同一时间只能造一项（原版每个标签页一条）。
// 单位生产仍走 Buildings.js 里的工厂队列，不在这里。
import { TEAM_PLAYER, FPS } from './constants.js';
import { BUILDING_DEFS, DEFENSE_DEFS, buildTimeOf } from './definitions.js';
import { LOW_POWER_SPEED_MULT } from './GameTuning.js';

export const BUILD_CATEGORIES = ['buildings', 'defenses'];

export function categoryOf(type) {
  const d = BUILDING_DEFS[type] || DEFENSE_DEFS[type];
  return d ? d.category : null;
}

export function defOf(type) {
  return BUILDING_DEFS[type] || DEFENSE_DEFS[type] || null;
}

export class TeamBuildQueue {
  constructor(team) {
    this.team = team;
    this.slots = { buildings: null, defenses: null };
  }

  _credits(gameState) {
    return this.team === TEAM_PLAYER ? gameState.playerCredits : gameState.enemyCredits;
  }

  _pay(gameState, amount) {
    if (this.team === TEAM_PLAYER) gameState.playerCredits -= amount;
    else gameState.enemyCredits -= amount;
  }

  _refund(gameState, amount) {
    if (this.team === TEAM_PLAYER) gameState.playerCredits += amount;
    else gameState.enemyCredits += amount;
  }

  /** 该类别是否有条目正在建造（未就绪） */
  isBusy(category) {
    const s = this.slots[category];
    return !!(s && !s.ready);
  }

  readyType(category) {
    const s = this.slots[category];
    return s && s.ready ? s.type : null;
  }

  /**
   * 排入建造。返回 { ok, reason }。
   *  - 该类别已有条目在造：拒绝（右键取消后再排）
   *  - 已有就绪条目且类型相同：提示去放置（由 UI 层处理进入放置模式）
   */
  queue(gameState, type) {
    const def = defOf(type);
    if (!def) return { ok: false, reason: '未知建筑' };
    const category = def.category;
    const cur = this.slots[category];
    if (cur) {
      if (cur.ready && cur.type === type) return { ok: false, reason: '__READY__', readyType: type };
      if (cur.ready) return { ok: false, reason: '已有一项建筑等待放置', readyType: cur.type };
      return { ok: false, reason: def.name === defOf(cur.type).name ? '该建筑正在建造中' : '同类别已有建筑在建造（右键可取消）' };
    }
    const credits = this._credits(gameState);
    // 原版允许资金不足时排队，但时钟不会走；这里同样允许排队，进度靠逐帧扣款推进
    if (credits <= 0) return { ok: false, reason: '资金不足' };
    this.slots[category] = { type, progress: 0, paid: 0, ready: false };
    return { ok: true, reason: '' };
  }

  /** 取消并退还已付款。返回退款额（无条目时 0）。 */
  cancel(gameState, category) {
    const s = this.slots[category];
    if (!s) return 0;
    this._refund(gameState, s.paid);
    this.slots[category] = null;
    return s.paid;
  }

  /** 放置成功后消费掉就绪条目 */
  consume(category) {
    const s = this.slots[category];
    if (!s || !s.ready) return false;
    this.slots[category] = null;
    return true;
  }

  /** 推进一步。lowPower 为 true 时速度减半。返回 'ready' 表示本步刚完成。 */
  update(gameState, lowPower) {
    let becameReady = null;
    for (let i = 0; i < BUILD_CATEGORIES.length; i++) {
      const category = BUILD_CATEGORIES[i];
      const s = this.slots[category];
      if (!s || s.ready) continue;
      const def = defOf(s.type);
      if (!def) { this.slots[category] = null; continue; }
      const bt = buildTimeOf(def) || 1;
      // 每帧进度增量；低电力时时钟慢一半
      const step = 100 / (bt * FPS) * (lowPower ? LOW_POWER_SPEED_MULT : 1);
      let chunk = def.cost * step / 100;
      // 最后一步：补齐尾款，避免浮点误差导致进度卡在 99.99
      if (s.progress + step >= 100) chunk = Math.max(0, def.cost - s.paid);
      if (this._credits(gameState) < chunk) {
        // 资金断了：时钟停转，进度保留（原版行为）
        continue;
      }
      this._pay(gameState, chunk);
      s.paid += chunk;
      s.progress = Math.min(100, s.progress + step);
      if (s.progress >= 100) {
        s.progress = 100;
        s.ready = true;
        becameReady = s.type;
      }
    }
    return becameReady;
  }

  serialize() {
    const out = {};
    for (let i = 0; i < BUILD_CATEGORIES.length; i++) {
      const c = BUILD_CATEGORIES[i];
      out[c] = this.slots[c] ? Object.assign({}, this.slots[c]) : null;
    }
    return out;
  }

  restore(data) {
    if (!data) return;
    for (let i = 0; i < BUILD_CATEGORIES.length; i++) {
      const c = BUILD_CATEGORIES[i];
      const s = data[c];
      this.slots[c] = (s && s.type && defOf(s.type)) ? { type: s.type, progress: s.progress || 0, paid: s.paid || 0, ready: !!s.ready } : null;
    }
  }
}

export function createBuildQueues() {
  return [new TeamBuildQueue(TEAM_PLAYER), new TeamBuildQueue(1)];
}

import { MAP_WIDTH, MAP_HEIGHT, TEAM_PLAYER, TEAM_ENEMY, TILE_SIZE, MISSION_OUTPOSTS, START_CREDITS, MODE_MISSION, MODE_CLASSIC, CONCRETE, FACTION_ALLIED, FACTION_SOVIET } from './constants.js';
import { createMission, isFinalBaseLocked, isMissionObjective, handleMissionDestroyed, reconcileMission } from './Mission.js';
import { BUILDING_DEFS, DEFENSE_DEFS, UNIT_DEFS, FACTION_NAMES, COUNTRIES } from './definitions.js';
import { Entity } from './Entity.js';
import { GameMap } from './GameMap.js';
import { SpatialGrid } from './SpatialGrid.js';
import { FogOfWar } from './FogOfWar.js';
import { SuperWeaponManager } from './SuperWeapon.js';
import { createBuildQueues, defOf } from './BuildQueue.js';
import { RISE_SECONDS } from './GameTuning.js';

// 各阵营的开局/建造表：敌方 AI 与玩家开局共用，避免两处各写一份
export const FACTION_KIT = {
  [FACTION_ALLIED]: {
    power: 'powerPlant', harvester: 'harvester', basicInfantry: 'infantry', basicTank: 'grizzly',
    radar: 'airforceHQ', tech: 'alliedTech', air: 'airforceHQ',
  },
  [FACTION_SOVIET]: {
    power: 'sovietPower', harvester: 'warMiner', basicInfantry: 'conscript', basicTank: 'rhino',
    radar: 'radar', tech: 'sovietTech', air: 'airfield',
  },
};

export class GameState {
  constructor() {
    this.map = new GameMap();
    this.entities = [];
    this.projectiles = [];
    this.explosions = [];
    this.floatingTexts = [];
    this.smokeParticles = [];
    this.minimapAlerts = [];
    // 原版遭遇战默认初始资金 $10000
    this.playerCredits = START_CREDITS;
    this.enemyCredits = 1500;
    this.playerPower = 0;
    this.playerPowerUse = 0;
    this.enemyPower = 0;
    this.enemyPowerUse = 0;
    // 低电力标记：由主循环每 15 帧统计；为 true 时生产减速一半、雷达离线
    this.playerLowPower = false;
    this.enemyLowPower = false;
    this.playerUnitCount = 0;
    // 红警2 水平的单位上限。原先写死 30，而开局就占 12 个（6步兵+3坦克+3采矿车），
    // 造十来个人就满了，表现为「一段时间后造不出兵」
    this.playerUnitMax = 60;
    this.playerFaction = null;
    this.enemyFaction = null;
    this.playerCountry = null;
    this.enemyCountry = null;
    this.mode = MODE_MISSION;
    this.gameOver = false;
    this.winner = -1;
    this.mission = null;
    this.onMissionEvent = null;
    this.hasRadar = false;
    this.hasTechCenter = false;
    this.controlGroups = {};
    this.stats = { unitsLost: 0, unitsKilled: 0, buildingsLost: 0, buildingsKilled: 0, oreGathered: 0 };
    this.lowPowerAlertCooldown = 0;
    this.underAttackAlertCooldown = 0;
    // 间谍渗透电厂后的断电计时（帧），期间发电量大幅下降
    this.playerPowerBlackout = 0;
    this.enemyPowerBlackout = 0;
    this._playExplosionSound = null;
    this.spatialGrid = new SpatialGrid(MAP_WIDTH, MAP_HEIGHT);
    this.spatialDirty = true;
    this._playerBuildings = null;
    this._enemyBuildings = null;
    this._playerUnits = null;
    this._enemyUnits = null;
    this._listDirty = true;
    this._refineryCache = null;
    this._refineryDirty = true;
    this.fogOfWar = new FogOfWar();
    this.superWeaponManager = new SuperWeaponManager(this);
    // 侧边栏建造队列：[玩家, 敌方]
    this.buildQueues = createBuildQueues();
  }

  /**
   * 四个列表缓存共用一次重建；由 spawn/remove/阵营变更置脏，getter 消费后清除。
   * 原先主循环每帧强行清 _listDirty，帧末尾生成的单位会让下一帧拿到陈旧列表。
   */
  _ensureLists() {
    if (!this._listDirty && this._playerBuildings) return;
    const pb = [], eb = [], pu = [], eu = [];
    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      if (e.dead || e.hidden) continue; // hidden：在运输载具内
      if (e.team === TEAM_PLAYER) (e.isBuilding ? pb : pu).push(e);
      else (e.isBuilding ? eb : eu).push(e);
    }
    this._playerBuildings = pb; this._enemyBuildings = eb;
    this._playerUnits = pu; this._enemyUnits = eu;
    this._listDirty = false;
  }

  getPlayerBuildings() { this._ensureLists(); return this._playerBuildings; }
  getEnemyBuildings() { this._ensureLists(); return this._enemyBuildings; }
  getPlayerUnits() { this._ensureLists(); return this._playerUnits; }
  getEnemyUnits() { this._ensureLists(); return this._enemyUnits; }

  hasBuilding(team, type) {
    return this.entities.some(e => e.team === team && e.type === type && e.built && !e.dead);
  }

  isMissionObjective(target) {
    return isMissionObjective(this, target);
  }

  /**
   * 精炼厂/基地缓存 —— 采矿车每帧都要找最近的精炼厂，
   * 原实现遍历全部实体（10 车 × 300 实体 = 3000 次/帧）。
   * 缓存随 _refineryDirty 失效，候选数量通常 < 10。
   */
  getRefineries(team) {
    // 用独立失效标志而非 _listDirty：精炼厂归属变化（占领）不该依赖实体增删，
    // 挂靠其上会导致每帧重建缓存，反而比全量遍历更慢
    if (this._refineryDirty || !this._refineryCache) {
      this._refineryCache = [[], []];
      for (let i = 0; i < this.entities.length; i++) {
        const e = this.entities[i];
        if (!e.dead && (e.type === 'refinery' || e.type === 'base')) this._refineryCache[e.team].push(e);
      }
      this._refineryDirty = false;
    }
    return this._refineryCache[team];
  }

  /** 确保空间索引是最新的（低频调用点使用） */
  _ensureSpatial() {
    if (this.spatialDirty) { this.spatialGrid.update(this.entities); this.spatialDirty = false; }
  }

  /** 获取某支队伍所属阵营（用于单位/建筑的阵营限制） */
  getFaction(team) {
    return team === TEAM_PLAYER ? this.playerFaction : this.enemyFaction;
  }

  /** 获取某支队伍所选国家（原版 9 国），决定特色单位是否可造 */
  getCountry(team) {
    return team === TEAM_PLAYER ? this.playerCountry : this.enemyCountry;
  }

  /**
   * 统一的建造前置校验 —— canBuild 与 getBuildReason 共用同一份逻辑，
   * 避免两处各自维护导致漂移。返回 { ok, reason }，ok 为 true 时 reason 为空串。
   *
   * 注意（对齐原版）：低电力不再「禁止建造」——原版只让生产变慢、雷达离线，
   * 玩家照样可以造东西。原先「电力不足就不让造」并不符合红警2。
   */
  checkBuildGate(type, team) {
    const def = BUILDING_DEFS[type] || DEFENSE_DEFS[type] || UNIT_DEFS[type];
    if (!def) return { ok: false, reason: '未知单位' };

    // 阵营限制：def.faction 为 null/undefined 表示双方通用
    const faction = this.getFaction(team);
    if (def.faction && faction && def.faction !== faction) {
      return { ok: false, reason: (FACTION_NAMES[def.faction] || def.faction) + '专属单位' };
    }

    // 国家限制：某国专属的单位/建筑（韩国黑鹰、法国巨炮……）
    if (def.country) {
      const country = this.getCountry(team);
      if (country && country !== def.country) {
        return { ok: false, reason: (COUNTRIES[def.country] ? COUNTRIES[def.country].name : def.country) + '专属' };
      }
    }

    const credits = team === TEAM_PLAYER ? this.playerCredits : this.enemyCredits;
    // 建筑走侧边栏逐帧扣款，不要求一次性付清
    const needAllUpFront = def.category === 'units';
    if (needAllUpFront && credits < def.cost) return { ok: false, reason: '资金不足 (需要 $' + def.cost + ')' };
    if (!needAllUpFront && credits <= 0) return { ok: false, reason: '资金不足' };

    if (def.requires) {
      for (let i = 0; i < def.requires.length; i++) {
        if (!this.hasBuilding(team, def.requires[i])) {
          const reqDef = BUILDING_DEFS[def.requires[i]] || DEFENSE_DEFS[def.requires[i]];
          return { ok: false, reason: '需要 ' + ((reqDef && reqDef.name) || def.requires[i]) };
        }
      }
    }
    // 「任一即可」的前置组：如 兵营需要 盟军发电厂 或 苏联发电厂
    if (def.requiresAnyOf) {
      for (let g = 0; g < def.requiresAnyOf.length; g++) {
        const group = def.requiresAnyOf[g];
        let any = false;
        for (let k = 0; k < group.length; k++) if (this.hasBuilding(team, group[k])) { any = true; break; }
        if (!any) {
          const names = group.map(t => (BUILDING_DEFS[t] || {}).name || t).join('/');
          return { ok: false, reason: '需要 ' + names };
        }
      }
    }
    // 需要任一作战实验室（基地车）
    if (def.requiresAnyTech && !this.hasBuilding(team, 'alliedTech') && !this.hasBuilding(team, 'sovietTech')) {
      return { ok: false, reason: '需要 作战实验室' };
    }

    if (def.category === 'units' && team === TEAM_PLAYER) {
      if (this.playerUnitCount >= this.playerUnitMax) {
        return { ok: false, reason: '单位上限已满 (' + this.playerUnitCount + '/' + this.playerUnitMax + ')' };
      }
    }
    return { ok: true, reason: '' };
  }

  /** 可建造返回 null，否则返回不可建造的原因文本 */
  buildBlocker(type, team) {
    const g = this.checkBuildGate(type, team);
    return g.ok ? null : g.reason;
  }

  getBuildReason(type, team) {
    return this.checkBuildGate(type, team).reason;
  }

  canBuild(type, team) {
    return this.checkBuildGate(type, team).ok;
  }

  /** 建造列表里是否应显示该条目：阵营 + 国家双过滤（海军当前无水域玩法，不显示） */
  isListedFor(type, team) {
    const def = BUILDING_DEFS[type] || DEFENSE_DEFS[type] || UNIT_DEFS[type];
    if (!def) return false;
    if (def.type === 'naval') return false;
    const faction = this.getFaction(team);
    if (def.faction && faction && def.faction !== faction) return false;
    const country = this.getCountry(team);
    if (def.country && country && country !== def.country) return false;
    return true;
  }

  spawnEntity(type, team, x, y) {
    const e = new Entity(type, team, x, y);
    this.entities.push(e);
    if (e.isBuilding) this.map.setOccupancy(e);
    this.spatialDirty = true;
    this._listDirty = true;
    if (e.type === 'refinery' || e.type === 'base') this._refineryDirty = true;
    // 单位继承所属队伍的阵营（建筑上色、阵营限制都用 faction）
    if (!e.isBuilding && !e.faction) e.faction = this.getFaction(team);
    return e;
  }

  /**
   * 侧边栏就绪建筑的落地（红警2：放下去后建筑在 2 秒内「升起」，血量从 10% 升到 100%）。
   * 校验通过后生成实体并置为升起态；调用方负责消费队列条目。
   * 返回实体或 null。
   */
  placeBuilding(type, team, x, y) {
    const def = defOf(type);
    if (!def) return null;
    x = Math.floor(x); y = Math.floor(y);
    if (!this.map.isBuildable(x, y, def.size)) return null;
    // 原版要求紧邻己方已有建筑（基地车展开的新基地除外）
    if (!this.map.isNearBuilding(x, y, def.size, team)) return null;
    const e = this.spawnEntity(type, team, x, y);
    e.faction = def.faction || this.getFaction(team);
    e.rising = true;
    e.built = false;
    e.buildProgress = 0;
    e.buildTime = RISE_SECONDS;
    e.hp = Math.max(1, Math.round(e.maxHp * 0.1));
    for (let i = 0; i < def.size; i++) for (let j = 0; j < def.size; j++) {
      const tx = x + j, ty = y + i;
      if (tx < MAP_WIDTH && ty < MAP_HEIGHT && this.map.terrain[ty][tx] !== CONCRETE) this.map.terrain[ty][tx] = CONCRETE;
    }
    return e;
  }

  /**
   * 经典遭遇战胜负：一方所有建筑（含未展开的基地车）被摧毁即败。
   * 返回 true 表示本局已分出胜负。
   */
  checkClassicVictory() {
    if (this.mode !== MODE_CLASSIC || this.gameOver) return false;
    let playerAlive = false, enemyAlive = false;
    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      if (e.dead) continue;
      if (!(e.isBuilding || e.isMCV)) continue;
      if (e.team === TEAM_PLAYER) playerAlive = true; else enemyAlive = true;
      if (playerAlive && enemyAlive) return false;
    }
    if (!playerAlive && !enemyAlive) { this.gameOver = true; this.winner = -1; return true; }
    if (!enemyAlive) { this.gameOver = true; this.winner = TEAM_PLAYER; return true; }
    if (!playerAlive) { this.gameOver = true; this.winner = TEAM_ENEMY; return true; }
    return false;
  }

  removeEntity(entity, deathTimer, noStats) {
    if (entity.isBuilding) this.map.clearOccupancy(entity);
    entity.dead = true;
    // 占领/渗透的单位要立刻从画面消失，普通阵亡保留 45 帧尸体
    entity.deathTimer = deathTimer === undefined ? 45 : deathTimer;
    this.spatialDirty = true;
    this._listDirty = true;
    if (entity.type === 'refinery' || entity.type === 'base') this._refineryDirty = true;
    // 载具被毁：车内乘员一起消失（原版运输载具被击毁乘员同亡）
    if (entity.cargo && entity.cargo.length) {
      var riders = entity.cargo.slice();
      entity.cargo.length = 0;
      for (var ci = 0; ci < riders.length; ci++) {
        var r = riders[ci];
        if (!r || r.dead) continue;
        r.hidden = false; r.inTransport = null; r.x = entity.x; r.y = entity.y;
        this.removeEntity(r, 1);
      }
    }
    // 寄生机器人随宿主一起消失
    if (entity.parasitedBy && !entity.parasitedBy.dead) {
      entity.parasitedBy.attachedTo = null;
      this.removeEntity(entity.parasitedBy, 1, true);
      entity.parasitedBy = null;
    }
    if (noStats) { reconcileMission(this); return; }
    if (entity.team === TEAM_PLAYER) {
      if (entity.isBuilding) this.stats.buildingsLost++; else this.stats.unitsLost++;
    } else {
      if (entity.isBuilding) this.stats.buildingsKilled++; else this.stats.unitsKilled++;
    }
    // 任何移除路径（变卖、编辑器删除、死亡）都对齐任务状态，
    // 避免前哨实体消失但 mission.phase 仍停在 outposts 造成主基地永久护盾。
    reconcileMission(this);
  }

  getEntityAt(wx, wy) {
    this._ensureSpatial();
    const tx = wx / TILE_SIZE, ty = wy / TILE_SIZE;
    // 查询半径 3 格即可覆盖最大建筑尺寸与点击容差
    const nearby = this.spatialGrid.queryRange(tx, ty, 3);
    // 原实现为倒序遍历，取视觉最上层（最后创建的）实体，这里按 id 降序保持一致
    let best = null;
    for (let i = 0; i < nearby.length; i++) {
      const e = nearby[i];
      if (e.dead || e.hidden) continue;
      let hit = false;
      if (e.isBuilding) {
        hit = wx >= e.x * TILE_SIZE && wx < (e.x + e.size) * TILE_SIZE &&
              wy >= e.y * TILE_SIZE && wy < (e.y + e.size) * TILE_SIZE;
      } else {
        const dx = wx - e.getCenterX(), dy = wy - e.getCenterY();
        hit = dx * dx + dy * dy < TILE_SIZE * 0.65 * (TILE_SIZE * 0.65);
      }
      if (hit && (!best || e.id > best.id)) best = e;
    }
    return best;
  }

  getEntitiesInRect(x1, y1, x2, y2) {
    this._ensureSpatial();
    const r = [];
    const loX = Math.min(x1, x2), hiX = Math.max(x1, x2);
    const loY = Math.min(y1, y2), hiY = Math.max(y1, y2);
    const hit = function (e) {
      if (e.dead || e.hidden || e.team !== TEAM_PLAYER || e.isBuilding) return;
      const ecx = e.getCenterX(), ecy = e.getCenterY();
      if (ecx >= loX && ecx <= hiX && ecy >= loY && ecy <= hiY) r.push(e);
    };
    // 框选覆盖大半张地图时 forEachInRect 返回 false，退化为全量遍历
    const used = this.spatialGrid.forEachInRect(
      x1 / TILE_SIZE, y1 / TILE_SIZE, x2 / TILE_SIZE, y2 / TILE_SIZE, hit);
    if (!used) for (let i = 0; i < this.entities.length; i++) hit(this.entities[i]);
    return r;
  }

  getEnemiesInRange(entity, range) {
    this._ensureSpatial();
    // 这里刻意保留「每次 new 数组 + push」的写法，不要改成缓冲环复用：
    // 实测（20000 次交错对照）缓冲环反而慢约 7%，而本项总开销仅占单帧预算 0.5%，
    // V8 对短命小数组的分配几乎免费。改复杂了只会引入嵌套调用踩缓冲的风险。
    const r = [];
    const ex = entity.getCenterX(), ey = entity.getCenterY();
    const rp = range * TILE_SIZE;
    const rp2 = rp * rp; // 平方比较，每帧数百次调用里避开 hypot
    // forEachInRange 为零分配遍历，避免每次查询产生中间数组
    // 不过滤 e.built：在建建筑同样占格、同样能挨打（applySplashDamage 就不检查 built），
    // 之前只允许锁定已完工建筑，导致「能炸到却打不到」的判定矛盾
    this.spatialGrid.forEachInRange(ex / TILE_SIZE, ey / TILE_SIZE, range + 2, function (e) {
      if (e.team !== entity.team && !e.dead) {
        const dx = ex - e.getCenterX(), dy = ey - e.getCenterY();
        if (dx * dx + dy * dy <= rp2) r.push(e);
      }
    });
    return r;
  }

  addProjectile(from, to, damage, team, type, splash, attacker) {
    const p = {
      x: from.x, y: from.y,
      damage, team, type: type || 'bullet',
      target: to, speed: type === 'shell' ? 5 : (type === 'rocket' ? 5.5 : 8),
      splash: splash || 0,
      attacker: attacker || null
    };
    if (to.getCenterX) { p.targetX = to.getCenterX(); p.targetY = to.getCenterY(); }
    else { p.targetX = to.x; p.targetY = to.y; }
    this.projectiles.push(p);
  }

  addExplosion(x, y, size, type) {
    this.explosions.push({ x, y, size, type: type || 'fire', timer: 28, maxTimer: 28 });
  }

  addFloatingText(x, y, text, color) {
    this.floatingTexts.push({ x, y, text, color: color || '#fff', timer: 50, vy: -0.7 });
  }

  addSmoke(x, y) {
    if (this.smokeParticles.length > 200) return;
    this.smokeParticles.push({
      x, y, vx: (Math.random() - 0.5) * 0.3, vy: -0.5 - Math.random() * 0.5,
      size: 3 + Math.random() * 3, timer: 50 + Math.random() * 30, maxTimer: 80
    });
  }

  addMinimapAlert(x, y, color) {
    this.minimapAlerts.push({ x, y, color: color || '#e74c3c', timer: 50, maxTimer: 50 });
  }

  /**
   * 统一伤害入口：扣血、铁幕无敌判定、伤害飘字、击杀归属、死亡清理（爆炸/音效/胜负判定）
   */
  damageEntity(target, dmg, attacker) {
    if (!target || target.dead || dmg <= 0) return;
    if (target.invulnerable) {
      this.addFloatingText(target.getCenterX(), target.getCenterY() - 14, '无敌', '#8e44ad');
      return;
    }
    // 主基地由两座前哨供能；护盾未解除时不能跳过战役直接速推。
    if (isFinalBaseLocked(this, target)) {
      if (!target.shieldFeedbackTimer) {
        var remaining = this.mission.outposts.filter(function(o) { return !o.destroyed; }).length;
        this.addFloatingText(target.getCenterX(), target.getCenterY() - 14, '护盾在线 · 剩余前哨 ' + remaining, '#5dade2');
        target.shieldFeedbackTimer = 45;
      }
      return;
    }
    target.hp -= dmg;
    target.flashTimer = 5;
    // 原版：维修中的建筑一旦挨打，维修自动中断（重新点扳手才会继续）
    if (target.repairing) target.repairing = false;
    if (attacker && !attacker.dead) {
      target.lastDamagedBy = attacker;
      target.lastDamagedTimer = 180;
    }
    this.addFloatingText(target.getCenterX(), target.getCenterY() - 10, '-' + dmg, '#ff6b6b');
    if (target.hp <= 0) {
      target.hp = 0;
      this.addExplosion(target.getCenterX(), target.getCenterY(), target.isBuilding ? 36 : 30, 'big');
      if (this._playExplosionSound) this._playExplosionSound();
      // 核反应堆被毁：留下辐射（原版 Nuclear Reactor 特性）
      if (target.type === 'nuclearReactor' && this.superWeaponManager && this.superWeaponManager.spawnRadiation) {
        this.superWeaponManager.spawnRadiation(Math.floor(target.x) + 1, Math.floor(target.y) + 1, 4, 900, 15);
      }
      if (target.type === 'base') {
        // 「断链」任务：主基地被毁即分胜负。经典遭遇战改由 checkClassicVictory
        // 按「全部建筑」判定，拆掉建造厂本身不结束对局（原版行为）。
        if (this.mode !== MODE_CLASSIC) {
          if (this.mission && target.id === this.mission.finalBaseId) this.mission.phase = 'complete';
          this.gameOver = true;
          this.winner = target.team === TEAM_PLAYER ? TEAM_ENEMY : TEAM_PLAYER;
        }
      }
      this.awardKill(attacker || target.lastDamagedBy, target);
      // 先结算任务再移除实体：removeEntity 会触发 reconcileMission，
      // 若先移除会把前哨标记为已毁，奖励与敌军反扑事件就丢了。
      var missionEvent = handleMissionDestroyed(this, target);
      this.removeEntity(target);
      if (missionEvent) {
        this.addFloatingText(target.getCenterX(), target.getCenterY() - 20, '+$' + missionEvent.reward, '#f1c40f');
        if (this.onMissionEvent) this.onMissionEvent(missionEvent);
      }
    }
  }

  /**
   * 击杀归属与老兵升级（3杀1星、8杀2星，建筑不升级）
   */
  awardKill(attacker, victim) {
    if (!attacker || attacker.dead || attacker === victim || attacker.isBuilding) return;
    attacker.kills = (attacker.kills || 0) + 1;
    var oldRank = attacker.veterancy;
    if (attacker.veterancy < 1 && attacker.kills >= 3) attacker.veterancy = 1;
    if (attacker.veterancy < 2 && attacker.kills >= 8) attacker.veterancy = 2;
    if (attacker.veterancy > oldRank) {
      // 晋升既有伤害加成，也恢复 35% 生命，让保住老兵成为真实战术选择。
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + attacker.maxHp * 0.35);
      this.addFloatingText(attacker.getCenterX(), attacker.getCenterY() - 18,
        '晋升 ' + '★'.repeat(attacker.veterancy), '#f1c40f');
    }
  }

  applySplashDamage(x, y, radius, damage, team, attacker, exclude) {
    this._ensureSpatial();
    const rp = radius * TILE_SIZE;
    const self = this;
    // 半径外扩 3 格以覆盖大建筑的中心偏移。
    // 结算过程中 removeEntity 只置 dead 标记且不会重建索引，故在回调内直接结算是安全的
    this.spatialGrid.forEachInRange(x / TILE_SIZE, y / TILE_SIZE, radius + 3, function (e) {
      if (e.dead || e === exclude) return;
      if (team >= 0 && e.team === team) return;
      const dx = e.getCenterX() - x, dy = e.getCenterY() - y;
      // falloff 需要真实距离比例，用 sqrt 而非 hypot
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= rp) {
        const falloff = 1 - d / rp * 0.6;
        const dmg = Math.floor(damage * falloff);
        if (dmg > 0) self.damageEntity(e, dmg, attacker);
      }
    });
  }

  /** 生成一辆采矿车并派往最近的矿 */
  _spawnHarvester(type, team, x, y) {
    const h = this.spawnEntity(type, team, x, y);
    const ore = this.map.findNearestOre(x, y);
    if (ore.x >= 0) { h.harvestTarget = ore; h.path = this.map.findPath(x, y, ore.x, ore.y); h.pathIndex = 0; }
    return h;
  }

  /**
   * 玩家开局。阵营与国家由开局界面选择（原版：盟军 5 国 / 苏联 4 国）。
   * 开局配置沿用「轻型支援部队」：建造厂 + 电厂 + 矿厂 + 少量步兵/坦克/采矿车，
   * 对应原版遭遇战的 Starting Units 选项，而不是 MCV-only。
   */
  initPlayer(faction, country) {
    this.playerFaction = faction || FACTION_ALLIED;
    this.playerCountry = country || (this.playerFaction === FACTION_ALLIED ? 'usa' : 'russia');
    const kit = FACTION_KIT[this.playerFaction];
    const F = this.playerFaction;

    const base = this.spawnEntity('base', TEAM_PLAYER, 3, 3);
    base.faction = F;
    const pp = this.spawnEntity(kit.power, TEAM_PLAYER, 3, 6); pp.built = true; pp.buildProgress = 100;
    pp.faction = F;
    const ref = this.spawnEntity('refinery', TEAM_PLAYER, 6, 3); ref.built = true; ref.buildProgress = 100;
    ref.faction = F;

    const infSpots = [[7, 3], [7, 4], [7, 5], [8, 3], [8, 4], [9, 3]];
    for (let i = 0; i < infSpots.length; i++) {
      const u = this.spawnEntity(kit.basicInfantry, TEAM_PLAYER, infSpots[i][0], infSpots[i][1]);
      u.faction = F;
    }
    const tankSpots = [[8, 5], [9, 5], [9, 6]];
    for (let i = 0; i < tankSpots.length; i++) {
      const t = this.spawnEntity(kit.basicTank, TEAM_PLAYER, tankSpots[i][0], tankSpots[i][1]);
      t.faction = F;
    }
    this._spawnHarvester(kit.harvester, TEAM_PLAYER, 7, 6);
    this._spawnHarvester(kit.harvester, TEAM_PLAYER, 8, 6);
    this._spawnHarvester(kit.harvester, TEAM_PLAYER, 9, 7);
  }

  /**
   * 敌方开局：自动选择与玩家对立的阵营。
   * 「断链」模式下额外放置两座前哨；经典模式下只放主基地，由 AI 自行扩张。
   */
  initEnemy(difficulty, faction) {
    const bx = MAP_WIDTH - 7, by = MAP_HEIGHT - 7;

    const F = faction || (this.playerFaction === FACTION_ALLIED ? FACTION_SOVIET : FACTION_ALLIED);
    this.enemyFaction = F;
    this.enemyCountry = F === FACTION_SOVIET ? 'russia' : 'usa';
    const kit = FACTION_KIT[F];

    const eb = this.spawnEntity('base', TEAM_ENEMY, bx, by); eb.built = true;
    eb.faction = F;

    const pp = this.spawnEntity(kit.power, TEAM_ENEMY, bx - 4, by); pp.built = true; pp.buildProgress = 100;
    pp.faction = F;
    const bar = this.spawnEntity('barracks', TEAM_ENEMY, bx - 4, by + 3); bar.built = true; bar.buildProgress = 100;
    bar.faction = F;
    const ref = this.spawnEntity('refinery', TEAM_ENEMY, bx, by - 4); ref.built = true; ref.buildProgress = 100;
    ref.faction = F;
    const wf = this.spawnEntity('warFactory', TEAM_ENEMY, bx + 3, by - 4); wf.built = true; wf.buildProgress = 100;
    wf.faction = F;

    for (let i = 0; i < 3; i++) {
      const con = this.spawnEntity(kit.basicInfantry, TEAM_ENEMY, bx - 2 + i, by - 2);
      con.faction = F;
    }
    const tank = this.spawnEntity(kit.basicTank, TEAM_ENEMY, bx - 2, by + 6);
    tank.faction = F;
    this._spawnHarvester(kit.harvester, TEAM_ENEMY, bx + 5, by + 3);

    let diffMult = 1;
    if (difficulty === 'normal') diffMult = 1.2;
    else if (difficulty === 'hard') diffMult = 2.0;
    // 造价对齐原版后整体约 ×2.5，敌方启动资金同比例上调，保持原有难度体感
    this.enemyCredits = Math.floor(2500 * diffMult * 2.5);

    if (this.mode === MODE_CLASSIC) {
      // 经典遭遇战：没有前哨与护盾，敌方以一座固定防御开场
      const defense = this.spawnEntity(F === FACTION_SOVIET ? 'sentryGun' : 'pillbox', TEAM_ENEMY, bx - 1, by - 4);
      defense.built = true; defense.buildProgress = 100; defense.faction = F;
      this.mission = null;
      return;
    }

    // 两座前哨构成战役的中期目标。驻军会就地防守，前哨被毁后由主循环触发反扑。
    var objectives = [];
    for (let oi = 0; oi < MISSION_OUTPOSTS.length; oi++) {
      const spec = MISSION_OUTPOSTS[oi];
      const outpost = this.spawnEntity(spec.type, TEAM_ENEMY, spec.x, spec.y);
      outpost.built = true;
      outpost.buildProgress = 100;
      outpost.faction = F;
      if (spec.type === 'radar') { outpost.maxHp = 650; outpost.hp = 650; }
      const defense = this.spawnEntity(spec.defense, TEAM_ENEMY, spec.x + 4, spec.y + 1);
      defense.built = true;
      defense.buildProgress = 100;
      defense.faction = F;
      for (let gi = 0; gi < 2; gi++) {
        const guard = this.spawnEntity(kit.basicInfantry, TEAM_ENEMY, spec.x + 1 + gi, spec.y + 4);
        guard.faction = F;
        guard.guardPos = { x: guard.x, y: guard.y };
      }
      const tankGuard = this.spawnEntity(kit.basicTank, TEAM_ENEMY, spec.x + 3, spec.y + 4);
      tankGuard.faction = F;
      tankGuard.guardPos = { x: tankGuard.x, y: tankGuard.y };
      objectives.push({ id: spec.id, label: spec.label, entityId: outpost.id });
    }
    this.mission = createMission(objectives, eb.id, difficulty);
  }
}

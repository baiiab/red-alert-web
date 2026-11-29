import { TEAM_PLAYER, TEAM_ENEMY, MAP_WIDTH, MAP_HEIGHT, CONCRETE, FACTION_ALLIED, FACTION_SOVIET } from './constants.js';
import { BUILDING_DEFS, DEFENSE_DEFS, UNIT_DEFS, buildTimeOf } from './definitions.js';
import { FACTION_KIT } from './GameState.js';
import { defOf } from './BuildQueue.js';

// 各阵营 AI 的兵种表（原版阵营单位）。敌方按阵营自动选表，玩家选苏军时敌军就是盟军。
const AI_TABLE = {
  [FACTION_ALLIED]: {
    infantry: ['infantry', 'infantry', 'infantry', 'rocket', 'engineer'],
    harvester: 'harvester',
    tank: 'grizzly',
    vehicles: [
      { type: 'ifv',        minCredits: 600,  chance: 0.35 },
      { type: 'mirage',     minCredits: 1000, chance: 0.25, needsTech: true },
      { type: 'prism',      minCredits: 1200, chance: 0.20, needsTech: true },
      { type: 'robotTank',  minCredits: 600,  chance: 0.25, needsTech: true },
      { type: 'tankDestroyer', minCredits: 900, chance: 0.25, needsTech: true, country: 'germany' },
    ],
    defense: 'pillbox',
    aa: 'patriot',
    advancedDefense: 'prismTower',
    heavyDefense: 'grandCannon',
    superWeapon: 'weatherControl',
    secondSuper: 'chronosphere',
  },
  [FACTION_SOVIET]: {
    infantry: ['conscript', 'conscript', 'conscript', 'flakTrooper', 'engineer'],
    harvester: 'warMiner',
    tank: 'rhino',
    vehicles: [
      { type: 'flakTrack',  minCredits: 600,  chance: 0.35 },
      { type: 'terrorDrone', minCredits: 500,  chance: 0.20 },
      { type: 'v3',          minCredits: 800,  chance: 0.25, needsTech: true },
      { type: 'apocalypse',  minCredits: 1750, chance: 0.15, needsTech: true },
      { type: 'teslaTank',   minCredits: 1200, chance: 0.20, needsTech: true, country: 'russia' },
    ],
    defense: 'sentryGun',
    aa: 'flakCannon',
    advancedDefense: 'tesla',
    heavyDefense: null,
    superWeapon: 'nukeSilo',
    secondSuper: 'ironCurtain',
  },
};

export class EnemyAI {
  constructor() {
    this.aiTimer = 0;
    this.buildQueue = [];   // 想造但尚未排进侧边栏队列的建筑（资金/位置不满足时留着）
    this.attackTimer = 0;
    this.attackWave = 0;
    this.scoutTimer = 0;
    this._callbacks = null;
  }

  init(callbacks) {
    this._callbacks = callbacks;
  }

  /** 当前敌方阵营的兵种表 */
  _table(gameState) {
    return AI_TABLE[gameState.enemyFaction] || AI_TABLE[FACTION_SOVIET];
  }

  update(gameState, difficulty, frameCount) {
    // 极度降低难度：AI几乎不发展，攻击极弱
    var diffMult = 0.15, buildInterval = 800, attackInterval = 5000;
    if (difficulty === 'normal') { diffMult = 0.3; buildInterval = 600; attackInterval = 4000; }
    else if (difficulty === 'hard') { diffMult = 0.8; buildInterval = 300; attackInterval = 2000; }
    // AI 资源获取极慢。造价对齐原版后整体约 ×3，补贴同比例上调以保持原难度体感
    if (frameCount % 60 === 0) gameState.enemyCredits += Math.floor((15 + this.attackWave * 3) * diffMult);
    this.aiTimer++;
    if (this.aiTimer >= buildInterval) {
      this.aiTimer = 0;
      this.buildPhase(gameState, difficulty);
      this.productionPhase(gameState, difficulty);
      this.defensePhase(gameState, difficulty);
    }
    // 侧边栏里就绪的建筑物每 60 帧尝试落地一次
    if (frameCount % 60 === 0) this.placeReadyBuildings(gameState);
    this.attackTimer++;
    if (this.attackTimer >= attackInterval) {
      this.attackTimer = 0;
      this.attackWave++;
      this.launchAttack(gameState);
    }
    this.scoutTimer++;
    if (this.scoutTimer >= 1800 && this.attackWave < 3) {
      this.scoutTimer = 0;
      var idleE = gameState.getEnemyUnits().filter(function(u) { return u.type2 !== 'harvester' && !u.attackTarget && !u.suicide; });
      if (idleE.length > 2) {
        var scouts = idleE.slice(0, 2);
        var pBs = gameState.getPlayerBuildings();
        if (pBs.length > 0) {
          var tgt = pBs[Math.floor(Math.random() * pBs.length)];
          scouts.forEach(function(u) { u.attackTarget = tgt; });
        }
      }
    }
    if (frameCount % 300 === 0) this.superWeaponPhase(gameState);
    if (this._callbacks && this._callbacks.updateUnitAI) {
      var eu = gameState.getEnemyUnits();
      for (var i = 0; i < eu.length; i++) {
        if (!eu[i].dead) this._callbacks.updateUnitAI(eu[i]);
      }
    }
  }

  /** 把侧边栏里已「建造完成」的建筑物放到地图上 */
  placeReadyBuildings(gameState) {
    var bq = gameState.buildQueues && gameState.buildQueues[TEAM_ENEMY];
    if (!bq) return;
    var cats = ['buildings', 'defenses'];
    for (var i = 0; i < cats.length; i++) {
      var type = bq.readyType(cats[i]);
      if (!type) continue;
      var pos = this.findBuildPosition(type, TEAM_ENEMY, gameState);
      if (!pos) continue;
      var e = gameState.placeBuilding(type, TEAM_ENEMY, pos.x, pos.y);
      if (e) bq.consume(cats[i]);
    }
  }

  buildPhase(gameState, difficulty) {
    var kit = FACTION_KIT[gameState.enemyFaction] || FACTION_KIT[FACTION_SOVIET];
    var T = this._table(gameState);
    var bq = gameState.buildQueues[TEAM_ENEMY];
    var credits = gameState.enemyCredits;
    var has = function(t) { return gameState.hasBuilding(TEAM_ENEMY, t); };
    var pending = function(t) { return bq.slots.buildings && bq.slots.buildings.type === t; };
    // 建造优先级：电 → 矿 → 兵营 → 雷达 → 车厂 → 维修站 → 实验室 → 电站升级 → 超武
    if (!has(kit.power) && credits >= 200 && !pending(kit.power)) this._queueBuilding(gameState, kit.power);
    if (has(kit.power) && !has('refinery') && credits >= 500 && !pending('refinery')) this._queueBuilding(gameState, 'refinery');
    if (has(kit.power) && !has('barracks') && credits >= 200 && !pending('barracks')) this._queueBuilding(gameState, 'barracks');
    if (has('barracks') && !has('warFactory') && credits >= 500 && !pending('warFactory')) this._queueBuilding(gameState, 'warFactory');
    if (has('refinery') && !has(kit.radar) && credits >= 300 && !pending(kit.radar)) this._queueBuilding(gameState, kit.radar);
    if (has('warFactory') && !has('repairBay') && credits >= 400 && !pending('repairBay')) this._queueBuilding(gameState, 'repairBay');
    if (has(kit.radar) && has('warFactory') && !has(kit.tech) && credits >= 600 && !pending(kit.tech)) this._queueBuilding(gameState, kit.tech);
    // 电力不足：苏联优先上核反应堆（需实验室），否则再建一座电厂
    var surplus = gameState.enemyPower - gameState.enemyPowerUse;
    if (surplus < 50 && credits >= 300) {
      if (gameState.enemyFaction === FACTION_SOVIET && has(kit.tech) && !has('nuclearReactor') && !pending('nuclearReactor')) this._queueBuilding(gameState, 'nuclearReactor');
      else if (!pending(kit.power)) this._queueBuilding(gameState, kit.power);
    }
    if (difficulty === 'hard' && has('refinery')) {
      var refs = gameState.entities.filter(function(e) { return e.team === TEAM_ENEMY && e.type === 'refinery' && !e.dead; }).length;
      if (refs < 2 && credits >= 800 && !pending('refinery')) this._queueBuilding(gameState, 'refinery');
    }
    // 超级武器（简单难度不造）
    if (difficulty !== 'easy' && has(kit.tech) && !has(T.superWeapon) && credits >= 2000 && !pending(T.superWeapon)) this._queueBuilding(gameState, T.superWeapon);
    if (difficulty === 'hard' && has(kit.tech) && !has(T.secondSuper) && credits >= 2000 && !pending(T.secondSuper)) this._queueBuilding(gameState, T.secondSuper);
  }

  /** 排进侧边栏队列（资金随进度逐帧扣除）；若同类别正忙则保留在 buildQueue 待下次 */
  _queueBuilding(gameState, type) {
    if (!defOf(type)) return;
    var bq = gameState.buildQueues[TEAM_ENEMY];
    var r = bq.queue(gameState, type);
    if (!r.ok && r.readyType) {
      // 已有就绪建筑等待放置：先尝试落地，再排新的
      this.placeReadyBuildings(gameState);
      bq.queue(gameState, type);
    }
  }

  productionPhase(gameState, difficulty) {
    // 降低难度：减少采矿车数量
    var T = this._table(gameState);
    var harvCount = gameState.getEnemyUnits().filter(function(u) { return u.type2 === 'harvester'; }).length;
    var targetHarv = difficulty === 'hard' ? 3 : (difficulty === 'normal' ? 2 : 1);
    var harvType = T.harvester;
    var harvDef = UNIT_DEFS[harvType];
    if (harvCount < targetHarv && gameState.hasBuilding(TEAM_ENEMY, 'refinery') && gameState.enemyCredits >= harvDef.cost) {
      var refB = this.findBuilding('refinery', TEAM_ENEMY, gameState.entities);
      if (refB && !refB.producing) { gameState.enemyCredits -= harvDef.cost; refB.producing = harvType; refB.produceProgress = 0; }
    }

    // 降低难度：减少步兵生产频率
    var iBar = this.findBuilding('barracks', TEAM_ENEMY, gameState.entities);
    if (iBar && !iBar.producing && gameState.enemyCredits >= 100 && Math.random() > 0.4) {
      var roll = Math.random();
      var uc2;
      if (gameState.enemyCredits >= 500 && roll > 0.92) uc2 = 'engineer';
      else if (gameState.enemyCredits >= 300 && roll > 0.78) uc2 = T.infantry[3]; // 反装甲/防空步兵
      else uc2 = T.infantry[0];

      if (UNIT_DEFS[uc2] && UNIT_DEFS[uc2].cost <= gameState.enemyCredits) {
        gameState.enemyCredits -= UNIT_DEFS[uc2].cost;
        iBar.producing = uc2;
        iBar.produceProgress = 0;
      }
    }

    // 降低难度：减少坦克生产频率和高级单位概率
    var wfB = this.findBuilding('warFactory', TEAM_ENEMY, gameState.entities);
    if (wfB && !wfB.producing && gameState.enemyCredits >= 600 && Math.random() > 0.3) {
      var hasTech = gameState.hasBuilding(TEAM_ENEMY, FACTION_KIT[gameState.enemyFaction].tech);
      var country = gameState.getCountry(TEAM_ENEMY);
      var vc = T.tank;
      var vRoll = Math.random();
      for (var vi = 0; vi < T.vehicles.length; vi++) {
        var v = T.vehicles[vi];
        if (v.needsTech && !hasTech) continue;
        if (v.country && country !== v.country) continue;
        if (gameState.enemyCredits >= v.minCredits && vRoll > 1 - v.chance && UNIT_DEFS[v.type].cost <= gameState.enemyCredits) { vc = v.type; break; }
      }
      if (UNIT_DEFS[vc] && UNIT_DEFS[vc].cost <= gameState.enemyCredits) {
        gameState.enemyCredits -= UNIT_DEFS[vc].cost;
        wfB.producing = vc;
        wfB.produceProgress = 0;
      }
    }
  }

  defensePhase(gameState, difficulty) {
    // 降低难度：减少防御建筑建造频率
    var T = this._table(gameState);
    var bq = gameState.buildQueues[TEAM_ENEMY];
    if (bq.slots.defenses) return; // 防御标签页同一时间只造一项
    if (Math.random() > 0.7 && gameState.enemyCredits >= 300) {
      var dc = T.defense, dRoll = Math.random();
      if (gameState.hasBuilding(TEAM_ENEMY, FACTION_KIT[gameState.enemyFaction].tech) && gameState.enemyCredits >= 1500 && dRoll > 0.9) dc = T.advancedDefense;
      else if (gameState.enemyCredits >= 1000 && dRoll > 0.6) dc = T.aa;
      bq.queue(gameState, dc);
    }
  }

  launchAttack(gameState) {
    var idle = gameState.getEnemyUnits().filter(function(u) { return u.type2 !== 'harvester' && !u.attackTarget && !u.attackMoveTarget; });
    // 极度降低难度：需要极多单位才会攻击，攻击规模极小
    if (idle.length < 12) return;
    // 攻击规模极小，几乎不增长
    var force = Math.min(idle.length, Math.floor(1 + this.attackWave * 0.3));
    var atk = idle.slice(0, force);
    var pBs = gameState.getPlayerBuildings();
    if (pBs.length === 0) return;
    var pri = pBs.filter(function(b) { return b.type === 'powerPlant' || b.type === 'sovietPower' || b.type === 'refinery' || b.type === 'base'; });
    var target = pri.length > 0 ? pri[Math.floor(Math.random() * pri.length)] : pBs[Math.floor(Math.random() * pBs.length)];
    atk.forEach(function(u) {
      u.attackTarget = target;
      u.attackMoveTarget = { x: Math.floor(target.x), y: Math.floor(target.y) };
    });
    if (force >= 6) {
      if (this._callbacks && this._callbacks.notify) this._callbacks.notify('警告: 敌军大规模进攻！', 'danger');
      if (this._callbacks && this._callbacks.playAlertSound) this._callbacks.playAlertSound();
      gameState.addMinimapAlert(atk[0].x, atk[0].y, '#e74c3c');
    } else if (force >= 3 && gameState.underAttackAlertCooldown === 0) {
      if (this._callbacks && this._callbacks.notify) this._callbacks.notify('警告: 敌军来袭！', 'warn');
      if (this._callbacks && this._callbacks.playAlertSound) this._callbacks.playAlertSound();
      gameState.underAttackAlertCooldown = 300;
    }
  }

  /** 前哨被毁后的可见反扑：立即生成一支小队并主动进攻，不等常规 AI 凑够 12 个单位。 */
  launchCounterattack(gameState, event) {
    var target = null;
    var playerBuildings = gameState.getPlayerBuildings();
    for (var bi = 0; bi < playerBuildings.length; bi++) {
      if (playerBuildings[bi].type === 'base') { target = playerBuildings[bi]; break; }
    }
    if (!target) target = playerBuildings[0];
    if (!target) return [];

    var T = this._table(gameState);
    var F = gameState.enemyFaction;
    var difficulty = event.difficulty || 'normal';
    var count = (difficulty === 'easy' ? 2 : (difficulty === 'hard' ? 4 : 3)) + (event.wave > 1 ? 1 : 0);
    var spawned = [];
    for (var i = 0; i < count; i++) {
      var type = (i % 3 === 0) ? T.tank : T.infantry[0];
      if (event.wave > 1 && difficulty !== 'easy' && i === count - 1) type = F === FACTION_SOVIET ? 'v3' : 'prism';
      var pos = null;
      // 前哨周边已清空；从近到远找空地，避免在水里或防御建筑内生成。
      for (var radius = 2; radius <= 8 && !pos; radius++) {
        for (var oy = -radius; oy <= radius && !pos; oy++) {
          for (var ox = -radius; ox <= radius; ox++) {
            if (Math.abs(ox) !== radius && Math.abs(oy) !== radius) continue;
            var px = Math.floor(event.x) + ox, py = Math.floor(event.y) + oy;
            if (!gameState.map.isPassable(px, py)) continue;
            var occupied = gameState.entities.some(function(e) {
              return !e.dead && !e.isBuilding && Math.floor(e.x) === px && Math.floor(e.y) === py;
            });
            if (!occupied) { pos = { x: px, y: py }; break; }
          }
        }
      }
      if (!pos) continue;
      var unit = gameState.spawnEntity(type, TEAM_ENEMY, pos.x, pos.y);
      unit.faction = F;
      unit.attackTarget = target;
      unit.attackMoveTarget = { x: Math.floor(target.x), y: Math.floor(target.y) };
      spawned.push(unit);
    }
    if (spawned.length > 0) gameState.addMinimapAlert(spawned[0].x, spawned[0].y, '#e74c3c');
    return spawned;
  }

  superWeaponPhase(gameState) {
    var swm = gameState.superWeaponManager;
    if (!swm || swm.enemySuperWeapons.size === 0) return;
    swm.enemySuperWeapons.forEach(function(weapon, type) {
      if (!weapon.ready) return;
      if (type === 'nuke' || type === 'lightningStorm' || type === 'paraDrop') {
        var pBs = gameState.getPlayerBuildings();
        if (pBs.length === 0) return;
        var tgt = pBs[Math.floor(Math.random() * pBs.length)];
        // 空降兵落在基地边缘而不是建筑顶上
        var dx = type === 'paraDrop' ? 4 : 0, dy = type === 'paraDrop' ? 4 : 0;
        swm.useSuperWeapon(type, TEAM_ENEMY, Math.max(1, Math.min(MAP_WIDTH - 2, Math.floor(tgt.x) + dx)), Math.max(1, Math.min(MAP_HEIGHT - 2, Math.floor(tgt.y) + dy)));
      } else if (type === 'ironCurtain') {
        var units = gameState.getEnemyUnits().filter(function(u) { return u.type2 !== 'harvester' && u.type2 !== 'infantry'; });
        if (units.length < 3) return;
        var cx = 0, cy = 0;
        for (var i = 0; i < units.length; i++) { cx += units[i].x; cy += units[i].y; }
        swm.useSuperWeapon(type, TEAM_ENEMY, Math.floor(cx / units.length), Math.floor(cy / units.length));
      } else if (type === 'chrono') {
        var movers = gameState.getEnemyUnits().filter(function(u) { return u.type2 !== 'harvester' && u.type2 !== 'infantry' && !u.attackTarget; });
        var pBs2 = gameState.getPlayerBuildings();
        if (movers.length < 4 || pBs2.length === 0) return;
        var cx2 = 0, cy2 = 0;
        for (var j = 0; j < movers.length; j++) { cx2 += movers[j].x; cy2 += movers[j].y; }
        if (swm.useSuperWeapon(type, TEAM_ENEMY, Math.floor(cx2 / movers.length), Math.floor(cy2 / movers.length))) {
          var pending = swm.getPendingChrono(TEAM_ENEMY);
          var dest = pBs2[Math.floor(Math.random() * pBs2.length)];
          if (pending) swm.completeChronoShift(pending, Math.floor(dest.x), Math.floor(dest.y));
        }
      }
    });
  }

  findBuilding(type, team, entities) {
    for (var i = 0; i < entities.length; i++) {
      var e = entities[i];
      if (e.team === team && e.type === type && e.built && !e.dead) return e;
    }
    return null;
  }

  findBuildPosition(type, team, gameState) {
    var def = BUILDING_DEFS[type] || DEFENSE_DEFS[type];
    if (!def) return null;
    var bases = gameState.entities.filter(function(e) { return e.team === team && e.isBuilding && e.built && !e.dead; });
    if (bases.length === 0) return null;
    var center = bases[Math.floor(Math.random() * Math.min(3, bases.length))];
    for (var a = 0; a < 100; a++) {
      var ox = Math.floor(Math.random() * 22) - 11;
      var oy = Math.floor(Math.random() * 22) - 11;
      var px = Math.floor(center.x) + ox, py = Math.floor(center.y) + oy;
      if (px < 1 || py < 1 || px + def.size > MAP_WIDTH - 1 || py + def.size > MAP_HEIGHT - 1) continue;
      if (gameState.map.isBuildable(px, py, def.size) && gameState.map.isNearBuilding(px, py, def.size, team)) return { x: px, y: py };
    }
    return null;
  }
}

// 建筑与生产：建造进度、出兵落点、维修站、生产者查找
//
// 从 main.js 拆出。

import { TILE_SIZE, MAP_WIDTH, MAP_HEIGHT, TEAM_PLAYER, TEAM_ENEMY,
         GRASS, WATER, ORE, GEM, ROCK, CONCRETE, SAND, TREE, FPS, FACTION_ALLIED, FACTION_SOVIET } from './constants.js';
import { BUILDING_DEFS, DEFENSE_DEFS, UNIT_DEFS, buildTimeOf } from './definitions.js';
import { notify } from './Notifications.js';
import { audioManager } from './AudioManager.js';
import { REPAIR_BAY_RANGE, REPAIR_BAY_HEAL, PRODUCER_BUILDINGS,
         REPAIR_TICK, REPAIR_PER_TICK, REPAIR_COST_RATIO, DEPOT_COST_RATIO, SELL_FRAMES, SELL_REFUND } from './GameTuning.js';
import { pickAttackTarget, performAttack } from './Combat.js';
import { GameMap } from './GameMap.js';

/** 该队伍是否处于低电力（生产减速、雷达离线、磁暴线圈停摆） */
function isLowPower(gameState, team) {
  return team === TEAM_PLAYER ? gameState.playerLowPower : gameState.enemyLowPower;
}

export function updateBuildingAI(gameState, e, frameCount) {
  // 出售中：不再工作，逐帧掉血并分期返款，到时移除
  if (e.selling) {
    e.sellTimer--;
    e.hp = Math.max(0, e.maxHp * e.sellTimer / SELL_FRAMES);
    var inst = Math.ceil(e.sellRefund / 10);
    if (e.sellTimer % 9 === 0 && e.sellRefund > 0) {
      if (e.team === TEAM_PLAYER) gameState.playerCredits += inst;
      e.sellRefund -= inst;
    }
    // 返款分 10 期到时建筑移除；返款为 0（几乎残血）时同样按时移除
    if (e.sellTimer <= 0) {
      var soldX = e.getCenterX(), soldY = e.getCenterY();
      if (e.team === TEAM_PLAYER && e.sellRefund > 0) gameState.playerCredits += e.sellRefund;
      gameState.removeEntity(e, 1);
      if (e.team === TEAM_PLAYER) gameState.addFloatingText(soldX, soldY - 10, '已出售', '#f1c40f');
    }
    return;
  }

  // 侧边栏就绪建筑的「升起」阶段：进度 0→100，血量由 10% 升到 100%，期间可被攻击
  if (e.rising) {
    e.buildProgress += 100 / (e.buildTime * 60);
    var targetHp = e.maxHp * (0.1 + 0.9 * Math.min(1, e.buildProgress / 100));
    // 只升不降：升起途中挨打的扣血要保留
    if (e.hp < targetHp) e.hp = Math.min(targetHp, e.hp + e.maxHp * 0.9 / (e.buildTime * 60));
    if (e.buildProgress >= 100) {
      e.buildProgress = 100;
      e.built = true;
      e.rising = false;
      e.hp = Math.max(e.hp, 0);
      gameState.map.setOccupancy(e);
      if (e.team === TEAM_PLAYER) { notify(e.name + ' 建造完成', 'info'); audioManager.playBuild(); }
    }
    return;
  }

  if (!e.built) {
    // 直接摆放在地上的建筑（地图预置/测试）：沿用原进度逻辑
    e.buildProgress += 100 / (e.buildTime * 60);
    if (e.buildProgress >= 100) {
      e.buildProgress = 100;
      e.built = true;
      // 幂等补占用：保证「存在的建筑必占格」这个不变量，任何新增的建造路径都不会漏
      gameState.map.setOccupancy(e);
      if (e.team === TEAM_PLAYER) { notify(e.name + ' 建造完成', 'info'); audioManager.playBuild(); }
    }
    return;
  }

  // 建筑维修（红警2：扳手开关，逐帧回血并扣钱；满血/没钱自动停；挨打中断见 GameState.damageEntity）
  if (e.repairing) {
    if (e.hp >= e.maxHp) {
      e.repairing = false;
    } else if (frameCount % REPAIR_TICK === 0) {
      var heal = Math.min(REPAIR_PER_TICK, e.maxHp - e.hp);
      var rCost = Math.ceil(e.cost * heal / e.maxHp * REPAIR_COST_RATIO);
      var credits = e.team === TEAM_PLAYER ? gameState.playerCredits : gameState.enemyCredits;
      if (credits < rCost) {
        e.repairing = false;
        if (e.team === TEAM_PLAYER) notify('资金不足，' + e.name + ' 维修中止', 'warn');
      } else {
        if (e.team === TEAM_PLAYER) gameState.playerCredits -= rCost;
        else gameState.enemyCredits -= rCost;
        e.hp = Math.min(e.maxHp, e.hp + heal);
      }
    }
  }

  if (DEFENSE_DEFS[e.type] && e.damage > 0) {
    if (e.fireCooldown > 0) e.fireCooldown--;
    // 瞄准与开火共用一次邻域查询；按 canAttack 过滤（对空/弹药等）
    if (e.fireCooldown <= 0 || frameCount % 6 === 0) {
      var dd = DEFENSE_DEFS[e.type];
      var enemies = gameState.getEnemiesInRange(e, e.range);
      var tgt = null, bd = Infinity;
      for (var ei = 0; ei < enemies.length; ei++) {
        var cand = enemies[ei];
        if (!e.canAttack(cand)) continue;
        // 防空专用建筑只打空中目标
        if (dd.antiAir && !cand.isAirUnit) continue;
        var cdx = cand.x - e.x, cdy = cand.y - e.y;
        var d = cdx * cdx + cdy * cdy; // 只比远近，平方即可
        if (d < bd) { bd = d; tgt = cand; }
      }
      if (tgt) {
        // 磁暴线圈耗电极大：基地电力不足时无法开火（红警2 设定）
        var powered = true;
        if (e.type === 'tesla') powered = !isLowPower(gameState, e.team);
        if (powered) {
          e.renderTurretAngle = Math.atan2(tgt.getCenterY() / TILE_SIZE - e.y - e.size / 2,
                                           tgt.getCenterX() / TILE_SIZE - e.x - e.size / 2);
          if (e.fireCooldown <= 0) performAttack(gameState, e, tgt);
        }
      }
    }
  }
  if (e.producing) {
    var pd = UNIT_DEFS[e.producing];
    if (pd) {
      // 人口已满时暂停生产而不是硬造出来撑爆上限（红警2 行为）
      if (e.team === TEAM_PLAYER && gameState.playerUnitCount >= gameState.playerUnitMax) {
        if (frameCount % 300 === 0) notify('人口已满，生产暂停中', 'warn');
      } else {
        // 低电力：生产速度减半（原版 Low Power 行为）
        var speedMult = isLowPower(gameState, e.team) ? 0.5 : 1;
        e.produceProgress += 100 / (buildTimeOf(pd) * 60) * speedMult;
        if (e.produceProgress >= 100) {
          spawnProducedUnit(gameState, e);
          if (e.team === TEAM_PLAYER) { notify(pd.name + ' 训练完成', 'info'); audioManager.playReady(); }
          e.producing = null;
          e.produceProgress = 0;
          if (e.productionQueue.length > 0) {
            var next = e.productionQueue.shift();
            var nextDef = UNIT_DEFS[next];
            if (nextDef) { e.producing = next; e.produceProgress = 0; }
          }
        }
      }
    }
  }
}

/**
 * 车辆维修站（红警2 Service Depot）：车辆必须被派到维修站上（右键己方维修站），
 * 停在范围内才逐帧修复并扣钱；满血或没钱即停。免费治疗光环已移除。
 */
export function updateRepairBays(gameState, frameCount) {
  if (frameCount % 6 !== 0) return;
  for (var i = 0; i < gameState.entities.length; i++) {
    var e = gameState.entities[i];
    if (e.dead || e.isBuilding || !e.repairTarget || e.repairTarget.dead) {
      if (e && !e.isBuilding && e.repairTarget && e.repairTarget.dead) e.repairTarget = null;
      continue;
    }
    var bay = e.repairTarget;
    // 维修站只修地面车辆，步兵与飞机不在服务范围内
    if (e.type2 !== 'vehicle' && e.type2 !== 'harvester') { e.repairTarget = null; continue; }
    var bdx = e.x - bay.x - bay.size / 2, bdy = e.y - bay.y - bay.size / 2;
    if (bdx * bdx + bdy * bdy > REPAIR_BAY_RANGE * REPAIR_BAY_RANGE) continue;
    // 恐怖机器人寄生：进站即被清除（原版由维修站移除）
    if (e.parasitedBy) {
      var drone = e.parasitedBy;
      if (drone && !drone.dead) { drone.attachedTo = null; gameState.removeEntity(drone, 1); }
      e.parasitedBy = null;
      gameState.addFloatingText(e.getCenterX(), e.getCenterY() - 14, '已清除恐怖机器人', '#2ecc71');
    }
    if (e.hp >= e.maxHp) { e.repairTarget = null; continue; }
    var heal = Math.min(REPAIR_BAY_HEAL, e.maxHp - e.hp);
    var cost = Math.ceil(e.cost * heal / e.maxHp * DEPOT_COST_RATIO);
    if (e.team === TEAM_PLAYER) {
      if (gameState.playerCredits < cost) { e.repairTarget = null; notify('资金不足，' + e.name + ' 维修中止', 'warn'); continue; }
      gameState.playerCredits -= cost;
    } else {
      if (gameState.enemyCredits < cost) { e.repairTarget = null; continue; }
      gameState.enemyCredits -= cost;
    }
    e.hp = Math.min(e.maxHp, e.hp + heal);
    if (frameCount % 24 === 0) {
      gameState.addFloatingText(e.getCenterX(), e.getCenterY() - 12, '+' + heal, '#2ecc71');
    }
    if (e.hp >= e.maxHp) e.repairTarget = null;
  }
}

export function spawnProducedUnit(gameState, building) {
  var type = building.producing;
  var bx = Math.floor(building.x), by = Math.floor(building.y), size = building.size;
  var cx = bx + size / 2, cy = by + size / 2;

  // 在建筑外圈 2 格内找最近的可通行落点。原先只扫紧贴的一圈，找不到时回退到
  // 建筑自身的格子，工厂被围死时新单位会卡死在建筑里，表现为「造不出兵」
  var best = null, bestD = Infinity;
  for (var dy = -2; dy < size + 2; dy++) {
    for (var dx = -2; dx < size + 2; dx++) {
      if (dx >= 0 && dx < size && dy >= 0 && dy < size) continue; // 跳过建筑自身占地
      var px = bx + dx, py = by + dy;
      if (px < 0 || px >= MAP_WIDTH || py < 0 || py >= MAP_HEIGHT) continue;
      if (!gameState.map.isPassable(px, py)) continue;
      var d = (px - cx) * (px - cx) + (py - cy) * (py - cy);
      if (d < bestD) { bestD = d; best = { x: px, y: py }; }
    }
  }
  var sx = best ? best.x : Math.max(0, Math.min(MAP_WIDTH - 1, bx + size));
  var sy = best ? best.y : Math.max(0, Math.min(MAP_HEIGHT - 1, by));

  var nu = gameState.spawnEntity(type, building.team, sx, sy);

  // 继承建筑的阵营
  nu.faction = building.faction;

  if (type === 'harvester' || type === 'warMiner') {
    var ore = gameState.map.findNearestOre(sx, sy);
    if (ore.x >= 0) { nu.harvestTarget = ore; nu.path = gameState.map.findPath(sx, sy, ore.x, ore.y); nu.pathIndex = 0; }
    return;
  }

  // 战斗单位：前往集结点，抵达后自动转入守卫（红警2 行为）。
  // 没有集结点时直接在出厂位置守卫，避免新兵站着挨打
  if (building.rallyPoint) {
    nu.path = gameState.map.findPath(sx, sy, building.rallyPoint.x, building.rallyPoint.y);
    nu.pathIndex = 0;
    nu.autoGuard = true;
  } else {
    nu.guardPos = { x: sx, y: sy };
  }
}

export function findProducingBuilding(gameState, type, team) {
  var def = UNIT_DEFS[type];
  if (!def) return null;
  var fallback = null;
  // 固定翼/直升机从空指部（盟）或空军基地（苏）出厂（原版 Airfield）
  var isAir = def.type === 'aircraft' || def.type === 'helicopter';
  for (var i = 0; i < gameState.entities.length; i++) {
    var e = gameState.entities[i];
    if (e.team === team && e.built && !e.dead && e.isBuilding) {
      if (isAir) {
        if (e.type !== 'airforceHQ' && e.type !== 'airfield') continue;
      } else if (PRODUCER_BUILDINGS.indexOf(e.type) < 0) continue;
      // 采矿车（含苏联武装采矿车）由矿厂产出，其余按 requires 中的生产建筑匹配
      var match = isAir ||
                  (def.type === 'harvester' && e.type === 'refinery') ||
                  (def.requires && def.requires.indexOf(e.type) >= 0);
      if (match) {
        if (!e.producing) return e;
        if (!fallback) fallback = e;
      }
    }
  }
  return fallback;
}

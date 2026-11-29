// 玩法调参常量
//
// 原先散落在 main.js 各处，被拆到不同模块的函数都要用。集中在这里，
// 让「改数值」有唯一入口，也让拆分后的模块不必各自搬一份声明。
export const PRISM_LINK_RANGE = 8;      // 光棱塔链式聚焦的最大链接距离（格）
export const GUARD_CHASE_RANGE = 5;     // 守卫模式允许的追击距离（离守卫点）
export const REPAIR_BAY_RANGE = 5;      // 维修站有效范围（格）
export const REPAIR_BAY_HEAL = 6;       // 维修站每次修复量（每 6 帧一次）
export const SPY_INFILTRATE_DIST = 1.5; // 间谍渗透判定距离（格）
export const SPY_BLACKOUT_FRAMES = 900; // 渗透电厂造成的断电时长（帧）
export const PRODUCER_BUILDINGS = ['barracks', 'warFactory', 'refinery'];

// ---------- 第十轮：对齐原版 rules.ini 的机制参数 ----------
// 低电力：生产/建造速度倍率（原版低电力时生产速度减半）
export const LOW_POWER_SPEED_MULT = 0.5;
// 建筑放置后的「升起」时间（秒）：期间血量由 10% 升到 100%，可被攻击
export const RISE_SECONDS = 2;
// 建筑维修：每 REPAIR_TICK 帧恢复 REPAIR_PER_TICK 点血，费用按比例扣除
// （原版 RepairPercent ≈ 25%：修满一栋建筑的费用约等于造价的 1/4）
export const REPAIR_TICK = 6;
export const REPAIR_PER_TICK = 8;
export const REPAIR_COST_RATIO = 0.25;
// 出售：返还造价的 SELL_REFUND × 剩余血量比例，在 SELL_FRAMES 帧内分期到账
export const SELL_REFUND = 0.5;
export const SELL_FRAMES = 90;
// 车辆维修站：维修费率与建筑一致，每次修复量同 REPAIR_BAY_HEAL
export const DEPOT_COST_RATIO = 0.25;
// 美国大兵架设沙袋：射程/射速/伤害倍率（原版部署后射程 +2、火力显著提升）
export const DEPLOY_RANGE_BONUS = 2;
export const DEPLOY_DAMAGE_MULT = 2.0;
// 碾压判定半径（格）：车辆中心与步兵中心距离小于此值即碾死
export const CRUSH_RADIUS = 0.6;
// 矿石系统
export const GEM_VALUE_MULT = 3;        // 宝石单位价值 = 矿石 × 3
export const ORE_PURIFIER_BONUS = 0.25; // 矿石精炼器：每车矿石额外 +25%
export const ORE_REGROW_INTERVAL = 480; // 矿石再生节流（帧）= 8 秒
export const ORE_REGROW_SPREADS = 10;   // 每次再生：向邻近草地扩散的尝试次数
export const ORE_REGROW_TOPUP = 12;     // 每次再生：给已有矿格补充储量的尝试次数
export const ORE_TILE_MAX = 1200;       // 单格矿石储量上限
export const ORE_FIELD_RADIUS = 7;      // 矿脉扩散离「矿种中心」的最大距离
// 恐怖机器人寄生：每 PARASITE_TICK 帧造成 PARASITE_DAMAGE 点伤害
export const PARASITE_TICK = 10;
export const PARASITE_DAMAGE = 8;
// 超时空传送/铁幕对步兵：原版步兵无法承受，直接死亡
export const SW_KILLS_INFANTRY = true;
// 间谍卫星：建成后全图可见
export const SPY_SATELLITE_REVEAL = true;

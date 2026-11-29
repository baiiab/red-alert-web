export const TILE_SIZE = 32;
export const MAP_WIDTH = 72;
export const MAP_HEIGHT = 72;
// 每秒帧数。冷却/建造/生产计时一律按帧存放（timer++），
// 所以凡是「秒」的定义都必须 × FPS 换算，否则会差 60 倍。
export const FPS = 60;
// 地形枚举：GEM 为蓝色宝石（价值约为矿石的 GEM_VALUE_MULT 倍，见 GameTuning）
export const GRASS = 0, WATER = 1, ORE = 2, ROCK = 3, CONCRETE = 4, SAND = 5, TREE = 6, GEM = 7;
export const TEAM_PLAYER = 0, TEAM_ENEMY = 1;

// 对局模式
export const MODE_CLASSIC = 'classic';   // 经典遭遇战：摧毁敌方全部建筑即胜
export const MODE_MISSION = 'mission';   // 行动「断链」：三阶段任务

// 遭遇战前哨：两处方向不同，玩家可自由选择进攻顺序。
export const MISSION_OUTPOSTS = [
  { id: 'north', label: '北部雷达前哨', type: 'radar', x: 54, y: 12, defense: 'turret' },
  { id: 'south', label: '南部装甲前哨', type: 'warFactory', x: 12, y: 54, defense: 'pillbox' }
];

// 阵营颜色
export const COLOR_ALLIED = '#4a9fd4', COLOR_ALLIED_DARK = '#1a5276';
export const COLOR_SOVIET = '#c0392b', COLOR_SOVIET_DARK = '#7b241c';
export const COLOR_PLAYER = '#4a9fd4', COLOR_PLAYER_DARK = '#1a5276';
export const COLOR_ENEMY = '#c0392c', COLOR_ENEMY_DARK = '#922b21';

// 阵营定义
export const FACTION_ALLIED = 'allied';
export const FACTION_SOVIET = 'soviet';

export const SPATIAL_CELL = 8;

// 单位类型
export const TYPE_INFANTRY = 'infantry';
export const TYPE_VEHICLE = 'vehicle';
export const TYPE_AIRCRAFT = 'aircraft';
export const TYPE_HELICOPTER = 'helicopter';
export const TYPE_AIRSHIP = 'airship';
export const TYPE_NAVAL = 'naval';
export const TYPE_HARVESTER = 'harvester';

// 原版遭遇战默认初始资金
export const START_CREDITS = 10000;

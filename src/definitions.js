// 阵营定义
export const FACTION_ALLIED = 'allied';
export const FACTION_SOVIET = 'soviet';
// 阵营显示名（用于「XX专属单位」这类提示）
export const FACTION_NAMES = { [FACTION_ALLIED]: '盟军', [FACTION_SOVIET]: '苏联' };

// ==================== 国家（原版 9 国） ====================
// 原版遭遇战开局选国家：国家决定阵营，并解锁 1 个特色单位/能力。
// 单位/建筑定义里用 country: 'korea' 这类字段标记「某国专属」。
export const COUNTRIES = {
  usa:     { name: '美国',   faction: FACTION_ALLIED, perk: '空降兵：空指部建成后可定期空投 5 名美国大兵' },
  korea:   { name: '韩国',   faction: FACTION_ALLIED, perk: '黑鹰战机：火力更强的入侵者战机' },
  france:  { name: '法国',   faction: FACTION_ALLIED, perk: '巨炮：射程远、火力猛的固定防御' },
  germany: { name: '德国',   faction: FACTION_ALLIED, perk: '坦克杀手：专为反装甲设计的战车' },
  uk:      { name: '英国',   faction: FACTION_ALLIED, perk: '狙击手：超远距离狙杀步兵' },
  russia:  { name: '苏俄',   faction: FACTION_SOVIET, perk: '磁暴坦克：机动电磁战车 + 空投动员兵' },
  iraq:    { name: '伊拉克', faction: FACTION_SOVIET, perk: '辐射工兵：部署辐射武器造成范围杀伤' },
  libya:   { name: '利比亚', faction: FACTION_SOVIET, perk: '自爆卡车：装载核弹的自杀式卡车' },
  cuba:    { name: '古巴',   faction: FACTION_SOVIET, perk: '恐怖分子：廉价的自杀式炸弹兵' },
};

/**
 * 建造时间（秒）。原版的建造时间与造价近似成正比（≈ 1 秒 / $100），
 * 这里统一按造价推导，少数条目（基地、围墙）用显式 buildTime 覆盖。
 */
export function buildTimeOf(def) {
  if (!def) return 0;
  if (def.buildTime !== undefined) return def.buildTime;
  if (!def.cost) return 0;
  return Math.max(1, Math.round(def.cost / 100));
}

// 数值口径（第十轮「对齐原版」）：
//   造价 / 耗电 / 前置 / 建造时间 → 对齐红警2 rules.ini（原版值）
//   血量 / 伤害 → 沿用项目既有的等比缩放体系（约为原版值的 1/3，整套自洽）
// 每条都标注原版 Cost / Power，方便日后校对。

// ==================== 建筑定义 ====================
export const BUILDING_DEFS = {
  // ---------- 基础建筑（双方共有，原版造价相同） ----------
  base:        { name:'建造厂',   cost:0,    hp:1000, size:3, power:0,   powerUse:0,   buildTime:0, requires:[], category:'buildings', icon:'#7f8c8d', desc:'基地核心，由基地车展开', faction: null, invulnerableWhileRising: true },
  powerPlant:  { name:'发电厂',   cost:800,  hp:700,  size:2, power:200, powerUse:0,   requires:['base'], category:'buildings', icon:'#f1c40f', desc:'盟军发电厂，提供 200 电力', faction: FACTION_ALLIED },           // GAPOWR 800 / +200
  sovietPower: { name:'核子发电厂', cost:600, hp:700,  size:2, power:150, powerUse:0,   requires:['base'], category:'buildings', icon:'#f1c40f', desc:'苏联发电厂，提供 150 电力', faction: FACTION_SOVIET },          // NAPOWR 600 / +150
  refinery:    { name:'矿厂',     cost:2000, hp:900,  size:3, power:0,   powerUse:50,  requires:['base'], category:'buildings', icon:'#e67e22', desc:'精炼矿石，建成附赠一辆本阵营采矿车', faction: null }, // GAREFN/NAREFN 2000 / -50
  barracks:    { name:'兵营',     cost:500,  hp:500,  size:2, power:0,   powerUse:20,  requires:['base'], requiresAnyOf:[['powerPlant','sovietPower']], category:'buildings', icon:'#27ae60', desc:'训练步兵单位', faction: null }, // GAPILE/NAHAND 500 / -20
  warFactory:  { name:'战车工厂', cost:2000, hp:1000, size:3, power:0,   powerUse:200, requires:['barracks'], category:'buildings', icon:'#6c3483', desc:'制造车辆单位', faction: null },                   // GAWEAP/NAWEAP 2000 / -200
  repairBay:   { name:'维修站',   cost:800,  hp:800,  size:3, power:0,   powerUse:30,  requires:['warFactory'], category:'buildings', icon:'#34495e', desc:'车辆驶入维修，按修复量扣费', faction: null },   // GADEPT/NADEPT 800 / -30

  // ---------- 盟军专属建筑 ----------
  airforceHQ:  { name:'空指部',       cost:1000, hp:600,  size:2, power:0, powerUse:50,  requires:['refinery'], category:'buildings', icon:'#2c3e50', desc:'盟军雷达 + 停机坪，解锁战机', faction: FACTION_ALLIED, radar: true, superWeapon: 'paraDrop', superWeaponCountry: 'usa' }, // GAAIRC 1000 / -50
  alliedTech:  { name:'盟军作战实验室', cost:2000, hp:600, size:2, power:0, powerUse:100, requires:['airforceHQ','warFactory'], category:'buildings', icon:'#3498db', desc:'解锁盟军高级科技', faction: FACTION_ALLIED }, // GATECH 2000 / -100
  orePurifier: { name:'矿石精炼器',   cost:2500, hp:600,  size:2, power:0, powerUse:200, requires:['alliedTech'], category:'buildings', icon:'#f1c40f', desc:'每车矿石额外提炼 25% 资金', faction: FACTION_ALLIED },      // GAPORS 2500 / -200
  spySatellite:{ name:'间谍卫星',     cost:3000, hp:600,  size:2, power:0, powerUse:100, requires:['alliedTech'], category:'buildings', icon:'#5dade2', desc:'建成后全地图永久可见', faction: FACTION_ALLIED, revealsMap: true }, // GASPYSAT 3000 / -100
  weatherControl: { name:'天气控制机', cost:5000, hp:1000, size:2, power:0, powerUse:1000, requires:['alliedTech'], category:'buildings', icon:'#9b59b6', desc:'超级武器：闪电风暴', faction: FACTION_ALLIED, superWeapon: 'lightningStorm' }, // GAWDTH 5000
  chronosphere:   { name:'超时空传送仪', cost:5000, hp:1000, size:2, power:0, powerUse:300, requires:['alliedTech'], category:'buildings', icon:'#00bfff', desc:'超级武器：瞬间传送', faction: FACTION_ALLIED, superWeapon: 'chrono' }, // GACHIP 5000

  // ---------- 苏联专属建筑 ----------
  radar:       { name:'雷达站',     cost:1000, hp:1000, size:2, power:0, powerUse:50,  requires:['refinery'], category:'buildings', icon:'#2c3e50', desc:'苏联雷达，解锁小地图实时视图', faction: FACTION_SOVIET, radar: true }, // NARADR 1000 / -50
  airfield:    { name:'空军基地',   cost:1000, hp:600,  size:2, power:0, powerUse:50,  requires:['refinery'], category:'buildings', icon:'#c0392b', desc:'米格战机的前置建筑', faction: FACTION_SOVIET, superWeapon: 'paraDrop', superWeaponCountry: 'russia' }, // NAAPORT 1000
  sovietTech:  { name:'苏联作战实验室', cost:2000, hp:600, size:2, power:0, powerUse:100, requires:['radar','warFactory'], category:'buildings', icon:'#c0392b', desc:'解锁苏联高级科技', faction: FACTION_SOVIET }, // NATECH 2000 / -100
  nuclearReactor: { name:'核反应堆', cost:1000, hp:1000, size:2, power:2000, powerUse:0, requires:['sovietTech'], category:'buildings', icon:'#e74c3c', desc:'提供 2000 电力；被毁会留下辐射', faction: FACTION_SOVIET }, // NANRCT 1000 / +2000
  ironCurtain: { name:'铁幕装置',   cost:5000, hp:1000, size:2, power:0, powerUse:200, requires:['sovietTech'], category:'buildings', icon:'#8e44ad', desc:'超级武器：无敌护盾（步兵会死）', faction: FACTION_SOVIET, superWeapon: 'ironCurtain' }, // NAIRON 5000
  nukeSilo:    { name:'核弹发射井', cost:5000, hp:1000, size:2, power:0, powerUse:1000, requires:['sovietTech'], category:'buildings', icon:'#e74c3c', desc:'超级武器：核弹攻击', faction: FACTION_SOVIET, superWeapon: 'nuke' }, // NAMISL 5000
};

// ==================== 防御建筑定义 ====================
export const DEFENSE_DEFS = {
  // 共有
  wall:    { name:'围墙',       cost:100,  hp:150, size:1, powerUse:0,   requires:['base'], category:'defenses', range:0,  damage:0,   fireRate:0,  icon:'#7f8c8d', desc:'廉价障碍物（原版按段出售）', faction: null }, // GAWALL/NAWALL 100
  turret:  { name:'重炮塔',     cost:600,  hp:600, size:1, powerUse:100, requires:['warFactory'], category:'defenses', range:7, damage:60, fireRate:60, icon:'#8e44ad', desc:'反装甲重炮', faction: null },

  // 盟军专属防御
  pillbox:     { name:'碉堡',       cost:500,  hp:400, size:1, powerUse:0,   requires:['barracks'],   category:'defenses', range:5,  damage:20,  fireRate:25, icon:'#d35400', desc:'机枪碉堡，反步兵', faction: FACTION_ALLIED }, // GAPILL 500
  patriot:     { name:'爱国者导弹', cost:1000, hp:600, size:1, powerUse:50,  requires:['airforceHQ'], category:'defenses', range:12, damage:60,  fireRate:40, icon:'#3498db', desc:'防空导弹，对空专用', faction: FACTION_ALLIED, antiAir: true }, // NASAM 1000 / -50
  prismTower:  { name:'光棱塔',     cost:1500, hp:600, size:1, powerUse:75,  requires:['alliedTech'], category:'defenses', range:10, damage:120, fireRate:120, icon:'#9b59b6', desc:'高能激光防御，可连线增强', faction: FACTION_ALLIED, canLink: true }, // GAPRS 1500 / -75
  grandCannon: { name:'巨炮',       cost:600,  hp:600, size:1, powerUse:100, requires:['airforceHQ'], category:'defenses', range:8,  damage:200, fireRate:150, icon:'#5d6d7e', desc:'法国特色：射程远、火力猛的固定重炮', faction: FACTION_ALLIED, country: 'france' }, // GTGCAN 600 / -100

  // 苏联专属防御
  sentryGun:   { name:'哨戒炮',     cost:500,  hp:400, size:1, powerUse:0,   requires:['barracks'],   category:'defenses', range:5,  damage:20,  fireRate:25, icon:'#d35400', desc:'机枪哨戒炮，反步兵', faction: FACTION_SOVIET }, // NASGUN 500
  tesla:       { name:'磁暴线圈',   cost:1500, hp:600, size:1, powerUse:150, requires:['sovietTech'], category:'defenses', range:8,  damage:180, fireRate:150, icon:'#00bfff', desc:'强力电磁攻击，耗电极大；停电时停摆', faction: FACTION_SOVIET }, // NALASR 1500 / -150
  flakCannon:  { name:'高射炮',     cost:1000, hp:600, size:1, powerUse:50,  requires:['radar'],       category:'defenses', range:10, damage:35,  fireRate:15, icon:'#c0392b', desc:'苏联防空炮，对空专用', faction: FACTION_SOVIET, antiAir: true, splashRadius: 1 }, // NAFLAK 1000 / -50
};

// ==================== 单位定义 ====================
export const UNIT_DEFS = {
  // ==================== 步兵单位 ====================
  infantry:   { name:'美国大兵',   cost:200, hp:60,  speed:1.5, damage:12,  range:4, fireRate:25, requires:['barracks'],  type:'infantry', category:'units', icon:'#2ecc71', desc:'基础步兵，D 键架设沙袋（射程+2、火力翻倍、不可移动）', faction: FACTION_ALLIED, canDeploy: true }, // E1 200
  conscript:  { name:'动员兵',     cost:100, hp:70,  speed:1.4, damage:10,  range:4, fireRate:28, requires:['barracks'],  type:'infantry', category:'units', icon:'#c0392b', desc:'苏联基础步兵', faction: FACTION_SOVIET }, // E2 100

  // 反装甲步兵
  rocket:     { name:'火箭大兵',   cost:300, hp:55,  speed:1.2, damage:30,  range:6, fireRate:42, requires:['barracks'],  type:'infantry', antiArmor:true, category:'units', icon:'#e74c3c', desc:'反装甲/防空步兵', faction: FACTION_ALLIED }, // E3? (Rocket Soldier) 300
  flakTrooper:{ name:'防空步兵',   cost:300, hp:60,  speed:1.2, damage:25,  range:5, fireRate:35, requires:['barracks'],  type:'infantry', antiArmor:true, antiAir:true, category:'units', icon:'#8e44ad', desc:'苏联反装甲防空兵', faction: FACTION_SOVIET },

  // 工程师
  engineer:   { name:'工程师',     cost:500, hp:35,  speed:1.8, damage:0,   range:0, fireRate:0,  requires:['barracks'],  type:'infantry', canRepair:true, canCapture:true, category:'units', icon:'#f39c12', desc:'占领建筑/修复', faction: null }, // ENGINEER 500

  // 特殊步兵
  spy:        { name:'间谍',       cost:1500,hp:30,  speed:2.0, damage:0,   range:0, fireRate:0,  requires:['barracks','airforceHQ'], type:'infantry', category:'units', icon:'#95a5a6', desc:'渗透敌方建筑获取科技', faction: FACTION_ALLIED, stealth: true }, // SPY 1500
  tanya:      { name:'谭雅',       cost:1000,hp:120, speed:2.2, damage:50,  range:3, fireRate:10, requires:['barracks','alliedTech'], type:'infantry', category:'units', icon:'#e91e63', desc:'精英特工，可炸建筑', faction: FACTION_ALLIED, hero: true, c4: true }, // TANYA 1000
  sniper:     { name:'狙击手',     cost:600, hp:60,  speed:1.6, damage:999, range:8, fireRate:60, requires:['barracks','alliedTech'], type:'infantry', category:'units', icon:'#1a5276', desc:'英国特色：超远距离一枪狙杀步兵，对车辆/建筑无效', faction: FACTION_ALLIED, country: 'uk', sniper: true }, // SNIPE 600

  // 苏联特殊步兵
  attackDog:  { name:'军犬',       cost:200, hp:40,  speed:2.5, damage:30,  range:1, fireRate:15, requires:['barracks'], type:'infantry', category:'units', icon:'#795548', desc:'快速侦察，秒杀步兵', faction: FACTION_SOVIET }, // ADOG 200
  crazyIvan:  { name:'疯狂伊文',   cost:1500,hp:50,  speed:1.6, damage:0,   range:0, fireRate:0,  requires:['barracks','sovietTech'], type:'infantry', category:'units', icon:'#ff5722', desc:'炸弹专家，可安放炸弹', faction: FACTION_SOVIET, canBomb: true }, // CIVN 1500
  desolator:  { name:'辐射工兵',   cost:600, hp:80,  speed:1.3, damage:100, range:5, fireRate:60, requires:['barracks','sovietTech'], type:'infantry', antiArmor:true, category:'units', icon:'#27ae60', desc:'伊拉克特色：辐射炮，范围杀伤', faction: FACTION_SOVIET, country: 'iraq', splashRadius: 1.2, damageType: 'radiation' }, // DESO 600
  terrorist:  { name:'恐怖分子',   cost:200, hp:50,  speed:1.8, damage:150, range:1, fireRate:60, requires:['barracks'], type:'infantry', category:'units', icon:'#c0392b', desc:'古巴特色：冲向目标引爆炸弹，对建筑特别有效', faction: FACTION_SOVIET, country: 'cuba', suicide: true, splashRadius: 1.5 }, // TERROR 200

  // ==================== 车辆单位 ====================
  // 采矿车（原版存储量：超时空 500 / 武装 600）
  harvester:  { name:'超时空采矿车', cost:1400, hp:600, speed:1.2, damage:0,   range:0, fireRate:0,  requires:['refinery'], type:'harvester', capacity:500, category:'units', icon:'#f1c40f', desc:'盟军采矿车，可瞬移回矿厂', faction: FACTION_ALLIED, teleport: true, crusher: true }, // CMIN 1400
  warMiner:   { name:'武装采矿车', cost:1400, hp:800, speed:1.0, damage:20,  range:4, fireRate:30, requires:['refinery'], type:'harvester', capacity:600, category:'units', icon:'#e67e22', desc:'苏联采矿车，装备机枪', faction: FACTION_SOVIET, crusher: true }, // HARV 1400

  // 基础坦克
  grizzly:    { name:'灰熊坦克',   cost:700, hp:300, speed:2.2, damage:35,  range:5, fireRate:35, requires:['warFactory'],type:'vehicle', category:'units', icon:'#3498db', desc:'盟军主战坦克，速度快', faction: FACTION_ALLIED, armorType: 'medium', crusher: true }, // MTNK 700
  rhino:      { name:'犀牛坦克',   cost:900, hp:400, speed:1.8, damage:40,  range:5, fireRate:40, requires:['warFactory'],type:'vehicle', category:'units', icon:'#c0392b', desc:'苏联主战坦克，装甲厚', faction: FACTION_SOVIET, armorType: 'heavy', crusher: true }, // LTNK 900

  // 重型坦克
  apocalypse: { name:'天启坦克',   cost:1750,hp:800, speed:1.2, damage:70,  range:6, fireRate:50, requires:['warFactory','sovietTech'], type:'vehicle', category:'units', icon:'#8e44ad', desc:'苏联终极坦克，双炮管，可碾压', faction: FACTION_SOVIET, armorType: 'heavy', dualGun: true, canCrush: true, crusher: true }, // APOC 1750
  mirage:     { name:'幻影坦克',   cost:1000,hp:250, speed:1.8, damage:60,  range:6, fireRate:45, requires:['warFactory','alliedTech'], type:'vehicle', category:'units', icon:'#27ae60', desc:'盟军隐形坦克，伪装成树', faction: FACTION_ALLIED, armorType: 'light', stealth: true, crusher: true }, // LCRF 1000
  prism:      { name:'光棱坦克',   cost:1200,hp:200, speed:1.4, damage:80,  range:10,fireRate:60, requires:['warFactory','alliedTech'], type:'vehicle', category:'units', icon:'#9b59b6', desc:'高能激光，可散射', faction: FACTION_ALLIED, armorType: 'light', laser: true, crusher: true }, // SREFH 1200
  v3:         { name:'V3火箭车',   cost:800, hp:180, speed:1.2, damage:120, range:15,fireRate:80, requires:['warFactory','sovietTech'], type:'vehicle', category:'units', icon:'#e74c3c', desc:'远程火箭打击', faction: FACTION_SOVIET, armorType: 'light', missile: true }, // V3 800
  teslaTank:  { name:'磁暴坦克',   cost:1200,hp:300, speed:2.2, damage:120, range:5.5,fireRate:60, requires:['warFactory','sovietTech'], type:'vehicle', category:'units', icon:'#00bfff', desc:'苏俄特色：机动电磁战车', faction: FACTION_SOVIET, country: 'russia', armorType: 'medium', damageType: 'electric', crusher: true }, // TTNK 1200
  tankDestroyer: { name:'坦克杀手', cost:900, hp:400, speed:2.0, damage:90,  range:5.5,fireRate:50, requires:['warFactory','alliedTech'], type:'vehicle', category:'units', icon:'#1abc9c', desc:'德国特色：穿甲炮对车辆伤害极高，对步兵几乎无效', faction: FACTION_ALLIED, country: 'germany', armorType: 'medium', damageType: 'ap', crusher: true }, // DTRUCK? (TNKD) 900

  // 特殊车辆
  ifv:        { name:'多功能步兵车', cost:600, hp:200, speed:2.5, damage:15,  range:5, fireRate:25, requires:['warFactory'],type:'vehicle', category:'units', icon:'#1abc9c', desc:'可搭载步兵，武器可变', faction: FACTION_ALLIED, transport: 1 }, // FV 600
  flakTrack:  { name:'防空履带车', cost:600, hp:250, speed:2.2, damage:20,  range:6, fireRate:20, requires:['warFactory'],type:'vehicle', category:'units', icon:'#ff9800', desc:'苏联防空车，可运输', faction: FACTION_SOVIET, antiAir: true, transport: 2 }, // FTRUCK 600
  robotTank:  { name:'遥控坦克',   cost:600, hp:200, speed:2.4, damage:20,  range:5, fireRate:30, requires:['warFactory','alliedTech'], type:'vehicle', category:'units', icon:'#95a5a6', desc:'无人驾驶轻型坦克，可碾压步兵', faction: FACTION_ALLIED, armorType: 'light', crusher: true }, // MTB 600
  terrorDrone:{ name:'恐怖机器人', cost:500, hp:100, speed:3.0, damage:30,  range:1, fireRate:30, requires:['warFactory'], type:'vehicle', category:'units', icon:'#c0392b', desc:'钻入敌方车辆持续破坏；可被维修站清除', faction: FACTION_SOVIET, armorType: 'light', terrorDrone: true, damageType: 'bullet' }, // DRON 500
  demoTruck:  { name:'自爆卡车',   cost:1500,hp:150, speed:2.0, damage:400, range:1, fireRate:60, requires:['warFactory','sovietTech'], type:'vehicle', category:'units', icon:'#e74c3c', desc:'利比亚特色：冲向目标引爆核弹', faction: FACTION_SOVIET, country: 'libya', suicide: true, splashRadius: 2.5, armorType: 'light' }, // DTRUCK 1500
  mcv:        { name:'基地车',     cost:3000,hp:1200,speed:0.9, damage:0,   range:0, fireRate:0,  requires:['warFactory'], requiresAnyTech: true, type:'vehicle', category:'units', icon:'#7f8c8d', desc:'D 键展开为建造厂（需紧邻己方建筑）', faction: null, armorType: 'heavy', crusher: true, isMCV: true }, // AMCVM/SMCV 3000

  // 攻城单位
  arty:       { name:'自行火炮',   cost:800, hp:180, speed:1.0, damage:90,  range:12,fireRate:75, requires:['warFactory'],type:'vehicle', category:'units', icon:'#e67e22', desc:'超远程范围炮击', faction: null, splashRadius:1.5 },

  // ==================== 空军单位 ====================
  harrier:    { name:'入侵者战机', cost:1200, hp:150, speed:4.0, damage:100, range:0, fireRate:0,  requires:['airforceHQ'], type:'aircraft', category:'units', icon:'#3498db', desc:'盟军战机，对地轰炸', faction: FACTION_ALLIED, ammo: 1, returnToBase: true }, // ORCA 1200
  blackEagle: { name:'黑鹰战机',   cost:1500, hp:180, speed:4.2, damage:120, range:0, fireRate:0,  requires:['airforceHQ'], type:'aircraft', category:'units', icon:'#2c3e50', desc:'韩国特色战机', faction: FACTION_ALLIED, ammo: 1, returnToBase: true, country: 'korea' }, // BEB 1500
  mig:        { name:'米格战机',   cost:1200, hp:180, speed:4.0, damage:90,  range:0, fireRate:0,  requires:['airfield'], type:'aircraft', category:'units', icon:'#c0392b', desc:'苏联战机，对地攻击', faction: FACTION_SOVIET, ammo: 1, returnToBase: true }, // MIG 1200

  // 直升机
  longbow:    { name:'长弓直升机', cost:1000, hp:250, speed:2.5, damage:35,  range:6, fireRate:20, requires:['warFactory','airforceHQ'], type:'helicopter', category:'units', icon:'#9b59b6', desc:'盟军武装直升机', faction: FACTION_ALLIED, antiAir: true },
  hind:       { name:'雌鹿直升机', cost:1000, hp:280, speed:2.3, damage:40,  range:5, fireRate:25, requires:['warFactory','radar'], type:'helicopter', category:'units', icon:'#8e44ad', desc:'苏联武装直升机', faction: FACTION_SOVIET, transport: 5 },
  nightHawk:  { name:'夜鹰直升机', cost:600,  hp:200, speed:2.6, damage:0,   range:0, fireRate:0,  requires:['airforceHQ'], type:'helicopter', category:'units', icon:'#1abc9c', desc:'盟军运输直升机，可搭载 5 名步兵（D 键卸载）', faction: FACTION_ALLIED, transport: 5 }, // NIGHTHAWK 600

  // 特殊空军
  kirov:      { name:'基洛夫空艇', cost:2000, hp:2000,speed:0.8, damage:300, range:2, fireRate:120,requires:['warFactory','sovietTech'], type:'airship', category:'units', icon:'#e91e63', desc:'苏联重型轰炸飞艇', faction: FACTION_SOVIET, armorType: 'heavy', bomb: true, slow: true }, // ZBOMB 2000

  // ==================== 海军单位（当前无水域玩法，建造面板不显示） ====================
  destroyer:  { name:'驱逐舰',     cost:1000, hp:400, speed:2.0, damage:45,  range:7, fireRate:35, requires:['warFactory','radar'], type:'naval', category:'units', icon:'#3498db', desc:'盟军主力战舰', faction: FACTION_ALLIED },
  aegis:      { name:'神盾巡洋舰', cost:1200, hp:350, speed:1.8, damage:30,  range:10,fireRate:15, requires:['warFactory','alliedTech'], type:'naval', category:'units', icon:'#9b59b6', desc:'防空专用', faction: FACTION_ALLIED, antiAir: true },
  submarine:  { name:'潜艇',       cost:1000, hp:350, speed:1.8, damage:80,  range:6, fireRate:60, requires:['warFactory','sovietTech'], type:'naval', category:'units', icon:'#2c3e50', desc:'苏联隐形潜艇', faction: FACTION_SOVIET, stealth: true, torpedo: true },
  dreadnought:{ name:'无畏级战舰', cost:2000, hp:600, speed:1.2, damage:150, range:16,fireRate:100,requires:['warFactory','sovietTech'], type:'naval', category:'units', icon:'#c0392b', desc:'苏联重型导弹舰', faction: FACTION_SOVIET, missile: true },
};

// ==================== 装甲类型定义 ====================
// 键为装甲类型，值为「该装甲对各类攻击者的抗性」——仅用于 UI 展示与调参参考；
// 实际伤害倍率取的是 DAMAGE_TYPES[攻击方伤害类型][目标装甲类型]（见 Entity.calculateDamage）
export const ARMOR_TYPES = {
  none:     { name: '无装甲',   desc: '步兵等无装甲目标' },
  light:    { name: '轻甲',     desc: '轻型车辆、飞机' },
  medium:   { name: '中甲',     desc: '主战坦克、舰船' },
  heavy:    { name: '重甲',     desc: '重型坦克、重型舰船' },
  concrete: { name: '混凝土',   desc: '普通建筑' },
  steel:    { name: '钢铁',     desc: '加固建筑、城墙' },
};

// ==================== 伤害类型定义 ====================
// 行 = 攻击方伤害类型，列 = 目标装甲类型。none 列不可省：
// 缺了会走 calculateDamage 的 1.0 兜底，相当于「对着步兵和对着空气一样」，
// 子弹能秒步兵、炮弹砸不动步兵这些差异全没了。
export const DAMAGE_TYPES = {
  bullet:    { name: '子弹',   none: 1.0, light: 1.0, medium: 0.7, heavy: 0.4, concrete: 0.2, steel: 0.1 },
  cannon:    { name: '炮弹',   none: 1.0, light: 1.2, medium: 1.0, heavy: 0.8, concrete: 0.6, steel: 0.4 },
  rocket:    { name: '火箭',   none: 0.8, light: 0.8, medium: 1.0, heavy: 1.0, concrete: 0.8, steel: 0.6 },
  missile:   { name: '导弹',   none: 1.0, light: 1.0, medium: 1.0, heavy: 1.0, concrete: 1.0, steel: 0.8 },
  laser:     { name: '激光',   none: 1.0, light: 1.0, medium: 1.0, heavy: 0.8, concrete: 0.6, steel: 0.5 },
  electric:  { name: '电击',   none: 1.0, light: 1.0, medium: 0.9, heavy: 0.9, concrete: 0.5, steel: 0.3 },
  bomb:      { name: '炸弹',   none: 1.0, light: 1.0, medium: 1.0, heavy: 1.0, concrete: 1.2, steel: 1.0 },
  torpedo:   { name: '鱼雷',   none: 0.0, light: 0.0, medium: 0.0, heavy: 0.0, concrete: 0.0, steel: 0.0, naval: 1.5 },
  // 穿甲弹（坦克杀手）：对车辆极高、对步兵几乎无效、对建筑效果差
  ap:        { name: '穿甲弹', none: 0.25, light: 1.2, medium: 1.3, heavy: 1.3, concrete: 0.5, steel: 0.4 },
  // 辐射（辐射工兵）：对步兵毁灭性、对轻甲车辆有效、对建筑几乎无效
  radiation: { name: '辐射',   none: 2.0, light: 0.9, medium: 0.5, heavy: 0.3, concrete: 0.1, steel: 0.1 },
};

// ==================== 装甲 / 伤害类型分配表 ====================
// 逐个条目标注，比往每行定义里塞字段更好读，也便于一眼看出相克关系是否合理。
// Entity 里仍有按兵种兜底（见 DEFAULT_ARMOR_BY_CATEGORY），但那是保险，不是常规路径。
//
// 设计要点（对应红警2 手感）：
//   建筑 = concrete/steel，步枪几乎打不动，炮兵/炸弹才有效
//   步兵 = none，炮弹的 1.0 倍率不再被 0.6 之类削弱，但子弹专杀步兵
//   坦克 = medium/heavy，子弹倍率 0.7/0.4 —— 步枪打坦克挠痒痒
export const ARMOR_BY_TYPE = {
  // --- 建筑 ---
  base: 'steel', powerPlant: 'concrete', sovietPower: 'concrete', refinery: 'concrete', barracks: 'concrete',
  warFactory: 'concrete', radar: 'concrete', repairBay: 'concrete',
  airforceHQ: 'concrete', airfield: 'concrete',
  alliedTech: 'concrete', orePurifier: 'concrete', spySatellite: 'concrete', sovietTech: 'concrete', nuclearReactor: 'concrete',
  ironCurtain: 'steel', nukeSilo: 'steel', weatherControl: 'steel', chronosphere: 'steel',
  // --- 防御建筑 ---
  wall: 'steel', pillbox: 'concrete', sentryGun: 'concrete', prismTower: 'concrete', patriot: 'concrete',
  grandCannon: 'concrete', tesla: 'concrete', flakCannon: 'concrete', turret: 'steel',
  // --- 步兵（一律无装甲，靠血量和机动存活）---
  infantry: 'none', conscript: 'none', rocket: 'none', flakTrooper: 'none',
  engineer: 'none', spy: 'none', tanya: 'none', attackDog: 'none', crazyIvan: 'none',
  sniper: 'none', desolator: 'none', terrorist: 'none',
  // --- 车辆 ---
  harvester: 'light', warMiner: 'medium', grizzly: 'medium', rhino: 'heavy',
  apocalypse: 'heavy', mirage: 'light', prism: 'light', v3: 'light',
  ifv: 'light', flakTrack: 'medium', arty: 'light',
  robotTank: 'light', terrorDrone: 'light', demoTruck: 'light', mcv: 'heavy', teslaTank: 'medium', tankDestroyer: 'medium',
  // --- 空军 ---
  harrier: 'light', blackEagle: 'light', mig: 'light',
  longbow: 'light', hind: 'light', nightHawk: 'light', kirov: 'heavy',
  // --- 海军 ---
  destroyer: 'medium', aegis: 'medium', submarine: 'light', dreadnought: 'heavy',
};

export const DAMAGE_BY_TYPE = {
  // --- 步兵 ---
  infantry: 'bullet', conscript: 'bullet', attackDog: 'bullet', tanya: 'bullet', sniper: 'bullet', terrorist: 'bomb',
  rocket: 'rocket', flakTrooper: 'rocket', desolator: 'radiation',
  // --- 车辆 ---
  grizzly: 'cannon', rhino: 'cannon', apocalypse: 'cannon', mirage: 'cannon', arty: 'cannon',
  tankDestroyer: 'ap', teslaTank: 'electric',
  warMiner: 'bullet', ifv: 'bullet', flakTrack: 'bullet', robotTank: 'bullet', terrorDrone: 'bullet',
  prism: 'laser', v3: 'missile', demoTruck: 'bomb',
  // --- 空军 ---
  harrier: 'missile', blackEagle: 'missile', mig: 'missile', longbow: 'missile',
  hind: 'bullet', kirov: 'bomb',
  // --- 海军 ---
  destroyer: 'cannon', aegis: 'missile', submarine: 'torpedo', dreadnought: 'missile',
  // --- 防御建筑 ---
  pillbox: 'bullet', sentryGun: 'bullet', flakCannon: 'bullet', prismTower: 'laser',
  patriot: 'missile', tesla: 'electric', turret: 'cannon', grandCannon: 'cannon',
};

// 兜底：定义表里漏标时按兵种给合理默认，避免又退回「建筑算轻甲、步枪算炮弹」
export const DEFAULT_ARMOR_BY_CATEGORY = {
  infantry: 'none', vehicle: 'medium', harvester: 'medium',
  aircraft: 'light', helicopter: 'light', airship: 'light', naval: 'medium',
  building: 'concrete', defense: 'concrete',
};
export const DEFAULT_DAMAGE_BY_CATEGORY = {
  infantry: 'bullet', vehicle: 'cannon', harvester: 'bullet',
  aircraft: 'missile', helicopter: 'missile', airship: 'bomb', naval: 'cannon',
  building: 'cannon', defense: 'cannon',
};

// ==================== 超级武器定义 ====================
// 冷却是「秒」，不是帧！管理器会乘 FPS 换算。
// 曾经这里写成 cooldown: 600 并注释「10分钟（以帧计）」，但实际按帧递减，
// 600 帧 = 10 秒 —— 敌方发射井建成后每 10 秒一颗核弹，等于核弹雨。
// 字段名带 Sec 就是为了让单位无法被误读。
// 原版四种超武充能均为 7 分钟；本项目按玩家要求统一为 90 秒（见 README）。
export const SUPER_WEAPONS = {
  nuke: {
    name: '核弹攻击',
    cooldownSec: 90,
    damage: 1000,
    radius: 5,
    description: '发射核弹摧毁目标区域，留下辐射',
    faction: FACTION_SOVIET
  },
  lightningStorm: {
    name: '闪电风暴',
    cooldownSec: 90,
    damage: 150,
    radius: 6,
    duration: 180, // 3秒
    description: '召唤闪电风暴攻击区域',
    faction: FACTION_ALLIED
  },
  ironCurtain: {
    name: '铁幕',
    cooldownSec: 90,
    duration: 300, // 5秒无敌
    description: '使车辆无敌（步兵会被杀死）',
    faction: FACTION_SOVIET
  },
  chrono: {
    name: '超时空传送',
    cooldownSec: 90,
    description: '瞬间传送车辆（步兵无法承受传送）',
    faction: FACTION_ALLIED
  },
  // 国家特色能力：美国（空指部）/ 苏俄（空军基地）。
  // 走超武面板与冷却框架，但不需要单独的超武建筑。
  paraDrop: {
    name: '空降兵',
    cooldownSec: 90,
    radius: 2,
    count: 5,
    description: '在目标区域空投 5 名本方基础步兵',
    faction: null,
    country: true // 由提供建筑上的 superWeaponCountry 决定归属
  }
};

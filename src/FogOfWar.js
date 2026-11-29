import { MAP_WIDTH, MAP_HEIGHT, TILE_SIZE, TEAM_PLAYER } from './constants.js';

/**
 * 战争迷雾系统 - 类似原版红警的迷雾机制
 * 0 = 完全未探索（黑色）
 * 1 = 已探索但当前无视野（半暗）
 * 2 = 当前有视野（完全可见）
 *
 * 性能设计：
 * - visibility/revealedOnce 使用 Uint8Array 平铺数组（索引 = y * MAP_WIDTH + x）
 * - 维护"当前可见格列表"，update 时只降级列表内的格子，避免每帧全图扫描
 * - _revealArea 用距离平方比较，不做开方
 * - 迷雾绘制到 1px/格 的离屏 canvas，仅在数据变化时重绘；
 *   渲染时在 world transform 内一次 drawImage 放大（浏览器平滑插值出柔边）
 */
export class FogOfWar {
  constructor() {
    this.visibility = new Uint8Array(MAP_WIDTH * MAP_HEIGHT);
    this.revealedOnce = new Uint8Array(MAP_WIDTH * MAP_HEIGHT);
    this.visibleTiles = [];   // 当前处于状态2的格子索引
    this._prevTiles = [];     // 双缓冲备用数组，避免 update 每帧分配
    this.fogCanvas = null;    // 1px/格 离屏迷雾画布
    this.fogCtx = null;
    this.fogImageData = null;
    this._dirty = true;
    // 间谍卫星（原版 Spy Satellite Uplink）：建成后全图永久可见
    this.satellite = false;
  }

  /** 开/关间谍卫星全图视野 */
  setSatellite(on) {
    on = !!on;
    if (this.satellite === on) return;
    this.satellite = on;
    this._dirty = true;
  }

  _ensureCanvas() {
    if (this.fogCanvas) return;
    this.fogCanvas = document.createElement('canvas');
    this.fogCanvas.width = MAP_WIDTH;
    this.fogCanvas.height = MAP_HEIGHT;
    this.fogCtx = this.fogCanvas.getContext('2d');
    this.fogImageData = this.fogCtx.createImageData(MAP_WIDTH, MAP_HEIGHT);
    // 初始全黑
    const px = this.fogImageData.data;
    for (let i = 0; i < MAP_WIDTH * MAP_HEIGHT; i++) {
      px[i * 4 + 3] = 255; // 未探索 = 不透明黑
    }
  }

  /**
   * 更新视野 - 根据所有友方单位和建筑的位置计算视野
   */
  update(entities) {
    // 双缓冲 + 「待确认」中间态(3)：上一帧可见格先标 3，本帧仍被视野覆盖
    // 就回到 2（状态没变，不置脏）；仍是 3 的才真正降级为 1 并置脏。
    // 修掉两个老问题：视野缩小不标脏会留永久残影；单位静止时每帧
    // 「2→1→2」把 _dirty 恒置 true，导致每 5 帧全图 5184 像素重绘。
    const prev = this.visibleTiles;
    const next = this._prevTiles;
    const vis = this.visibility;
    const n = prev.length;
    for (let i = 0; i < n; i++) vis[prev[i]] = 3;
    next.length = 0;

    for (let i = 0; i < entities.length; i++) {
      const e = entities[i];
      if (e.dead || e.hidden || !e.built || e.team !== TEAM_PLAYER) continue;
      const sightRange = this._getSightRange(e);
      const centerX = e.x + (e.isBuilding ? e.size / 2 : 0.5);
      const centerY = e.y + (e.isBuilding ? e.size / 2 : 0.5);
      this._revealArea(centerX, centerY, sightRange, next);
    }
    if (this.satellite) {
      // 半径取对角线长度即可覆盖全图
      this._revealArea(MAP_WIDTH / 2, MAP_HEIGHT / 2, Math.ceil(Math.sqrt(MAP_WIDTH * MAP_WIDTH + MAP_HEIGHT * MAP_HEIGHT) / 2) + 1, next);
    }

    for (let i = 0; i < n; i++) {
      const idx = prev[i];
      if (vis[idx] === 3) { vis[idx] = 1; this._dirty = true; }
    }
    this.visibleTiles = next;
    this._prevTiles = prev;

    if (this._dirty) {
      this._redrawFogCanvas();
      this._dirty = false;
    }
  }

  /**
   * 获取单位的视野范围
   */
  _getSightRange(entity) {
    if (entity.isBuilding) {
      switch (entity.type) {
        case 'base': return 10;
        case 'radar':
        case 'airforceHQ': return 15;
        case 'turret':
        case 'aaGun':
        case 'tesla':
        case 'grandCannon': return 8;
        case 'spySatellite': return 8;
        default: return 6;
      }
    } else {
      switch (entity.type) {
        case 'infantry': return 5;
        case 'rocket': return 6;
        case 'engineer': return 4;
        case 'tank': return 7;
        case 'heavyTank': return 7;
        case 'arty': return 8;
        case 'harvester': return 4;
        case 'apc': return 6;
        case 'mlrs': return 7;
        default: return 5;
      }
    }
  }

  /**
   * 揭示一个圆形区域（距离平方比较，无开方）
   */
  _revealArea(centerX, centerY, radius, out) {
    const cx = Math.floor(centerX);
    const cy = Math.floor(centerY);
    const r = Math.ceil(radius);
    const r2 = radius * radius;
    const x0 = Math.max(0, cx - r), x1 = Math.min(MAP_WIDTH - 1, cx + r);
    const y0 = Math.max(0, cy - r), y1 = Math.min(MAP_HEIGHT - 1, cy + r);

    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      const rowBase = y * MAP_WIDTH;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        if (dx * dx + dy * dy > r2) continue;
        const idx = rowBase + x;
        const v = this.visibility[idx];
        if (v === 3) {
          this.visibility[idx] = 2;   // 本帧仍可见，最终状态没变
          out.push(idx);
        } else if (v !== 2) {
          this.visibility[idx] = 2;
          out.push(idx);
          this._dirty = true;
        } else {
          out.push(idx);
        }
        if (!this.revealedOnce[idx]) {
          this.revealedOnce[idx] = 1;
          this._dirty = true;
        }
      }
    }
  }

  /**
   * 将迷雾数据重绘到 1px/格 的离屏画布
   */
  _redrawFogCanvas() {
    this._ensureCanvas();
    const px = this.fogImageData.data;
    const vis = this.visibility, rev = this.revealedOnce;
    for (let i = 0; i < vis.length; i++) {
      const a = vis[i] === 2 ? 0 : (rev[i] ? 128 : 255);
      px[i * 4 + 3] = a;
    }
    this.fogCtx.putImageData(this.fogImageData, 0, 0);
  }

  /**
   * 检查一个格子是否可见（有当前视野）
   */
  isVisible(x, y) {
    if (x < 0 || x >= MAP_WIDTH || y < 0 || y >= MAP_HEIGHT) return false;
    return this.visibility[y * MAP_WIDTH + x] === 2;
  }

  /**
   * 检查一个格子是否被探索过（有地形信息但可能没有当前视野）
   */
  isExplored(x, y) {
    if (x < 0 || x >= MAP_WIDTH || y < 0 || y >= MAP_HEIGHT) return false;
    return this.revealedOnce[y * MAP_WIDTH + x] === 1;
  }

  /**
   * 检查一个世界坐标位置是否可见
   */
  isWorldVisible(worldX, worldY) {
    return this.isVisible(Math.floor(worldX / TILE_SIZE), Math.floor(worldY / TILE_SIZE));
  }

  /**
   * 检查一个实体是否可见
   */
  isEntityVisible(entity) {
    const ex = entity.x + (entity.isBuilding ? entity.size / 2 : 0.5);
    const ey = entity.y + (entity.isBuilding ? entity.size / 2 : 0.5);
    return this.isVisible(Math.floor(ex), Math.floor(ey));
  }

  /**
   * 在 world transform 内渲染迷雾：一次 drawImage 放大整个迷雾画布
   * （调用方保证 ctx 已应用 camera 的 scale/translate，imageSmoothing 开启时有柔边效果）
   * 可传 destW/destH 以其他尺寸绘制（如小地图 1:1 覆盖）
   */
  render(ctx, destW, destH) {
    this._ensureCanvas();
    if (this._dirty) {
      this._redrawFogCanvas();
      this._dirty = false;
    }
    const w = destW || MAP_WIDTH * TILE_SIZE;
    const h = destH || MAP_HEIGHT * TILE_SIZE;
    ctx.drawImage(this.fogCanvas, 0, 0, MAP_WIDTH, MAP_HEIGHT, 0, 0, w, h);
  }

  /**
   * 序列化（供存档）：typed array -> 普通数组
   */
  serialize() {
    return {
      visibility: Array.from(this.visibility),
      revealedOnce: Array.from(this.revealedOnce)
    };
  }

  /**
   * 反序列化（供读档）：兼容 v2 的二维数组与 v3 的平铺数组
   */
  deserialize(data) {
    if (!data) return;
    // 保真还原 0/1/2：旧实现把 2（当前可见）压成 1，读档后首帧会丢失
    // 「当前可见」语义，visibleTiles 也永远重建不出来。
    const norm = v => (v === 2 ? 2 : (v ? 1 : 0));
    const readArr = (src, dst) => {
      if (!src) return;
      if (Array.isArray(src[0])) {
        // v2 二维数组
        for (let y = 0; y < MAP_HEIGHT; y++) {
          const row = src[y];
          if (!row) continue;
          for (let x = 0; x < MAP_WIDTH; x++) dst[y * MAP_WIDTH + x] = norm(row[x]);
        }
      } else {
        const n = Math.min(src.length, dst.length);
        for (let i = 0; i < n; i++) dst[i] = norm(src[i]);
      }
    };
    readArr(data.visibility, this.visibility);
    readArr(data.revealedOnce, this.revealedOnce);
    // 依据存档重建可见格列表
    this.visibleTiles.length = 0;
    for (let i = 0; i < this.visibility.length; i++) {
      if (this.visibility[i] === 2) this.visibleTiles.push(i);
    }
    this._dirty = true;
  }
}

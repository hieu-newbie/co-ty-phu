import * as THREE from 'three';
import { AVAILABLE_TEXTURE_FILES } from 'virtual:models-manifest';
import { COLOR_GROUP_META } from '@shared/boardData';
import type { BoardTile } from '@shared/types';

// ============================================================================
// Thư viện PBR Textures (Ưu tiên file CC0 1K thật trong `public/textures/`
// kết hợp HTML5 Canvas Procedural PBR map + roughnessMap + bumpMap dự phòng).
// - Toàn bộ texture dùng chung được gắn `userData.sharedAsset = true` & cache,
//   giải phóng sạch GPU khi chuyển về 2D qua `disposeVietnamTextures()`.
// ============================================================================

export type VietnamWallTone =
  | 'ochre'
  | 'cream'
  | 'apricot'
  | 'sage'
  | 'colonialGold'
  | 'terracottaWall';

export type ClayRoofTone = 'terracotta' | 'agedRed' | 'jade' | 'imperialCrimson';

const availableTextureSet = new Set(
  AVAILABLE_TEXTURE_FILES.map((name) => name.toLowerCase())
);

const sharedCache = new Map<string, THREE.Texture>();
let sharedTexLoader: THREE.TextureLoader | null = null;

function isBrowserRuntime(): boolean {
  return typeof window !== 'undefined' && typeof Image !== 'undefined';
}

export function getTextureAssetUrl(fileName: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}textures/${fileName}`;
}

export function isTextureAssetAvailable(fileName: string): boolean {
  return availableTextureSet.has(fileName.toLowerCase());
}

function getOrCreateShared<T extends THREE.Texture>(
  key: string,
  factory: () => T
): T {
  const existing = sharedCache.get(key);
  if (existing) return existing as T;
  const created = factory();
  created.userData.sharedAsset = true;
  sharedCache.set(key, created);
  return created;
}

/** Nạp texture PBR cục bộ trong `public/textures/` (trả về null an toàn nếu chạy trong Vitest Node hoặc thiếu file) */
function loadLocalPbrTexture(
  fileName: string,
  options: {
    srgb: boolean;
    repeatX: number;
    repeatY: number;
    anisotropy?: number;
  }
): THREE.Texture | null {
  if (!isBrowserRuntime() || !isTextureAssetAvailable(fileName)) {
    return null;
  }
  const cacheKey = `local:${fileName}:${options.repeatX}x${options.repeatY}:${options.srgb ? 1 : 0}`;
  return getOrCreateShared(cacheKey, () => {
    if (!sharedTexLoader) {
      sharedTexLoader = new THREE.TextureLoader();
    }
    const tex = sharedTexLoader.load(getTextureAssetUrl(fileName));
    tex.colorSpace = options.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(options.repeatX, options.repeatY);
    tex.anisotropy = options.anisotropy ?? 4;
    tex.needsUpdate = true;
    return tex;
  });
}

/** Giải phóng toàn bộ PBR textures dùng chung khi chuyển từ 3D về 2D */
export function disposeVietnamTextures(): void {
  for (const tex of sharedCache.values()) {
    tex.dispose();
  }
  sharedCache.clear();
}

export function getTileAccentColor(tile: BoardTile): string {
  if (tile.type === 'property') return COLOR_GROUP_META[tile.colorGroup].hex;
  switch (tile.type) {
    case 'go':
      return '#10b981';
    case 'jail':
      return '#ea580c';
    case 'free_parking':
      return '#0284c7';
    case 'go_to_jail':
      return '#e11d48';
    case 'station':
      return '#10b981';
    case 'utility':
      return tile.utilityKind === 'electric' ? '#f59e0b' : '#06b6d4';
    case 'chance':
      return '#f59e0b';
    case 'community_chest':
      return '#3b82f6';
    case 'tax':
      return '#ef4444';
  }
}

export function getTilePriceLabel(tile: BoardTile): string | null {
  if (tile.type === 'property' || tile.type === 'station' || tile.type === 'utility') {
    return `${tile.price}tr`;
  }
  if (tile.type === 'tax') {
    return `-${tile.taxAmount}tr`;
  }
  if (tile.type === 'go') {
    return '+200tr';
  }
  return null;
}

function drawWrappedOutlinedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  startY: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 2
): void {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  const totalHeight = lines.length * lineHeight;
  let y = startY - totalHeight / 2 + lineHeight / 2;
  for (const line of lines) {
    ctx.strokeText(line, cx, y, maxWidth);
    ctx.fillText(line, cx, y, maxWidth);
    y += lineHeight;
  }
}

/**
 * Vòm bầu trời Nắng Chiều Vàng Ấm 360° (dùng ngay lập tức trước khi `sunset.hdr` tải xong,
 * hoặc làm fallback khi offline).
 */
export function createGoldenHourSkyDome(): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const w = canvas.width;
    const h = canvas.height;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#4f91c9');
    grad.addColorStop(0.24, '#88bfe6');
    grad.addColorStop(0.4, '#cce4f5');
    grad.addColorStop(0.48, '#f6eedc');
    grad.addColorStop(0.525, '#fde2a8');
    grad.addColorStop(0.57, '#f5d198');
    grad.addColorStop(0.68, '#d8d0c2');
    grad.addColorStop(1.0, '#a6a8ad');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Mặt trời nắng chiều vàng ấm
    const sunX = w * 0.2;
    const sunY = h * 0.39;
    const sunHalo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 195);
    sunHalo.addColorStop(0.0, 'rgba(255, 253, 240, 0.96)');
    sunHalo.addColorStop(0.2, 'rgba(255, 236, 175, 0.72)');
    sunHalo.addColorStop(0.52, 'rgba(253, 210, 138, 0.28)');
    sunHalo.addColorStop(1.0, 'rgba(253, 210, 138, 0)');
    ctx.fillStyle = sunHalo;
    ctx.fillRect(0, 0, w, h);

    // Mây nắng chiều trắng kem bồng bềnh
    const drawCloud = (cx: number, cy: number, rx: number, ry: number, alpha: number) => {
      const puffs = [
        [0, 0, 1.0, 0.72],
        [-0.56, 0.14, 0.7, 0.56],
        [0.58, 0.12, 0.74, 0.58],
        [-0.24, -0.24, 0.58, 0.48],
        [0.24, -0.18, 0.54, 0.46],
      ];
      for (const wrap of [-w, 0, w]) {
        for (const [ox, oy, sr, sy] of puffs) {
          const px = cx + wrap + ox * rx;
          const py = cy + oy * ry;
          if (px < -rx * 1.6 || px > w + rx * 1.6) continue;
          const rad = rx * sr;
          ctx.save();
          ctx.translate(px, py);
          ctx.scale(1, (ry * sy) / Math.max(rad, 1));
          const g = ctx.createRadialGradient(0, -rad * 0.16, rad * 0.08, 0, 0, rad);
          g.addColorStop(0.0, `rgba(255, 253, 246, ${alpha})`);
          g.addColorStop(0.58, `rgba(254, 241, 218, ${alpha * 0.68})`);
          g.addColorStop(1.0, 'rgba(244, 232, 210, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, 0, rad, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    };

    const clouds: Array<[number, number, number, number, number]> = [
      [105, 178, 86, 26, 0.62],
      [285, 148, 98, 30, 0.56],
      [455, 194, 88, 24, 0.58],
      [625, 156, 104, 32, 0.56],
      [810, 184, 94, 26, 0.6],
      [960, 158, 80, 24, 0.54],
      [210, 220, 74, 18, 0.45],
      [540, 224, 80, 18, 0.42],
      [885, 220, 76, 18, 0.45],
    ];
    for (const [cx, cy, rx, ry, alpha] of clouds) {
      drawCloud(cx, cy, rx, ry, alpha);
    }

    const haze = ctx.createLinearGradient(0, h * 0.45, 0, h * 0.58);
    haze.addColorStop(0, 'rgba(255, 244, 218, 0)');
    haze.addColorStop(0.52, 'rgba(250, 234, 204, 0.52)');
    haze.addColorStop(1, 'rgba(240, 226, 204, 0)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, h * 0.45, w, h * 0.13);
  }

  const skyTex = new THREE.CanvasTexture(canvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  skyTex.needsUpdate = true;

  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(132, 32, 22),
    new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    })
  );
  skyDome.renderOrder = -1;
  return skyDome;
}

/** Procedural Bump Map hạt đá dăm nhựa đường */
export function getAsphaltBumpTexture(): THREE.CanvasTexture {
  return getOrCreateShared('asphalt_bump', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 4200; i += 1) {
        const x = (i * 73 + (i >> 3) * 19) % 256;
        const y = (i * 151 + (i >> 4) * 37) % 256;
        const v = 90 + ((i * 29) % 78);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    tex.needsUpdate = true;
    return tex;
  });
}

/** Procedural Roughness Map mặt đường nhựa (vệt bánh xe hơi bóng nắng hơn mặt hạt) */
function getProceduralAsphaltRoughnessTexture(): THREE.CanvasTexture {
  return getOrCreateShared('asphalt_rough_proc', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#d4d4d4';
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = '#a8a8a8';
      ctx.fillRect(0, 50, 256, 36);
      ctx.fillRect(0, 170, 256, 36);
      for (let i = 0; i < 2400; i += 1) {
        const x = (i * 79 + 13) % 256;
        const y = (i * 139 + 29) % 256;
        const v = 165 + ((i * 31) % 65);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    tex.needsUpdate = true;
    return tex;
  });
}

/** Bộ PBR maps cho mặt đường nhựa (ưu tiên ảnh Poly Haven thật trong `public/textures/`) */
export function getAsphaltPbrSurfaceMaps(): {
  roughnessMap: THREE.Texture;
  normalMap: THREE.Texture | null;
  bumpMap: THREE.CanvasTexture | null;
} {
  const realRough = loadLocalPbrTexture('asphalt_rough.jpg', {
    srgb: false,
    repeatX: 1.5,
    repeatY: 1.5,
  });
  const realNor = loadLocalPbrTexture('asphalt_nor.jpg', {
    srgb: false,
    repeatX: 1.5,
    repeatY: 1.5,
  });
  if (realRough && realNor) {
    return { roughnessMap: realRough, normalMap: realNor, bumpMap: null };
  }
  return {
    roughnessMap: getProceduralAsphaltRoughnessTexture(),
    normalMap: null,
    bumpMap: getAsphaltBumpTexture(),
  };
}

/** Texture nhựa đường nối góc (ưu tiên `asphalt_diff.jpg` thật từ Poly Haven) */
export function getApproachAsphaltTexture(): THREE.Texture {
  const realDiff = loadLocalPbrTexture('asphalt_diff.jpg', {
    srgb: true,
    repeatX: 1.5,
    repeatY: 1.5,
  });
  if (realDiff) return realDiff;

  return getOrCreateShared('approach_asphalt', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#2d3239';
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = 'rgba(10, 14, 22, 0.22)';
      ctx.fillRect(0, 50, 256, 36);
      ctx.fillRect(0, 170, 256, 36);
      for (let i = 0; i < 2800; i += 1) {
        const x = (i * 89 + 17) % 256;
        const y = (i * 137 + 41) % 256;
        ctx.fillStyle =
          i % 3 === 0 ? 'rgba(255,255,255,0.055)' : 'rgba(12,16,24,0.2)';
        ctx.fillRect(x, y, 2, 2);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  });
}

/** Vật liệu gạch block lát vỉa hè (ưu tiên `sidewalk_diff/rough/nor.jpg` thật, giữ tông đá ấm trầm không chói) */
export function createSidewalkPbrMaterial(
  repeatX = 18,
  repeatY = 1,
  tintHex = 0xd2c9bc
): THREE.MeshStandardMaterial {
  const realDiff = loadLocalPbrTexture('sidewalk_diff.jpg', {
    srgb: true,
    repeatX,
    repeatY,
  });
  const realRough = loadLocalPbrTexture('sidewalk_rough.jpg', {
    srgb: false,
    repeatX,
    repeatY,
  });
  const realNor = loadLocalPbrTexture('sidewalk_nor.jpg', {
    srgb: false,
    repeatX,
    repeatY,
  });

  if (realDiff && realRough && realNor) {
    return new THREE.MeshStandardMaterial({
      map: realDiff,
      roughnessMap: realRough,
      normalMap: realNor,
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: tintHex,
      roughness: 0.93,
      metalness: 0.0,
      envMapIntensity: 0.32,
    });
  }

  const proc = getSidewalkTextures();
  return new THREE.MeshStandardMaterial({
    map: proc.map,
    bumpMap: proc.bumpMap,
    bumpScale: 0.04,
    color: tintHex,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.32,
  });
}

/** Procedural Gạch block lát vỉa hè phố cổ (fallback khi chạy Node/offline) */
export function getSidewalkTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const map = getOrCreateShared('sidewalk_block_color', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#8b8e93';
      ctx.fillRect(0, 0, 256, 256);

      const cols = 4;
      const rows = 4;
      const tw = 256 / cols;
      const th = 256 / rows;
      const stonePalette = ['#dfd8cb', '#d5cec0', '#e5dfd2', '#cfc8ba'];

      for (let r = 0; r < rows; r += 1) {
        const offsetX = r % 2 === 1 ? tw / 2 : 0;
        for (let c = -1; c <= cols; c += 1) {
          const x = c * tw + offsetX;
          const y = r * th;
          ctx.fillStyle = stonePalette[(r * 3 + c + 6) % stonePalette.length];
          ctx.fillRect(x + 2, y + 2, tw - 4, th - 4);
          ctx.fillStyle = 'rgba(255, 252, 240, 0.45)';
          ctx.fillRect(x + 2, y + 2, tw - 4, 2.5);
          ctx.strokeStyle = 'rgba(120, 113, 108, 0.24)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 7, y + 7, tw - 14, th - 14);
        }
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(18, 1);
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  });

  const bumpMap = getOrCreateShared('sidewalk_block_bump', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#404040';
      ctx.fillRect(0, 0, 256, 256);
      const cols = 4;
      const rows = 4;
      const tw = 256 / cols;
      const th = 256 / rows;
      for (let r = 0; r < rows; r += 1) {
        const offsetX = r % 2 === 1 ? tw / 2 : 0;
        for (let c = -1; c <= cols; c += 1) {
          ctx.fillStyle = '#d2d2d2';
          ctx.fillRect(c * tw + offsetX + 2, r * th + 2, tw - 4, th - 4);
        }
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(18, 1);
    tex.needsUpdate = true;
    return tex;
  });

  return { map, bumpMap };
}

/** Vật liệu tường vữa phố cổ Việt Nam tông vàng kem / be trầm ấm (không bị cháy trắng bệch dưới nắng chiều) */
export function createVietnamWallPbrMaterial(
  tone: VietnamWallTone
): THREE.MeshStandardMaterial {
  const toneTint: Record<VietnamWallTone, number> = {
    ochre: 0xd0ae6c,
    cream: 0xd8cbb2,
    apricot: 0xd2a17e,
    sage: 0xb1c1a9,
    colonialGold: 0xdbc07b,
    terracottaWall: 0xc08264,
  };

  const realDiff = loadLocalPbrTexture('stucco_diff.jpg', {
    srgb: true,
    repeatX: 2,
    repeatY: 2,
  });
  const realRough = loadLocalPbrTexture('stucco_rough.jpg', {
    srgb: false,
    repeatX: 2,
    repeatY: 2,
  });
  const realNor = loadLocalPbrTexture('stucco_nor.jpg', {
    srgb: false,
    repeatX: 2,
    repeatY: 2,
  });

  if (realDiff && realRough && realNor) {
    return new THREE.MeshStandardMaterial({
      map: realDiff,
      roughnessMap: realRough,
      normalMap: realNor,
      normalScale: new THREE.Vector2(0.75, 0.75),
      color: toneTint[tone],
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.36,
    });
  }

  return new THREE.MeshStandardMaterial({
    map: getVietnamWallTexture(tone),
    bumpMap: getStuccoBumpTexture(),
    bumpScale: 0.028,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.36,
  });
}

/** Vật liệu mái ngói đỏ đất nung PBR (ưu tiên `roof_diff/rough/nor.jpg` thật từ Poly Haven) */
export function createClayRoofPbrMaterial(
  tone: ClayRoofTone
): THREE.MeshStandardMaterial {
  const realDiff = loadLocalPbrTexture('roof_diff.jpg', {
    srgb: true,
    repeatX: 2,
    repeatY: 2,
  });
  const realRough = loadLocalPbrTexture('roof_rough.jpg', {
    srgb: false,
    repeatX: 2,
    repeatY: 2,
  });
  const realNor = loadLocalPbrTexture('roof_nor.jpg', {
    srgb: false,
    repeatX: 2,
    repeatY: 2,
  });

  if (realDiff && realRough && realNor) {
    const tint: Record<ClayRoofTone, number> = {
      terracotta: 0xdfb19b,
      agedRed: 0xc28b79,
      jade: 0x3f9c83,
      imperialCrimson: 0xb26266,
    };
    return new THREE.MeshStandardMaterial({
      map: realDiff,
      roughnessMap: realRough,
      normalMap: realNor,
      normalScale: new THREE.Vector2(1.0, 1.0),
      color: tint[tone],
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.38,
    });
  }

  return new THREE.MeshStandardMaterial({
    map: getClayRoofTileTexture(tone),
    roughness: 0.78,
    metalness: 0.0,
    envMapIntensity: 0.38,
  });
}

/** Vân tường vữa cổ điển Hà Nội / Hội An (Procedural fallback) */
export function getVietnamWallTexture(tone: VietnamWallTone): THREE.CanvasTexture {
  return getOrCreateShared(`vn_wall_${tone}`, () => {
    const baseHex: Record<VietnamWallTone, [string, string, string]> = {
      ochre: ['#ebd093', '#d9b56e', '#f5e2b5'],
      cream: ['#f4ead4', '#e5d6b8', '#fbf5e6'],
      apricot: ['#ebc3a1', '#daa984', '#f6d8be'],
      sage: ['#cfdcc9', '#b8cbb1', '#e2ece0'],
      colonialGold: ['#f4de9e', '#e5c879', '#fceec2'],
      terracottaWall: ['#dca082', '#c88868', '#ebbaa1'],
    };
    const [base, shade, light] = baseHex[tone];

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0.0, light);
      grad.addColorStop(0.55, base);
      grad.addColorStop(1.0, shade);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);

      for (let i = 0; i < 1400; i += 1) {
        const x = (i * 83 + 11) % 256;
        const y = (i * 149 + 29) % 256;
        ctx.fillStyle =
          i % 3 === 0 ? 'rgba(255, 255, 255, 0.08)' : 'rgba(120, 74, 34, 0.06)';
        ctx.fillRect(x, y, 3, 2);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return tex;
  });
}

export function getStuccoBumpTexture(): THREE.CanvasTexture {
  return getOrCreateShared('vn_stucco_bump', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 1800; i += 1) {
        const x = (i * 53 + 7) % 128;
        const y = (i * 97 + 19) % 128;
        const v = 104 + ((i * 23) % 48);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    tex.needsUpdate = true;
    return tex;
  });
}

export function getClayRoofTileTexture(tone: ClayRoofTone): THREE.CanvasTexture {
  return getOrCreateShared(`vn_roof_${tone}`, () => {
    const palettes: Record<ClayRoofTone, [string, string, string]> = {
      terracotta: ['#c24d2c', '#943218', '#da6f4d'],
      agedRed: ['#9e3926', '#752517', '#b8523d'],
      jade: ['#0f7a5e', '#0a5743', '#1e9a79'],
      imperialCrimson: ['#982237', '#6d1323', '#be3851'],
    };
    const [mid, dark, hi] = palettes[tone];

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = dark;
      ctx.fillRect(0, 0, 256, 256);

      const rows = 8;
      const cols = 8;
      const rh = 256 / rows;
      const cw = 256 / cols;

      for (let r = 0; r < rows; r += 1) {
        const y = r * rh;
        const offset = (r % 2) * (cw / 2);
        for (let c = -1; c <= cols; c += 1) {
          const x = c * cw + offset;
          ctx.fillStyle = mid;
          ctx.fillRect(x + 1.5, y + 1, cw - 3, rh - 3);
          ctx.fillStyle = hi;
          ctx.beginPath();
          ctx.arc(x + cw / 2, y + rh - 4, cw * 0.42, 0, Math.PI);
          ctx.fill();
        }
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    tex.needsUpdate = true;
    return tex;
  });
}

/** Texture mái hiên vải kẻ sọc kiểu cửa hàng phố cổ Việt Nam (giống Ảnh 1) */
export function getStripedAwningTexture(stripeHex: string): THREE.CanvasTexture {
  return getOrCreateShared(`vn_awning_${stripeHex}`, () => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const stripes = 8;
      const sw = 256 / stripes;
      for (let i = 0; i < stripes; i += 1) {
        ctx.fillStyle = i % 2 === 0 ? stripeHex : '#faf3e3';
        ctx.fillRect(i * sw, 0, sw, 128);
      }
      // Diềm bóng rìa dưới mái hiên
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.fillRect(0, 114, 256, 14);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  });
}

/** Texture Lá Cờ Đỏ Sao Vàng Việt Nam tung bay (giống Ảnh 1) */
export function getVietnamFlagTexture(): THREE.CanvasTexture {
  return getOrCreateShared('vn_national_flag', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 192;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#da251d';
      ctx.fillRect(0, 0, 192, 128);
      ctx.fillStyle = '#ffff00';
      ctx.beginPath();
      const cx = 96;
      const cy = 64;
      const outerR = 34;
      const innerR = 13.5;
      for (let i = 0; i < 10; i += 1) {
        const r = i % 2 === 0 ? outerR : innerR;
        const angle = -Math.PI / 2 + (i * Math.PI) / 5;
        const px = cx + Math.cos(angle) * r;
        const py = cy + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  });
}

/** Texture cửa chớp gỗ xanh kiểu phố cổ Hà Nội có kính ấm bên trong */
export function getWoodenShutterWindowTexture(isLitWarm = true): THREE.CanvasTexture {
  return getOrCreateShared(`vn_shutter_${isLitWarm ? 'warm' : 'day'}`, () => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#f8f0dc';
      ctx.fillRect(0, 0, 128, 160);

      const shutterColor = '#1c5c4a';
      const shutterDark = '#113c30';
      for (const sx of [6, 98]) {
        ctx.fillStyle = shutterColor;
        ctx.fillRect(sx, 12, 24, 136);
        ctx.strokeStyle = shutterDark;
        ctx.lineWidth = 2;
        ctx.strokeRect(sx, 12, 24, 136);
        for (let ly = 22; ly < 142; ly += 9) {
          ctx.fillStyle = shutterDark;
          ctx.fillRect(sx + 4, ly, 16, 3);
        }
      }

      const glassGrad = ctx.createLinearGradient(32, 14, 96, 146);
      if (isLitWarm) {
        glassGrad.addColorStop(0, '#fde68a');
        glassGrad.addColorStop(0.55, '#e69824');
        glassGrad.addColorStop(1, '#92400e');
      } else {
        glassGrad.addColorStop(0, '#93c5fd');
        glassGrad.addColorStop(0.5, '#2563eb');
        glassGrad.addColorStop(1, '#1e3a5f');
      }
      ctx.fillStyle = glassGrad;
      ctx.fillRect(32, 14, 64, 132);

      ctx.strokeStyle = '#5c3317';
      ctx.lineWidth = 5;
      ctx.strokeRect(32, 14, 64, 132);
      ctx.beginPath();
      ctx.moveTo(64, 14);
      ctx.lineTo(64, 146);
      ctx.moveTo(32, 76);
      ctx.lineTo(96, 76);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  });
}

export function getRollingShutterTexture(): THREE.CanvasTexture {
  return getOrCreateShared('vn_rolling_shutter', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(0, 0, 128, 128);
      for (let y = 0; y < 128; y += 8) {
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(4, y + 1, 120, 4);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(4, y + 5, 120, 2);
      }
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, 122, 122);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  });
}

export function getParkGrassTexture(): THREE.CanvasTexture {
  return getOrCreateShared('vn_park_grass', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#4c8e56';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 2400; i += 1) {
        const x = (i * 97 + 11) % 256;
        const y = (i * 163 + 23) % 256;
        ctx.fillStyle =
          i % 3 === 0
            ? 'rgba(163, 224, 120, 0.16)'
            : i % 3 === 1
              ? 'rgba(22, 85, 42, 0.16)'
              : 'rgba(254, 240, 138, 0.1)';
        ctx.fillRect(x, y, 3, 3);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(6, 6);
    tex.needsUpdate = true;
    return tex;
  });
}

export function createLotusLakeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 128);
    grad.addColorStop(0.0, '#2bb8b8');
    grad.addColorStop(0.4, '#0d8a80');
    grad.addColorStop(0.8, '#0b6b63');
    grad.addColorStop(0.95, '#14a398');
    grad.addColorStop(1.0, '#99e6da');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = 'rgba(254, 240, 138, 0.32)';
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 22; i += 1) {
      const y = 32 + i * 9;
      const x = 36 + ((i * 41) % 140);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 28, y);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Mặt đường PBR Board Game học theo Ảnh 1 & Ảnh 2:
 * - Nhựa đường xám ấm mịn có hạt đá tự nhiên & vệt bánh xe.
 * - Khung chữ nhật màu đậm phát sáng dịu (neon glow) bao trọn 4 cạnh từng ô đất.
 * - Chữ tên ô (`Mộc Châu`, `BX Miền Tây`, `Hoàn Kiếm`, `Thuế Xa Xỉ`) và giá tiền sắc nét
 *   xoay thẳng hướng người chơi (`-90°`) đọc cực rõ từ `Góc sát đường`.
 */
export function createBoardRoadTileTexture(
  tile: BoardTile,
  isCorner: boolean,
  ownerColor?: string,
  isMortgaged = false
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = isCorner ? 512 : 384;
  canvas.height = isCorner ? 512 : 448;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const w = canvas.width;
    const h = canvas.height;
    const accent = getTileAccentColor(tile);

    // 1. Nền nhựa đường xám than đậm tự nhiên (#2b3035 - #31373e) chống bạc màu & tăng tương phản chữ
    ctx.fillStyle = isMortgaged ? '#3c424a' : '#2c3138';
    ctx.fillRect(0, 0, w, h);

    if (!isCorner) {
      ctx.fillStyle = 'rgba(12, 16, 22, 0.22)';
      ctx.fillRect(0, h * 0.2, w, h * 0.16);
      ctx.fillRect(0, h * 0.64, w, h * 0.16);
    }

    const grainCount = isCorner ? 2600 : 2200;
    for (let i = 0; i < grainCount; i += 1) {
      const gx = (i * 73 + tile.id * 29 + (i >> 4) * 11) % w;
      const gy = (i * 131 + tile.id * 53 + (i >> 5) * 17) % h;
      ctx.fillStyle =
        i % 3 === 0 ? 'rgba(235, 232, 225, 0.052)' : 'rgba(10, 14, 20, 0.22)';
      ctx.fillRect(gx, gy, 2, 2);
    }

    if (isCorner) {
      ctx.fillStyle = 'rgba(255, 250, 238, 0.88)';
      for (let i = 0; i < 5; i += 1) {
        const pos = 74 + i * 74;
        ctx.fillRect(14, pos, 46, 32);
        ctx.fillRect(pos, 14, 32, 46);
      }

      ctx.save();
      ctx.shadowColor = accent;
      ctx.shadowBlur = 24;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 118, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = 'rgba(20, 24, 34, 0.72)';
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 108, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(254, 240, 138, 0.78)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 100, 0, Math.PI * 2);
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#0c111d';
      ctx.lineWidth = 8;
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 42px "Be Vietnam Pro", system-ui, sans-serif';
      const title =
        tile.type === 'go'
          ? 'BẮT ĐẦU'
          : tile.type === 'jail'
            ? 'NHÀ TÙ'
            : tile.type === 'free_parking'
              ? 'ĐỖ XE'
              : 'VÀO TÙ';
      ctx.strokeText(title, w / 2, h / 2 - 14);
      ctx.fillText(title, w / 2, h / 2 - 14);

      ctx.fillStyle = '#fde047';
      ctx.font = '900 28px "JetBrains Mono", monospace';
      const sub =
        tile.type === 'go'
          ? '+200tr'
          : tile.type === 'jail'
            ? 'THĂM TÙ'
            : tile.type === 'free_parking'
              ? 'MIỄN PHÍ'
              : 'ĐI THẲNG';
      ctx.strokeText(sub, w / 2, h / 2 + 36);
      ctx.fillText(sub, w / 2, h / 2 + 36);
    } else {
      // Bóng lề tự nhiên hai mép vỉa hè
      const topShade = ctx.createLinearGradient(0, 0, 0, 42);
      topShade.addColorStop(0, 'rgba(12, 14, 20, 0.32)');
      topShade.addColorStop(1, 'rgba(12, 14, 20, 0)');
      ctx.fillStyle = topShade;
      ctx.fillRect(0, 0, w, 42);

      const botShade = ctx.createLinearGradient(0, h - 38, 0, h);
      botShade.addColorStop(0, 'rgba(12, 14, 20, 0)');
      botShade.addColorStop(1, 'rgba(12, 14, 20, 0.28)');
      ctx.fillStyle = botShade;
      ctx.fillRect(0, h - 38, w, 38);

      // 2. KHUNG CHỮ NHẬT 4 CẠNH MÀU ĐẬM RÕ NÉT (tiết chế chói lóa, tương phản cao trên nền nhựa tối)
      ctx.save();
      ctx.shadowColor = accent;
      ctx.shadowBlur = 12;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 14;
      ctx.strokeRect(10, 14, w - 20, h - 28);
      ctx.restore();

      // Đường lõi mảnh sáng dịu bên trong viền phân ô
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 2;
      ctx.strokeRect(10, 14, w - 20, h - 28);

      // Dải nhận diện màu chủ sở hữu sát mép trong nếu ô đất đã có chủ
      if (ownerColor) {
        ctx.save();
        ctx.shadowColor = ownerColor;
        ctx.shadowBlur = 10;
        ctx.fillStyle = ownerColor;
        ctx.fillRect(18, 24, w - 36, 12);
        ctx.fillRect(18, h - 36, w - 36, 12);
        ctx.restore();
      }

      // Vạch vàng đứt ở tim đường (chừa trung tâm cho chữ tên ô & giá tiền)
      ctx.fillStyle = '#eab308';
      ctx.fillRect(24, h / 2 - 5, 58, 10);
      ctx.fillRect(w - 82, h / 2 - 5, 58, 10);

      // 3. CHỮ TÊN Ô & GIÁ TIỀN XOAY ĐỨNG (-90°) TƯƠNG PHẢN CỰC CAO TRÊN NHỰA ĐƯỜNG XÁM THAN ĐẬM
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(-Math.PI / 2);

      const textMaxW = h - 72;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;

      ctx.font = '900 48px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.strokeStyle = 'rgba(8, 11, 18, 0.98)';
      ctx.lineWidth = 11;
      ctx.fillStyle = '#ffffff';
      drawWrappedOutlinedText(ctx, tile.shortName, 0, -52, textMaxW, 48, 1);

      const price = getTilePriceLabel(tile);
      if (price) {
        ctx.font = '900 46px "JetBrains Mono", monospace';
        ctx.strokeStyle = 'rgba(8, 11, 18, 0.98)';
        ctx.lineWidth = 11;
        ctx.fillStyle = tile.type === 'tax' ? '#fb7185' : '#fde047';
        ctx.strokeText(price, 0, 56, textMaxW);
        ctx.fillText(price, 0, 56, textMaxW);
      } else {
        ctx.font = '900 32px "Be Vietnam Pro", system-ui, sans-serif';
        ctx.strokeStyle = 'rgba(8, 11, 18, 0.96)';
        ctx.lineWidth = 9;
        ctx.fillStyle = '#fde047';
        const sub =
          tile.type === 'chance'
            ? 'CƠ HỘI ?'
            : tile.type === 'community_chest'
              ? 'KHÍ VẬN ★'
              : '';
        if (sub) {
          ctx.strokeText(sub, 0, 56, textMaxW);
          ctx.fillText(sub, 0, 56, textMaxW);
        }
      }
      ctx.restore();

      if (isMortgaged) {
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.rotate(-Math.PI / 2 - 0.16);
        ctx.fillStyle = 'rgba(190, 18, 60, 0.94)';
        ctx.fillRect(-165, -28, 330, 56);
        ctx.strokeStyle = '#fecdd3';
        ctx.lineWidth = 3;
        ctx.strokeRect(-165, -28, 330, 56);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 32px "Be Vietnam Pro", system-ui, sans-serif';
        ctx.fillText('ĐÃ THẾ CHẤP', 0, 2);
        ctx.restore();
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Biển báo gỗ sơn son thếp vàng truyền thống (viền vàng đỏ cổ điển) */
export function createHeritageRoadsideSignTexture(
  tile: BoardTile,
  ownerColor?: string,
  isMortgaged = false
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 448;
  canvas.height = 216;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const w = canvas.width;
    const h = canvas.height;
    const accent = getTileAccentColor(tile);

    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#441712');
    bgGrad.addColorStop(1, '#260d0a');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 10;
    ctx.strokeRect(6, 6, w - 12, h - 12);

    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3;
    ctx.strokeRect(15, 15, w - 30, h - 30);

    ctx.fillStyle = accent;
    ctx.fillRect(20, 20, w - 40, 38);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 22px "JetBrains Mono", monospace';
    const headerLabel =
      tile.type === 'property'
        ? `#${tile.id} • ${COLOR_GROUP_META[tile.colorGroup].name.toUpperCase()}`
        : `#${tile.id}`;
    ctx.fillText(headerLabel, w / 2, 39, w - 50);

    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(18, 6, 4, 0.92)';
    ctx.lineWidth = 6;
    ctx.fillStyle = '#fffbeb';
    ctx.font = '900 42px "Be Vietnam Pro", system-ui, sans-serif';
    drawWrappedOutlinedText(ctx, tile.shortName, w / 2, 108, w - 48, 44, 1);

    const price = getTilePriceLabel(tile);
    if (isMortgaged) {
      ctx.fillStyle = '#be123c';
      ctx.fillRect(40, h - 62, w - 80, 36);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 24px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillText('ĐÃ THẾ CHẤP', w / 2, h - 44);
    } else if (price) {
      ctx.fillStyle = tile.type === 'tax' ? '#fda4af' : '#fde047';
      ctx.font = '900 36px "JetBrains Mono", monospace';
      ctx.strokeText(price, w / 2, h - 45);
      ctx.fillText(price, w / 2, h - 45);
    } else {
      ctx.fillStyle = '#fde047';
      ctx.font = '900 26px "Be Vietnam Pro", system-ui, sans-serif';
      const hint =
        tile.type === 'chance'
          ? 'CƠ HỘI ?'
          : tile.type === 'community_chest'
            ? 'KHÍ VẬN ★'
            : tile.name;
      ctx.fillText(hint, w / 2, h - 45, w - 48);
    }

    if (ownerColor) {
      ctx.fillStyle = ownerColor;
      ctx.fillRect(20, h - 24, w - 40, 10);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Texture hạt sáng tròn tỏa mềm (cho particles quanh quân cờ) */
export function getSoftGlowParticleTexture(): THREE.CanvasTexture {
  return getOrCreateShared('vn_sparkle_particle', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
      g.addColorStop(0.0, 'rgba(255, 255, 255, 1)');
      g.addColorStop(0.32, 'rgba(255, 252, 230, 0.88)');
      g.addColorStop(0.7, 'rgba(255, 236, 170, 0.3)');
      g.addColorStop(1.0, 'rgba(255, 236, 170, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  });
}

export function createHeritageBannerTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  borderHex: string,
  textHex = '#fffbeb'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 384, 144);

    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 374, 134);
    ctx.strokeStyle = 'rgba(255, 251, 235, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 14, 356, 116);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(15, 6, 4, 0.78)';
    ctx.lineWidth = 6;
    ctx.fillStyle = textHex;
    ctx.font = '900 42px "Be Vietnam Pro", system-ui, sans-serif';
    const ty = subtitle ? 54 : 72;
    ctx.strokeText(title, 192, ty, 336);
    ctx.fillText(title, 192, ty, 336);

    if (subtitle) {
      ctx.fillStyle = borderHex;
      ctx.font = '900 26px "JetBrains Mono", monospace';
      ctx.strokeText(subtitle, 192, 104, 336);
      ctx.fillText(subtitle, 192, 104, 336);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

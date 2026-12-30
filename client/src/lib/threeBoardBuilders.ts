import * as THREE from 'three';
import { BOARD_TILES, COLOR_GROUP_META } from '@shared/boardData';
import type { BoardTile, PlayerTokenId } from '@shared/types';

// ============================================================================
// Hệ tọa độ Thành phố 3D quy mô thật (4 đại lộ tạo thành vòng 40 ô)
// Giữ nguyên tuyệt đối hệ tọa độ 40 ô để không làm lệch vị trí di chuyển quân cờ.
// ============================================================================

export const TILE_LEN = 3.2; // Chiều dài mỗi ô dọc đại lộ (9 ô = 28.8m, -14.4..+14.4)
export const CORNER_SPAN = 4.2; // Khẩu độ giao lộ vuông 4 góc khớp mặt đường 4.2m
export const ROAD_CENTER = 20.4; // Tim 4 đại lộ (r ∈ [18.3..22.5]), 4 góc tách biệt hoàn toàn
export const ROAD_WIDTH = 4.2; // Lòng đường rộng 4.2m (2 làn xe + vạch kẻ)
export const ROAD_Y = 0.08; // Cao độ mặt đường nhựa
export const SIDEWALK_Y = 0.24; // Cao độ vỉa hè & nền đất xây nhà
export const PLOT_DEPTH = 2.8; // Chiều sâu lô đất xây nhà (r ∈ [14.5..17.3])
export const PLOT_CENTER_Z = -4.5; // Tâm lô đất trong hệ tọa độ cục bộ của ô (20.4 - 4.5 = 15.9)

export const TILE_H = ROAD_Y;

export type Tile3DSide = 'corner' | 'bottom' | 'left' | 'top' | 'right';

export interface Tile3DLayout {
  tileId: number;
  side: Tile3DSide;
  isCorner: boolean;
  center: THREE.Vector3;
  rotY: number;
  lanePoint: THREE.Vector3;
  forwardDir: THREE.Vector3;
  outwardDir: THREE.Vector3;
}

const FIRST_SIDE_OFFSET = 4 * TILE_LEN; // 12.8m

export function buildBoard3DLayouts(): Tile3DLayout[] {
  const layouts: Tile3DLayout[] = [];

  for (let id = 0; id < 40; id += 1) {
    if (id === 0) {
      layouts.push({
        tileId: 0,
        side: 'corner',
        isCorner: true,
        center: new THREE.Vector3(ROAD_CENTER, 0, ROAD_CENTER),
        rotY: 0,
        lanePoint: new THREE.Vector3(ROAD_CENTER, ROAD_Y, ROAD_CENTER),
        forwardDir: new THREE.Vector3(-1, 0, 0),
        outwardDir: new THREE.Vector3(0, 0, 1),
      });
    } else if (id < 10) {
      const k = id - 1;
      const x = FIRST_SIDE_OFFSET - k * TILE_LEN;
      layouts.push({
        tileId: id,
        side: 'bottom',
        isCorner: false,
        center: new THREE.Vector3(x, 0, ROAD_CENTER),
        rotY: 0,
        lanePoint: new THREE.Vector3(x, ROAD_Y, ROAD_CENTER),
        forwardDir: new THREE.Vector3(-1, 0, 0),
        outwardDir: new THREE.Vector3(0, 0, 1),
      });
    } else if (id === 10) {
      layouts.push({
        tileId: 10,
        side: 'corner',
        isCorner: true,
        center: new THREE.Vector3(-ROAD_CENTER, 0, ROAD_CENTER),
        rotY: -Math.PI / 2,
        lanePoint: new THREE.Vector3(-ROAD_CENTER, ROAD_Y, ROAD_CENTER),
        forwardDir: new THREE.Vector3(0, 0, -1),
        outwardDir: new THREE.Vector3(-1, 0, 0),
      });
    } else if (id < 20) {
      const k = id - 11;
      const z = FIRST_SIDE_OFFSET - k * TILE_LEN;
      layouts.push({
        tileId: id,
        side: 'left',
        isCorner: false,
        center: new THREE.Vector3(-ROAD_CENTER, 0, z),
        rotY: -Math.PI / 2,
        lanePoint: new THREE.Vector3(-ROAD_CENTER, ROAD_Y, z),
        forwardDir: new THREE.Vector3(0, 0, -1),
        outwardDir: new THREE.Vector3(-1, 0, 0),
      });
    } else if (id === 20) {
      layouts.push({
        tileId: 20,
        side: 'corner',
        isCorner: true,
        center: new THREE.Vector3(-ROAD_CENTER, 0, -ROAD_CENTER),
        rotY: Math.PI,
        lanePoint: new THREE.Vector3(-ROAD_CENTER, ROAD_Y, -ROAD_CENTER),
        forwardDir: new THREE.Vector3(1, 0, 0),
        outwardDir: new THREE.Vector3(0, 0, -1),
      });
    } else if (id < 30) {
      const k = id - 21;
      const x = -FIRST_SIDE_OFFSET + k * TILE_LEN;
      layouts.push({
        tileId: id,
        side: 'top',
        isCorner: false,
        center: new THREE.Vector3(x, 0, -ROAD_CENTER),
        rotY: Math.PI,
        lanePoint: new THREE.Vector3(x, ROAD_Y, -ROAD_CENTER),
        forwardDir: new THREE.Vector3(1, 0, 0),
        outwardDir: new THREE.Vector3(0, 0, -1),
      });
    } else if (id === 30) {
      layouts.push({
        tileId: 30,
        side: 'corner',
        isCorner: true,
        center: new THREE.Vector3(ROAD_CENTER, 0, -ROAD_CENTER),
        rotY: Math.PI / 2,
        lanePoint: new THREE.Vector3(ROAD_CENTER, ROAD_Y, -ROAD_CENTER),
        forwardDir: new THREE.Vector3(0, 0, 1),
        outwardDir: new THREE.Vector3(1, 0, 0),
      });
    } else {
      const k = id - 31;
      const z = -FIRST_SIDE_OFFSET + k * TILE_LEN;
      layouts.push({
        tileId: id,
        side: 'right',
        isCorner: false,
        center: new THREE.Vector3(ROAD_CENTER, 0, z),
        rotY: Math.PI / 2,
        lanePoint: new THREE.Vector3(ROAD_CENTER, ROAD_Y, z),
        forwardDir: new THREE.Vector3(0, 0, 1),
        outwardDir: new THREE.Vector3(1, 0, 0),
      });
    }
  }

  return layouts;
}

export const BOARD_3D_LAYOUTS = buildBoard3DLayouts();

/** Dọn sạch toàn bộ geometry, material và texture duy nhất để giải phóng RAM/GPU khi tắt 3D */
export function disposeObject3D(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      geometries.add(mesh.geometry);
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      for (const m of mat) {
        if (m) materials.add(m);
      }
    } else if (mat) {
      materials.add(mat);
    }
  });

  for (const mat of materials) {
    const std = mat as THREE.MeshStandardMaterial;
    if (std.map) textures.add(std.map);
    if (std.emissiveMap) textures.add(std.emissiveMap);
    if (std.roughnessMap) textures.add(std.roughnessMap);
    if (std.normalMap) textures.add(std.normalMap);
    mat.dispose();
  }
  for (const tex of textures) tex.dispose();
  for (const geo of geometries) geo.dispose();
}

/** Tạo vòm bầu trời ban ngày nắng dịu chuyển vàng ấm mềm ở đường chân trời (không bị đen kịt) */
export function createDaylightSkyDome(): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    // Đỉnh trời xanh lam trong dịu -> xanh pastel -> đường chân trời nắng vàng nhẹ
    grad.addColorStop(0.0, '#3b82c4');
    grad.addColorStop(0.28, '#6bb4e8');
    grad.addColorStop(0.46, '#b8ddf7');
    grad.addColorStop(0.515, '#fdebd0');
    grad.addColorStop(0.56, '#f6dfb8');
    grad.addColorStop(0.7, '#cbd5e1');
    grad.addColorStop(1.0, '#94a3b8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 512);
  }
  const skyTex = new THREE.CanvasTexture(canvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  skyTex.needsUpdate = true;

  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(125, 24, 18),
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

/** Texture gợn sóng xanh ngọc sáng trong cho mặt hồ trung tâm */
function createLakeWaterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 22, 128, 128, 128);
    grad.addColorStop(0.0, '#38bdf8');
    grad.addColorStop(0.45, '#0ea5e9');
    grad.addColorStop(0.84, '#0284c7');
    grad.addColorStop(0.95, '#38bdf8');
    grad.addColorStop(1.0, '#bae6fd');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // Các vòng gợn sóng nhẹ ánh nắng tự nhiên
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2;
    for (const r of [42, 68, 94, 114]) {
      ctx.beginPath();
      ctx.arc(128, 128, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(254, 249, 195, 0.26)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 18; i += 1) {
      const y = 36 + i * 11;
      const x = 44 + ((i * 37) % 130);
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

function drawWrappedText(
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
    ctx.fillText(line, cx, y, maxWidth);
    y += lineHeight;
  }
}

function getTileAccentColor(tile: BoardTile): string {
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
      return '#475569';
    case 'utility':
      return tile.utilityKind === 'electric' ? '#eab308' : '#0ea5e9';
    case 'chance':
      return '#f59e0b';
    case 'community_chest':
      return '#0284c7';
    case 'tax':
      return '#e11d48';
  }
}

function getTilePriceLabel(tile: BoardTile): string | null {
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

/**
 * Mặt đường nhựa ban ngày sạch sẽ sắc nét (#3c4657):
 * - Vạch phân làn vàng rực, vạch phân ranh giới ô trắng sắc nét, vạch sang đường giao lộ.
 * - Dải sơn lề màu nhóm đất & màu chủ sở hữu nổi bật từ cả Góc sát đường lẫn Toàn bàn.
 */
export function createTileTopTexture(
  tile: BoardTile,
  isCorner: boolean,
  ownerColor?: string,
  isMortgaged = false
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = isCorner ? 384 : 256;
  canvas.height = isCorner ? 384 : 320;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const w = canvas.width;
    const h = canvas.height;

    // Mặt nhựa đường xám trung tính sáng rõ dưới ánh nắng
    ctx.fillStyle = isMortgaged ? '#4b5563' : '#3c4657';
    ctx.fillRect(0, 0, w, h);

    // Hạt nhựa đường tự nhiên nhẹ
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
    for (let i = 0; i < 160; i += 1) {
      const gx = (i * 73 + tile.id * 29) % w;
      const gy = (i * 131 + tile.id * 53) % h;
      ctx.fillRect(gx, gy, 2, 2);
    }

    const accent = getTileAccentColor(tile);

    if (isCorner) {
      // Giao lộ 4 góc: vạch ngựa vằn trắng sạch nét
      ctx.fillStyle = 'rgba(248, 250, 252, 0.88)';
      for (let i = 0; i < 5; i += 1) {
        const pos = 54 + i * 56;
        ctx.fillRect(10, pos, 36, 26);
        ctx.fillRect(pos, 10, 26, 36);
      }

      // Vòng tròn trung tâm giao lộ sáng rõ
      ctx.strokeStyle = accent;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 86, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(15, 23, 42, 0.68)';
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 78, 0, Math.PI * 2);
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 32px "Be Vietnam Pro", system-ui, sans-serif';
      const title =
        tile.type === 'go'
          ? 'BẮT ĐẦU'
          : tile.type === 'jail'
            ? 'NHÀ TÙ'
            : tile.type === 'free_parking'
              ? 'ĐỖ XE'
              : 'VÀO TÙ';
      ctx.fillText(title, w / 2, h / 2 - 10);

      ctx.fillStyle = '#fde68a';
      ctx.font = '900 22px "JetBrains Mono", monospace';
      const sub =
        tile.type === 'go'
          ? '+200tr'
          : tile.type === 'jail'
            ? 'THĂM TÙ'
            : tile.type === 'free_parking'
              ? 'MIỄN PHÍ'
              : 'ĐI THẲNG';
      ctx.fillText(sub, w / 2, h / 2 + 28);
    } else {
      // Vạch kẻ phân ranh giới ô sắc nét hai đầu
      ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
      ctx.fillRect(0, 0, 6, h);
      ctx.fillRect(w - 6, 0, 6, h);

      // Dải màu nhóm đất sát mép vỉa hè trong
      ctx.fillStyle = accent;
      ctx.fillRect(6, 0, w - 12, 24);

      // Dải viền màu chủ sở hữu sát mép đường nếu ô đã có chủ
      if (ownerColor) {
        ctx.fillStyle = ownerColor;
        ctx.fillRect(6, 24, w - 12, 14);
        ctx.fillRect(6, h - 18, w - 12, 18);
      } else {
        ctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
        ctx.fillRect(6, h - 10, w - 12, 6);
      }

      // Vạch phân làn vàng rực dọc tim đường
      ctx.fillStyle = '#facc15';
      ctx.fillRect(22, h / 2 - 4, 62, 8);
      ctx.fillRect(w - 84, h / 2 - 4, 62, 8);

      // Chữ sơn tên địa danh & giá tiền trên mặt đường rõ ràng
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 22px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillText(tile.shortName, w / 2, h * 0.29, w - 26);

      const price = getTilePriceLabel(tile);
      if (price) {
        ctx.fillStyle = tile.type === 'tax' ? '#fda4af' : '#6ee7b7';
        ctx.font = '900 22px "JetBrains Mono", monospace';
        ctx.fillText(price, w / 2, h * 0.74);
      }

      if (isMortgaged) {
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.rotate(-0.28);
        ctx.fillStyle = 'rgba(225, 29, 72, 0.92)';
        ctx.fillRect(-w * 0.65, -20, w * 1.3, 40);
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 24px "Be Vietnam Pro", system-ui, sans-serif';
        ctx.fillText('THẾ CHẤP', 0, 1);
        ctx.restore();
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Bảng tên ô độ tương phản cao (nền navy tối, viền màu nhóm đất đậm, chữ trắng bold)
 * nâng nhẹ & xoay ~41° hướng về dòng nhân vật để đọc rõ ngay 2–3 ô phía trước mà KHÔNG che nhà.
 */
function createStreetSignTexture(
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

    // Nền navy đậm độ tương phản cực cao trên nền trời ban ngày sáng
    ctx.fillStyle = '#0b1324';
    ctx.fillRect(0, 0, w, h);

    // Khung viền màu nhóm đất rực rỡ (hoặc màu chủ sở hữu nổi bật)
    ctx.strokeStyle = accent;
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, w - 14, h - 14);

    // Dải tiêu đề màu nhóm đất trên cùng
    ctx.fillStyle = accent;
    ctx.fillRect(14, 14, w - 28, 44);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 24px "JetBrains Mono", monospace';
    const headerLabel =
      tile.type === 'property'
        ? `#${tile.id} • ${COLOR_GROUP_META[tile.colorGroup].name.toUpperCase()}`
        : `#${tile.id}`;
    ctx.fillText(headerLabel, w / 2, 36, w - 42);

    // Tên địa danh chữ trắng đậm cỡ lớn đọc nét từ xa 2–3 ô
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 4;
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 44px "Be Vietnam Pro", system-ui, sans-serif';
    drawWrappedText(ctx, tile.shortName, w / 2, 108, w - 38, 46, 1);
    ctx.shadowBlur = 0;

    // Dòng giá tiền / trạng thái nổi bật ở phần dưới
    const price = getTilePriceLabel(tile);
    if (isMortgaged) {
      ctx.fillStyle = '#e11d48';
      ctx.fillRect(36, h - 58, w - 72, 36);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 24px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillText('ĐÃ THẾ CHẤP', w / 2, h - 40);
    } else if (price) {
      ctx.fillStyle = tile.type === 'tax' ? '#fb7185' : '#4ade80';
      ctx.font = '900 38px "JetBrains Mono", monospace';
      ctx.fillText(price, w / 2, h - 42);
    } else {
      ctx.fillStyle = '#fde047';
      ctx.font = '900 26px "Be Vietnam Pro", system-ui, sans-serif';
      const hint =
        tile.type === 'chance'
          ? 'CƠ HỘI ?'
          : tile.type === 'community_chest'
            ? 'KHÍ VẬN ★'
            : tile.name;
      ctx.fillText(hint, w / 2, h - 42, w - 38);
    }

    // Dải chân nhận diện chủ sở hữu nếu ô đất đã được mua
    if (ownerColor) {
      ctx.fillStyle = ownerColor;
      ctx.fillRect(14, h - 18, w - 28, 12);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Biển hiệu chữ sắc nét cho Khách sạn, Bến xe, Trạm thuế, Cổng Bắt Đầu */
function createBannerTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  borderHex: string,
  textHex = '#ffffff'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 320, 128);
    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 310, 118);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textHex;
    ctx.font = '900 40px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText(title, 160, subtitle ? 48 : 64, 290);
    if (subtitle) {
      ctx.fillStyle = borderHex;
      ctx.font = '900 24px "JetBrains Mono", monospace';
      ctx.fillText(subtitle, 160, 94, 290);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Chân đế viền màu chủ sở hữu + cờ nhận diện nổi bật quanh lô đất/tòa nhà */
function addOwnerTrimAndFlag(
  target: THREE.Group,
  ownerColorHex: string,
  lotW: number,
  lotD: number,
  flagHeight = 3.2
): void {
  const ownerMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(ownerColorHex),
    emissive: new THREE.Color(ownerColorHex),
    emissiveIntensity: 0.25,
    roughness: 0.35,
    metalness: 0.15,
  });

  // Bờ chân đế sơn màu chủ sở hữu sắc nét quanh cả 4 mặt nền công trình
  const frontBar = new THREE.Mesh(new THREE.BoxGeometry(lotW + 0.14, 0.18, 0.14), ownerMat);
  frontBar.position.set(0, 0.12, lotD / 2 + 0.02);
  frontBar.castShadow = true;
  target.add(frontBar);

  const backBar = new THREE.Mesh(new THREE.BoxGeometry(lotW + 0.14, 0.18, 0.14), ownerMat);
  backBar.position.set(0, 0.12, -lotD / 2 - 0.02);
  target.add(backBar);

  const leftBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, lotD), ownerMat);
  leftBar.position.set(-lotW / 2 - 0.02, 0.12, 0);
  target.add(leftBar);

  const rightBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, lotD), ownerMat);
  rightBar.position.set(lotW / 2 + 0.02, 0.12, 0);
  target.add(rightBar);

  // Cột cờ nhận diện chủ sở hữu đứng góc trước bên trái lô đất
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.6,
    roughness: 0.25,
  });
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.05, flagHeight, 8),
    poleMat
  );
  pole.position.set(-lotW / 2 + 0.16, flagHeight / 2, lotD / 2 - 0.12);
  pole.castShadow = true;
  target.add(pole);

  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.4, 0.05), ownerMat);
  flag.position.set(-lotW / 2 + 0.51, flagHeight - 0.24, lotD / 2 - 0.12);
  flag.castShadow = true;
  target.add(flag);
}

/**
 * Dựng công trình 3D kiến trúc rõ nét trên 40 ô đất:
 * - Tường sáng ấm có phào chỉ tầng, ban công, khung cửa sổ kính phản chiếu bầu trời, đổ bóng mềm.
 * - Nhà cấp 1–4 tăng dần kích thước & số tầng cực rõ (cao 2.9m -> 6.1m).
 * - Khách sạn cấp 5 cao vượt trội (~9.0m), vàng đồng – đỏ son, có chóp sao + biển chữ H nổi bật.
 */
export function create3DPlotStructure(
  tile: BoardTile,
  houses: number,
  ownerColorHex?: string,
  isMortgaged = false
): THREE.Group {
  const cluster = new THREE.Group();
  const lotW = 2.94;
  const lotD = 2.68;

  // Nền gạch lát sáng sạch
  const padMat = new THREE.MeshStandardMaterial({
    color: isMortgaged ? 0x94a3b8 : 0xdbe3ec,
    roughness: 0.82,
    metalness: 0.04,
  });
  const pad = new THREE.Mesh(new THREE.BoxGeometry(lotW, 0.12, lotD), padMat);
  pad.position.y = 0.06;
  pad.receiveShadow = true;
  cluster.add(pad);

  // Vật liệu kính cửa sổ xanh trời phản chiếu ánh sáng ban ngày + khung viền trắng sắc nét
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0369a1,
    emissiveIntensity: 0.18,
    roughness: 0.18,
    metalness: 0.42,
  });
  const warmGlassMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.32,
    roughness: 0.22,
    metalness: 0.25,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.45,
  });

  if (ownerColorHex) {
    addOwnerTrimAndFlag(
      cluster,
      ownerColorHex,
      lotW,
      lotD,
      houses === 5 ? 4.6 : 2.7 + houses * 0.25
    );
  }

  // Công trình đặc biệt: Bến xe, Điện lực, Cấp nước, Cơ Hội, Khí Vận, Thuế
  if (tile.type === 'station') {
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.42,
      metalness: 0.3,
    });
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.45,
      roughness: 0.3,
    });
    const boothMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.52,
    });

    const booth = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.85, 1.3), boothMat);
    booth.position.set(0, 1.04, -0.45);
    booth.castShadow = true;
    booth.receiveShadow = true;
    cluster.add(booth);

    const winBand = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.72, 0.06), glassMat);
    winBand.position.set(0, 1.25, 0.22);
    cluster.add(winBand);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.2, 2.4), roofMat);
    canopy.position.set(0, 2.42, 0.05);
    canopy.castShadow = true;
    cluster.add(canopy);

    for (const px of [-1.1, 1.1]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.35, 8), pillarMat);
      col.position.set(px, 1.25, 1.05);
      col.castShadow = true;
      cluster.add(col);
    }

    const signTex = createBannerTexture('BẾN XE', tile.shortName.replace('BX ', ''), '#0f172a', '#38bdf8');
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.68, 0.12),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.35 })
    );
    signBoard.position.set(0, 2.9, 1.1);
    signBoard.castShadow = true;
    cluster.add(signBoard);
    return cluster;
  }

  if (tile.type === 'utility') {
    if (tile.utilityKind === 'electric') {
      const subMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55 });
      const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.55, roughness: 0.35 });
      const goldMat = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 0.25,
        roughness: 0.28,
        metalness: 0.45,
      });
      const house = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.5, 1.5), subMat);
      house.position.set(0, 0.87, -0.3);
      house.castShadow = true;
      house.receiveShadow = true;
      cluster.add(house);

      const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.48, 3.6, 4), steelMat);
      pylon.position.set(0, 3.2, -0.3);
      pylon.castShadow = true;
      cluster.add(pylon);

      const crossArm = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.14, 0.18), goldMat);
      crossArm.position.set(0, 4.15, -0.3);
      crossArm.castShadow = true;
      cluster.add(crossArm);

      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), goldMat);
      orb.position.set(0, 5.2, -0.3);
      cluster.add(orb);
    } else {
      const tankMat = new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        roughness: 0.32,
        metalness: 0.22,
      });
      const legMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.45, roughness: 0.4 });
      for (const [lx, lz] of [
        [-0.6, -0.6],
        [0.6, -0.6],
        [-0.6, 0.6],
        [0.6, 0.6],
      ]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.8, 8), legMat);
        leg.position.set(lx, 1.5, lz - 0.15);
        leg.castShadow = true;
        cluster.add(leg);
      }
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 0.94, 1.45, 16), tankMat);
      tank.position.set(0, 3.55, -0.15);
      tank.castShadow = true;
      cluster.add(tank);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.1, 0.65, 16), frameMat);
      roof.position.set(0, 4.6, -0.15);
      roof.castShadow = true;
      cluster.add(roof);
    }
    return cluster;
  }

  if (tile.type === 'chance' || tile.type === 'community_chest') {
    const isChance = tile.type === 'chance';
    const baseHex = isChance ? '#ea580c' : '#0284c7';
    const borderHex = isChance ? '#fef08a' : '#e0f2fe';
    const monolithMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(baseHex),
      roughness: 0.38,
      metalness: 0.12,
    });
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.25, 0.38, 12),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65 })
    );
    pedestal.position.set(0, 0.31, -0.1);
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    cluster.add(pedestal);

    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.25, 0.48), monolithMat);
    pillar.position.set(0, 1.62, -0.1);
    pillar.castShadow = true;
    cluster.add(pillar);

    const plaqueTex = createBannerTexture(
      isChance ? 'CƠ HỘI ?' : 'KHÍ VẬN ★',
      'RÚT THẺ',
      baseHex,
      borderHex
    );
    const plaque = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 0.8, 0.14),
      new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.35 })
    );
    plaque.position.set(0, 2.75, 0.12);
    plaque.castShadow = true;
    cluster.add(plaque);
    return cluster;
  }

  if (tile.type === 'tax') {
    const hallMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.42 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.35, 2.35, 1.7), hallMat);
    body.position.set(0, 1.3, -0.25);
    body.castShadow = true;
    body.receiveShadow = true;
    cluster.add(body);

    for (const cx of [-0.82, -0.27, 0.27, 0.82]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 2.25, 10), frameMat);
      col.position.set(cx, 1.25, 0.72);
      col.castShadow = true;
      cluster.add(col);
    }

    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.34, 2.0), trimMat);
    roof.position.set(0, 2.64, -0.05);
    roof.castShadow = true;
    cluster.add(roof);

    const taxTex = createBannerTexture('TRẠM THUẾ', `-${tile.taxAmount}tr`, '#9f1239', '#fecdd3');
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.7, 0.12),
      new THREE.MeshStandardMaterial({ map: taxTex, roughness: 0.35 })
    );
    board.position.set(0, 3.16, 0.8);
    cluster.add(board);
    return cluster;
  }

  if (tile.type !== 'property') {
    return cluster;
  }

  const groupHex = COLOR_GROUP_META[tile.colorGroup].hex;

  // ==========================================================================
  // Ô ĐẤT BẤT ĐỘNG SẢN CHƯA XÂY NHÀ (houses === 0): Sân cỏ tươi + hàng rào trắng + biển nhỏ gọn
  // ==========================================================================
  if (houses <= 0) {
    const lawn = new THREE.Mesh(
      new THREE.BoxGeometry(lotW - 0.32, 0.06, lotD - 0.32),
      new THREE.MeshStandardMaterial({
        color: isMortgaged ? 0x94a3b8 : 0x4ade80,
        roughness: 0.9,
      })
    );
    lawn.position.y = 0.15;
    lawn.receiveShadow = true;
    cluster.add(lawn);

    const fenceMat = new THREE.MeshStandardMaterial({
      color: ownerColorHex ? new THREE.Color(ownerColorHex) : 0xf8fafc,
      roughness: 0.55,
    });
    const postPositions = [
      [-1.3, 1.15],
      [0, 1.15],
      [1.3, 1.15],
      [-1.3, -1.15],
      [1.3, -1.15],
      [-1.3, 0],
      [1.3, 0],
    ];
    for (const [px, pz] of postPositions) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.5, 0.09), fenceMat);
      post.position.set(px, 0.38, pz);
      post.castShadow = true;
      cluster.add(post);
    }
    const railBack = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.07, 0.07), fenceMat);
    railBack.position.set(0, 0.48, -1.15);
    cluster.add(railBack);
    const railLeft = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 2.35), fenceMat);
    railLeft.position.set(-1.3, 0.48, 0);
    cluster.add(railLeft);
    const railRight = railLeft.clone();
    railRight.position.x = 1.3;
    cluster.add(railRight);

    // Biển bất động sản gọn đặt lùi ở giữa lô đất trống
    const estateTex = createBannerTexture(
      tile.shortName,
      isMortgaged ? 'ĐÃ THẾ CHẤP' : `${tile.price}tr`,
      isMortgaged ? '#9f1239' : '#1e293b',
      isMortgaged ? '#fecdd3' : groupHex
    );
    const legMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.45 });
    for (const lx of [-0.55, 0.55]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.05, 8), legMat);
      leg.position.set(lx, 0.65, -0.35);
      leg.castShadow = true;
      cluster.add(leg);
    }
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(1.85, 0.78, 0.1),
      new THREE.MeshStandardMaterial({ map: estateTex, roughness: 0.35 })
    );
    board.position.set(0, 1.4, -0.35);
    board.castShadow = true;
    cluster.add(board);
    return cluster;
  }

  // ==========================================================================
  // KHÁCH SẠN CẤP 5 (houses === 5): Tòa tháp sang trọng cao ~9.0m (đỏ son – vàng đồng)
  // ==========================================================================
  if (houses === 5) {
    const towerMat = new THREE.MeshStandardMaterial({
      color: 0xc81e45,
      roughness: 0.38,
      metalness: 0.16,
    });
    const creamPillarMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      roughness: 0.42,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xb45309,
      emissiveIntensity: 0.18,
      roughness: 0.24,
      metalness: 0.68,
    });
    const darkTrimMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.45,
      metalness: 0.3,
    });

    // Khối sảnh đế hoàng gia + cột sảnh đón khách (lùi gọn 100% trong khuôn viên lô đất, tuyệt đối không chạm biển báo/vỉa hè)
    const podium = new THREE.Mesh(new THREE.BoxGeometry(2.62, 1.35, 2.02), creamPillarMat);
    podium.position.set(0, 0.8, -0.22);
    podium.castShadow = true;
    podium.receiveShadow = true;
    cluster.add(podium);

    const podiumTrim = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.18, 2.1), goldMat);
    podiumTrim.position.set(0, 1.5, -0.22);
    cluster.add(podiumTrim);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.18, 0.56), darkTrimMat);
    canopy.position.set(0, 1.18, 0.96);
    canopy.castShadow = true;
    cluster.add(canopy);

    for (const cx of [-0.7, 0.7]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 1.1, 10), goldMat);
      col.position.set(cx, 0.65, 1.18);
      col.castShadow = true;
      cluster.add(col);
    }

    const lobbyGlass = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.92, 0.06), warmGlassMat);
    lobbyGlass.position.set(0, 0.62, 0.81);
    cluster.add(lobbyGlass);

    // Thân tháp chính giật cấp sang trọng (cao vượt trội ~9.3m, nằm trọn trong khuôn viên lô đất)
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(2.16, 5.75, 1.82), towerMat);
    shaft.position.set(0, 4.42, -0.24);
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    cluster.add(shaft);

    // Phào vàng đồng chia tầng kiến trúc
    for (const cy of [2.75, 4.45, 6.15, 7.3]) {
      const cornice = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 1.96), goldMat);
      cornice.position.set(0, cy, -0.24);
      cluster.add(cornice);
    }

    // Hệ cửa kính khung sáng 6 tầng quanh 4 mặt tháp
    for (let floor = 0; floor < 6; floor += 1) {
      const wy = 2.0 + floor * 0.85;
      for (const ox of [-0.62, 0, 0.62]) {
        const wf = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.48, 0.06), warmGlassMat);
        wf.position.set(ox, wy, 0.68);
        cluster.add(wf);

        const wb = wf.clone();
        wb.position.z = -1.16;
        cluster.add(wb);
      }
      for (const oz of [-0.7, -0.24, 0.22]) {
        const wl = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, 0.34), warmGlassMat);
        wl.position.set(-1.09, wy, oz);
        cluster.add(wl);

        const wr = wl.clone();
        wr.position.x = 1.09;
        cluster.add(wr);
      }
    }

    // Mái chóp vàng đồng + biển chữ H nổi bật 2 mặt + ngôi sao xoay êm trên đỉnh tháp
    const crown = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.65, 1.44), goldMat);
    crown.position.set(0, 7.66, -0.24);
    crown.castShadow = true;
    cluster.add(crown);

    const spireRoof = new THREE.Mesh(new THREE.ConeGeometry(1.12, 0.8, 4), towerMat);
    spireRoof.rotation.y = Math.PI / 4;
    spireRoof.position.set(0, 8.38, -0.24);
    spireRoof.castShadow = true;
    cluster.add(spireRoof);

    const hotelTex = createBannerTexture('★ HOTEL H ★', tile.shortName, '#9f1239', '#fde047');
    const hotelSignMat = new THREE.MeshStandardMaterial({ map: hotelTex, roughness: 0.28 });
    const hotelSign = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 0.74, 0.14),
      hotelSignMat
    );
    hotelSign.position.set(0, 7.72, 0.7);
    hotelSign.castShadow = true;
    cluster.add(hotelSign);

    const hotelSignBack = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 0.74, 0.14),
      hotelSignMat
    );
    hotelSignBack.position.set(0, 7.72, -1.16);
    cluster.add(hotelSignBack);

    const starBeacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.46, 0),
      new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.55,
        metalness: 0.55,
        roughness: 0.2,
      })
    );
    starBeacon.position.set(0, 9.15, -0.24);
    starBeacon.userData.spinStar = true;
    cluster.add(starBeacon);

    return cluster;
  }

  // ==========================================================================
  // NHÀ CẤP 1–4: Kiến trúc rõ tầng, có phào mái, ban công & khung cửa kính
  // ==========================================================================
  const ivoryWallMat = new THREE.MeshStandardMaterial({
    color: 0xf8f6f0,
    roughness: 0.58,
    metalness: 0.03,
  });
  const warmSandWallMat = new THREE.MeshStandardMaterial({
    color: 0xf4ebd9,
    roughness: 0.6,
    metalness: 0.03,
  });
  const roofEmeraldMat = new THREE.MeshStandardMaterial({
    color: 0x059669,
    roughness: 0.45,
    metalness: 0.1,
  });
  const roofTerracottaMat = new THREE.MeshStandardMaterial({
    color: 0xc2410c,
    roughness: 0.48,
    metalness: 0.08,
  });
  const groupAccentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(groupHex),
    roughness: 0.42,
    metalness: 0.1,
  });
  const balconyMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.5,
  });

  const level = Math.max(1, Math.min(4, houses));

  if (level === 1) {
    // Cấp 1: Biệt thự phố 2 tầng sáng đẹp (~2.95m)
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.05, 2.05, 1.95), ivoryWallMat);
    body.position.set(0, 1.14, -0.05);
    body.castShadow = true;
    body.receiveShadow = true;
    cluster.add(body);

    const floorBand = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.12, 2.04), frameMat);
    floorBand.position.set(0, 1.14, -0.05);
    cluster.add(floorBand);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.56, 0.88, 4), roofEmeraldMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(0, 2.6, -0.05);
    roof.castShadow = true;
    cluster.add(roof);

    const awning = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.16, 0.46), groupAccentMat);
    awning.position.set(0, 1.04, 1.08);
    awning.castShadow = true;
    cluster.add(awning);

    const door = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.84, 0.06), warmGlassMat);
    door.position.set(0, 0.54, 0.94);
    cluster.add(door);

    for (const wx of [-0.52, 0.52]) {
      const wFrame = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.54, 0.05), frameMat);
      wFrame.position.set(wx, 1.66, 0.93);
      cluster.add(wFrame);
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.06), glassMat);
      win.position.set(wx, 1.66, 0.945);
      cluster.add(win);
      const winBack = win.clone();
      winBack.position.z = -1.04;
      cluster.add(winBack);
    }
    return cluster;
  }

  // Cấp 2..4: Tăng rõ rệt số khối, số tầng & chiều cao (4.0m -> 5.2m -> 6.45m)
  const units = level === 2 ? 2 : level === 3 ? 3 : 2;
  const unitW = units === 2 ? 1.34 : 0.89;
  const gap = 0.08;
  const startX = -((units - 1) * (unitW + gap)) / 2;

  for (let i = 0; i < units; i += 1) {
    const ux = startX + i * (unitW + gap);
    const floors = level === 2 ? 3 : level === 3 ? 4 : 5;
    const h = 0.84 * floors + (i % 2 === 0 ? 0.45 : 0.12) + (level === 4 ? 0.95 : 0);
    const d = level === 4 ? 2.04 : 1.94;
    const zCenter = -0.14;

    const facade = new THREE.Mesh(
      new THREE.BoxGeometry(unitW, h, d),
      i % 2 === 0 ? ivoryWallMat : warmSandWallMat
    );
    facade.position.set(ux, 0.12 + h / 2, zCenter);
    facade.castShadow = true;
    facade.receiveShadow = true;
    cluster.add(facade);

    // Gờ chỉ phân tầng kiến trúc rõ ràng
    for (let f = 1; f < floors; f += 1) {
      const bandY = 0.12 + f * (h / floors);
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(unitW + 0.06, 0.08, d + 0.06),
        frameMat
      );
      band.position.set(ux, bandY, zCenter);
      cluster.add(band);
    }

    if (level <= 3) {
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(unitW * 0.8, 0.7, 4),
        i % 2 === 0 ? roofEmeraldMat : roofTerracottaMat
      );
      roof.rotation.y = Math.PI / 4;
      roof.position.set(ux, 0.12 + h + 0.35, zCenter);
      roof.castShadow = true;
      cluster.add(roof);
    } else {
      // Cấp 4: Tòa nhà thương mại – căn hộ 5 tầng hiện đại có tum mái & dải màu nhóm đất
      const crownTrim = new THREE.Mesh(
        new THREE.BoxGeometry(unitW + 0.08, 0.24, d + 0.08),
        groupAccentMat
      );
      crownTrim.position.set(ux, 0.12 + h + 0.12, zCenter);
      crownTrim.castShadow = true;
      cluster.add(crownTrim);

      const penthouse = new THREE.Mesh(
        new THREE.BoxGeometry(unitW * 0.74, 0.72, d * 0.7),
        roofEmeraldMat
      );
      penthouse.position.set(ux, 0.12 + h + 0.58, zCenter - 0.04);
      penthouse.castShadow = true;
      cluster.add(penthouse);
    }

    // Mái hiên sảnh tầng trệt theo màu nhóm đất (nằm trọn trong mép trước lô đất <= +1.30)
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(unitW * 0.9, 0.14, 0.34),
      groupAccentMat
    );
    awning.position.set(ux, 1.0, zCenter + d / 2 + 0.14);
    awning.castShadow = true;
    cluster.add(awning);

    // Khung cửa sổ kính bắt sáng + ban công xen kẽ
    const winW = unitW * 0.58;
    for (let f = 0; f < floors; f += 1) {
      const wy = 0.58 + f * 0.8;
      if (wy > h - 0.12) break;

      const winFront = new THREE.Mesh(
        new THREE.BoxGeometry(winW, 0.42, 0.06),
        f === 0 ? warmGlassMat : glassMat
      );
      winFront.position.set(ux, wy, zCenter + d / 2 + 0.02);
      cluster.add(winFront);

      const winBack = winFront.clone();
      winBack.position.z = zCenter - d / 2 - 0.02;
      cluster.add(winBack);

      if (f >= 1 && f % 2 === 1) {
        const balcony = new THREE.Mesh(
          new THREE.BoxGeometry(unitW * 0.84, 0.12, 0.22),
          balconyMat
        );
        balcony.position.set(ux, wy - 0.24, zCenter + d / 2 + 0.1);
        balcony.castShadow = true;
        cluster.add(balcony);
      }
    }
  }

  return cluster;
}

/**
 * Biển báo tên ô tương phản cao đặt gọn sát mép vỉa hè:
 * - Kích thước vừa phải (0.96m x 0.48m), nâng nhẹ lên tâm y = 1.02m (đỉnh 1.26m) & nghiêng ~41°
 *   hướng trực diện về phía nhân vật để đọc rõ ngay 2–3 ô phía trước mà vẫn KHÔNG che tòa nhà 2.9m–9.3m phía sau.
 */
function createRoadsideSignMesh(
  tile: BoardTile,
  ownerColorHex?: string,
  isMortgaged = false
): { group: THREE.Group; faceMaterial: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();

  const postMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.55,
    roughness: 0.35,
  });

  // 2 chân trụ gọn đỡ đúng mép dưới khung biển (top = 0.78m, chạm đáy bảng ở 0.78m)
  for (const px of [-0.28, 0.28]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.78, 8), postMat);
    leg.position.set(px, 0.39, 0);
    leg.castShadow = true;
    group.add(leg);
  }

  const faceTex = createStreetSignTexture(tile, ownerColorHex, isMortgaged);
  const faceMaterial = new THREE.MeshStandardMaterial({
    map: faceTex,
    roughness: 0.32,
    metalness: 0.06,
  });
  const frameSideMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.55,
  });

  // Khung biển gọn nét (0.96m x 0.48m) ở tâm y = 1.02m (đỉnh 1.26m)
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.48, 0.055), [
    frameSideMat,
    frameSideMat,
    frameSideMat,
    frameSideMat,
    faceMaterial,
    faceMaterial,
  ]);
  panel.position.y = 1.02;
  panel.castShadow = true;
  panel.userData.tileId = tile.id;
  group.add(panel);

  // Nghiêng ~41° hướng thẳng về dòng nhân vật chạy tới để đọc rõ 2–3 ô phía trước từ Góc sát đường
  group.rotation.y = 0.72;
  return { group, faceMaterial };
}

/**
 * 6 mô hình quân cờ 3D chạm trực tiếp mặt đường (KHÔNG còn bệ tròn dày cồng kềnh):
 * - Xe Máy: 2 bánh lốp cao su lăn trực tiếp trên mặt đường nhựa.
 * - Các quân cờ khác đứng tự nhiên trên mặt đường, chỉ dùng vòng hào quang mảnh sát mặt đất
 *   theo màu người chơi + vòng vàng báo lượt để nhận diện sắc nét mà vẫn thanh thoát.
 */
export function create3DTokenMesh(
  tokenId: PlayerTokenId,
  colorHex: string
): {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  activeRing: THREE.Mesh;
} {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const primaryMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex),
    roughness: 0.32,
    metalness: 0.25,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    roughness: 0.24,
    metalness: 0.72,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.22,
    metalness: 0.78,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.78,
    metalness: 0.1,
  });
  const lightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.35,
  });

  // Vòng hào quang mảnh sát mặt đường theo màu người chơi (luôn hiện để nhận diện rõ chủ nhân)
  const ownerHalo = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.5, 32),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.82,
    })
  );
  ownerHalo.rotation.x = -Math.PI / 2;
  ownerHalo.position.y = 0.015;
  group.add(ownerHalo);

  // Vòng vàng thanh mảnh bên ngoài phát sáng dịu khi đang tới lượt người chơi này
  const activeRing = new THREE.Mesh(
    new THREE.RingGeometry(0.53, 0.64, 32),
    new THREE.MeshBasicMaterial({
      color: 0xfde047,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    })
  );
  activeRing.rotation.x = -Math.PI / 2;
  activeRing.position.y = 0.02;
  activeRing.visible = false;
  group.add(activeRing);

  // Đặt mô hình trực tiếp trên mặt đường (y = 0 cục bộ == ROAD_Y)
  const modelRoot = new THREE.Group();
  modelRoot.scale.setScalar(1.24);
  bodyGroup.add(modelRoot);

  switch (tokenId) {
    case 'xe-may': {
      // Hai bánh xe bán kính 0.16 chạm trực tiếp mặt đường nhựa (y = 0.16)
      const wheelGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.09, 18);
      wheelGeo.rotateZ(Math.PI / 2);
      const hubGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.1, 12);
      hubGeo.rotateZ(Math.PI / 2);

      const backWheel = new THREE.Mesh(wheelGeo, tireMat);
      backWheel.position.set(0, 0.16, -0.24);
      backWheel.castShadow = true;
      modelRoot.add(backWheel);
      const backHub = new THREE.Mesh(hubGeo, chromeMat);
      backHub.position.set(0, 0.16, -0.24);
      modelRoot.add(backHub);

      const frontWheel = new THREE.Mesh(wheelGeo, tireMat);
      frontWheel.position.set(0, 0.16, 0.26);
      frontWheel.castShadow = true;
      modelRoot.add(frontWheel);
      const frontHub = new THREE.Mesh(hubGeo, chromeMat);
      frontHub.position.set(0, 0.16, 0.26);
      modelRoot.add(frontHub);

      // Khung thân & yếm xe sắc nét
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.56), primaryMat);
      body.position.set(0, 0.34, -0.04);
      body.castShadow = true;
      modelRoot.add(body);

      // Yên xe da tối
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.36), tireMat);
      seat.position.set(0, 0.48, -0.1);
      seat.castShadow = true;
      modelRoot.add(seat);

      // Chắn bùn & cổ lái phía trước
      const shield = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.12), primaryMat);
      shield.position.set(0, 0.44, 0.2);
      shield.rotation.x = -0.2;
      shield.castShadow = true;
      modelRoot.add(shield);

      const handlebar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.024, 0.42, 8),
        chromeMat
      );
      handlebar.rotation.z = Math.PI / 2;
      handlebar.position.set(0, 0.64, 0.16);
      modelRoot.add(handlebar);

      // Đèn pha phía trước
      const headlight = new THREE.Mesh(
        new THREE.SphereGeometry(0.065, 12, 12),
        new THREE.MeshStandardMaterial({
          color: 0xfef9c3,
          emissive: 0xfacc15,
          emissiveIntensity: 0.6,
          roughness: 0.2,
        })
      );
      headlight.position.set(0, 0.58, 0.24);
      modelRoot.add(headlight);
      break;
    }

    case 'thuyen-rong': {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.72), primaryMat);
      hull.position.set(0, 0.11, 0);
      hull.castShadow = true;
      modelRoot.add(hull);

      const deckTrim = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.05, 0.74), goldMat);
      deckTrim.position.set(0, 0.22, 0);
      modelRoot.add(deckTrim);

      const prow = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.38, 8), goldMat);
      prow.position.set(0, 0.34, 0.34);
      prow.rotation.x = 0.48;
      prow.castShadow = true;
      modelRoot.add(prow);

      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.64, 8), goldMat);
      mast.position.set(0, 0.5, -0.02);
      modelRoot.add(mast);

      const sail = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.4, 0.04), lightMat);
      sail.position.set(0, 0.54, 0.02);
      sail.castShadow = true;
      modelRoot.add(sail);
      break;
    }

    case 'non-la': {
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 0.48, 16), primaryMat);
      torso.position.y = 0.24;
      torso.castShadow = true;
      modelRoot.add(torso);

      const hatCone = new THREE.Mesh(
        new THREE.ConeGeometry(0.4, 0.32, 24),
        new THREE.MeshStandardMaterial({
          color: 0xfde68a,
          roughness: 0.55,
          metalness: 0.04,
        })
      );
      hatCone.position.y = 0.62;
      hatCone.castShadow = true;
      modelRoot.add(hatCone);

      const band = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.032, 10, 24), primaryMat);
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.52;
      modelRoot.add(band);
      break;
    }

    case 'vuong-mien': {
      const crownRing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.27, 0.22, 0.28, 18),
        primaryMat
      );
      crownRing.position.y = 0.14;
      crownRing.castShadow = true;
      modelRoot.add(crownRing);

      for (let i = 0; i < 5; i += 1) {
        const angle = (i / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.3, 6), goldMat);
        spike.position.set(Math.sin(angle) * 0.2, 0.4, Math.cos(angle) * 0.2);
        spike.castShadow = true;
        modelRoot.add(spike);

        const gem = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 10), lightMat);
        gem.position.set(Math.sin(angle) * 0.2, 0.56, Math.cos(angle) * 0.2);
        modelRoot.add(gem);
      }
      break;
    }

    case 'den-long': {
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.08, 16), goldMat);
      stand.position.y = 0.04;
      modelRoot.add(stand);

      const lanternBody = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 18, 14),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(colorHex),
          emissive: new THREE.Color(colorHex),
          emissiveIntensity: 0.28,
          roughness: 0.34,
        })
      );
      lanternBody.scale.set(1, 1.18, 1);
      lanternBody.position.y = 0.38;
      lanternBody.castShadow = true;
      modelRoot.add(lanternBody);

      const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 16), goldMat);
      topCap.position.y = 0.7;
      modelRoot.add(topCap);

      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.022, 8, 16), goldMat);
      handle.position.y = 0.79;
      modelRoot.add(handle);
      break;
    }

    case 'mu-ty-phu':
    default: {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 24), primaryMat);
      brim.position.y = 0.03;
      brim.castShadow = true;
      modelRoot.add(brim);

      const cylinder = new THREE.Mesh(
        new THREE.CylinderGeometry(0.23, 0.2, 0.56, 24),
        primaryMat
      );
      cylinder.position.y = 0.34;
      cylinder.castShadow = true;
      modelRoot.add(cylinder);

      const ribbon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.215, 0.205, 0.11, 24),
        goldMat
      );
      ribbon.position.y = 0.14;
      modelRoot.add(ribbon);
      break;
    }
  }

  return { group, bodyGroup, activeRing };
}

/** Nội suy vị trí và hướng đi dọc lòng đường 40 ô (tự rẽ mượt 90° qua 4 góc) */
export function sampleBoardTrack(
  continuousTilePos: number,
  outPos: THREE.Vector3,
  outForward: THREE.Vector3,
  outOutward: THREE.Vector3
): void {
  const wrapped = ((continuousTilePos % 40) + 40) % 40;
  const i0 = Math.floor(wrapped) % 40;
  const i1 = (i0 + 1) % 40;
  const t = wrapped - Math.floor(wrapped);

  const l0 = BOARD_3D_LAYOUTS[i0];
  const l1 = BOARD_3D_LAYOUTS[i1];

  outPos.lerpVectors(l0.lanePoint, l1.lanePoint, t);

  if (l0.forwardDir.dot(l1.forwardDir) < 0.5) {
    const turnT = Math.max(0, Math.min(1, (t - 0.35) / 0.65));
    outForward.lerpVectors(l0.forwardDir, l1.forwardDir, turnT).normalize();
    outOutward.lerpVectors(l0.outwardDir, l1.outwardDir, turnT).normalize();
  } else {
    outForward.copy(l0.forwardDir);
    outOutward.copy(l0.outwardDir);
  }
}

/**
 * Cây xanh Stylized Low-Poly tán tròn nhiều cụm lá xếp tầng (thay hẳn hình nón đơn điệu):
 * - Tái sử dụng Geometry & 3 sắc độ xanh lá tự nhiên để mượt 60fps trên cả điện thoại.
 */
function createLeafyLowPolyTree(
  trunkGeo: THREE.CylinderGeometry,
  planterGeo: THREE.BoxGeometry,
  crownMainGeo: THREE.DodecahedronGeometry,
  crownSideGeo: THREE.DodecahedronGeometry,
  trunkMat: THREE.MeshStandardMaterial,
  planterMat: THREE.MeshStandardMaterial,
  foliageMats: THREE.MeshStandardMaterial[],
  variantIdx: number,
  scale = 1
): THREE.Group {
  const tree = new THREE.Group();

  // Bồn gốc cây vuông gọn trên vỉa hè
  const planter = new THREE.Mesh(planterGeo, planterMat);
  planter.position.y = 0.06;
  planter.receiveShadow = true;
  tree.add(planter);

  // Thân cây nâu ấm vươn cao thoáng tầm nhìn dưới tán
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 0.85;
  trunk.castShadow = true;
  tree.add(trunk);

  // 4 cụm tán lá tròn vát cạnh Low-Poly xếp tầng đa sắc xanh tự nhiên
  const mainMat = foliageMats[variantIdx % foliageMats.length];
  const altMat = foliageMats[(variantIdx + 1) % foliageMats.length];
  const topMat = foliageMats[(variantIdx + 2) % foliageMats.length];

  const cMain = new THREE.Mesh(crownMainGeo, mainMat);
  cMain.position.set(0, 1.95, 0);
  cMain.scale.set(1.08, 0.92, 1.08);
  cMain.castShadow = true;
  cMain.receiveShadow = true;
  tree.add(cMain);

  const cLeft = new THREE.Mesh(crownSideGeo, altMat);
  cLeft.position.set(-0.46, 1.72, 0.2);
  cLeft.castShadow = true;
  tree.add(cLeft);

  const cRight = new THREE.Mesh(crownSideGeo, altMat);
  cRight.position.set(0.45, 1.76, -0.22);
  cRight.castShadow = true;
  tree.add(cRight);

  const cTop = new THREE.Mesh(crownSideGeo, topMat);
  cTop.position.set(0.05, 2.45, 0.05);
  cTop.scale.set(0.88, 0.84, 0.88);
  cTop.castShadow = true;
  tree.add(cTop);

  tree.rotation.y = (variantIdx * 1.1) % (Math.PI * 2);
  tree.scale.setScalar(scale);
  return tree;
}

/** Cột đèn đường hiện đại gọn nhẹ, ánh sáng ấm dịu không chói */
function createStreetLamp(
  poleGeo: THREE.CylinderGeometry,
  armGeo: THREE.BoxGeometry,
  bulbGeo: THREE.SphereGeometry,
  poleMat: THREE.MeshStandardMaterial,
  bulbMat: THREE.MeshStandardMaterial
): THREE.Group {
  const lamp = new THREE.Group();
  const pole = new THREE.Mesh(poleGeo, poleMat);
  pole.position.y = 1.9;
  pole.castShadow = true;
  lamp.add(pole);

  const arm = new THREE.Mesh(armGeo, poleMat);
  arm.position.set(0, 3.75, -0.36);
  lamp.add(arm);

  const bulb = new THREE.Mesh(bulbGeo, bulbMat);
  bulb.position.set(0, 3.66, -0.68);
  lamp.add(bulb);

  return lamp;
}

/**
 * Khung cảnh đô thị ban ngày nắng dịu:
 * - Mặt đất cỏ công viên tươi sáng, hồ trung tâm nước xanh trong có bờ kè đá & Tháp Rùa.
 * - Vỉa hè bê tông sáng sạch, cây xanh tán tròn nhiều tầng, cột đèn & dãy nhà nền đô thị sáng ấm đa chiều cao.
 */
function createCityEnvironment(pickableMeshes: THREE.Object3D[]): THREE.Group {
  const env = new THREE.Group();

  // Mặt nền thành phố mở rộng màu xanh lá dịu ngoài đô thị
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(170, 170),
    new THREE.MeshStandardMaterial({
      color: 0x648a6b,
      roughness: 0.94,
    })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  env.add(ground);

  // ==========================================================================
  // CÔNG VIÊN TRUNG TÂM & HỒ GƯƠM / THÁP RÙA ([-14.3 .. +14.3])
  // ==========================================================================
  const parkSpan = 28.6;
  const parkLawn = new THREE.Mesh(
    new THREE.BoxGeometry(parkSpan, SIDEWALK_Y, parkSpan),
    new THREE.MeshStandardMaterial({
      color: 0x4ca66b,
      roughness: 0.88,
    })
  );
  parkLawn.position.y = SIDEWALK_Y / 2;
  parkLawn.receiveShadow = true;
  env.add(parkLawn);

  // Đường dạo bộ lát đá sáng quanh công viên
  const parkWalkway = new THREE.Mesh(
    new THREE.BoxGeometry(parkSpan - 2.2, 0.04, parkSpan - 2.2),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.8 })
  );
  parkWalkway.position.y = SIDEWALK_Y + 0.02;
  parkWalkway.receiveShadow = true;
  env.add(parkWalkway);

  const innerGrass = new THREE.Mesh(
    new THREE.BoxGeometry(parkSpan - 4.4, 0.05, parkSpan - 4.4),
    new THREE.MeshStandardMaterial({ color: 0x52b774, roughness: 0.88 })
  );
  innerGrass.position.y = SIDEWALK_Y + 0.035;
  innerGrass.receiveShadow = true;
  env.add(innerGrass);

  // Bờ kè đá trắng bao tròn quanh mặt hồ trung tâm
  const stoneEmbankmentMat = new THREE.MeshStandardMaterial({
    color: 0xe5e7eb,
    roughness: 0.72,
    metalness: 0.05,
  });
  const lakeRim = new THREE.Mesh(
    new THREE.TorusGeometry(8.95, 0.34, 10, 48),
    stoneEmbankmentMat
  );
  lakeRim.rotation.x = Math.PI / 2;
  lakeRim.position.y = SIDEWALK_Y + 0.16;
  lakeRim.castShadow = true;
  lakeRim.receiveShadow = true;
  env.add(lakeRim);

  // Các trụ đá nhỏ trang trí ven bờ hồ
  const bollardGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.42, 8);
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    const bollard = new THREE.Mesh(bollardGeo, stoneEmbankmentMat);
    bollard.position.set(Math.cos(a) * 9.3, SIDEWALK_Y + 0.28, Math.sin(a) * 9.3);
    bollard.castShadow = true;
    env.add(bollard);
  }

  // Mặt nước hồ xanh ngọc trong có độ phản chiếu ánh sáng ban ngày tự nhiên
  const lakeTex = createLakeWaterTexture();
  const lake = new THREE.Mesh(
    new THREE.CylinderGeometry(8.8, 8.8, 0.08, 40),
    new THREE.MeshStandardMaterial({
      map: lakeTex,
      roughness: 0.14,
      metalness: 0.42,
    })
  );
  lake.position.y = SIDEWALK_Y + 0.06;
  lake.receiveShadow = true;
  env.add(lake);

  // Đảo cỏ giữa hồ + kè đá nhỏ + Tháp Rùa 3 tầng cổ kính sáng nắng
  const islandRim = new THREE.Mesh(
    new THREE.TorusGeometry(2.65, 0.18, 8, 24),
    stoneEmbankmentMat
  );
  islandRim.rotation.x = Math.PI / 2;
  islandRim.position.y = SIDEWALK_Y + 0.2;
  env.add(islandRim);

  const island = new THREE.Mesh(
    new THREE.CylinderGeometry(2.45, 2.75, 0.38, 24),
    new THREE.MeshStandardMaterial({ color: 0x3da35d, roughness: 0.85 })
  );
  island.position.y = SIDEWALK_Y + 0.2;
  island.receiveShadow = true;
  env.add(island);

  const towerWallMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    roughness: 0.52,
  });
  const towerRoofMat = new THREE.MeshStandardMaterial({
    color: 0xb45309,
    roughness: 0.45,
  });
  const archDoorMat = new THREE.MeshStandardMaterial({
    color: 0x451a03,
    roughness: 0.7,
  });

  const tFloor1 = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.4, 1.9), towerWallMat);
  tFloor1.position.y = SIDEWALK_Y + 1.02;
  tFloor1.castShadow = true;
  tFloor1.receiveShadow = true;
  env.add(tFloor1);

  for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.75, 0.06), archDoorMat);
    door.position.set(Math.sin(angle) * 0.96, SIDEWALK_Y + 0.72, Math.cos(angle) * 0.96);
    door.rotation.y = angle;
    env.add(door);
  }

  const tRoof1 = new THREE.Mesh(new THREE.ConeGeometry(1.62, 0.44, 4), towerRoofMat);
  tRoof1.rotation.y = Math.PI / 4;
  tRoof1.position.y = SIDEWALK_Y + 1.92;
  tRoof1.castShadow = true;
  env.add(tRoof1);

  const tFloor2 = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.08, 1.32), towerWallMat);
  tFloor2.position.y = SIDEWALK_Y + 2.52;
  tFloor2.castShadow = true;
  env.add(tFloor2);

  const tRoof2 = new THREE.Mesh(new THREE.ConeGeometry(1.16, 0.42, 4), towerRoofMat);
  tRoof2.rotation.y = Math.PI / 4;
  tRoof2.position.y = SIDEWALK_Y + 3.2;
  tRoof2.castShadow = true;
  env.add(tRoof2);

  const tFloor3 = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.74, 0.84), towerWallMat);
  tFloor3.position.y = SIDEWALK_Y + 3.62;
  tFloor3.castShadow = true;
  env.add(tFloor3);

  const tRoof3 = new THREE.Mesh(new THREE.ConeGeometry(0.78, 0.46, 4), towerRoofMat);
  tRoof3.rotation.y = Math.PI / 4;
  tRoof3.position.y = SIDEWALK_Y + 4.18;
  tRoof3.castShadow = true;
  env.add(tRoof3);

  // ==========================================================================
  // CỔNG CHÀO "BẮT ĐẦU • +200 TRIỆU" BẮC NGANG LÒNG ĐƯỜNG TẠI Ô #0
  // ==========================================================================
  const goArch = new THREE.Group();
  goArch.position.set(16.0, 0, ROAD_CENTER);

  const archPillarMat = new THREE.MeshStandardMaterial({
    color: 0x059669,
    roughness: 0.4,
    metalness: 0.16,
  });
  const archGoldMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.28,
    metalness: 0.55,
  });

  for (const pz of [-2.55, 2.55]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.55, 4.5, 0.55), archPillarMat);
    pillar.position.set(0, 2.25, pz);
    pillar.castShadow = true;
    goArch.add(pillar);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.28, 0.72), archGoldMat);
    cap.position.set(0, 4.55, pz);
    goArch.add(cap);
  }

  const crossbar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.92, 5.75), archGoldMat);
  crossbar.position.set(0, 4.35, 0);
  crossbar.castShadow = true;
  goArch.add(crossbar);

  const goSignTex = createBannerTexture('BẮT ĐẦU', '+200 TRIỆU', '#065f46', '#fde047');
  const goSignMat = new THREE.MeshStandardMaterial({ map: goSignTex, roughness: 0.32 });
  const goSignFront = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.8), goSignMat);
  goSignFront.position.set(0.32, 4.35, 0);
  goSignFront.rotation.y = Math.PI / 2;
  goSignFront.userData.tileId = 0;
  goArch.add(goSignFront);
  pickableMeshes.push(goSignFront);

  const goSignBack = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.8), goSignMat);
  goSignBack.position.set(-0.32, 4.35, 0);
  goSignBack.rotation.y = -Math.PI / 2;
  goArch.add(goSignBack);
  env.add(goArch);

  // ==========================================================================
  // 3 CÔNG TRÌNH GÓC (#10 NHÀ TÙ, #20 ĐỖ XE MIỄN PHÍ, #30 VÀO TÙ) TẠI (±15.9, ±15.9)
  // ==========================================================================
  const cornerLotOffset = 15.9;

  // Ô #10: Nhà Tù gạch cam + song sắt
  const jailGroup = new THREE.Group();
  jailGroup.position.set(-cornerLotOffset, SIDEWALK_Y, cornerLotOffset);
  const jailBody = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 2.75, 2.6),
    new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.58 })
  );
  jailBody.position.y = 1.38;
  jailBody.castShadow = true;
  jailBody.receiveShadow = true;
  jailBody.userData.tileId = 10;
  jailGroup.add(jailBody);
  pickableMeshes.push(jailBody);

  const jailSignTex = createBannerTexture('NHÀ TÙ', 'THĂM TÙ', '#9a3412', '#fed7aa');
  const jailSign = new THREE.Mesh(
    new THREE.BoxGeometry(2.35, 0.76, 0.14),
    new THREE.MeshStandardMaterial({ map: jailSignTex, roughness: 0.35 })
  );
  jailSign.position.set(0, 3.15, 0.9);
  jailSign.rotation.y = -Math.PI / 4;
  jailSign.castShadow = true;
  jailGroup.add(jailSign);
  env.add(jailGroup);

  // Ô #20: Bãi Đỗ Xe Miễn Phí mái vòm xanh dương sáng
  const parkCorner = new THREE.Group();
  parkCorner.position.set(-cornerLotOffset, SIDEWALK_Y, -cornerLotOffset);
  const parkRoof = new THREE.Mesh(
    new THREE.BoxGeometry(2.7, 0.24, 2.7),
    new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35 })
  );
  parkRoof.position.y = 2.6;
  parkRoof.castShadow = true;
  parkRoof.userData.tileId = 20;
  parkCorner.add(parkRoof);
  pickableMeshes.push(parkRoof);

  const pPillarMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.35, roughness: 0.35 });
  for (const [px, pz] of [
    [-1.1, -1.1],
    [1.1, -1.1],
    [-1.1, 1.1],
    [1.1, 1.1],
  ]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.6, 8), pPillarMat);
    col.position.set(px, 1.3, pz);
    col.castShadow = true;
    parkCorner.add(col);
  }
  const pSignTex = createBannerTexture('ĐỖ XE P', 'MIỄN PHÍ', '#0369a1', '#bae6fd');
  const pSign = new THREE.Mesh(
    new THREE.BoxGeometry(2.3, 0.76, 0.14),
    new THREE.MeshStandardMaterial({ map: pSignTex, roughness: 0.35 })
  );
  pSign.position.set(0, 3.15, 0);
  pSign.rotation.y = Math.PI / 4;
  pSign.castShadow = true;
  parkCorner.add(pSign);
  env.add(parkCorner);

  // Ô #30: Đồn Cảnh Sát (Vào Tù)
  const policeGroup = new THREE.Group();
  policeGroup.position.set(cornerLotOffset, SIDEWALK_Y, -cornerLotOffset);
  const policeBody = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 2.7, 2.6),
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45 })
  );
  policeBody.position.y = 1.35;
  policeBody.castShadow = true;
  policeBody.receiveShadow = true;
  policeBody.userData.tileId = 30;
  policeGroup.add(policeBody);
  pickableMeshes.push(policeBody);

  const policeSignTex = createBannerTexture('VÀO TÙ !', 'ĐI THẲNG', '#be123c', '#fecdd3');
  const policeSign = new THREE.Mesh(
    new THREE.BoxGeometry(2.35, 0.76, 0.14),
    new THREE.MeshStandardMaterial({ map: policeSignTex, roughness: 0.35 })
  );
  policeSign.position.set(0, 3.15, 0);
  policeSign.rotation.y = -Math.PI * 0.75;
  policeSign.castShadow = true;
  policeGroup.add(policeSign);
  env.add(policeGroup);

  // ==========================================================================
  // VỈA HÈ BÊ TÔNG SÁNG, CÂY TÁN TRÒN NHIỀU CỤM, ĐÈN ĐƯỜNG & DÃY NHÀ NỀN ĐÔ THỊ SÁNG ẤM
  // ==========================================================================
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.84,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.72,
  });

  // Shared Geometry & Material cho cây tán tròn nhiều tầng (tối ưu hiệu năng GPU)
  const trunkGeo = new THREE.CylinderGeometry(0.11, 0.16, 1.55, 7);
  const planterGeo = new THREE.BoxGeometry(0.76, 0.12, 0.76);
  const crownMainGeo = new THREE.DodecahedronGeometry(0.84, 0);
  const crownSideGeo = new THREE.DodecahedronGeometry(0.56, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x854d0e, roughness: 0.9 });
  const planterMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.8 });
  const foliageMats = [
    new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.82 }),
    new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.84 }),
    new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.8 }),
  ];

  // Shared Geometry & Material cho cột đèn
  const lampPoleGeo = new THREE.CylinderGeometry(0.055, 0.08, 3.8, 8);
  const lampArmGeo = new THREE.BoxGeometry(0.08, 0.08, 0.76);
  const lampBulbGeo = new THREE.SphereGeometry(0.15, 10, 10);
  const lampPoleMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.55,
    roughness: 0.35,
  });
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfde68a,
    emissiveIntensity: 0.55,
    roughness: 0.2,
  });

  // Bảng màu đô thị sáng/ấm đa dạng cho dãy nhà nền xung quanh bàn cờ (thay hẳn khối hộp đen!)
  const bgWallMats = [
    new THREE.MeshStandardMaterial({ color: 0xf3eee4, roughness: 0.62 }), // Kem sáng
    new THREE.MeshStandardMaterial({ color: 0xe6dfd3, roughness: 0.64 }), // Be cát ấm
    new THREE.MeshStandardMaterial({ color: 0xdbe4ee, roughness: 0.6 }),  // Xám xanh sáng
    new THREE.MeshStandardMaterial({ color: 0xf5e6d3, roughness: 0.62 }), // Vàng mơ dịu
    new THREE.MeshStandardMaterial({ color: 0xd5e3dd, roughness: 0.62 }), // Xanh xám dịu
  ];
  const bgRoofMats = [
    new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.58 }),
    new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.55 }),
    new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.55 }),
  ];
  const bgWindowMat = new THREE.MeshStandardMaterial({
    color: 0x60a5fa,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.14,
    roughness: 0.22,
    metalness: 0.38,
  });
  const bgTrimMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.5,
  });

  const asphaltFillMat = new THREE.MeshStandardMaterial({
    color: 0x3c4657,
    roughness: 0.78,
  });
  const yellowDashMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

  const sidesConfig = [
    { rotY: 0 },
    { rotY: -Math.PI / 2 },
    { rotY: Math.PI },
    { rotY: Math.PI / 2 },
  ];

  for (let sIdx = 0; sIdx < sidesConfig.length; sIdx += 1) {
    const sideGroup = new THREE.Group();
    sideGroup.rotation.y = sidesConfig[sIdx].rotY;

    // Đường nhựa nối liền mạch vào giao lộ 4 góc
    for (const sideSign of [-1, 1]) {
      const approachRoad = new THREE.Mesh(
        new THREE.BoxGeometry(3.9, ROAD_Y - 0.005, ROAD_WIDTH),
        asphaltFillMat
      );
      approachRoad.position.set(sideSign * 16.35, ROAD_Y / 2, ROAD_CENTER);
      approachRoad.receiveShadow = true;
      sideGroup.add(approachRoad);

      const dashLine = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.14), yellowDashMat);
      dashLine.rotation.x = -Math.PI / 2;
      dashLine.position.set(sideSign * 16.35, ROAD_Y + 0.008, ROAD_CENTER);
      sideGroup.add(dashLine);
    }

    // Vỉa hè trong & lề đá sắc nét
    const innerSw = new THREE.Mesh(new THREE.BoxGeometry(36.6, SIDEWALK_Y, 1.05), sidewalkMat);
    innerSw.position.set(0, SIDEWALK_Y / 2, ROAD_CENTER - 2.62);
    innerSw.receiveShadow = true;
    sideGroup.add(innerSw);

    const innerCurb = new THREE.Mesh(new THREE.BoxGeometry(36.6, SIDEWALK_Y + 0.03, 0.16), curbMat);
    innerCurb.position.set(0, SIDEWALK_Y / 2, ROAD_CENTER - 2.13);
    innerCurb.receiveShadow = true;
    sideGroup.add(innerCurb);

    // Vỉa hè ngoài & lề đá sắc nét
    const outerSw = new THREE.Mesh(new THREE.BoxGeometry(45.2, SIDEWALK_Y, 1.65), sidewalkMat);
    outerSw.position.set(0, SIDEWALK_Y / 2, ROAD_CENTER + 2.92);
    outerSw.receiveShadow = true;
    sideGroup.add(outerSw);

    const outerCurb = new THREE.Mesh(new THREE.BoxGeometry(45.2, SIDEWALK_Y + 0.03, 0.16), curbMat);
    outerCurb.position.set(0, SIDEWALK_Y / 2, ROAD_CENTER + 2.13);
    outerCurb.receiveShadow = true;
    sideGroup.add(outerCurb);

    // Cây xanh tán tròn nhiều tầng & cột đèn xen kẽ dọc đại lộ và trong công viên
    for (let i = 0; i < 9; i += 1) {
      const tx = -12.8 + i * TILE_LEN;
      if (i % 2 === 0) {
        const lamp = createStreetLamp(
          lampPoleGeo,
          lampArmGeo,
          lampBulbGeo,
          lampPoleMat,
          lampBulbMat
        );
        lamp.position.set(tx, SIDEWALK_Y, ROAD_CENTER + 2.55);
        sideGroup.add(lamp);
      } else {
        const tree = createLeafyLowPolyTree(
          trunkGeo,
          planterGeo,
          crownMainGeo,
          crownSideGeo,
          trunkMat,
          planterMat,
          foliageMats,
          i + sIdx * 2,
          0.95 + ((i + sIdx) % 3) * 0.1
        );
        tree.position.set(tx, SIDEWALK_Y, ROAD_CENTER + 2.92);
        sideGroup.add(tree);
      }

      // Cây tán tròn rìa công viên trung tâm quanh bờ hồ
      if (i % 3 === 1) {
        const parkTree = createLeafyLowPolyTree(
          trunkGeo,
          planterGeo,
          crownMainGeo,
          crownSideGeo,
          trunkMat,
          planterMat,
          foliageMats,
          i + sIdx + 3,
          1.15
        );
        parkTree.position.set(tx, SIDEWALK_Y, 12.2);
        sideGroup.add(parkTree);
      }
    }

    // Dãy nhà nền đô thị sáng/ấm đa chiều cao có cửa sổ kính, phào mái & tum sân thượng
    // (Chỉ trải từ -12.6..+12.6 để 4 góc luôn rộng thoáng khi camera xoay 90°)
    for (let b = 0; b < 7; b += 1) {
      const bx = -12.6 + b * 4.2;
      const floors = 3 + ((b * 5 + sIdx * 3) % 5); // 3..7 tầng đa dạng đường chân trời
      const bh = 1.1 + floors * 1.12;
      const bw = 3.15 + ((b + sIdx) % 2) * 0.45;
      const bd = 3.1;
      const bz = ROAD_CENTER + 6.4;

      const wallMat = bgWallMats[(b + sIdx * 2) % bgWallMats.length];
      const roofMat = bgRoofMats[(b + sIdx) % bgRoofMats.length];

      const block = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), wallMat);
      block.position.set(bx, bh / 2, bz);
      block.castShadow = true;
      block.receiveShadow = true;
      sideGroup.add(block);

      // Viền mái gọn & tum sân thượng tạo hình khối kiến trúc đô thị thật
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.14, 0.24, bd + 0.14), bgTrimMat);
      parapet.position.set(bx, bh + 0.12, bz);
      sideGroup.add(parapet);

      const roofCap = new THREE.Mesh(
        new THREE.BoxGeometry(bw * 0.62, 0.55 + (b % 2) * 0.35, bd * 0.58),
        roofMat
      );
      roofCap.position.set(bx + ((b % 3) - 1) * 0.22, bh + 0.45, bz);
      roofCap.castShadow = true;
      sideGroup.add(roofCap);

      // Mái hiên tầng trệt mặt tiền hướng ra đại lộ (-Z)
      const groundAwning = new THREE.Mesh(
        new THREE.BoxGeometry(bw * 0.86, 0.16, 0.42),
        roofMat
      );
      groundAwning.position.set(bx, 1.15, bz - bd / 2 - 0.18);
      sideGroup.add(groundAwning);

      // Cửa sổ kính xanh trời sáng đều theo từng tầng
      const cols = 3;
      const colStep = (bw - 0.85) / (cols - 1);
      for (let f = 1; f < floors; f += 1) {
        const wy = 1.05 + f * 1.08;
        if (wy > bh - 0.45) break;
        for (let c = 0; c < cols; c += 1) {
          const wx = bx - (bw - 0.85) / 2 + c * colStep;
          const win = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.52, 0.06), bgWindowMat);
          win.position.set(wx, wy, bz - bd / 2 - 0.02);
          sideGroup.add(win);
        }
      }
    }

    env.add(sideGroup);
  }

  return env;
}

/** Dựng sẵn 40 ô đường phố 3D + biển hiệu tương phản cao + khung viền sáng khi xây nhà */
export interface Tile3DNode {
  tileId: number;
  group: THREE.Group;
  slabMesh: THREE.Mesh;
  topMaterial: THREE.MeshStandardMaterial;
  highlightMesh: THREE.Mesh;
  signFaceMaterial: THREE.MeshStandardMaterial | null;
  buildingAnchor: THREE.Group;
  upgradeGlowGroup: THREE.Group | null;
  upgradeGlowMat: THREE.MeshBasicMaterial | null;
  upgradeGlowTimer: number;
  currentSignature: string;
  currentBuildingSignature: string;
  buildAnimProgress: number;
}

export function create40BoardTileNodes(): {
  boardGroup: THREE.Group;
  tileNodes: Tile3DNode[];
  pickableMeshes: THREE.Object3D[];
} {
  const boardGroup = new THREE.Group();
  const tileNodes: Tile3DNode[] = [];
  const pickableMeshes: THREE.Object3D[] = [];

  boardGroup.add(createCityEnvironment(pickableMeshes));

  const roadSideMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.85,
  });

  for (let id = 0; id < BOARD_TILES.length; id += 1) {
    const tile = BOARD_TILES[id];
    const layout = BOARD_3D_LAYOUTS[id];

    const tileGroup = new THREE.Group();
    tileGroup.position.copy(layout.center);
    tileGroup.rotation.y = layout.rotY;

    const sx = layout.isCorner ? CORNER_SPAN : TILE_LEN;
    const sz = layout.isCorner ? CORNER_SPAN : ROAD_WIDTH;

    const topTex = createTileTopTexture(tile, layout.isCorner);
    const topMaterial = new THREE.MeshStandardMaterial({
      map: topTex,
      roughness: 0.78,
      metalness: 0.04,
    });

    const slabMesh = new THREE.Mesh(new THREE.BoxGeometry(sx, ROAD_Y, sz), [
      roadSideMat,
      roadSideMat,
      topMaterial,
      roadSideMat,
      roadSideMat,
      roadSideMat,
    ]);
    slabMesh.position.y = ROAD_Y / 2;
    slabMesh.receiveShadow = true;
    slabMesh.userData.tileId = id;
    tileGroup.add(slabMesh);
    pickableMeshes.push(slabMesh);

    const highlightMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(sx - 0.08, sz - 0.08),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.3,
      })
    );
    highlightMesh.rotation.x = -Math.PI / 2;
    highlightMesh.position.y = ROAD_Y + 0.015;
    highlightMesh.visible = false;
    tileGroup.add(highlightMesh);

    let signFaceMaterial: THREE.MeshStandardMaterial | null = null;
    let upgradeGlowGroup: THREE.Group | null = null;
    let upgradeGlowMat: THREE.MeshBasicMaterial | null = null;
    const buildingAnchor = new THREE.Group();

    if (!layout.isCorner) {
      // Biển báo tên ô nằm trọn 100% trên vỉa hè trong (z ∈ [-2.82, -2.18], x ∈ [0.80, 1.52]), không thò xuống đường & cách tòa nhà > 0.34m
      const sign = createRoadsideSignMesh(tile);
      sign.group.position.set(1.16, SIDEWALK_Y, -2.5);
      tileGroup.add(sign.group);
      signFaceMaterial = sign.faceMaterial;
      sign.group.traverse((child) => {
        if ((child as THREE.Mesh).isMesh && child.userData.tileId === id) {
          pickableMeshes.push(child);
        }
      });

      const lotPickBox = new THREE.Mesh(
        new THREE.BoxGeometry(TILE_LEN - 0.1, 3.6, PLOT_DEPTH),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      lotPickBox.position.set(0, SIDEWALK_Y + 1.8, PLOT_CENTER_Z);
      lotPickBox.userData.tileId = id;
      tileGroup.add(lotPickBox);
      pickableMeshes.push(lotPickBox);

      buildingAnchor.position.set(0, SIDEWALK_Y, PLOT_CENTER_Z);
      tileGroup.add(buildingAnchor);

      // Khung viền sáng màu chủ sở hữu bao gọn quanh lô đất (lan dịu ~1.8 giây khi vừa mua/xây nhà)
      upgradeGlowMat = new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0,
      });
      upgradeGlowGroup = new THREE.Group();
      const gw = 3.04;
      const gd = 2.74;
      const barH = 0.22;
      const barT = 0.12;
      const frontGlow = new THREE.Mesh(new THREE.BoxGeometry(gw, barH, barT), upgradeGlowMat);
      frontGlow.position.set(0, 0, gd / 2);
      upgradeGlowGroup.add(frontGlow);
      const backGlow = new THREE.Mesh(new THREE.BoxGeometry(gw, barH, barT), upgradeGlowMat);
      backGlow.position.set(0, 0, -gd / 2);
      upgradeGlowGroup.add(backGlow);
      const leftGlow = new THREE.Mesh(new THREE.BoxGeometry(barT, barH, gd), upgradeGlowMat);
      leftGlow.position.set(-gw / 2, 0, 0);
      upgradeGlowGroup.add(leftGlow);
      const rightGlow = new THREE.Mesh(new THREE.BoxGeometry(barT, barH, gd), upgradeGlowMat);
      rightGlow.position.set(gw / 2, 0, 0);
      upgradeGlowGroup.add(rightGlow);

      upgradeGlowGroup.position.set(0, SIDEWALK_Y + 0.16, PLOT_CENTER_Z);
      upgradeGlowGroup.visible = false;
      tileGroup.add(upgradeGlowGroup);
    }

    boardGroup.add(tileGroup);
    tileNodes.push({
      tileId: id,
      group: tileGroup,
      slabMesh,
      topMaterial,
      highlightMesh,
      signFaceMaterial,
      buildingAnchor,
      upgradeGlowGroup,
      upgradeGlowMat,
      upgradeGlowTimer: 0,
      currentSignature: 'init',
      currentBuildingSignature: 'init',
      buildAnimProgress: 1,
    });
  }

  return { boardGroup, tileNodes, pickableMeshes };
}

export function updateRoadsideSignTexture(
  node: Tile3DNode,
  tile: BoardTile,
  ownerColor?: string,
  isMortgaged = false
): void {
  if (!node.signFaceMaterial) return;
  const oldMap = node.signFaceMaterial.map;
  node.signFaceMaterial.map = createStreetSignTexture(tile, ownerColor, isMortgaged);
  node.signFaceMaterial.needsUpdate = true;
  oldMap?.dispose();
}

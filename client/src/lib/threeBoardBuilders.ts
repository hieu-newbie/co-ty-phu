import * as THREE from 'three';
import { BOARD_TILES, COLOR_GROUP_META } from '@shared/boardData';
import type { BoardTile, PlayerTokenId } from '@shared/types';
import {
  type ModelAssetKey,
  TOKEN_TO_MODEL_KEY,
  swapSlotWithGlbIfAvailable,
} from './model3DAssets';
import {
  type ClayRoofTone,
  type VietnamWallTone,
  createBoardRoadTileTexture,
  createClayRoofPbrMaterial,
  createGoldenHourSkyDome,
  createHeritageBannerTexture,
  createHeritageRoadsideSignTexture,
  createLotusLakeTexture,
  createSidewalkPbrMaterial,
  createVietnamWallPbrMaterial,
  disposeVietnamTextures,
  getApproachAsphaltTexture,
  getAsphaltPbrSurfaceMaps,
  getParkGrassTexture,
  getRollingShutterTexture,
  getSoftGlowParticleTexture,
  getStripedAwningTexture,
  getTileAccentColor,
  getVietnamFlagTexture,
  getWoodenShutterWindowTexture,
} from './vietnamTextures';

// ============================================================================
// Hệ tọa độ Thành phố Phố Cổ Việt Nam 3D (4 đại lộ tạo thành vòng 40 ô)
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

export { createGoldenHourSkyDome as createDaylightSkyDome };
export { createBoardRoadTileTexture as createTileTopTexture };

const sharedWallMatCache = new Map<VietnamWallTone, THREE.MeshStandardMaterial>();
const sharedRoofMatCache = new Map<ClayRoofTone, THREE.MeshStandardMaterial>();
const sharedPlotPadMatCache = new Map<string, THREE.MeshStandardMaterial>();
const sharedAwningMatCache = new Map<string, THREE.MeshStandardMaterial>();

interface CommonPlotMaterials {
  warmShutterMat: THREE.MeshStandardMaterial;
  dayShutterMat: THREE.MeshStandardMaterial;
  rollingDoorMat: THREE.MeshStandardMaterial;
  warmShopGlassMat: THREE.MeshStandardMaterial;
  creamTrimMat: THREE.MeshStandardMaterial;
  woodDarkMat: THREE.MeshStandardMaterial;
  goldAccentMat: THREE.MeshStandardMaterial;
}

let sharedCommonPlotMats: CommonPlotMaterials | null = null;

function markSharedMaterial<T extends THREE.Material>(mat: T): T {
  mat.userData.sharedAsset = true;
  return mat;
}

function getCommonPlotMaterials(): CommonPlotMaterials {
  if (sharedCommonPlotMats) return sharedCommonPlotMats;
  sharedCommonPlotMats = {
    warmShutterMat: markSharedMaterial(
      new THREE.MeshStandardMaterial({
        map: getWoodenShutterWindowTexture(true),
        roughness: 0.35,
        metalness: 0.12,
      })
    ),
    dayShutterMat: markSharedMaterial(
      new THREE.MeshStandardMaterial({
        map: getWoodenShutterWindowTexture(false),
        roughness: 0.3,
        metalness: 0.2,
      })
    ),
    rollingDoorMat: markSharedMaterial(
      new THREE.MeshStandardMaterial({
        map: getRollingShutterTexture(),
        roughness: 0.42,
        metalness: 0.45,
      })
    ),
    warmShopGlassMat: markSharedMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.42,
        roughness: 0.2,
        metalness: 0.25,
      })
    ),
    creamTrimMat: markSharedMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xe0d3ba,
        roughness: 0.72,
        metalness: 0.0,
        envMapIntensity: 0.35,
      })
    ),
    woodDarkMat: markSharedMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x5c2d16,
        roughness: 0.72,
      })
    ),
    goldAccentMat: markSharedMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xb45309,
        emissiveIntensity: 0.2,
        roughness: 0.28,
        metalness: 0.65,
      })
    ),
  };
  return sharedCommonPlotMats;
}

function getSharedPlotPadMat(isMortgaged: boolean): THREE.MeshStandardMaterial {
  const key = isMortgaged ? 'mortgaged' : 'normal';
  const existing = sharedPlotPadMatCache.get(key);
  if (existing) return existing;
  const mat = markSharedMaterial(
    createSidewalkPbrMaterial(2, 2, isMortgaged ? 0x8a929c : 0xd0c7b8)
  );
  sharedPlotPadMatCache.set(key, mat);
  return mat;
}

function getSharedAwningMat(hex: string): THREE.MeshStandardMaterial {
  const existing = sharedAwningMatCache.get(hex);
  if (existing) return existing;
  const mat = markSharedMaterial(
    new THREE.MeshStandardMaterial({
      map: getStripedAwningTexture(hex),
      roughness: 0.65,
    })
  );
  sharedAwningMatCache.set(hex, mat);
  return mat;
}

/** Giải phóng toàn bộ procedural PBR textures & material cache dùng chung khi thoát chế độ 3D */
export function disposeSharedProceduralTextures(): void {
  for (const mat of sharedWallMatCache.values()) mat.dispose();
  sharedWallMatCache.clear();
  for (const mat of sharedRoofMatCache.values()) mat.dispose();
  sharedRoofMatCache.clear();
  for (const mat of sharedPlotPadMatCache.values()) mat.dispose();
  sharedPlotPadMatCache.clear();
  for (const mat of sharedAwningMatCache.values()) mat.dispose();
  sharedAwningMatCache.clear();
  if (sharedCommonPlotMats) {
    Object.values(sharedCommonPlotMats).forEach((m) => m.dispose());
    sharedCommonPlotMats = null;
  }
  disposeVietnamTextures();
}

/** Tìm nhanh mesh ngôi sao xoay trên nóc Khách sạn 1 lần sau khi dựng (tránh traverse mỗi frame) */
export function findHotelSpinStar(root: THREE.Object3D): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((child) => {
    if (!found && child.userData?.spinStar) {
      found = child;
    }
  });
  return found;
}

/** Dọn sạch toàn bộ geometry, material và texture không thuộc cache dùng chung */
export function disposeObject3D(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const renderable = obj as THREE.Mesh | THREE.Points;
    if (renderable.geometry && !renderable.geometry.userData?.sharedAsset) {
      geometries.add(renderable.geometry);
    }
    const mat = renderable.material;
    if (Array.isArray(mat)) {
      for (const m of mat) {
        if (m && !m.userData?.sharedAsset) materials.add(m);
      }
    } else if (mat && !mat.userData?.sharedAsset) {
      materials.add(mat);
    }
  });

  for (const mat of materials) {
    const std = mat as THREE.MeshStandardMaterial;
    if (std.map && !std.map.userData?.sharedAsset) textures.add(std.map);
    if (std.emissiveMap && !std.emissiveMap.userData?.sharedAsset) textures.add(std.emissiveMap);
    if (std.roughnessMap && !std.roughnessMap.userData?.sharedAsset) textures.add(std.roughnessMap);
    if (std.bumpMap && !std.bumpMap.userData?.sharedAsset) textures.add(std.bumpMap);
    if (std.normalMap && !std.normalMap.userData?.sharedAsset) textures.add(std.normalMap);
    mat.dispose();
  }
  for (const tex of textures) tex.dispose();
  for (const geo of geometries) geo.dispose();
}

// ============================================================================
// Các thành phần kiến trúc Phố Cổ Việt Nam chi tiết (Helper builders)
// ============================================================================

/** Tạo hoặc tái sử dụng vật liệu tường vữa phố cổ Việt Nam (cache tránh biên dịch lại shader giữa ván) */
function createWallMat(tone: VietnamWallTone): THREE.MeshStandardMaterial {
  const existing = sharedWallMatCache.get(tone);
  if (existing) return existing;
  const mat = markSharedMaterial(createVietnamWallPbrMaterial(tone));
  sharedWallMatCache.set(tone, mat);
  return mat;
}

/** Tạo hoặc tái sử dụng vật liệu mái ngói đất nung PBR */
function createRoofMat(tone: ClayRoofTone): THREE.MeshStandardMaterial {
  const existing = sharedRoofMatCache.get(tone);
  if (existing) return existing;
  const mat = markSharedMaterial(createClayRoofPbrMaterial(tone));
  sharedRoofMatCache.set(tone, mat);
  return mat;
}

/** Treo đèn lồng đỏ Hội An / Phố Cổ phát sáng ấm dưới mái hiên */
function addHangingRedLantern(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  scale = 1
): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);

  const cord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.01, 0.01, 0.14, 6),
    new THREE.MeshStandardMaterial({ color: 0x3b1d12, roughness: 0.8 })
  );
  cord.position.y = -0.07;
  g.add(cord);

  const silk = new THREE.Mesh(
    new THREE.SphereGeometry(0.085, 10, 8),
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0xef4444,
      emissiveIntensity: 0.85,
      roughness: 0.35,
    })
  );
  silk.scale.set(1, 1.15, 1);
  silk.position.y = -0.18;
  g.add(silk);

  const capMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    metalness: 0.55,
    roughness: 0.3,
  });
  const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.03, 8), capMat);
  topCap.position.y = -0.09;
  g.add(topCap);

  const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.024, 0.09, 6), capMat);
  tassel.position.y = -0.31;
  g.add(tassel);

  parent.add(g);
}

/** Cục nóng điều hòa ngoài trời gắn mặt tiền nhà phố Việt Nam */
function addAcUnit(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number
): void {
  const ac = new THREE.Group();
  ac.position.set(x, y, z);

  const box = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.17, 0.11),
    new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.5, metalness: 0.15 })
  );
  box.castShadow = true;
  ac.add(box);

  const fanGrille = new THREE.Mesh(
    new THREE.CylinderGeometry(0.058, 0.058, 0.02, 10),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65 })
  );
  fanGrille.rotation.x = Math.PI / 2;
  fanGrille.position.set(-0.03, 0, 0.055);
  ac.add(fanGrille);

  parent.add(ac);
}

/** Giàn hoa giấy / cây leo rực rỡ rủ xuống từ ban công nhà phố */
function addBougainvilleaVine(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  spanW: number,
  blossomHex = 0xe11d48
): void {
  const vine = new THREE.Group();
  vine.position.set(x, y, z);

  const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85 });
  const flowerMat = new THREE.MeshStandardMaterial({
    color: blossomHex,
    emissive: blossomHex,
    emissiveIntensity: 0.14,
    roughness: 0.65,
  });

  const count = Math.max(3, Math.round(spanW * 4));
  for (let i = 0; i < count; i += 1) {
    const t = count === 1 ? 0 : i / (count - 1) - 0.5;
    const lx = t * spanW;
    const dropY = -Math.abs(t) * 0.12 - (i % 2) * 0.06;
    const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(0.085, 0), leafMat);
    leaf.position.set(lx, dropY, 0.03);
    leaf.scale.set(1.1, 0.8, 0.7);
    vine.add(leaf);

    if (i % 2 === 0 || i === Math.floor(count / 2)) {
      const bloom = new THREE.Mesh(new THREE.DodecahedronGeometry(0.062, 0), flowerMat);
      bloom.position.set(lx + 0.03, dropY - 0.03, 0.07);
      vine.add(bloom);
    }
  }
  parent.add(vine);
}

/** Ban công lan can sắt rèn cổ điển Việt Nam */
function addWroughtIronBalcony(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  width: number,
  depth = 0.22
): void {
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x1f2937,
    metalness: 0.55,
    roughness: 0.42,
  });
  const slabMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.62 });

  const slab = new THREE.Mesh(new THREE.BoxGeometry(width, 0.08, depth), slabMat);
  slab.position.set(x, y, z + depth / 2);
  slab.castShadow = true;
  parent.add(slab);

  const railTop = new THREE.Mesh(new THREE.BoxGeometry(width, 0.035, 0.035), ironMat);
  railTop.position.set(x, y + 0.26, z + depth - 0.02);
  parent.add(railTop);

  const pickets = Math.max(3, Math.floor(width / 0.16));
  for (let p = 0; p <= pickets; p += 1) {
    const px = x - width / 2 + 0.03 + (p / pickets) * (width - 0.06);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.24, 0.024), ironMat);
    bar.position.set(px, y + 0.14, z + depth - 0.02);
    parent.add(bar);
  }
}

/** Mái ngói hai dốc kiểu nhà phố cổ Việt Nam kèm bờ nóc & diềm mái */
function addVietnameseGableRoof(
  parent: THREE.Object3D,
  x: number,
  baseY: number,
  z: number,
  width: number,
  depth: number,
  height: number,
  roofMat: THREE.MeshStandardMaterial,
  ridgeMat: THREE.MeshStandardMaterial
): void {
  const roofGroup = new THREE.Group();
  roofGroup.position.set(x, baseY, z);

  // Hai mái nghiêng ngói đỏ dốc ra mặt trước & mặt sau
  const slopeLen = Math.hypot(depth / 2 + 0.14, height);
  const slopeAngle = Math.atan2(height, depth / 2 + 0.14);

  const frontSlope = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.16, 0.09, slopeLen),
    roofMat
  );
  frontSlope.position.set(0, height / 2, (depth / 2 + 0.08) / 2);
  frontSlope.rotation.x = slopeAngle;
  frontSlope.castShadow = true;
  frontSlope.receiveShadow = true;
  roofGroup.add(frontSlope);

  const backSlope = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.16, 0.09, slopeLen),
    roofMat
  );
  backSlope.position.set(0, height / 2, -(depth / 2 + 0.08) / 2);
  backSlope.rotation.x = -slopeAngle;
  backSlope.castShadow = true;
  backSlope.receiveShadow = true;
  roofGroup.add(backSlope);

  // Bờ nóc gạch vữa trắng/đỏ trên đỉnh mái
  const ridge = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.2, 0.11, 0.13),
    ridgeMat
  );
  ridge.position.set(0, height + 0.03, 0);
  ridge.castShadow = true;
  roofGroup.add(ridge);

  // Tường hồi tam giác hai bên (dùng hình lăng trụ tam giác xoay chuẩn)
  const gableGeo = new THREE.CylinderGeometry(height, height, width - 0.04, 3);
  gableGeo.rotateZ(Math.PI / 2);
  const gable = new THREE.Mesh(gableGeo, ridgeMat);
  gable.scale.set(1, 0.56, (depth * 0.54) / Math.max(height, 0.2));
  gable.position.set(0, height * 0.34, 0);
  roofGroup.add(gable);

  parent.add(roofGroup);
}

/** Mái đao uốn cong truyền thống Việt Nam (cho Cổng chào Tam Quan, Tháp Rùa, Miếu Cơ Hội/Khí Vận) */
function addCurvedPagodaRoof(
  parent: THREE.Object3D,
  y: number,
  width: number,
  depth: number,
  height: number,
  roofMat: THREE.MeshStandardMaterial,
  goldTrimMat: THREE.MeshStandardMaterial
): void {
  const g = new THREE.Group();
  g.position.y = y;

  // Phần thân mái 4 dốc lợp ngói âm dương
  const mainPitch = new THREE.Mesh(
    new THREE.ConeGeometry(Math.max(width, depth) * 0.72, height, 4),
    roofMat
  );
  mainPitch.rotation.y = Math.PI / 4;
  mainPitch.scale.set(width / Math.max(width, depth), 1, depth / Math.max(width, depth));
  mainPitch.position.y = height * 0.52;
  mainPitch.castShadow = true;
  mainPitch.receiveShadow = true;
  g.add(mainPitch);

  // Viền diềm mái ngang sắc nét
  const eaveRim = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.16, 0.09, depth + 0.16),
    roofMat
  );
  eaveRim.position.y = 0.06;
  eaveRim.castShadow = true;
  g.add(eaveRim);

  // 4 đầu đao uốn cong vút lên ở 4 góc mái (đặc trưng kiến trúc đình chùa phố cổ VN)
  const cornerSigns: Array<[number, number]> = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  for (const [sx, sz] of cornerSigns) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.14), goldTrimMat);
    fin.position.set(sx * (width / 2 + 0.08), 0.18, sz * (depth / 2 + 0.08));
    fin.rotation.y = Math.atan2(sz, sx);
    fin.rotation.z = -0.58 * sx;
    fin.castShadow = true;
    g.add(fin);
  }

  // Bờ nóc thếp vàng trên đỉnh mái
  const topRidge = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.42, 0.1, 0.12),
    goldTrimMat
  );
  topRidge.position.y = height + 0.05;
  g.add(topRidge);

  parent.add(g);
}

/** Chân đế viền màu chủ sở hữu + cột cờ lụa nhận diện nổi bật quanh lô đất */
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
    emissiveIntensity: 0.28,
    roughness: 0.34,
    metalness: 0.18,
  });

  const frontBar = new THREE.Mesh(new THREE.BoxGeometry(lotW + 0.12, 0.16, 0.13), ownerMat);
  frontBar.position.set(0, 0.11, lotD / 2 + 0.01);
  frontBar.castShadow = true;
  target.add(frontBar);

  const backBar = new THREE.Mesh(new THREE.BoxGeometry(lotW + 0.12, 0.16, 0.13), ownerMat);
  backBar.position.set(0, 0.11, -lotD / 2 - 0.01);
  target.add(backBar);

  const leftBar = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.16, lotD), ownerMat);
  leftBar.position.set(-lotW / 2 - 0.01, 0.11, 0);
  target.add(leftBar);

  const rightBar = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.16, lotD), ownerMat);
  rightBar.position.set(lotW / 2 + 0.01, 0.11, 0);
  target.add(rightBar);

  const poleMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    metalness: 0.65,
    roughness: 0.25,
  });
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.046, flagHeight, 8),
    poleMat
  );
  pole.position.set(-lotW / 2 + 0.16, flagHeight / 2, lotD / 2 - 0.12);
  pole.castShadow = true;
  target.add(pole);

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), poleMat);
  finial.position.set(-lotW / 2 + 0.16, flagHeight + 0.04, lotD / 2 - 0.12);
  target.add(finial);

  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.38, 0.045), ownerMat);
  flag.position.set(-lotW / 2 + 0.5, flagHeight - 0.24, lotD / 2 - 0.12);
  flag.castShadow = true;
  target.add(flag);
}

function resolvePlotGlbKey(tile: BoardTile, houses: number): ModelAssetKey | null {
  if (tile.type === 'property') {
    if (houses === 1) return 'house_1';
    if (houses === 2) return 'house_2';
    if (houses === 3) return 'house_3';
    if (houses === 4) return 'house_4';
    if (houses === 5) return 'hotel';
    return null;
  }
  if (tile.type === 'station') return 'station';
  if (tile.type === 'utility') {
    return tile.utilityKind === 'electric' ? 'electric' : 'water';
  }
  if (tile.type === 'tax') return 'tax';
  return null;
}

/**
 * Dựng công trình kiến trúc Phố Cổ & Tân Cổ Điển Việt Nam trên 40 ô đất:
 * - Nhà cấp 1–4: Shophouse / Nhà phố Việt Nam tường vàng nghệ/kem, cửa chớp gỗ xanh,
 *   cửa cuốn / cửa hàng tầng trệt, mái ngói đỏ, cục nóng điều hòa, ban công lan can sắt,
 *   giàn hoa giấy và đèn lồng đỏ treo dưới mái hiên.
 * - Khách sạn (Cấp 5): Tòa nhà thuộc địa / tân cổ điển sang trọng (vàng kem, phào chỉ,
 *   mái ngói mansard, đèn lồng & biểu tượng HOTEL H).
 * - Hỗ trợ tự động thay thế bằng file `.glb` trong `public/models/` nếu người dùng chép vào.
 */
export function create3DPlotStructure(
  tile: BoardTile,
  houses: number,
  ownerColorHex?: string,
  isMortgaged = false
): THREE.Group {
  const outerCluster = new THREE.Group();
  const lotW = 2.94;
  const lotD = 2.68;

  const padMat = getSharedPlotPadMat(isMortgaged);
  const pad = new THREE.Mesh(new THREE.BoxGeometry(lotW, 0.12, lotD), padMat);
  pad.position.y = 0.06;
  pad.receiveShadow = true;
  outerCluster.add(pad);

  if (ownerColorHex) {
    addOwnerTrimAndFlag(
      outerCluster,
      ownerColorHex,
      lotW,
      lotD,
      houses === 5 ? 4.6 : 2.7 + houses * 0.25
    );
  }

  // Slot hình khối công trình: mặc định dựng kiến trúc Việt Nam chi tiết, tự thay bằng `.glb` nếu có file
  const cluster = new THREE.Group();
  cluster.name = 'plot_visual_slot';
  outerCluster.add(cluster);

  const glbKey = resolvePlotGlbKey(tile, houses);
  if (glbKey) {
    swapSlotWithGlbIfAvailable(cluster, glbKey, {
      onDisposeFallback: disposeObject3D,
      yOffset: 0.12,
      isStillValid: () => Boolean(outerCluster.parent),
    });
  }

  const {
    warmShutterMat,
    dayShutterMat,
    rollingDoorMat,
    warmShopGlassMat,
    creamTrimMat,
    woodDarkMat,
    goldAccentMat,
  } = getCommonPlotMaterials();

  // ==========================================================================
  // CÔNG TRÌNH ĐẶC BIỆT: BẾN XE, ĐIỆN LỰC, CẤP NƯỚC, CƠ HỘI, KHÍ VẬN, TRẠM THUẾ
  // ==========================================================================
  if (tile.type === 'station') {
    const wallMat = createWallMat('cream');
    const canopyMat = createRoofMat('jade');
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x1e3a5f,
      metalness: 0.45,
      roughness: 0.35,
    });

    // Bốt bán vé & nhà chờ Bến Xe
    const booth = new THREE.Mesh(new THREE.BoxGeometry(2.34, 1.9, 1.25), wallMat);
    booth.position.set(0, 1.07, -0.48);
    booth.castShadow = true;
    booth.receiveShadow = true;
    cluster.add(booth);

    const ticketWindow = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.74, 0.06), warmShopGlassMat);
    ticketWindow.position.set(0, 1.22, 0.16);
    cluster.add(ticketWindow);

    // Ghế chờ hành khách phía trước bốt vé
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.26, 0.36), woodDarkMat);
    bench.position.set(0, 0.25, 0.58);
    bench.castShadow = true;
    cluster.add(bench);

    // Mái che lợp ngói xanh rực rỡ + cột chống
    addVietnameseGableRoof(cluster, 0, 2.18, 0.04, 2.62, 2.28, 0.62, canopyMat, creamTrimMat);
    for (const px of [-1.12, 1.12]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.15, 10), pillarMat);
      col.position.set(px, 1.18, 1.0);
      col.castShadow = true;
      cluster.add(col);
    }

    const signTex = createHeritageBannerTexture(
      'BẾN XE',
      tile.shortName.replace('BX ', ''),
      '#0f2942',
      '#38bdf8'
    );
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.66, 0.12),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.32 })
    );
    signBoard.position.set(0, 3.06, 0.96);
    signBoard.castShadow = true;
    cluster.add(signBoard);
    addHangingRedLantern(cluster, -0.95, 2.14, 0.98, 0.9);
    addHangingRedLantern(cluster, 0, 2.14, 0.98, 0.9);
    addHangingRedLantern(cluster, 0.95, 2.14, 0.98, 0.9);

    // Cờ đỏ sao vàng tung bay góc mái Bến Xe (giống Ảnh 1)
    const flagPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.028, 1.45, 6),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.55, roughness: 0.3 })
    );
    flagPole.position.set(-1.18, 2.75, 0.92);
    cluster.add(flagPole);

    const vnFlag = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.4, 0.02),
      new THREE.MeshStandardMaterial({
        map: getVietnamFlagTexture(),
        roughness: 0.52,
      })
    );
    vnFlag.position.set(-0.86, 3.24, 0.92);
    vnFlag.castShadow = true;
    cluster.add(vnFlag);

    return outerCluster;
  }

  if (tile.type === 'utility') {
    if (tile.utilityKind === 'electric') {
      const subMat = createWallMat('cream');
      const steelMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        metalness: 0.58,
        roughness: 0.34,
      });
      const roofMat = createRoofMat('terracotta');

      const house = new THREE.Mesh(new THREE.BoxGeometry(2.15, 1.55, 1.5), subMat);
      house.position.set(0, 0.9, -0.32);
      house.castShadow = true;
      house.receiveShadow = true;
      cluster.add(house);

      addVietnameseGableRoof(cluster, 0, 1.66, -0.32, 2.15, 1.5, 0.45, roofMat, creamTrimMat);

      const door = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.02, 0.06), rollingDoorMat);
      door.position.set(0, 0.63, 0.44);
      cluster.add(door);

      const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.42, 3.4, 4), steelMat);
      pylon.position.set(0, 3.45, -0.32);
      pylon.castShadow = true;
      cluster.add(pylon);

      const crossArm = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.14, 0.16), goldAccentMat);
      crossArm.position.set(0, 4.35, -0.32);
      crossArm.castShadow = true;
      cluster.add(crossArm);

      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), goldAccentMat);
      orb.position.set(0, 5.32, -0.32);
      cluster.add(orb);
    } else {
      const tankMat = new THREE.MeshStandardMaterial({
        color: 0x0284c7,
        roughness: 0.3,
        metalness: 0.25,
      });
      const stoneBaseMat = createWallMat('cream');
      const legMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.48, roughness: 0.38 });

      const pumpBase = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.04, 1.25, 12), stoneBaseMat);
      pumpBase.position.set(0, 0.74, -0.15);
      pumpBase.castShadow = true;
      pumpBase.receiveShadow = true;
      cluster.add(pumpBase);

      for (const [lx, lz] of [
        [-0.58, -0.58],
        [0.58, -0.58],
        [-0.58, 0.58],
        [0.58, 0.58],
      ]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.2, 8), legMat);
        leg.position.set(lx, 2.15, lz - 0.15);
        leg.castShadow = true;
        cluster.add(leg);
      }
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 0.96, 1.4, 18), tankMat);
      tank.position.set(0, 3.65, -0.15);
      tank.castShadow = true;
      cluster.add(tank);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.14, 0.65, 18), createRoofMat('terracotta'));
      roof.position.set(0, 4.66, -0.15);
      roof.castShadow = true;
      cluster.add(roof);
    }
    return outerCluster;
  }

  if (tile.type === 'chance' || tile.type === 'community_chest') {
    // Đình nhỏ / Miếu tài lộc mái đao uốn cong + đèn lồng đỏ cổ điển
    const isChance = tile.type === 'chance';
    const baseHex = isChance ? '#b45309' : '#0369a1';
    const borderHex = isChance ? '#fde047' : '#bae6fd';
    const roofMat = createRoofMat(isChance ? 'terracotta' : 'jade');
    const pillarMat = new THREE.MeshStandardMaterial({
      color: isChance ? 0x991b1b : 0x0f4c75,
      roughness: 0.42,
    });

    const terrace = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 0.28, 2.0),
      new THREE.MeshStandardMaterial({ color: 0xe7dfd1, roughness: 0.72 })
    );
    terrace.position.set(0, 0.26, -0.1);
    terrace.castShadow = true;
    terrace.receiveShadow = true;
    cluster.add(terrace);

    for (const [px, pz] of [
      [-0.86, -0.72],
      [0.86, -0.72],
      [-0.86, 0.52],
      [0.86, 0.52],
    ]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 1.82, 10), pillarMat);
      col.position.set(px, 1.3, pz);
      col.castShadow = true;
      cluster.add(col);
    }

    addCurvedPagodaRoof(cluster, 2.15, 2.45, 2.05, 0.85, roofMat, goldAccentMat);

    const plaqueTex = createHeritageBannerTexture(
      isChance ? 'CƠ HỘI ?' : 'KHÍ VẬN ★',
      'RÚT THẺ',
      baseHex,
      borderHex
    );
    const plaque = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.68, 0.12),
      new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.34 })
    );
    plaque.position.set(0, 1.56, 0.56);
    plaque.castShadow = true;
    cluster.add(plaque);

    addHangingRedLantern(cluster, -0.88, 2.14, 0.56, 0.9);
    addHangingRedLantern(cluster, 0.88, 2.14, 0.56, 0.9);
    return outerCluster;
  }

  if (tile.type === 'tax') {
    // Trạm Thuế phố cổ: bốt gác thuộc địa + thanh chắn barie sọc đỏ trắng + mái ngói đỏ
    const hallMat = createWallMat('colonialGold');
    const roofMat = createRoofMat('imperialCrimson');

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.15, 1.55), hallMat);
    body.position.set(-0.2, 1.2, -0.28);
    body.castShadow = true;
    body.receiveShadow = true;
    cluster.add(body);

    // Bốt gác thu thuế có cửa sổ kính sáng phía trước
    const kioskWin = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.72, 0.06), warmShopGlassMat);
    kioskWin.position.set(-0.2, 1.38, 0.51);
    cluster.add(kioskWin);

    addVietnameseGableRoof(cluster, -0.2, 2.26, -0.28, 2.25, 1.65, 0.58, roofMat, creamTrimMat);

    // Cột barie & cần chắn sọc đỏ-trắng gọn bên phải lô đất
    const barrierPost = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.95, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45 })
    );
    barrierPost.position.set(1.06, 0.6, 0.76);
    barrierPost.castShadow = true;
    cluster.add(barrierPost);

    const barrierArm = new THREE.Mesh(
      new THREE.BoxGeometry(1.25, 0.08, 0.07),
      new THREE.MeshStandardMaterial({ color: 0xfef2f2, roughness: 0.4 })
    );
    barrierArm.position.set(0.42, 0.95, 0.76);
    barrierArm.rotation.z = 0.22;
    cluster.add(barrierArm);

    const taxTex = createHeritageBannerTexture(
      'TRẠM THUẾ',
      `-${tile.taxAmount}tr`,
      '#881337',
      '#fde047'
    );
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(2.12, 0.68, 0.12),
      new THREE.MeshStandardMaterial({ map: taxTex, roughness: 0.34 })
    );
    board.position.set(-0.1, 3.04, 0.45);
    board.castShadow = true;
    cluster.add(board);
    return outerCluster;
  }

  if (tile.type !== 'property') {
    return outerCluster;
  }

  const groupHex = COLOR_GROUP_META[tile.colorGroup].hex;
  const groupAccentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(groupHex),
    roughness: 0.46,
    metalness: 0.08,
  });

  // ==========================================================================
  // Ô ĐẤT TRỐNG (houses === 0): Sân vườn phố cổ + hàng rào sắt thấp + biển gỗ-vàng
  // ==========================================================================
  if (houses <= 0) {
    const lawn = new THREE.Mesh(
      new THREE.BoxGeometry(lotW - 0.32, 0.06, lotD - 0.32),
      new THREE.MeshStandardMaterial({
        map: getParkGrassTexture(),
        color: isMortgaged ? 0x94a3b8 : 0xdff5d8,
        roughness: 0.9,
      })
    );
    lawn.position.y = 0.15;
    lawn.receiveShadow = true;
    cluster.add(lawn);

    const pillarMat = new THREE.MeshStandardMaterial({
      color: ownerColorHex ? new THREE.Color(ownerColorHex) : 0xe7d3b0,
      roughness: 0.62,
    });
    const ironFenceMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.55,
      roughness: 0.4,
    });

    for (const [px, pz] of [
      [-1.3, 1.15],
      [1.3, 1.15],
      [-1.3, -1.15],
      [1.3, -1.15],
    ]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 0.14), pillarMat);
      post.position.set(px, 0.38, pz);
      post.castShadow = true;
      cluster.add(post);
    }
    const railBack = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.05, 0.05), ironFenceMat);
    railBack.position.set(0, 0.46, -1.15);
    cluster.add(railBack);
    const railLeft = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 2.3), ironFenceMat);
    railLeft.position.set(-1.3, 0.46, 0);
    cluster.add(railLeft);
    const railRight = railLeft.clone();
    railRight.position.x = 1.3;
    cluster.add(railRight);

    // Chậu cây hoa cảnh góc sân vườn tạo sức sống
    addBougainvilleaVine(cluster, -0.95, 0.42, -0.85, 0.45, 0xf43f5e);
    addBougainvilleaVine(cluster, 0.95, 0.42, -0.85, 0.45, 0xf59e0b);

    // Biển đất trống phong cách gỗ sơn son viền vàng
    const estateTex = createHeritageBannerTexture(
      tile.shortName,
      isMortgaged ? 'ĐÃ THẾ CHẤP' : `${tile.price}tr`,
      isMortgaged ? '#881337' : '#351410',
      isMortgaged ? '#fecdd3' : groupHex
    );
    for (const lx of [-0.55, 0.55]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 1.02, 8), woodDarkMat);
      leg.position.set(lx, 0.63, -0.3);
      leg.castShadow = true;
      cluster.add(leg);
    }
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(1.82, 0.76, 0.1),
      new THREE.MeshStandardMaterial({ map: estateTex, roughness: 0.36 })
    );
    board.position.set(0, 1.36, -0.3);
    board.castShadow = true;
    cluster.add(board);
    return outerCluster;
  }

  // ==========================================================================
  // KHÁCH SẠN CẤP 5 (houses === 5): Tòa nhà Thuộc Địa / Tân Cổ Điển Việt Nam (~9.2m)
  // ==========================================================================
  if (houses === 5) {
    const colonialWallMat = createWallMat('colonialGold');
    const creamPilasterMat = createWallMat('cream');
    const mansardRoofMat = createRoofMat('imperialCrimson');

    // Khối đế sảnh hoàng gia màu kem có trụ cột tân cổ điển (nằm trọn trong lô đất)
    const podium = new THREE.Mesh(new THREE.BoxGeometry(2.58, 1.4, 1.98), creamPilasterMat);
    podium.position.set(0, 0.82, -0.22);
    podium.castShadow = true;
    podium.receiveShadow = true;
    cluster.add(podium);

    const podiumCornice = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.16, 2.08), creamTrimMat);
    podiumCornice.position.set(0, 1.56, -0.22);
    cluster.add(podiumCornice);

    // Mái hiên sảnh đón khách sang trọng kèm cột vàng đồng & 2 đèn lồng đỏ
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.16, 0.54), mansardRoofMat);
    canopy.position.set(0, 1.24, 0.94);
    canopy.castShadow = true;
    cluster.add(canopy);

    for (const cx of [-0.72, 0.72]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.088, 1.12, 12), creamTrimMat);
      col.position.set(cx, 0.68, 1.16);
      col.castShadow = true;
      cluster.add(col);
    }
    addHangingRedLantern(cluster, -0.52, 1.18, 1.12, 0.95);
    addHangingRedLantern(cluster, 0.52, 1.18, 1.12, 0.95);

    const lobbyDoor = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.96, 0.06), warmShopGlassMat);
    lobbyDoor.position.set(0, 0.64, 0.78);
    cluster.add(lobbyDoor);

    // Thân khách sạn tân cổ điển vàng kem + cột giả phào chỉ đắp nổi ở 4 góc
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(2.24, 5.45, 1.82), colonialWallMat);
    shaft.position.set(0, 4.35, -0.24);
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    cluster.add(shaft);

    for (const [px, pz] of [
      [-1.08, 0.66],
      [1.08, 0.66],
      [-1.08, -1.14],
      [1.08, -1.14],
    ]) {
      const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.16, 5.5, 0.16), creamTrimMat);
      pilaster.position.set(px, 4.35, pz);
      cluster.add(pilaster);
    }

    // Phào chỉ phân tầng cổ điển đắp nổi quanh thân khách sạn
    for (const cy of [2.65, 3.85, 5.05, 6.25, 7.1]) {
      const cornice = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.14, 1.96), creamTrimMat);
      cornice.position.set(0, cy, -0.24);
      cluster.add(cornice);
    }

    // Hệ cửa sổ chớp xanh + kính sáng ấm & lan can sắt rèn cổ điển trên 5 tầng
    for (let floor = 0; floor < 5; floor += 1) {
      const wy = 2.08 + floor * 1.05;
      for (const ox of [-0.66, 0, 0.66]) {
        const wf = new THREE.Mesh(
          new THREE.BoxGeometry(0.46, 0.62, 0.05),
          floor % 2 === 0 ? warmShutterMat : dayShutterMat
        );
        wf.position.set(ox, wy, 0.68);
        cluster.add(wf);

        const wb = wf.clone();
        wb.position.z = -1.16;
        cluster.add(wb);
      }
      if (floor === 1 || floor === 3) {
        addWroughtIronBalcony(cluster, 0, wy - 0.34, 0.68, 1.88, 0.2);
      }
    }

    // Mái Mansard ngói đỏ son kiểu Pháp + vòm đỉnh chóp vàng đồng + ngôi sao xoay êm
    const mansard = new THREE.Mesh(
      new THREE.CylinderGeometry(1.06, 1.62, 1.12, 4),
      mansardRoofMat
    );
    mansard.rotation.y = Math.PI / 4;
    mansard.scale.set(1.02, 1, 0.86);
    mansard.position.set(0, 7.72, -0.24);
    mansard.castShadow = true;
    cluster.add(mansard);

    const cupola = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.56, 0.58, 12), creamTrimMat);
    cupola.position.set(0, 8.46, -0.24);
    cupola.castShadow = true;
    cluster.add(cupola);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.48, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), goldAccentMat);
    dome.position.set(0, 8.72, -0.24);
    cluster.add(dome);

    const hotelTex = createHeritageBannerTexture('★ HOTEL H ★', tile.shortName, '#7f1d1d', '#fde047');
    const hotelSignMat = new THREE.MeshStandardMaterial({ map: hotelTex, roughness: 0.28 });
    const hotelSign = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.72, 0.14), hotelSignMat);
    hotelSign.position.set(0, 7.52, 0.68);
    hotelSign.castShadow = true;
    cluster.add(hotelSign);

    const hotelSignBack = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.72, 0.14), hotelSignMat);
    hotelSignBack.position.set(0, 7.52, -1.16);
    cluster.add(hotelSignBack);

    const starBeacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.36, 0),
      new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.6,
        metalness: 0.6,
        roughness: 0.2,
      })
    );
    starBeacon.position.set(0, 9.48, -0.24);
    starBeacon.userData.spinStar = true;
    cluster.add(starBeacon);

    return outerCluster;
  }

  // ==========================================================================
  // NHÀ CẤP 1–4: Kiến trúc Shophouse / Nhà Phố Cổ Việt Nam chi tiết
  // ==========================================================================
  const wallTones: VietnamWallTone[] = ['ochre', 'cream', 'apricot', 'sage', 'colonialGold'];
  const roofTones: ClayRoofTone[] = ['terracotta', 'agedRed', 'terracotta', 'jade'];
  const level = Math.max(1, Math.min(4, houses));

  if (level === 1) {
    // Cấp 1: Nhà phố cổ Hội An / Hà Nội 2 tầng (~3.15m)
    const wallMat = createWallMat(wallTones[tile.id % wallTones.length]);
    const roofMat = createRoofMat(roofTones[tile.id % roofTones.length]);

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.14, 2.22, 1.92), wallMat);
    body.position.set(0, 1.23, -0.06);
    body.castShadow = true;
    body.receiveShadow = true;
    cluster.add(body);

    // Gờ phào chỉ giữa 2 tầng
    const midBand = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.11, 2.0), creamTrimMat);
    midBand.position.set(0, 1.22, -0.06);
    cluster.add(midBand);

    // Mái ngói đỏ 2 dốc cổ điển + bờ nóc trắng
    addVietnameseGableRoof(cluster, 0, 2.34, -0.06, 2.18, 1.96, 0.78, roofMat, creamTrimMat);

    // Tầng trệt: Cửa hàng ấm sáng hoặc cửa cuốn + mái hiên màu nhóm đất + 2 đèn lồng đỏ
    const shopDoor = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, 0.88, 0.06),
      tile.id % 2 === 0 ? warmShopGlassMat : rollingDoorMat
    );
    shopDoor.position.set(0, 0.56, 0.91);
    cluster.add(shopDoor);

    const awningMat = getSharedAwningMat(groupHex);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.12, 0.42), awningMat);
    awning.position.set(0, 1.08, 1.06);
    awning.rotation.x = 0.22;
    awning.castShadow = true;
    cluster.add(awning);

    // Hàng 3 đèn lồng đỏ phố cổ treo đều dưới hiên (giống Ảnh 1 & Ảnh 2)
    addHangingRedLantern(cluster, -0.82, 1.02, 1.15, 0.92);
    addHangingRedLantern(cluster, 0, 1.02, 1.15, 0.92);
    addHangingRedLantern(cluster, 0.82, 1.02, 1.15, 0.92);

    // Tầng 2: Cửa chớp gỗ xanh + ban công sắt rèn + cục nóng điều hòa + giàn hoa giấy
    for (const wx of [-0.52, 0.52]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.68, 0.05), warmShutterMat);
      win.position.set(wx, 1.76, 0.91);
      cluster.add(win);

      const winBack = win.clone();
      winBack.position.z = -1.03;
      cluster.add(winBack);
    }
    addWroughtIronBalcony(cluster, 0, 1.32, 0.9, 1.54, 0.22);
    addBougainvilleaVine(cluster, -0.35, 1.62, 1.08, 0.78, 0xe11d48);
    addAcUnit(cluster, 0.88, 1.44, 0.96);

    return outerCluster;
  }

  // Cấp 2..4: Dãy nhà phố cổ / Shophouse tăng dần số khối & số tầng (4.25m -> 5.45m -> 6.65m)
  const units = level === 2 ? 2 : level === 3 ? 3 : 2;
  const unitW = units === 2 ? 1.34 : 0.88;
  const gap = 0.08;
  const startX = -((units - 1) * (unitW + gap)) / 2;

  for (let i = 0; i < units; i += 1) {
    const ux = startX + i * (unitW + gap);
    const floors = level === 2 ? 3 : level === 3 ? 4 : 5;
    const h = 0.92 * floors + (i % 2 === 0 ? 0.52 : 0.2) + (level === 4 ? 0.72 : 0);
    const d = level === 4 ? 1.98 : 1.9;
    const zCenter = -0.14;
    const frontZ = zCenter + d / 2;

    const wallMat = createWallMat(wallTones[(tile.id + i) % wallTones.length]);
    const roofMat = createRoofMat(roofTones[(tile.id + i) % roofTones.length]);

    const facade = new THREE.Mesh(new THREE.BoxGeometry(unitW, h, d), wallMat);
    facade.position.set(ux, 0.12 + h / 2, zCenter);
    facade.castShadow = true;
    facade.receiveShadow = true;
    cluster.add(facade);

    // Gờ phào chỉ phân tầng rõ nét
    for (let f = 1; f < floors; f += 1) {
      const bandY = 0.12 + f * (h / floors);
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(unitW + 0.06, 0.08, d + 0.06),
        creamTrimMat
      );
      band.position.set(ux, bandY, zCenter);
      cluster.add(band);
    }

    // Mái ngói đỏ / tum sân thượng phố cổ
    if (level <= 3) {
      addVietnameseGableRoof(
        cluster,
        ux,
        0.12 + h,
        zCenter,
        unitW,
        d,
        level === 2 ? 0.72 : 0.68,
        roofMat,
        creamTrimMat
      );
    } else {
      // Cấp 4: Shophouse Indochine 5 tầng có diềm màu nhóm đất + mái ngói tầng tum
      const crownTrim = new THREE.Mesh(
        new THREE.BoxGeometry(unitW + 0.08, 0.18, d + 0.08),
        groupAccentMat
      );
      crownTrim.position.set(ux, 0.12 + h + 0.09, zCenter);
      crownTrim.castShadow = true;
      cluster.add(crownTrim);

      const attic = new THREE.Mesh(
        new THREE.BoxGeometry(unitW * 0.78, 0.62, d * 0.74),
        createWallMat('cream')
      );
      attic.position.set(ux, 0.12 + h + 0.48, zCenter - 0.04);
      attic.castShadow = true;
      cluster.add(attic);

      addVietnameseGableRoof(
        cluster,
        ux,
        0.12 + h + 0.78,
        zCenter - 0.04,
        unitW * 0.84,
        d * 0.78,
        0.46,
        roofMat,
        creamTrimMat
      );
    }

    // Tầng trệt: Cửa cuốn / cửa hàng sáng ấm + mái hiên dốc + đèn lồng đỏ
    const groundDoor = new THREE.Mesh(
      new THREE.BoxGeometry(unitW * 0.72, 0.8, 0.05),
      (i + tile.id) % 2 === 0 ? warmShopGlassMat : rollingDoorMat
    );
    groundDoor.position.set(ux, 0.52, frontZ + 0.02);
    cluster.add(groundDoor);

    const stripedAwningMat = getSharedAwningMat(i % 2 === 0 ? groupHex : '#0f766e');
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(unitW * 0.92, 0.1, 0.34),
      stripedAwningMat
    );
    awning.position.set(ux, 1.0, frontZ + 0.14);
    awning.rotation.x = 0.22;
    awning.castShadow = true;
    cluster.add(awning);

    addHangingRedLantern(cluster, ux - unitW * 0.24, 0.95, frontZ + 0.24, 0.82);
    addHangingRedLantern(cluster, ux + unitW * 0.24, 0.95, frontZ + 0.24, 0.82);

    // Các tầng trên: Cửa sổ gỗ xanh, ban công sắt rèn, giàn hoa giấy & cục nóng điều hòa
    const winW = Math.min(0.62, unitW * 0.64);
    for (let f = 1; f < floors; f += 1) {
      const wy = 0.58 + f * (h / floors);
      if (wy > h - 0.18) break;

      const winFront = new THREE.Mesh(
        new THREE.BoxGeometry(winW, 0.54, 0.05),
        (f + i) % 2 === 0 ? warmShutterMat : dayShutterMat
      );
      winFront.position.set(ux, wy, frontZ + 0.02);
      cluster.add(winFront);

      const winBack = winFront.clone();
      winBack.position.z = zCenter - d / 2 - 0.02;
      cluster.add(winBack);

      if (f % 2 === 1) {
        addWroughtIronBalcony(cluster, ux, wy - 0.28, frontZ, unitW * 0.84, 0.2);
        if (f === 1) {
          addBougainvilleaVine(
            cluster,
            ux,
            wy - 0.06,
            frontZ + 0.18,
            unitW * 0.64,
            i % 2 === 0 ? 0xe11d48 : 0xf97316
          );
        }
      } else if (f === 2) {
        addAcUnit(cluster, ux + unitW * 0.28, wy - 0.18, frontZ + 0.06);
      }
    }
  }

  return outerCluster;
}

/**
 * Biển báo tên ô phong cách gỗ sơn son viền vàng đỏ truyền thống đặt gọn sát mép vỉa hè:
 * - Cột gỗ nâu đậm có khớp đồng vàng + mái nhỏ ngói đỏ tinh tế che phía trên bảng.
 * - Nhỏ gọn (0.78m x 0.36m, đỉnh ~0.85m), mờ dần theo khoảng cách ở Góc sát đường để không che nhà.
 */
function createRoadsideSignMesh(
  tile: BoardTile,
  ownerColorHex?: string,
  isMortgaged = false
): {
  group: THREE.Group;
  faceMaterial: THREE.MeshStandardMaterial;
  fadeMaterials: THREE.MeshStandardMaterial[];
} {
  const group = new THREE.Group();

  const woodPostMat = new THREE.MeshStandardMaterial({
    color: 0x4a1d14,
    roughness: 0.68,
    metalness: 0.08,
    transparent: true,
    opacity: 1,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    metalness: 0.62,
    roughness: 0.3,
    transparent: true,
    opacity: 1,
  });
  const eaveCapMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    roughness: 0.55,
    transparent: true,
    opacity: 1,
  });

  const leg = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.036, 0.44, 8),
    woodPostMat
  );
  leg.position.set(0, 0.22, 0);
  leg.castShadow = true;
  group.add(leg);

  const foot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.095, 0.06, 8),
    brassMat
  );
  foot.position.set(0, 0.03, 0);
  group.add(foot);

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.042, 0.04, 8),
    brassMat
  );
  collar.position.set(0, 0.42, 0);
  group.add(collar);

  const faceTex = createHeritageRoadsideSignTexture(tile, ownerColorHex, isMortgaged);
  const faceMaterial = new THREE.MeshStandardMaterial({
    map: faceTex,
    roughness: 0.34,
    metalness: 0.08,
    transparent: true,
    opacity: 1,
  });

  // Khung biển gỗ-đồng gọn nét (0.78m x 0.36m) ở tâm y = 0.62m
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.36, 0.05), [
    brassMat,
    brassMat,
    brassMat,
    brassMat,
    faceMaterial,
    faceMaterial,
  ]);
  panel.position.y = 0.62;
  panel.castShadow = true;
  panel.userData.tileId = tile.id;
  group.add(panel);

  // Mái che mini kiểu phố cổ trên đỉnh biển báo
  const miniRoof = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.045, 0.14), eaveCapMat);
  miniRoof.position.y = 0.82;
  miniRoof.castShadow = true;
  group.add(miniRoof);

  group.rotation.y = 0.68;
  return {
    group,
    faceMaterial,
    fadeMaterials: [woodPostMat, brassMat, eaveCapMat, faceMaterial],
  };
}

/** Tạo cụm hạt ánh sáng nhẹ (floating golden/cyan motes) xoay quanh quân cờ đang tới lượt */
function createTokenSparkleParticles(colorHex: string): THREE.Points {
  const count = 24;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const baseColor = new THREE.Color(colorHex);
  const goldColor = new THREE.Color('#fde047');
  const cyanColor = new THREE.Color('#38bdf8');
  const tmpColor = new THREE.Color();

  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    const radius = 0.44 + (i % 3) * 0.12;
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = 0.1 + (i / count) * 0.95;
    positions[i * 3 + 2] = Math.sin(angle) * radius;

    if (i % 3 === 0) tmpColor.copy(goldColor);
    else if (i % 3 === 1) tmpColor.copy(cyanColor);
    else tmpColor.copy(baseColor).lerp(goldColor, 0.45);

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 0.16,
    map: getSoftGlowParticleTexture(),
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    alphaTest: 0.02,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const points = new THREE.Points(geo, mat);
  points.visible = false;
  return points;
}

/**
 * 6 mô hình quân cờ 3D chạm trực tiếp mặt đường:
 * - Điểm nhấn đặc biệt là **Thuyền Rồng** sơn son thếp vàng, đầu rồng chạm trổ sắc nét,
 *   đuôi rồng uốn cong, mái chèo hai bên & mui lụa truyền thống.
 * - Mỗi quân cờ đặt trên vòng tròn phát sáng xanh dương/vàng mảnh sát mặt đường + hạt sáng nhẹ.
 */
export function create3DTokenMesh(
  tokenId: PlayerTokenId,
  colorHex: string
): {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  activeRing: THREE.Mesh;
  particles: THREE.Points;
} {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const primaryMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex),
    roughness: 0.3,
    metalness: 0.25,
  });
  const lacquerRedMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.26,
    metalness: 0.18,
  });
  const woodRichMat = new THREE.MeshStandardMaterial({
    color: 0x6b2d14,
    roughness: 0.52,
    metalness: 0.08,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xb45309,
    emissiveIntensity: 0.2,
    roughness: 0.22,
    metalness: 0.78,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.2,
    metalness: 0.82,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.76,
    metalness: 0.1,
  });
  const lightMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    roughness: 0.32,
  });

  // Vòng tròn phát sáng kép (vòng trong xanh dương phát quang + vòng ngoài vàng đồng mảnh giống Ảnh 1 & Ảnh 2)
  const ownerHalo = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.5, 40),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    })
  );
  ownerHalo.rotation.x = -Math.PI / 2;
  ownerHalo.position.y = 0.016;
  group.add(ownerHalo);

  const playerAccentRing = new THREE.Mesh(
    new THREE.RingGeometry(0.51, 0.56, 40),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
    })
  );
  playerAccentRing.rotation.x = -Math.PI / 2;
  playerAccentRing.position.y = 0.018;
  group.add(playerAccentRing);

  // Vòng vàng ánh kim nổi bật khi đang tới lượt người chơi này
  const activeRing = new THREE.Mesh(
    new THREE.RingGeometry(0.56, 0.68, 44),
    new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.65,
      metalness: 0.65,
      roughness: 0.22,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.94,
    })
  );
  activeRing.rotation.x = -Math.PI / 2;
  activeRing.position.y = 0.022;
  activeRing.visible = false;
  group.add(activeRing);

  const innerCyanGlow = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 36),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.16,
    })
  );
  innerCyanGlow.rotation.x = -Math.PI / 2;
  innerCyanGlow.position.y = 0.012;
  group.add(innerCyanGlow);

  // Hạt ánh sáng nhẹ xoay nổi quanh quân cờ đang tới lượt
  const particles = createTokenSparkleParticles(colorHex);
  group.add(particles);

  // Slot hình khối quân cờ: hiển thị ngay model chi tiết, tự thay thế bằng `token_*.glb` nếu có file
  const tokenVisualSlot = new THREE.Group();
  tokenVisualSlot.name = 'token_visual_slot';
  bodyGroup.add(tokenVisualSlot);

  const modelRoot = new THREE.Group();
  modelRoot.scale.setScalar(1.24);
  tokenVisualSlot.add(modelRoot);

  const tokenModelKey = TOKEN_TO_MODEL_KEY[tokenId];
  swapSlotWithGlbIfAvailable(tokenVisualSlot, tokenModelKey, {
    onDisposeFallback: disposeObject3D,
    isStillValid: () => Boolean(group.parent),
  });

  switch (tokenId) {
    case 'thuyen-rong': {
      // ======================================================================
      // THUYỀN RỒNG UỐN CONG CHẠM TRỔ (học theo Ảnh 2):
      // Thân thuyền cong hình bán nguyệt sơn son-xanh cobalt thếp vàng, băng ghế gỗ,
      // đầu rồng uốn cổ mềm mại, đuôi rồng vút cong & 3 cặp mái chèo gỗ hai bên.
      // ======================================================================
      const cobaltMat = new THREE.MeshStandardMaterial({
        color: 0x1d4ed8,
        roughness: 0.28,
        metalness: 0.22,
      });

      // Thân thuyền cong bán nguyệt dựng từ 7 khoang ván gỗ uốn cong dọc trục Z
      const hullSegs: Array<[number, number, number, number, number]> = [
        // [z, y, width, height, pitchX]
        [-0.42, 0.22, 0.14, 0.12, -0.52],
        [-0.3, 0.13, 0.23, 0.14, -0.26],
        [-0.15, 0.08, 0.3, 0.15, -0.08],
        [0.0, 0.07, 0.33, 0.15, 0],
        [0.15, 0.08, 0.3, 0.15, 0.08],
        [0.3, 0.13, 0.23, 0.14, 0.26],
        [0.42, 0.22, 0.14, 0.12, 0.52],
      ];
      for (let s = 0; s < hullSegs.length; s += 1) {
        const [hz, hy, hw, hh, pitch] = hullSegs[s];
        const seg = new THREE.Mesh(
          new THREE.BoxGeometry(hw, hh, 0.18),
          s === 0 || s === hullSegs.length - 1 ? cobaltMat : lacquerRedMat
        );
        seg.position.set(0, hy, hz);
        seg.rotation.x = pitch;
        seg.castShadow = true;
        modelRoot.add(seg);

        // Ốp viền thếp vàng + mạn sơn xanh rồng chạy cong hai bên
        for (const sx of [-1, 1]) {
          const rim = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.036, 0.18), goldMat);
          rim.position.set(sx * (hw / 2 + 0.01), hy + hh * 0.48, hz);
          rim.rotation.x = pitch;
          modelRoot.add(rim);
        }
      }

      // 3 băng ghế chèo bằng gỗ bên trong lòng thuyền (giống Ảnh 2)
      for (const bz of [-0.18, 0, 0.18]) {
        const bench = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.07), woodRichMat);
        bench.position.set(0, 0.18, bz);
        modelRoot.add(bench);
      }

      // ĐẦU RỒNG UỐN CONG TINH XẢO Ở MŨI (+Z): cổ cong vút sơn xanh-vàng, mõm, sừng & bờm rồng
      const neckCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.22, 0.42),
        new THREE.Vector3(0, 0.4, 0.54),
        new THREE.Vector3(0, 0.58, 0.5),
        new THREE.Vector3(0, 0.62, 0.6),
      ]);
      const curvedNeck = new THREE.Mesh(
        new THREE.TubeGeometry(neckCurve, 14, 0.068, 10, false),
        cobaltMat
      );
      curvedNeck.castShadow = true;
      modelRoot.add(curvedNeck);

      const neckGoldScale = new THREE.Mesh(
        new THREE.TubeGeometry(neckCurve, 12, 0.035, 8, false),
        goldMat
      );
      neckGoldScale.position.z = 0.035;
      modelRoot.add(neckGoldScale);

      const dragonHead = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 12), goldMat);
      dragonHead.scale.set(0.85, 0.8, 1.35);
      dragonHead.position.set(0, 0.62, 0.62);
      dragonHead.castShadow = true;
      modelRoot.add(dragonHead);

      const dragonJaw = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.045, 0.14), lacquerRedMat);
      dragonJaw.position.set(0, 0.54, 0.65);
      dragonJaw.rotation.x = 0.25;
      modelRoot.add(dragonJaw);

      const eyeMat = new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfacc15,
        emissiveIntensity: 0.95,
      });
      for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), eyeMat);
        eye.position.set(sx * 0.078, 0.65, 0.64);
        modelRoot.add(eye);

        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.15, 6), goldMat);
        horn.position.set(sx * 0.055, 0.74, 0.54);
        horn.rotation.x = -0.68;
        horn.rotation.z = -sx * 0.25;
        modelRoot.add(horn);
      }

      const mane = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 6), lacquerRedMat);
      mane.position.set(0, 0.58, 0.45);
      mane.rotation.x = -0.75;
      modelRoot.add(mane);

      // ĐUÔI RỒNG UỐN VÚT Ở LÁI THUYỀN (-Z)
      const tailCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.22, -0.42),
        new THREE.Vector3(0, 0.42, -0.53),
        new THREE.Vector3(0, 0.58, -0.46),
      ]);
      const curvedTail = new THREE.Mesh(
        new THREE.TubeGeometry(tailCurve, 12, 0.048, 8, false),
        goldMat
      );
      curvedTail.castShadow = true;
      modelRoot.add(curvedTail);

      const tailCrest = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.22, 6), lacquerRedMat);
      tailCrest.position.set(0, 0.62, -0.45);
      tailCrest.rotation.x = 0.25;
      modelRoot.add(tailCrest);

      // 3 CẶP MÁI CHÈO GỖ HAI BÊN MẠN THUYỀN (giống Ảnh 2)
      for (const oz of [-0.2, 0.0, 0.2]) {
        for (const sx of [-1, 1]) {
          const oar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.36, 6), woodRichMat);
          oar.position.set(sx * 0.24, 0.16, oz);
          oar.rotation.z = sx * 1.05;
          oar.rotation.y = sx * 0.28;
          oar.castShadow = true;
          modelRoot.add(oar);

          const blade = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.018, 0.055), goldMat);
          blade.position.set(sx * 0.37, 0.06, oz - 0.04);
          blade.rotation.z = sx * 0.42;
          modelRoot.add(blade);
        }
      }
      break;
    }

    case 'xe-may': {
      // ======================================================================
      // XE MÁY VESPA CỔ ĐIỂN BO TRÒN SƠN BÓNG (học theo Ảnh 1):
      // Cốp bầu tròn, yếm cong, chắn bùn cong, yên da bo tròn, gương chiếu hậu,
      // đèn pha tròn, đèn hậu đỏ & biển số trắng gọn nét!
      // ======================================================================
      const vespaPaintMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(colorHex),
        roughness: 0.18,
        metalness: 0.22,
        clearcoat: 0.92,
        clearcoatRoughness: 0.12,
      });
      const leatherSeatMat = new THREE.MeshStandardMaterial({
        color: 0x3b1f14,
        roughness: 0.58,
      });

      const wheelGeo = new THREE.CylinderGeometry(0.155, 0.155, 0.1, 20);
      wheelGeo.rotateZ(Math.PI / 2);
      const hubGeo = new THREE.CylinderGeometry(0.088, 0.088, 0.106, 16);
      hubGeo.rotateZ(Math.PI / 2);

      // Hai bánh lốp cao su + mâm chrome chạm đúng mặt đường nhựa
      for (const wz of [-0.25, 0.27]) {
        const wheel = new THREE.Mesh(wheelGeo, tireMat);
        wheel.position.set(0, 0.155, wz);
        wheel.castShadow = true;
        modelRoot.add(wheel);

        const rim = new THREE.Mesh(hubGeo, chromeMat);
        rim.position.set(0, 0.155, wz);
        modelRoot.add(rim);
      }

      // Sàn để chân bo tròn nối giữa phần đầu và đuôi Vespa
      const floorboard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.36), vespaPaintMat);
      floorboard.position.set(0, 0.18, 0.02);
      floorboard.castShadow = true;
      modelRoot.add(floorboard);

      // Thân cốp sau bầu tròn đặc trưng của Vespa (2 bầu cốp trái-phải + lưng cong)
      const rearMainBody = new THREE.Mesh(new THREE.SphereGeometry(0.185, 18, 14), vespaPaintMat);
      rearMainBody.scale.set(0.95, 0.88, 1.48);
      rearMainBody.position.set(0, 0.32, -0.18);
      rearMainBody.castShadow = true;
      modelRoot.add(rearMainBody);

      for (const sx of [-1, 1]) {
        const sideCowl = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 12), vespaPaintMat);
        sideCowl.scale.set(0.62, 0.85, 1.45);
        sideCowl.position.set(sx * 0.125, 0.31, -0.2);
        sideCowl.castShadow = true;
        modelRoot.add(sideCowl);
      }

      // Yên da bo tròn màu nâu tối
      const seat = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.22, 8, 14), leatherSeatMat);
      seat.rotation.x = Math.PI / 2;
      seat.scale.set(1.15, 1, 0.65);
      seat.position.set(0, 0.5, -0.13);
      seat.castShadow = true;
      modelRoot.add(seat);

      // Baga chrome sau xe + đèn hậu đỏ phát sáng + biển số trắng mini (giống Ảnh 1!)
      const rearRack = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.014, 8, 16, Math.PI), chromeMat);
      rearRack.rotation.x = Math.PI / 2;
      rearRack.rotation.z = Math.PI;
      rearRack.position.set(0, 0.46, -0.36);
      modelRoot.add(rearRack);

      const tailLight = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.055, 0.03),
        new THREE.MeshStandardMaterial({
          color: 0xf43f5e,
          emissive: 0xe11d48,
          emissiveIntensity: 0.9,
        })
      );
      tailLight.position.set(0, 0.38, -0.45);
      modelRoot.add(tailLight);

      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.015), lightMat);
      plate.position.set(0, 0.27, -0.44);
      plate.rotation.x = 0.2;
      modelRoot.add(plate);

      // Yếm trước uốn cong + chắn bùn cong ôm bánh trước
      const legShield = new THREE.Mesh(
        new THREE.CylinderGeometry(0.155, 0.165, 0.44, 16, 1, true, -Math.PI * 0.42, Math.PI * 0.84),
        vespaPaintMat
      );
      legShield.position.set(0, 0.4, 0.16);
      legShield.rotation.x = -0.22;
      legShield.castShadow = true;
      modelRoot.add(legShield);

      const frontFender = new THREE.Mesh(
        new THREE.SphereGeometry(0.175, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
        vespaPaintMat
      );
      frontFender.scale.set(0.66, 0.72, 1.1);
      frontFender.position.set(0, 0.2, 0.27);
      frontFender.castShadow = true;
      modelRoot.add(frontFender);

      // Đầu đèn + tay lái chrome cong + 2 gương chiếu hậu tròn
      const headCowling = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 12), vespaPaintMat);
      headCowling.scale.set(1.25, 0.82, 0.95);
      headCowling.position.set(0, 0.65, 0.2);
      headCowling.castShadow = true;
      modelRoot.add(headCowling);

      const handlebar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.022, 0.022, 0.44, 10),
        chromeMat
      );
      handlebar.rotation.z = Math.PI / 2;
      handlebar.position.set(0, 0.65, 0.18);
      modelRoot.add(handlebar);

      for (const sx of [-1, 1]) {
        const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.09, 8), tireMat);
        grip.rotation.z = Math.PI / 2;
        grip.position.set(sx * 0.22, 0.65, 0.18);
        modelRoot.add(grip);

        const mirrorStem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 6), chromeMat);
        mirrorStem.position.set(sx * 0.18, 0.73, 0.19);
        mirrorStem.rotation.z = -sx * 0.25;
        modelRoot.add(mirrorStem);

        const mirror = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), chromeMat);
        mirror.scale.set(1, 1, 0.45);
        mirror.position.set(sx * 0.21, 0.8, 0.19);
        modelRoot.add(mirror);
      }

      const headlight = new THREE.Mesh(
        new THREE.SphereGeometry(0.072, 14, 12),
        new THREE.MeshStandardMaterial({
          color: 0xfffbeb,
          emissive: 0xfde047,
          emissiveIntensity: 0.9,
          roughness: 0.16,
        })
      );
      headlight.position.set(0, 0.65, 0.28);
      modelRoot.add(headlight);
      break;
    }

    case 'non-la': {
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 0.48, 16), primaryMat);
      torso.position.y = 0.24;
      torso.castShadow = true;
      modelRoot.add(torso);

      const hatCone = new THREE.Mesh(
        new THREE.ConeGeometry(0.42, 0.32, 24),
        new THREE.MeshStandardMaterial({
          color: 0xfde68a,
          roughness: 0.55,
          metalness: 0.04,
        })
      );
      hatCone.position.y = 0.62;
      hatCone.castShadow = true;
      modelRoot.add(hatCone);

      const band = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.032, 10, 24), lacquerRedMat);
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
          emissiveIntensity: 0.4,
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

  return { group, bodyGroup, activeRing, particles };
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
 * Cây xanh nhiều tầng tự nhiên (học theo 2 ảnh mẫu — BỎ HẲN tán cầu to đơn điệu):
 * - Thân cây có gốc bạnh + 4 cành nhánh tỏa cong + 20 cụm tán lá nhỏ xếp chồng lệch nhau
 *   theo 4 sắc độ xanh tự nhiên (đổ bóng lốm đốm xuyên kẽ lá xuống mặt đường).
 * - Hỗ trợ tự thay thế bằng `tree.glb` nếu người dùng thả file vào `public/models/`.
 */
function createLushVietnameseTree(
  trunkGeo: THREE.CylinderGeometry,
  branchGeo: THREE.CylinderGeometry,
  planterGeo: THREE.BoxGeometry,
  leafClumpGeo: THREE.IcosahedronGeometry,
  trunkMat: THREE.MeshStandardMaterial,
  planterMat: THREE.MeshStandardMaterial,
  foliageMats: THREE.MeshStandardMaterial[],
  flamboyantMat: THREE.MeshStandardMaterial,
  variantIdx: number,
  scale = 1
): THREE.Group {
  const tree = new THREE.Group();

  const planter = new THREE.Mesh(planterGeo, planterMat);
  planter.position.y = 0.08;
  planter.receiveShadow = true;
  tree.add(planter);

  const treeVisualSlot = new THREE.Group();
  treeVisualSlot.name = 'tree_visual_slot';
  tree.add(treeVisualSlot);

  swapSlotWithGlbIfAvailable(treeVisualSlot, 'tree', {
    onDisposeFallback: () => {
      // Geometry/material dùng chung toàn cảnh -> chỉ tháo khỏi slot
    },
    yOffset: 0.12,
    isStillValid: () => Boolean(tree.parent),
  });

  // Thân chính vững + 4 cành nhánh tỏa hướng tự nhiên
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 1.02;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  treeVisualSlot.add(trunk);

  const branchAngles = [0.25, 1.85, 3.45, 5.05];
  for (let b = 0; b < branchAngles.length; b += 1) {
    const a = branchAngles[b];
    const br = new THREE.Mesh(branchGeo, trunkMat);
    br.position.set(Math.cos(a) * 0.3, 1.62 + (b % 2) * 0.14, Math.sin(a) * 0.3);
    br.rotation.z = -Math.cos(a) * 0.62;
    br.rotation.x = Math.sin(a) * 0.62;
    br.castShadow = true;
    treeVisualSlot.add(br);
  }

  // 20 cụm tán lá nhỏ xếp chồng lệch nhau tạo vòm lá rậm rạp thoáng kẽ nắng (giống Ảnh 1 & Ảnh 2)
  const isFlamboyant = variantIdx % 5 === 2;
  const canopyOffsets: Array<[number, number, number, number, number]> = [
    // [x, y, z, scaleXZ, matIdx (0=đậm, 1=trung, 2=sáng, 3=ngọn nắng)]
    [-0.74, 1.98, 0.32, 0.42, 0],
    [0.72, 2.02, -0.28, 0.44, 0],
    [0.24, 1.96, 0.72, 0.4, 0],
    [-0.28, 2.0, -0.68, 0.42, 0],
    [-0.64, 2.08, -0.44, 0.38, 0],
    [0.62, 2.06, 0.46, 0.38, 1],
    [-0.36, 2.18, 0.48, 0.46, 1],
    [0.42, 2.22, -0.42, 0.46, 1],
    [-0.48, 2.26, -0.14, 0.48, 1],
    [0.14, 2.24, 0.38, 0.45, 1],
    [0.48, 2.28, 0.16, 0.44, 2],
    [-0.12, 2.32, -0.44, 0.46, 2],
    [0.02, 2.46, 0.04, 0.52, 2],
    [-0.56, 2.48, 0.18, 0.38, 2],
    [0.54, 2.46, -0.12, 0.38, 2],
    [0.18, 2.58, 0.32, 0.4, 2],
    [-0.24, 2.62, -0.26, 0.4, 3],
    [0.32, 2.66, 0.12, 0.36, 3],
    [-0.28, 2.74, 0.14, 0.35, 3],
    [0.06, 2.86, -0.06, 0.38, 3],
  ];

  for (let i = 0; i < canopyOffsets.length; i += 1) {
    const [cx, cy, cz, s, mIdx] = canopyOffsets[i];
    const mat =
      isFlamboyant && mIdx === 3
        ? flamboyantMat
        : foliageMats[Math.min(mIdx, foliageMats.length - 1)];
    const puff = new THREE.Mesh(leafClumpGeo, mat);
    puff.position.set(cx, cy, cz);
    puff.scale.set(s * 1.15, s * 0.78, s * 1.12);
    puff.rotation.set(i * 0.7, i * 1.1, i * 0.4);
    puff.castShadow = true;
    puff.receiveShadow = true;
    treeVisualSlot.add(puff);
  }

  tree.rotation.y = (variantIdx * 1.37) % (Math.PI * 2);
  tree.scale.setScalar(scale);
  return tree;
}

/** Cột đèn cổ điển Hà Nội sơn xanh đậm có tay đèn uốn cong & đèn lồng lục giác phát sáng vàng ấm (giống Ảnh 1 & 2) */
function createHanoiHeritageLamp(
  baseGeo: THREE.CylinderGeometry,
  poleGeo: THREE.CylinderGeometry,
  scrollArmGeo: THREE.TubeGeometry,
  lanternGlassGeo: THREE.CylinderGeometry,
  lanternCapGeo: THREE.ConeGeometry,
  ironMat: THREE.MeshStandardMaterial,
  globeMat: THREE.MeshStandardMaterial
): THREE.Group {
  const lamp = new THREE.Group();
  const lampVisualSlot = new THREE.Group();
  lampVisualSlot.name = 'lamp_visual_slot';
  lamp.add(lampVisualSlot);

  swapSlotWithGlbIfAvailable(lampVisualSlot, 'lamp', {
    onDisposeFallback: () => {
      // Geometry/material dùng chung toàn cảnh -> chỉ tháo khỏi slot
    },
    isStillValid: () => Boolean(lamp.parent),
  });

  // Đế trụ gang đúc loe bậc cổ điển
  const base = new THREE.Mesh(baseGeo, ironMat);
  base.position.y = 0.3;
  base.castShadow = true;
  lampVisualSlot.add(base);

  const pole = new THREE.Mesh(poleGeo, ironMat);
  pole.position.y = 2.04;
  pole.castShadow = true;
  lampVisualSlot.add(pole);

  // Tay đèn cổ ngỗng uốn cong hướng ra lòng đường (-Z) + tay đối xứng ngắn phía vỉa hè
  const mainArm = new THREE.Mesh(scrollArmGeo, ironMat);
  mainArm.position.set(0, 3.55, 0);
  mainArm.castShadow = true;
  lampVisualSlot.add(mainArm);

  // Chao đèn lồng lục giác cổ điển treo rủ dưới đầu tay uốn cong (giống Ảnh 2!)
  const lanternBody = new THREE.Mesh(lanternGlassGeo, globeMat);
  lanternBody.position.set(0, 3.68, -0.78);
  lampVisualSlot.add(lanternBody);

  const lanternCap = new THREE.Mesh(lanternCapGeo, ironMat);
  lanternCap.position.set(0, 3.86, -0.78);
  lampVisualSlot.add(lanternCap);

  const lanternBottom = new THREE.Mesh(lanternCapGeo, ironMat);
  lanternBottom.rotation.x = Math.PI;
  lanternBottom.scale.set(0.65, 0.55, 0.65);
  lanternBottom.position.set(0, 3.52, -0.78);
  lampVisualSlot.add(lanternBottom);

  return lamp;
}

/** Cổng chào Phố Cổ Tam Quan (mái đao uốn cong, ngói âm dương, đèn lồng đỏ & hoành phi) */
function createOldQuarterArchway(
  title: string,
  subtitle: string,
  tileId: number,
  pickableMeshes: THREE.Object3D[]
): THREE.Group {
  const arch = new THREE.Group();
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    roughness: 0.42,
    metalness: 0.12,
  });
  const stonePlinthMat = new THREE.MeshStandardMaterial({
    color: 0xe7dfd1,
    roughness: 0.72,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xb45309,
    emissiveIntensity: 0.18,
    roughness: 0.28,
    metalness: 0.65,
  });
  const roofMat = createRoofMat('agedRed');

  // Cặp trụ gỗ sơn son đặt trên bệ đá hai bên đại lộ
  for (const pz of [-2.55, 2.55]) {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.62, 0.76), stonePlinthMat);
    plinth.position.set(0, 0.31, pz);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    arch.add(plinth);

    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 4.15, 12), pillarMat);
    pillar.position.set(0, 2.66, pz);
    pillar.castShadow = true;
    arch.add(pillar);

    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.14, 12), goldMat);
    ring.position.set(0, 4.55, pz);
    arch.add(ring);

    addHangingRedLantern(arch, 0, 4.22, pz + (pz > 0 ? -0.45 : 0.45), 1.35);
  }

  // Xà ngang gỗ sơn son thếp vàng bắc qua đại lộ
  const mainBeam = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.82, 5.85), pillarMat);
  mainBeam.position.set(0, 4.46, 0);
  mainBeam.castShadow = true;
  arch.add(mainBeam);

  const goldTrim = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.12, 5.95), goldMat);
  goldTrim.position.set(0, 4.04, 0);
  arch.add(goldTrim);

  // Hai tầng mái đao uốn cong lợp ngói âm dương phía trên cổng
  addCurvedPagodaRoof(arch, 4.86, 1.55, 6.25, 0.75, roofMat, goldMat);
  addCurvedPagodaRoof(arch, 5.54, 1.15, 3.65, 0.65, roofMat, goldMat);

  // Hoành phi chữ Việt cổ 2 mặt
  const signTex = createHeritageBannerTexture(title, subtitle, '#7f1d1d', '#fde047');
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.3 });

  const signFront = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.76), signMat);
  signFront.position.set(0.36, 4.48, 0);
  signFront.rotation.y = Math.PI / 2;
  signFront.userData.tileId = tileId;
  arch.add(signFront);
  pickableMeshes.push(signFront);

  const signBack = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.76), signMat);
  signBack.position.set(-0.36, 4.48, 0);
  signBack.rotation.y = -Math.PI / 2;
  arch.add(signBack);

  // Dây đèn lồng đỏ cam lễ hội vắt ngang phía trước cổng chào (giống Ảnh 2)
  for (let l = -2; l <= 2; l += 1) {
    const lz = l * 0.92;
    const sagY = 3.92 - (1 - Math.abs(l) / 3) * 0.2;
    addHangingRedLantern(arch, 0.38, sagY, lz, 0.92);
  }

  return arch;
}

/**
 * Khung cảnh Đô thị Phố Cổ Việt Nam Nắng Chiều Vàng Ấm:
 * - Hồ Hoàn Kiếm xanh ngọc có lá sen & Tháp Rùa 3 tầng mái đao uốn cong.
 * - Cổng chào Phố Cổ mái đao ngói âm dương tại Bắt Đầu (#0) & Yên Phụ (#20).
 * - Vỉa hè gạch block, gờ đá, hàng rào sắt thấp kiểu đô thị, cột đèn cổ điển Hà Nội,
 *   cây đa / cây phượng vĩ đa tầng rậm rạp & dãy nhà phố cổ 2 bên đại lộ.
 */
function createCityEnvironment(pickableMeshes: THREE.Object3D[]): THREE.Group {
  const env = new THREE.Group();

  const parkGrassTex = getParkGrassTexture();
  const parkWalkwayMat = createSidewalkPbrMaterial(10, 10, 0xd0c7b8);

  // Mặt nền thành phố mở rộng
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 180),
    new THREE.MeshStandardMaterial({
      map: parkGrassTex,
      color: 0xcfe8c8,
      roughness: 0.94,
    })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  env.add(ground);

  // ==========================================================================
  // CÔNG VIÊN TRUNG TÂM & HỒ HOÀN KIẾM / THÁP RÙA ([-14.3 .. +14.3])
  // ==========================================================================
  const parkSpan = 28.6;
  const parkLawn = new THREE.Mesh(
    new THREE.BoxGeometry(parkSpan, SIDEWALK_Y, parkSpan),
    new THREE.MeshStandardMaterial({
      map: parkGrassTex,
      roughness: 0.9,
      metalness: 0.02,
    })
  );
  parkLawn.position.y = SIDEWALK_Y / 2;
  parkLawn.receiveShadow = true;
  env.add(parkLawn);

  const parkWalkway = new THREE.Mesh(
    new THREE.BoxGeometry(parkSpan - 2.2, 0.04, parkSpan - 2.2),
    parkWalkwayMat
  );
  parkWalkway.position.y = SIDEWALK_Y + 0.02;
  parkWalkway.receiveShadow = true;
  env.add(parkWalkway);

  const innerGrass = new THREE.Mesh(
    new THREE.BoxGeometry(parkSpan - 4.4, 0.05, parkSpan - 4.4),
    new THREE.MeshStandardMaterial({
      map: parkGrassTex,
      color: 0xeaf8e2,
      roughness: 0.88,
    })
  );
  innerGrass.position.y = SIDEWALK_Y + 0.035;
  innerGrass.receiveShadow = true;
  env.add(innerGrass);

  // Bờ kè đá cổ kính quanh mặt Hồ Hoàn Kiếm
  const stoneEmbankmentMat = new THREE.MeshStandardMaterial({
    color: 0xe7dfd1,
    roughness: 0.74,
    metalness: 0.04,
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

  const bollardGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.44, 8);
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    const bollard = new THREE.Mesh(bollardGeo, stoneEmbankmentMat);
    bollard.position.set(Math.cos(a) * 9.3, SIDEWALK_Y + 0.28, Math.sin(a) * 9.3);
    bollard.castShadow = true;
    env.add(bollard);
  }

  // Mặt nước hồ xanh ngọc ánh nắng chiều + cụm lá sen & hoa sen hồng
  const lakeTex = createLotusLakeTexture();
  const lake = new THREE.Mesh(
    new THREE.CylinderGeometry(8.8, 8.8, 0.08, 44),
    new THREE.MeshStandardMaterial({
      map: lakeTex,
      roughness: 0.14,
      metalness: 0.45,
    })
  );
  lake.position.y = SIDEWALK_Y + 0.06;
  lake.receiveShadow = true;
  env.add(lake);

  const lotusPadMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.75 });
  const lotusBloomMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.55 });
  for (let l = 0; l < 10; l += 1) {
    const a = (l / 10) * Math.PI * 2 + 0.3;
    const r = 4.4 + (l % 3) * 1.25;
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.03, 12), lotusPadMat);
    pad.position.set(Math.cos(a) * r, SIDEWALK_Y + 0.11, Math.sin(a) * r);
    env.add(pad);
    if (l % 2 === 0) {
      const bloom = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.18, 6), lotusBloomMat);
      bloom.position.set(Math.cos(a) * r, SIDEWALK_Y + 0.2, Math.sin(a) * r);
      env.add(bloom);
    }
  }

  // Đảo cỏ giữa hồ + Tháp Rùa 3 tầng mái đao uốn cong cổ kính
  const islandRim = new THREE.Mesh(
    new THREE.TorusGeometry(2.65, 0.18, 8, 24),
    stoneEmbankmentMat
  );
  islandRim.rotation.x = Math.PI / 2;
  islandRim.position.y = SIDEWALK_Y + 0.2;
  env.add(islandRim);

  const island = new THREE.Mesh(
    new THREE.CylinderGeometry(2.45, 2.75, 0.38, 24),
    new THREE.MeshStandardMaterial({ map: parkGrassTex, color: 0xdff5d8, roughness: 0.85 })
  );
  island.position.y = SIDEWALK_Y + 0.2;
  island.receiveShadow = true;
  env.add(island);

  const towerWallMat = createWallMat('ochre');
  const towerRoofMat = createRoofMat('agedRed');
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    metalness: 0.55,
    roughness: 0.35,
  });
  const archDoorMat = new THREE.MeshStandardMaterial({ color: 0x3b1d12, roughness: 0.72 });

  const tFloor1 = new THREE.Mesh(new THREE.BoxGeometry(1.96, 1.4, 1.96), towerWallMat);
  tFloor1.position.y = SIDEWALK_Y + 1.02;
  tFloor1.castShadow = true;
  tFloor1.receiveShadow = true;
  env.add(tFloor1);

  for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.76, 0.06), archDoorMat);
    door.position.set(Math.sin(angle) * 0.99, SIDEWALK_Y + 0.72, Math.cos(angle) * 0.99);
    door.rotation.y = angle;
    env.add(door);
  }
  addCurvedPagodaRoof(env, SIDEWALK_Y + 1.7, 2.34, 2.34, 0.44, towerRoofMat, goldTrimMat);

  const tFloor2 = new THREE.Mesh(new THREE.BoxGeometry(1.36, 1.06, 1.36), towerWallMat);
  tFloor2.position.y = SIDEWALK_Y + 2.52;
  tFloor2.castShadow = true;
  env.add(tFloor2);
  addCurvedPagodaRoof(env, SIDEWALK_Y + 3.04, 1.68, 1.68, 0.4, towerRoofMat, goldTrimMat);

  const tFloor3 = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.74, 0.86), towerWallMat);
  tFloor3.position.y = SIDEWALK_Y + 3.64;
  tFloor3.castShadow = true;
  env.add(tFloor3);
  addCurvedPagodaRoof(env, SIDEWALK_Y + 4.0, 1.12, 1.12, 0.48, towerRoofMat, goldTrimMat);

  // ==========================================================================
  // 2 CỔNG CHÀO PHỐ CỔ TAM QUAN (Ô #0 HOÀN KIẾM - BẮT ĐẦU & Ô #20 YÊN PHỤ)
  // ==========================================================================
  const goArch = createOldQuarterArchway('BẮT ĐẦU', 'HOÀN KIẾM • +200TR', 0, pickableMeshes);
  goArch.position.set(16.0, 0, ROAD_CENTER);
  env.add(goArch);

  const northArch = createOldQuarterArchway('PHỐ CỔ', 'YÊN PHỤ • ĐỖ XE', 20, pickableMeshes);
  northArch.position.set(-16.0, 0, -ROAD_CENTER);
  northArch.rotation.y = Math.PI;
  env.add(northArch);

  // ==========================================================================
  // 3 CÔNG TRÌNH GÓC KIẾN TRÚC VIỆT NAM (#10 NHÀ TÙ, #20 ĐỖ XE, #30 VÀO TÙ)
  // ==========================================================================
  const cornerLotOffset = 15.9;
  const cornerRoofRed = createRoofMat('agedRed');
  const cornerRoofJade = createRoofMat('jade');

  // Ô #10: Nhà Tù Hỏa Lò phong cách tường vàng nghệ - mái ngói đỏ
  const jailGroup = new THREE.Group();
  jailGroup.position.set(-cornerLotOffset, SIDEWALK_Y, cornerLotOffset);
  const jailBody = new THREE.Mesh(
    new THREE.BoxGeometry(2.58, 2.55, 2.58),
    createWallMat('terracottaWall')
  );
  jailBody.position.y = 1.28;
  jailBody.castShadow = true;
  jailBody.receiveShadow = true;
  jailBody.userData.tileId = 10;
  jailGroup.add(jailBody);
  pickableMeshes.push(jailBody);

  addVietnameseGableRoof(jailGroup, 0, 2.54, 0, 2.66, 2.66, 0.62, cornerRoofRed, stoneEmbankmentMat);
  const jailSignTex = createHeritageBannerTexture('NHÀ TÙ', 'THĂM TÙ', '#7c2d12', '#fde68a');
  const jailSign = new THREE.Mesh(
    new THREE.BoxGeometry(2.3, 0.72, 0.14),
    new THREE.MeshStandardMaterial({ map: jailSignTex, roughness: 0.35 })
  );
  jailSign.position.set(0, 3.38, 0.6);
  jailSign.rotation.y = -Math.PI / 4;
  jailSign.castShadow = true;
  jailGroup.add(jailSign);
  env.add(jailGroup);

  // Ô #20: Bãi Đỗ Xe Miễn Phí (Đình nghỉ mái ngói xanh ngọc + giàn hoa)
  const parkCorner = new THREE.Group();
  parkCorner.position.set(-cornerLotOffset, SIDEWALK_Y, -cornerLotOffset);
  const pPillarMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.5 });
  for (const [px, pz] of [
    [-1.08, -1.08],
    [1.08, -1.08],
    [-1.08, 1.08],
    [1.08, 1.08],
  ]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 2.45, 10), pPillarMat);
    col.position.set(px, 1.22, pz);
    col.castShadow = true;
    parkCorner.add(col);
  }
  addCurvedPagodaRoof(parkCorner, 2.42, 2.75, 2.75, 0.72, cornerRoofJade, goldTrimMat);
  const pHitRoof = new THREE.Mesh(
    new THREE.BoxGeometry(2.7, 0.3, 2.7),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  pHitRoof.position.y = 2.55;
  pHitRoof.userData.tileId = 20;
  parkCorner.add(pHitRoof);
  pickableMeshes.push(pHitRoof);

  const pSignTex = createHeritageBannerTexture('ĐỖ XE P', 'MIỄN PHÍ', '#0369a1', '#bae6fd');
  const pSign = new THREE.Mesh(
    new THREE.BoxGeometry(2.28, 0.72, 0.14),
    new THREE.MeshStandardMaterial({ map: pSignTex, roughness: 0.35 })
  );
  pSign.position.set(0, 3.42, 0);
  pSign.rotation.y = Math.PI / 4;
  pSign.castShadow = true;
  parkCorner.add(pSign);
  env.add(parkCorner);

  // Ô #30: Đồn Cảnh Sát (Vào Tù) kiến trúc thuộc địa xanh-kem
  const policeGroup = new THREE.Group();
  policeGroup.position.set(cornerLotOffset, SIDEWALK_Y, -cornerLotOffset);
  const policeBody = new THREE.Mesh(
    new THREE.BoxGeometry(2.58, 2.5, 2.58),
    createWallMat('cream')
  );
  policeBody.position.y = 1.25;
  policeBody.castShadow = true;
  policeBody.receiveShadow = true;
  policeBody.userData.tileId = 30;
  policeGroup.add(policeBody);
  pickableMeshes.push(policeBody);

  addVietnameseGableRoof(policeGroup, 0, 2.5, 0, 2.66, 2.66, 0.62, createRoofMat('imperialCrimson'), stoneEmbankmentMat);
  const policeSignTex = createHeritageBannerTexture('VÀO TÙ !', 'ĐI THẲNG', '#9f1239', '#fecdd3');
  const policeSign = new THREE.Mesh(
    new THREE.BoxGeometry(2.3, 0.72, 0.14),
    new THREE.MeshStandardMaterial({ map: policeSignTex, roughness: 0.35 })
  );
  policeSign.position.set(0, 3.38, 0);
  policeSign.rotation.y = -Math.PI * 0.75;
  policeSign.castShadow = true;
  policeGroup.add(policeSign);
  env.add(policeGroup);

  // ==========================================================================
  // VỈA HÈ GẠCH BLOCK PBR THẬT, TƯỜNG RÀO TRỤ ĐÁ CON TIỆN, ĐÈN CỔ ĐIỂN HÀ NỘI & CÂY 20 CỤM LÁ
  // ==========================================================================
  const sidewalkMat = createSidewalkPbrMaterial(18, 1, 0xd0c7b8);
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0xa89f92,
    roughness: 0.86,
    metalness: 0.0,
    envMapIntensity: 0.3,
  });
  const railingMat = new THREE.MeshStandardMaterial({
    color: 0x1b362f,
    metalness: 0.58,
    roughness: 0.36,
  });
  const stoneWallPillarMat = createWallMat('cream');
  const wallTileCapMat = createRoofMat('terracotta');

  // Shared Geometry & Material cho Cây xanh 20 cụm lá nhỏ xếp chồng lệch nhau
  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.25, 1.92, 8);
  const branchGeo = new THREE.CylinderGeometry(0.055, 0.11, 0.88, 6);
  const planterGeo = new THREE.BoxGeometry(0.92, 0.16, 0.92);
  const leafClumpGeo = new THREE.IcosahedronGeometry(0.74, 1);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5d391c, roughness: 0.94 });
  const planterMat = new THREE.MeshStandardMaterial({ color: 0x9a9184, roughness: 0.84 });
  const foliageMats = [
    new THREE.MeshStandardMaterial({ color: 0x1c4b27, roughness: 0.88 }), // Xanh rêu bóng râm
    new THREE.MeshStandardMaterial({ color: 0x2f6e34, roughness: 0.85 }), // Xanh tán giữa
    new THREE.MeshStandardMaterial({ color: 0x4b8f3e, roughness: 0.82 }), // Xanh tươi nắng chiều
    new THREE.MeshStandardMaterial({ color: 0x7ab450, roughness: 0.78 }), // Xanh vàng ngọn nắng
  ];
  const flamboyantMat = new THREE.MeshStandardMaterial({
    color: 0xd93822,
    emissive: 0x7c1d13,
    emissiveIntensity: 0.12,
    roughness: 0.74,
  });

  // Shared Geometry & Material cho Cột Đèn Cổ Điển Hà Nội tay uốn cong treo đèn lồng lục giác
  const lampBaseGeo = new THREE.CylinderGeometry(0.11, 0.2, 0.6, 10);
  const lampPoleGeo = new THREE.CylinderGeometry(0.052, 0.088, 3.45, 10);
  const lampScrollCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.34, -0.22),
    new THREE.Vector3(0, 0.48, -0.58),
    new THREE.Vector3(0, 0.35, -0.78),
  ]);
  const lampScrollArmGeo = new THREE.TubeGeometry(lampScrollCurve, 14, 0.032, 8, false);
  const lampGlassGeo = new THREE.CylinderGeometry(0.13, 0.095, 0.24, 6);
  const lampCapGeo = new THREE.ConeGeometry(0.16, 0.12, 6);
  const lampIronMat = new THREE.MeshStandardMaterial({
    color: 0x1a332d,
    metalness: 0.64,
    roughness: 0.32,
  });
  const lampGlobeMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfcd34d,
    emissiveIntensity: 0.95,
    roughness: 0.18,
  });

  // Dãy nhà nền Phố Cổ Việt Nam phía ngoài đại lộ
  const bgWallMats: THREE.MeshStandardMaterial[] = [
    createWallMat('ochre'),
    createWallMat('cream'),
    createWallMat('apricot'),
    createWallMat('colonialGold'),
    createWallMat('sage'),
  ];
  const bgRoofMats: THREE.MeshStandardMaterial[] = [
    createRoofMat('terracotta'),
    createRoofMat('agedRed'),
    createRoofMat('jade'),
  ];
  const bgShutterMat = new THREE.MeshStandardMaterial({
    map: getWoodenShutterWindowTexture(true),
    roughness: 0.36,
    metalness: 0.12,
  });
  const bgTrimMat = new THREE.MeshStandardMaterial({
    color: 0xdccfb8,
    roughness: 0.74,
    metalness: 0.0,
    envMapIntensity: 0.35,
  });

  const roadPbrMaps = getAsphaltPbrSurfaceMaps();
  const asphaltFillMat = new THREE.MeshStandardMaterial({
    map: getApproachAsphaltTexture(),
    roughnessMap: roadPbrMaps.roughnessMap,
    ...(roadPbrMaps.normalMap
      ? { normalMap: roadPbrMaps.normalMap, normalScale: new THREE.Vector2(0.75, 0.75) }
      : roadPbrMaps.bumpMap
        ? { bumpMap: roadPbrMaps.bumpMap, bumpScale: 0.045 }
        : {}),
    color: 0x525861,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.22,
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

      const dashLine = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.15), yellowDashMat);
      dashLine.rotation.x = -Math.PI / 2;
      dashLine.position.set(sideSign * 16.35, ROAD_Y + 0.008, ROAD_CENTER);
      sideGroup.add(dashLine);
    }

    // Vỉa hè gạch block trong & gờ đá viền đường
    const innerSw = new THREE.Mesh(new THREE.BoxGeometry(36.6, SIDEWALK_Y, 1.05), sidewalkMat);
    innerSw.position.set(0, SIDEWALK_Y / 2, ROAD_CENTER - 2.62);
    innerSw.receiveShadow = true;
    sideGroup.add(innerSw);

    const innerCurb = new THREE.Mesh(new THREE.BoxGeometry(36.6, SIDEWALK_Y + 0.04, 0.18), curbMat);
    innerCurb.position.set(0, SIDEWALK_Y / 2, ROAD_CENTER - 2.13);
    innerCurb.receiveShadow = true;
    sideGroup.add(innerCurb);

    // Vỉa hè gạch block ngoài & gờ đá viền đường
    const outerSw = new THREE.Mesh(new THREE.BoxGeometry(45.2, SIDEWALK_Y, 1.75), sidewalkMat);
    outerSw.position.set(0, SIDEWALK_Y / 2, ROAD_CENTER + 2.96);
    outerSw.receiveShadow = true;
    sideGroup.add(outerSw);

    const outerCurb = new THREE.Mesh(new THREE.BoxGeometry(45.2, SIDEWALK_Y + 0.04, 0.18), curbMat);
    outerCurb.position.set(0, SIDEWALK_Y / 2, ROAD_CENTER + 2.13);
    outerCurb.receiveShadow = true;
    sideGroup.add(outerCurb);

    // Hàng rào sắt thấp sát mép đường + Tường rào trụ đá con tiện mũ ngói phía trong vỉa hè ngoài (giống Ảnh 1 & Ảnh 2)
    for (let r = 0; r < 9; r += 1) {
      const rx = -12.8 + r * TILE_LEN;
      // 1. Lan can sắt thấp thanh mảnh sát mép vỉa hè ngoài (giống Ảnh 1)
      const railTop = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.042, 0.042), railingMat);
      railTop.position.set(rx, SIDEWALK_Y + 0.44, ROAD_CENTER + 2.26);
      sideGroup.add(railTop);

      const railMid = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.028, 0.028), railingMat);
      railMid.position.set(rx, SIDEWALK_Y + 0.22, ROAD_CENTER + 2.26);
      sideGroup.add(railMid);

      for (const px of [-1.15, 0, 1.15]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.48, 6), railingMat);
        post.position.set(rx + px, SIDEWALK_Y + 0.24, ROAD_CENTER + 2.26);
        post.castShadow = true;
        sideGroup.add(post);
      }

      // 2. Tường rào trụ đá đội mũ ngói đỏ + chấn song sắt kiểu biệt thự phố cổ dọc mép sau vỉa hè (giống Ảnh 1 & 2)
      const wallZ = ROAD_CENTER + 3.82;
      const stonePillar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.96, 0.32), stoneWallPillarMat);
      stonePillar.position.set(rx - TILE_LEN / 2, SIDEWALK_Y + 0.48, wallZ);
      stonePillar.castShadow = true;
      stonePillar.receiveShadow = true;
      sideGroup.add(stonePillar);

      const pillarCap = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.16, 4), wallTileCapMat);
      pillarCap.rotation.y = Math.PI / 4;
      pillarCap.position.set(rx - TILE_LEN / 2, SIDEWALK_Y + 1.03, wallZ);
      sideGroup.add(pillarCap);

      const wallBase = new THREE.Mesh(new THREE.BoxGeometry(TILE_LEN - 0.32, 0.32, 0.18), stoneWallPillarMat);
      wallBase.position.set(rx, SIDEWALK_Y + 0.16, wallZ);
      wallBase.receiveShadow = true;
      sideGroup.add(wallBase);

      const ironPanelTop = new THREE.Mesh(new THREE.BoxGeometry(TILE_LEN - 0.34, 0.04, 0.04), railingMat);
      ironPanelTop.position.set(rx, SIDEWALK_Y + 0.84, wallZ);
      sideGroup.add(ironPanelTop);

      for (let pk = -3; pk <= 3; pk += 1) {
        const picket = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.54, 5), railingMat);
        picket.position.set(rx + pk * 0.36, SIDEWALK_Y + 0.58, wallZ);
        sideGroup.add(picket);
      }
    }

    // Cây xanh 20 cụm lá & Cột đèn cổ điển Hà Nội tay uốn cong xen kẽ
    for (let i = 0; i < 9; i += 1) {
      const tx = -12.8 + i * TILE_LEN;
      if (i % 2 === 0) {
        const lamp = createHanoiHeritageLamp(
          lampBaseGeo,
          lampPoleGeo,
          lampScrollArmGeo,
          lampGlassGeo,
          lampCapGeo,
          lampIronMat,
          lampGlobeMat
        );
        lamp.position.set(tx, SIDEWALK_Y, ROAD_CENTER + 2.58);
        sideGroup.add(lamp);
      } else {
        const tree = createLushVietnameseTree(
          trunkGeo,
          branchGeo,
          planterGeo,
          leafClumpGeo,
          trunkMat,
          planterMat,
          foliageMats,
          flamboyantMat,
          i + sIdx * 2,
          0.98 + ((i + sIdx) % 3) * 0.1
        );
        tree.position.set(tx, SIDEWALK_Y, ROAD_CENTER + 3.05);
        sideGroup.add(tree);
      }

      if (i % 3 === 1) {
        const parkTree = createLushVietnameseTree(
          trunkGeo,
          branchGeo,
          planterGeo,
          leafClumpGeo,
          trunkMat,
          planterMat,
          foliageMats,
          flamboyantMat,
          i + sIdx + 1,
          1.18
        );
        parkTree.position.set(tx, SIDEWALK_Y, 12.1);
        sideGroup.add(parkTree);
      }
    }

    // Dãy nhà nền Phố Cổ Việt Nam (mái ngói đỏ, cửa chớp xanh, mái hiên & đèn lồng đỏ)
    for (let b = 0; b < 7; b += 1) {
      const bx = -12.6 + b * 4.2;
      const floors = 3 + ((b * 5 + sIdx * 3) % 4); // 3..6 tầng phố cổ đa dạng
      const bh = 1.2 + floors * 1.15;
      const bw = 3.25 + ((b + sIdx) % 2) * 0.45;
      const bd = 3.1;
      const bz = ROAD_CENTER + 6.45;

      const wallMat = bgWallMats[(b + sIdx * 2) % bgWallMats.length];
      const roofMat = bgRoofMats[(b + sIdx) % bgRoofMats.length];

      const block = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), wallMat);
      block.position.set(bx, bh / 2, bz);
      block.castShadow = true;
      block.receiveShadow = true;
      sideGroup.add(block);

      const cornice = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.16, 0.2, bd + 0.16), bgTrimMat);
      cornice.position.set(bx, bh + 0.08, bz);
      sideGroup.add(cornice);

      addVietnameseGableRoof(sideGroup, bx, bh + 0.16, bz, bw, bd, 0.95 + (b % 2) * 0.25, roofMat, bgTrimMat);

      // Mái hiên ngói & đèn lồng đỏ mặt tiền hướng vào đại lộ (-Z)
      const groundAwning = new THREE.Mesh(
        new THREE.BoxGeometry(bw * 0.88, 0.14, 0.48),
        roofMat
      );
      groundAwning.position.set(bx, 1.22, bz - bd / 2 - 0.2);
      groundAwning.rotation.x = -0.18;
      sideGroup.add(groundAwning);

      if (b % 2 === 0) {
        addHangingRedLantern(sideGroup, bx - bw * 0.28, 1.16, bz - bd / 2 - 0.36, 1.0);
        addHangingRedLantern(sideGroup, bx + bw * 0.28, 1.16, bz - bd / 2 - 0.36, 1.0);
      }

      // Cửa sổ chớp gỗ xanh ấm theo từng tầng
      const cols = 3;
      const colStep = (bw - 0.9) / (cols - 1);
      for (let f = 1; f < floors; f += 1) {
        const wy = 1.12 + f * 1.1;
        if (wy > bh - 0.45) break;
        for (let c = 0; c < cols; c += 1) {
          const wx = bx - (bw - 0.9) / 2 + c * colStep;
          const win = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.62, 0.06), bgShutterMat);
          win.position.set(wx, wy, bz - bd / 2 - 0.02);
          sideGroup.add(win);
        }
      }
    }

    env.add(sideGroup);
  }

  return env;
}

/** Dựng sẵn 40 ô đường phố Board Game 3D + viền màu phát sáng nhẹ + biển gỗ-vàng gọn + khung viền xây nhà */
export interface Tile3DNode {
  tileId: number;
  group: THREE.Group;
  slabMesh: THREE.Mesh;
  topMaterial: THREE.MeshStandardMaterial;
  highlightMesh: THREE.Mesh;
  signGroup: THREE.Group | null;
  signFaceMaterial: THREE.MeshStandardMaterial | null;
  signFadeMaterials: THREE.MeshStandardMaterial[];
  buildingAnchor: THREE.Group;
  hotelStarMesh: THREE.Object3D | null;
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
  const roadPbrMaps = getAsphaltPbrSurfaceMaps();

  for (let id = 0; id < BOARD_TILES.length; id += 1) {
    const tile = BOARD_TILES[id];
    const layout = BOARD_3D_LAYOUTS[id];

    const tileGroup = new THREE.Group();
    tileGroup.position.copy(layout.center);
    tileGroup.rotation.y = layout.rotY;

    const sx = layout.isCorner ? CORNER_SPAN : TILE_LEN;
    const sz = layout.isCorner ? CORNER_SPAN : ROAD_WIDTH;

    const topTex = createBoardRoadTileTexture(tile, layout.isCorner);
    const topMaterial = new THREE.MeshStandardMaterial({
      map: topTex,
      roughnessMap: roadPbrMaps.roughnessMap,
      ...(roadPbrMaps.normalMap
        ? { normalMap: roadPbrMaps.normalMap, normalScale: new THREE.Vector2(0.75, 0.75) }
        : roadPbrMaps.bumpMap
          ? { bumpMap: roadPbrMaps.bumpMap, bumpScale: 0.045 }
          : {}),
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.22,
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

    // Khung chữ nhật 4 cạnh màu đậm phát sáng dịu (emissive 0.42 chống chói lóa, sắc nét trên nền nhựa tối)
    if (!layout.isCorner) {
      const accentHex = getTileAccentColor(tile);
      const glowBorderMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(accentHex),
        emissive: new THREE.Color(accentHex),
        emissiveIntensity: 0.42,
        roughness: 0.48,
        metalness: 0.0,
        envMapIntensity: 0.25,
      });

      const innerStrip = new THREE.Mesh(
        new THREE.BoxGeometry(sx - 0.14, 0.022, 0.085),
        glowBorderMat
      );
      innerStrip.position.set(0, ROAD_Y + 0.011, -sz / 2 + 0.11);
      tileGroup.add(innerStrip);

      const outerStrip = new THREE.Mesh(
        new THREE.BoxGeometry(sx - 0.14, 0.022, 0.085),
        glowBorderMat
      );
      outerStrip.position.set(0, ROAD_Y + 0.011, sz / 2 - 0.11);
      tileGroup.add(outerStrip);

      const frontDiv = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 0.02, sz - 0.22),
        glowBorderMat
      );
      frontDiv.position.set(-sx / 2 + 0.07, ROAD_Y + 0.01, 0);
      tileGroup.add(frontDiv);

      const backDiv = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 0.02, sz - 0.22),
        glowBorderMat
      );
      backDiv.position.set(sx / 2 - 0.07, ROAD_Y + 0.01, 0);
      tileGroup.add(backDiv);
    }

    const highlightMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(sx - 0.08, sz - 0.08),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.28,
      })
    );
    highlightMesh.rotation.x = -Math.PI / 2;
    highlightMesh.position.y = ROAD_Y + 0.016;
    highlightMesh.visible = false;
    tileGroup.add(highlightMesh);

    let signGroup: THREE.Group | null = null;
    let signFaceMaterial: THREE.MeshStandardMaterial | null = null;
    let signFadeMaterials: THREE.MeshStandardMaterial[] = [];
    let upgradeGlowGroup: THREE.Group | null = null;
    let upgradeGlowMat: THREE.MeshBasicMaterial | null = null;
    const buildingAnchor = new THREE.Group();

    if (!layout.isCorner) {
      // Biển báo gỗ sơn son viền vàng đỏ nằm gọn 100% trên vỉa hè trong, không che mặt tiền nhà
      const sign = createRoadsideSignMesh(tile);
      sign.group.position.set(1.18, SIDEWALK_Y, -2.48);
      tileGroup.add(sign.group);
      signGroup = sign.group;
      signFaceMaterial = sign.faceMaterial;
      signFadeMaterials = sign.fadeMaterials;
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
      signGroup,
      signFaceMaterial,
      signFadeMaterials,
      buildingAnchor,
      hotelStarMesh: null,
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
  node.signFaceMaterial.map = createHeritageRoadsideSignTexture(
    tile,
    ownerColor,
    isMortgaged
  );
  node.signFaceMaterial.needsUpdate = true;
  oldMap?.dispose();
}

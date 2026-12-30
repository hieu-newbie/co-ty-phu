import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { AVAILABLE_GLB_FILES } from 'virtual:models-manifest';
import type { PlayerTokenId } from '@shared/types';

// ============================================================================
// Quản lý tài nguyên Model 3D (.glb) với GLTFLoader:
// - Bảng ánh xạ rõ ràng cho nhà cấp 1–4, khách sạn, công trình, cây, đèn & 6 quân cờ.
// - Tải mỗi file `.glb` tối đa 1 lần, chuẩn hóa Box3 (đáy chạm y = 0, vừa khuôn viên,
//   bật castShadow + receiveShadow), lưu cache template và `clone()` cho mọi bản sao.
// - Fallback an toàn tuyệt đối: nếu file `.glb` chưa tồn tại hoặc lỗi định dạng, trả
//   về `null` mà không ném lỗi đỏ hay sập game.
// ============================================================================

export type ModelAssetKey =
  | 'house_1'
  | 'house_2'
  | 'house_3'
  | 'house_4'
  | 'hotel'
  | 'station'
  | 'electric'
  | 'water'
  | 'tax'
  | 'tree'
  | 'lamp'
  | 'token_bike'
  | 'token_boat'
  | 'token_hat'
  | 'token_crown'
  | 'token_lantern'
  | 'token_tophat';

export interface GlbModelSpec {
  fileName: string;
  targetHeight: number;
  maxWidth: number;
  maxDepth: number;
  /** Offset dọc trục Y sau khi đặt đáy model chạm y = 0 (mặc định 0) */
  yOffset?: number;
  /** Xoay trục Y mặc định nếu model hướng khác +Z (radian) */
  defaultRotY?: number;
}

export const GLB_MODEL_SPECS: Record<ModelAssetKey, GlbModelSpec> = {
  // Nhà cấp 1–4 & Khách sạn (nằm gọn trong lô đất 2.94m × 2.68m, tăng chiều cao rõ theo cấp)
  house_1: { fileName: 'house_1.glb', targetHeight: 2.85, maxWidth: 2.35, maxDepth: 2.15 },
  house_2: { fileName: 'house_2.glb', targetHeight: 4.0, maxWidth: 2.6, maxDepth: 2.25 },
  house_3: { fileName: 'house_3.glb', targetHeight: 5.2, maxWidth: 2.7, maxDepth: 2.3 },
  house_4: { fileName: 'house_4.glb', targetHeight: 6.4, maxWidth: 2.75, maxDepth: 2.35 },
  hotel: { fileName: 'hotel.glb', targetHeight: 8.6, maxWidth: 2.7, maxDepth: 2.35 },

  // Công trình đặc biệt tùy chọn
  station: { fileName: 'station.glb', targetHeight: 3.2, maxWidth: 2.7, maxDepth: 2.35 },
  electric: { fileName: 'electric.glb', targetHeight: 4.8, maxWidth: 2.45, maxDepth: 2.15 },
  water: { fileName: 'water.glb', targetHeight: 4.8, maxWidth: 2.4, maxDepth: 2.15 },
  tax: { fileName: 'tax.glb', targetHeight: 3.3, maxWidth: 2.55, maxDepth: 2.15 },

  // Cây xanh & trang trí đường phố
  tree: { fileName: 'tree.glb', targetHeight: 3.1, maxWidth: 2.1, maxDepth: 2.1 },
  lamp: { fileName: 'lamp.glb', targetHeight: 3.85, maxWidth: 1.15, maxDepth: 1.15 },

  // 6 Quân cờ 3D (đứng trực tiếp trên mặt đường nhựa)
  token_bike: { fileName: 'token_bike.glb', targetHeight: 0.96, maxWidth: 0.95, maxDepth: 1.15 },
  token_boat: { fileName: 'token_boat.glb', targetHeight: 0.92, maxWidth: 0.95, maxDepth: 1.2 },
  token_hat: { fileName: 'token_hat.glb', targetHeight: 0.96, maxWidth: 0.95, maxDepth: 0.95 },
  token_crown: { fileName: 'token_crown.glb', targetHeight: 0.85, maxWidth: 0.9, maxDepth: 0.9 },
  token_lantern: { fileName: 'token_lantern.glb', targetHeight: 0.96, maxWidth: 0.85, maxDepth: 0.85 },
  token_tophat: { fileName: 'token_tophat.glb', targetHeight: 0.92, maxWidth: 0.92, maxDepth: 0.92 },
};

export const TOKEN_TO_MODEL_KEY: Record<PlayerTokenId, ModelAssetKey> = {
  'xe-may': 'token_bike',
  'thuyen-rong': 'token_boat',
  'non-la': 'token_hat',
  'vuong-mien': 'token_crown',
  'den-long': 'token_lantern',
  'mu-ty-phu': 'token_tophat',
};

const availableGlbSet = new Set(
  AVAILABLE_GLB_FILES.map((name) => name.toLowerCase())
);

const gltfLoader = new GLTFLoader();
const templatePromiseCache = new Map<ModelAssetKey, Promise<THREE.Group | null>>();
const loadedTemplates = new Map<ModelAssetKey, THREE.Group>();
let cacheEpoch = 0;

/** Trả về URL cục bộ của file `.glb` tương thích cả local dev lẫn GitHub Pages (`/co-ty-phu/`) */
export function getModelAssetUrl(fileName: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}models/${fileName}`;
}

/** Kiểm tra file `.glb` có thực sự nằm trong `public/models/` không (tránh 404 khi thư mục trống) */
export function isGlbModelAvailable(key: ModelAssetKey): boolean {
  const spec = GLB_MODEL_SPECS[key];
  if (!spec) return false;
  return availableGlbSet.has(spec.fileName.toLowerCase());
}

/** Đánh dấu geometry/material dùng chung từ cache template để không bị giải phóng nhầm khi xóa 1 bản clone */
function markSharedAssets(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      if (mesh.geometry) {
        mesh.geometry.userData.sharedAsset = true;
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (mat) {
          mat.userData.sharedAsset = true;
        }
      }
    }
  });
}

/**
 * Chuẩn hóa mô hình `.glb` bằng `Box3`:
 * - Tính kích thước thực tế, co giãn đồng đều vừa khít `targetHeight`, `maxWidth`, `maxDepth`.
 * - Căn giữa trục X/Z quanh `(0, 0)` và đặt đáy model chạm chính xác mặt đất (`y = 0`).
 * - Bật `castShadow` & `receiveShadow` cho mọi mesh và chuẩn hóa vật liệu PBR (`SRGBColorSpace`, `envMapIntensity`).
 */
export function normalizeGlbModel(
  rawScene: THREE.Object3D,
  spec: GlbModelSpec
): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.name = `glb_${spec.fileName}`;

  if (spec.defaultRotY) {
    rawScene.rotation.y += spec.defaultRotY;
  }

  // Bật bóng đổ & chuẩn hóa vật liệu PBR cho toàn bộ mesh bên trong model `.glb`
  rawScene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat) continue;
      const std = mat as THREE.MeshStandardMaterial;
      if (std.map) {
        std.map.colorSpace = THREE.SRGBColorSpace;
      }
      if (typeof std.envMapIntensity === 'number') {
        std.envMapIntensity = Math.max(std.envMapIntensity, 0.85);
      }
    }
  });

  rawScene.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(rawScene, true);
  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  rawBox.getSize(rawSize);
  rawBox.getCenter(rawCenter);

  if (
    Number.isFinite(rawSize.x) &&
    Number.isFinite(rawSize.y) &&
    Number.isFinite(rawSize.z) &&
    rawSize.y > 1e-5
  ) {
    const scaleY = spec.targetHeight / rawSize.y;
    const scaleX = rawSize.x > 1e-5 ? spec.maxWidth / rawSize.x : scaleY;
    const scaleZ = rawSize.z > 1e-5 ? spec.maxDepth / rawSize.z : scaleY;
    const uniformScale = Math.min(scaleY, scaleX, scaleZ);

    rawScene.scale.multiplyScalar(uniformScale);
    rawScene.updateMatrixWorld(true);

    // Đo lại sau khi scale để căn giữa X/Z và ép đáy (min.y) chạm chính xác y = 0
    const scaledBox = new THREE.Box3().setFromObject(rawScene, true);
    const scaledCenter = new THREE.Vector3();
    scaledBox.getCenter(scaledCenter);

    rawScene.position.x -= scaledCenter.x;
    rawScene.position.z -= scaledCenter.z;
    rawScene.position.y -= scaledBox.min.y;
    if (spec.yOffset) {
      rawScene.position.y += spec.yOffset;
    }
  }

  wrapper.add(rawScene);
  wrapper.updateMatrixWorld(true);
  return wrapper;
}

/** Kiểm tra header nhị phân GLB chuẩn ('glTF' = 0x46546C67) để tránh lỗi parse khi server trả về HTML */
function isValidGlbBinary(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 12) return false;
  const view = new DataView(buffer);
  return view.getUint32(0, true) === 0x46546c67;
}

/** Tải & cache template `.glb` (chỉ fetch & parse đúng 1 lần cho mỗi key) */
async function loadModelTemplate(key: ModelAssetKey): Promise<THREE.Group | null> {
  if (!isGlbModelAvailable(key)) {
    return null;
  }

  const cached = templatePromiseCache.get(key);
  if (cached) return cached;

  const myEpoch = cacheEpoch;
  const spec = GLB_MODEL_SPECS[key];
  const url = getModelAssetUrl(spec.fileName);

  const promise = (async (): Promise<THREE.Group | null> => {
    try {
      const response = await fetch(url);
      if (!response.ok) return null;

      const buffer = await response.arrayBuffer();
      if (!isValidGlbBinary(buffer)) return null;

      const gltf = await gltfLoader.parseAsync(
        buffer,
        getModelAssetUrl('')
      );

      // Nếu người dùng vừa tắt 3D trong lúc file đang tải -> hủy và dọn ngay
      if (myEpoch !== cacheEpoch) {
        disposeTemplateObject(gltf.scene);
        return null;
      }

      const normalized = normalizeGlbModel(gltf.scene, spec);
      markSharedAssets(normalized);
      loadedTemplates.set(key, normalized);
      return normalized;
    } catch {
      return null;
    }
  })();

  templatePromiseCache.set(key, promise);
  return promise;
}

/** Trả về một bản `clone()` sạch của model `.glb` (hoặc `null` nếu chưa có file để dùng fallback) */
export async function loadClonedGlbModel(
  key: ModelAssetKey
): Promise<THREE.Group | null> {
  const template = await loadModelTemplate(key);
  if (!template) return null;
  const cloned = template.clone(true);
  cloned.userData.isGlbClone = true;
  return cloned;
}

/** Tải trước song song tất cả các file `.glb` thực sự có trong `public/models/` khi mở chế độ 3D */
export function preloadAvailableGlbModels(): void {
  for (const key of Object.keys(GLB_MODEL_SPECS) as ModelAssetKey[]) {
    if (isGlbModelAvailable(key)) {
      void loadModelTemplate(key);
    }
  }
}

/**
 * Thay thế bất đồng bộ phần hình ảnh fallback trong một `visualSlot` bằng model `.glb` thật
 * nếu file tồn tại trong `public/models/`.
 * - Luôn kiểm tra `isStillValid()` trước khi gắn để tránh rò rỉ khi công trình bị nâng cấp hoặc thoát 3D.
 */
export function swapSlotWithGlbIfAvailable(
  visualSlot: THREE.Group,
  key: ModelAssetKey,
  options?: {
    onDisposeFallback: (fallback: THREE.Object3D) => void;
    scaleMultiplier?: number;
    yOffset?: number;
    isStillValid?: () => boolean;
  }
): void {
  if (!isGlbModelAvailable(key)) return;

  const myEpoch = cacheEpoch;
  void loadClonedGlbModel(key).then((glbModel) => {
    if (!glbModel) return;
    if (myEpoch !== cacheEpoch) return;
    if (options?.isStillValid && !options.isStillValid()) return;
    if (!visualSlot.parent) return;

    if (options?.scaleMultiplier && options.scaleMultiplier !== 1) {
      glbModel.scale.multiplyScalar(options.scaleMultiplier);
    }
    if (options?.yOffset) {
      glbModel.position.y += options.yOffset;
    }

    for (const child of [...visualSlot.children]) {
      options?.onDisposeFallback(child);
      visualSlot.remove(child);
    }
    visualSlot.add(glbModel);
  });
}

function disposeTemplateObject(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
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
    if (std.metalnessMap) textures.add(std.metalnessMap);
    if (std.normalMap) textures.add(std.normalMap);
    if (std.aoMap) textures.add(std.aoMap);
    mat.dispose();
  }
  for (const tex of textures) tex.dispose();
  for (const geo of geometries) geo.dispose();
}

/** Giải phóng toàn bộ template `.glb` trong GPU/RAM khi người chơi chuyển từ 3D về 2D */
export function disposeModel3DCache(): void {
  cacheEpoch += 1;
  for (const template of loadedTemplates.values()) {
    disposeTemplateObject(template);
  }
  loadedTemplates.clear();
  templatePromiseCache.clear();
}

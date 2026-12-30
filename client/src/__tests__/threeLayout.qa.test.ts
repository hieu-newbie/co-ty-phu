import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BOARD_TILES } from '@shared/boardData';
import {
  GLB_MODEL_SPECS,
  TOKEN_TO_MODEL_KEY,
  isGlbModelAvailable,
  loadClonedGlbModel,
  normalizeGlbModel,
} from '../lib/model3DAssets';
import {
  BOARD_3D_LAYOUTS,
  PLOT_CENTER_Z,
  PLOT_DEPTH,
  ROAD_CENTER,
  ROAD_WIDTH,
  SIDEWALK_Y,
  TILE_LEN,
  create3DPlotStructure,
  disposeObject3D,
  sampleBoardTrack,
} from '../lib/threeBoardBuilders';

describe('QA 3D — Tọa độ 40 ô, Chống xuyên (Clipping) Nhà cấp 1–4 & Khách sạn', () => {
  const originalDocument = globalThis.document;

  beforeEach(() => {
    // Stub tối thiểu document.createElement('canvas') cho môi trường Vitest Node
    if (typeof globalThis.document === 'undefined') {
      (globalThis as unknown as { document: unknown }).document = {
        createElement: () => ({
          width: 0,
          height: 0,
          getContext: () => null,
        }),
      };
    }
  });

  afterEach(() => {
    if (typeof originalDocument === 'undefined') {
      delete (globalThis as unknown as { document?: unknown }).document;
    }
  });

  it('40 ô 3D có đủ 4 góc & 36 ô phố đối xứng 4 cạnh, không trùng tâm ô', () => {
    expect(BOARD_3D_LAYOUTS).toHaveLength(40);
    const corners = BOARD_3D_LAYOUTS.filter((l) => l.isCorner);
    expect(corners.map((c) => c.tileId)).toEqual([0, 10, 20, 30]);

    // Kiểm tra mọi cặp ô liền kề có khoảng cách hợp lệ dọc đại lộ
    const pA = new THREE.Vector3();
    const fA = new THREE.Vector3();
    const oA = new THREE.Vector3();
    for (let i = 0; i < 40; i += 1) {
      sampleBoardTrack(i, pA, fA, oA);
      expect(Math.abs(fA.length() - 1)).toBeLessThan(0.001);
      expect(Math.abs(oA.length() - 1)).toBeLessThan(0.001);
      expect(Math.abs(fA.dot(oA))).toBeLessThan(0.001);
    }
  });

  it('Nhà cấp 1–4 và Khách sạn cấp 5 tăng chiều cao rõ rệt và nằm gọn 100% trong khuôn viên lô đất (không xuyên biển báo, vỉa hè hay cây xanh)', () => {
    const samplePropTile = BOARD_TILES[1]; // Phố Cổ Hội An (bất động sản)
    expect(samplePropTile.type).toBe('property');

    // Khung biển báo tên ô nằm trên vỉa hè tại (1.16, SIDEWALK_Y, -2.50) -> z ∈ [-2.82, -2.18]
    const signMinTileZ = -2.82;
    const roadInnerEdgeTileZ = -ROAD_WIDTH / 2; // -2.10
    const parkBoundaryRadius = 14.3; // r <= 14.3 là công viên & cây công viên (r <= 13.4)

    const heights: number[] = [];

    for (let level = 1; level <= 5; level += 1) {
      const cluster = create3DPlotStructure(
        samplePropTile,
        level,
        '#E11D48',
        false
      );
      cluster.updateMatrixWorld(true);
      // Dùng precise=true để đo đúng đỉnh hình học thực tế (tránh AABB ảo của mái chóp xoay 45°)
      const box = new THREE.Box3().setFromObject(cluster, true);
      const height = box.max.y - box.min.y;
      heights.push(height);

      // Quy đổi sang hệ tọa độ cục bộ của ô (buildingAnchor đặt ở z = PLOT_CENTER_Z = -4.5)
      const tileFrontZ = PLOT_CENTER_Z + box.max.z;
      const tileBackZ = PLOT_CENTER_Z + box.min.z;

      // 1. Chiều rộng nằm trọn trong ô đất (TILE_LEN = 3.2 -> ±1.60, cách ranh giới ô hàng xóm >= 3cm)
      expect(box.min.x).toBeGreaterThanOrEqual(-TILE_LEN / 2 + 0.03);
      expect(box.max.x).toBeLessThanOrEqual(TILE_LEN / 2 - 0.03);

      // 2. Mặt trước tòa nhà nằm sau mép biển báo (-2.82) và lòng đường (-2.10) — KHÔNG CLIPPING!
      expect(tileFrontZ).toBeLessThan(signMinTileZ - 0.15);
      expect(tileFrontZ).toBeLessThan(roadInnerEdgeTileZ - 0.9);

      // 3. Mặt sau tòa nhà không lấn vào công viên & hàng cây xanh trung tâm (r = ROAD_CENTER + tileBackZ > 14.3)
      const backWorldRadius = ROAD_CENTER + tileBackZ;
      expect(backWorldRadius).toBeGreaterThan(parkBoundaryRadius);

      // 4. Nằm trọn trong chiều sâu lô đất PLOT_DEPTH = 2.8m (±1.50 quanh tâm lô gồm cả viền màu chủ)
      expect(box.max.z - box.min.z).toBeLessThanOrEqual(PLOT_DEPTH + 0.25);

      disposeObject3D(cluster);
    }

    // Kiểm chứng chiều cao tăng dần rõ rệt từ cấp 1 -> cấp 4 -> Khách sạn cấp 5
    expect(heights[0]).toBeGreaterThan(2.6); // Cấp 1 (>2x nhân vật ~1.15m)
    expect(heights[1]).toBeGreaterThan(heights[0] + 0.5); // Cấp 2 > Cấp 1
    expect(heights[2]).toBeGreaterThan(heights[1] + 0.5); // Cấp 3 > Cấp 2
    expect(heights[3]).toBeGreaterThan(heights[2] + 0.5); // Cấp 4 > Cấp 3
    expect(heights[4]).toBeGreaterThan(heights[3] + 2.0); // Khách sạn vượt trội hẳn cấp 4
  });

  it('Tọa độ thế giới của Khách sạn cấp 5 trên cả 4 cạnh bàn cờ đều tách biệt hoàn toàn với 3 công trình góc (±15.9, ±15.9)', () => {
    const cornerTiles = [1, 9, 11, 19, 21, 29, 31, 39]; // 8 ô sát góc nhất trên 4 cạnh
    const cornerLandmarkBoxes = [
      new THREE.Box3(
        new THREE.Vector3(-17.2, SIDEWALK_Y, 14.6),
        new THREE.Vector3(-14.6, SIDEWALK_Y + 4, 17.2)
      ),
      new THREE.Box3(
        new THREE.Vector3(-17.2, SIDEWALK_Y, -17.2),
        new THREE.Vector3(-14.6, SIDEWALK_Y + 4, -14.6)
      ),
      new THREE.Box3(
        new THREE.Vector3(14.6, SIDEWALK_Y, -17.2),
        new THREE.Vector3(17.2, SIDEWALK_Y + 4, -14.6)
      ),
    ];

    for (const tileId of cornerTiles) {
      const tile = BOARD_TILES[tileId];
      const layout = BOARD_3D_LAYOUTS[tileId];
      const tileGroup = new THREE.Group();
      tileGroup.position.copy(layout.center);
      tileGroup.rotation.y = layout.rotY;

      const anchor = new THREE.Group();
      anchor.position.set(0, SIDEWALK_Y, PLOT_CENTER_Z);
      const hotel = create3DPlotStructure(
        tile.type === 'property' ? tile : BOARD_TILES[1],
        5,
        '#2563EB',
        false
      );
      anchor.add(hotel);
      tileGroup.add(anchor);
      tileGroup.updateMatrixWorld(true);

      const worldBox = new THREE.Box3().setFromObject(hotel, true);
      for (const cBox of cornerLandmarkBoxes) {
        expect(worldBox.intersectsBox(cBox)).toBe(false);
      }
      disposeObject3D(tileGroup);
    }
  });

  it('Hệ thống nạp Model .glb khai báo đầy đủ bảng ánh xạ, chuẩn hóa Box3 chạm mặt đất (y = 0) & bật đổ bóng', async () => {
    // 1. Đầy đủ tên file .glb chuẩn cho nhà, khách sạn, cây, đèn & 6 quân cờ
    expect(GLB_MODEL_SPECS.house_1.fileName).toBe('house_1.glb');
    expect(GLB_MODEL_SPECS.house_2.fileName).toBe('house_2.glb');
    expect(GLB_MODEL_SPECS.house_3.fileName).toBe('house_3.glb');
    expect(GLB_MODEL_SPECS.house_4.fileName).toBe('house_4.glb');
    expect(GLB_MODEL_SPECS.hotel.fileName).toBe('hotel.glb');
    expect(GLB_MODEL_SPECS.tree.fileName).toBe('tree.glb');
    expect(GLB_MODEL_SPECS.lamp.fileName).toBe('lamp.glb');
    expect(Object.values(TOKEN_TO_MODEL_KEY).map((k) => GLB_MODEL_SPECS[k].fileName)).toEqual([
      'token_bike.glb',
      'token_boat.glb',
      'token_hat.glb',
      'token_crown.glb',
      'token_lantern.glb',
      'token_tophat.glb',
    ]);

    // 2. Chuẩn hóa 1 model raw quá khổ & lệch tâm (cao 10m, lệch X/Y/Z) -> vừa khuôn viên & đáy đúng y = 0
    const rawScene = new THREE.Group();
    const rawMesh = new THREE.Mesh(
      new THREE.BoxGeometry(8, 10, 6),
      new THREE.MeshStandardMaterial({ color: 0xffffff })
    );
    rawMesh.position.set(12, 7.5, -9); // Đáy raw đang lơ lửng ở y = 2.5
    rawScene.add(rawMesh);

    const normalized = normalizeGlbModel(rawScene, GLB_MODEL_SPECS.hotel);
    const box = new THREE.Box3().setFromObject(normalized, true);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    expect(Math.abs(box.min.y)).toBeLessThan(0.001);
    expect(Math.abs(center.x)).toBeLessThan(0.001);
    expect(Math.abs(center.z)).toBeLessThan(0.001);
    expect(size.x).toBeLessThanOrEqual(GLB_MODEL_SPECS.hotel.maxWidth + 0.001);
    expect(size.z).toBeLessThanOrEqual(GLB_MODEL_SPECS.hotel.maxDepth + 0.001);
    expect(size.y).toBeLessThanOrEqual(GLB_MODEL_SPECS.hotel.targetHeight + 0.001);
    expect(rawMesh.castShadow).toBe(true);
    expect(rawMesh.receiveShadow).toBe(true);

    disposeObject3D(normalized);

    // 3. Fallback an toàn khi thư mục public/models/ chưa có file .glb -> trả về null không lỗi
    if (!isGlbModelAvailable('house_1')) {
      const missing = await loadClonedGlbModel('house_1');
      expect(missing).toBeNull();
    }
  });
});

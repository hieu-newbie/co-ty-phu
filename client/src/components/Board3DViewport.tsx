import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import {
  AlertTriangle,
  Compass,
  Eye,
  Gift,
  HelpCircle,
  Layers,
  LocateFixed,
} from 'lucide-react';
import { BOARD_TILES } from '@shared/boardData';
import type {
  GameRoom,
  Player,
  PlayerEmoteEvent,
  PlayerTokenId,
} from '@shared/types';
import {
  disposeModel3DCache,
  preloadAvailableGlbModels,
} from '../lib/model3DAssets';
import {
  getTextureAssetUrl,
  isTextureAssetAvailable,
} from '../lib/vietnamTextures';
import {
  BOARD_3D_LAYOUTS,
  ROAD_Y,
  SIDEWALK_Y,
  type Tile3DNode,
  create3DPlotStructure,
  create3DTokenMesh,
  create40BoardTileNodes,
  createDaylightSkyDome,
  createTileTopTexture,
  disposeObject3D,
  disposeSharedProceduralTextures,
  findHotelSpinStar,
  sampleBoardTrack,
  updateRoadsideSignTexture,
} from '../lib/threeBoardBuilders';
import { DiceDisplay } from './DiceDisplay';
import { EmoteFloatingBubble } from './EmoteQuickBar';
import { Minimap2D } from './Minimap2D';
import { TokenVectorIcon } from './TokenVectorIcon';
import { TurnTimerBadge } from './TurnTimerBadge';

interface Board3DViewportProps {
  room: GameRoom;
  activePlayer: Player | null;
  isMyTurn: boolean;
  highlightedTileId: number | null;
  isRolling: boolean;
  smoothMode?: boolean;
  activeEmotes: Record<string, PlayerEmoteEvent>;
  phaseLabel: string;
  onSelectTile: (tileId: number) => void;
  onFallbackTo2D: () => void;
  renderActionPanel: (isMobileDock: boolean) => ReactNode;
}

type CameraPreset = 'street_level' | 'overview';

interface TokenRuntime {
  playerId: string;
  tokenId: PlayerTokenId;
  color: string;
  group: THREE.Group;
  bodyGroup: THREE.Group;
  activeRing: THREE.Mesh;
  particles: THREE.Points;
  displayPos: number;
  remainingSteps: number;
  targetTile: number;
  lastMoveId: string | null;
  currentYaw: number;
}

interface ThreeSceneRuntime {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  sunLight: THREE.DirectionalLight;
  tileNodes: Tile3DNode[];
  pickableMeshes: THREE.Object3D[];
  tokensGroup: THREE.Group;
  tokenMap: Map<string, TokenRuntime>;
  userYawOffset: number;
  userPitchOffset: number;
  userZoom: number;
  cameraPreset: CameraPreset;
  camFocusPos: THREE.Vector3;
  camForward: THREE.Vector3;
  camOutward: THREE.Vector3;
  camInitialized: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function easeOutBack(t: number): number {
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function parseHouseCount(sig: string): number {
  if (sig === 'init') return 0;
  const first = sig.split('|')[0];
  const n = Number(first);
  return Number.isFinite(n) ? n : 0;
}

export default function Board3DViewport({
  room,
  activePlayer,
  isMyTurn,
  highlightedTileId,
  isRolling,
  smoothMode = false,
  activeEmotes,
  phaseLabel,
  onSelectTile,
  onFallbackTo2D,
  renderActionPanel,
}: Board3DViewportProps) {
  const game = room.gameState!;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const runtimeRef = useRef<ThreeSceneRuntime | null>(null);
  const smoothModeRef = useRef(smoothMode);
  smoothModeRef.current = smoothMode;

  const [webglError, setWebglError] = useState<string | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('street_level');
  const [hasCustomOrbit, setHasCustomOrbit] = useState(false);
  const [minimapCollapsed, setMinimapCollapsed] = useState(false);

  const onSelectTileRef = useRef(onSelectTile);
  onSelectTileRef.current = onSelectTile;

  const livePropsRef = useRef({
    room,
    activePlayer,
    highlightedTileId,
  });
  livePropsRef.current = {
    room,
    activePlayer,
    highlightedTileId,
  };

  const playersById = useMemo(() => {
    const map = new Map<string, Player>();
    for (const p of room.players) map.set(p.id, p);
    return map;
  }, [room.players]);

  const syncSceneWithGameState = useCallback((isInitialSync: boolean) => {
    const rt = runtimeRef.current;
    const currentRoom = livePropsRef.current.room;
    const currentGame = currentRoom.gameState;
    const currentActive = livePropsRef.current.activePlayer;
    const currentHighlight = livePropsRef.current.highlightedTileId;
    if (!rt || !currentGame) return;

    const pMap = new Map<string, Player>();
    for (const p of currentRoom.players) pMap.set(p.id, p);

    // 1. Đồng bộ 40 ô đường phố, biển hiệu ven đường và công trình quy mô thật
    for (let id = 0; id < rt.tileNodes.length; id += 1) {
      const node = rt.tileNodes[id];
      const tile = BOARD_TILES[id];
      const layout = BOARD_3D_LAYOUTS[id];
      const ownership = currentGame.properties[id];
      const owner = ownership ? pMap.get(ownership.ownerId) : undefined;
      const ownerColor = owner?.color;
      const isMortgaged = Boolean(ownership?.isMortgaged);
      const houses = ownership?.houses ?? 0;

      node.highlightMesh.visible = currentHighlight === id;

      const texSig = `${ownerColor ?? 'none'}|${isMortgaged ? 1 : 0}`;
      if (node.currentSignature !== texSig) {
        const oldMap = node.topMaterial.map;
        node.topMaterial.map = createTileTopTexture(
          tile,
          layout.isCorner,
          ownerColor,
          isMortgaged
        );
        node.topMaterial.needsUpdate = true;
        oldMap?.dispose();

        if (!layout.isCorner) {
          updateRoadsideSignTexture(node, tile, ownerColor, isMortgaged);
        }
        node.currentSignature = texSig;
      }

      if (!layout.isCorner) {
        const bldSig = `${houses}|${ownerColor ?? 'none'}|${isMortgaged ? 1 : 0}`;
        if (node.currentBuildingSignature !== bldSig) {
          const prevSig = node.currentBuildingSignature;
          const prevHouses = parseHouseCount(prevSig);
          const prevHadOwner = prevSig !== 'init' && prevSig.split('|')[1] !== 'none';
          const justBought = !isInitialSync && !prevHadOwner && Boolean(ownerColor);
          const justBuiltOrUpgraded = !isInitialSync && houses > prevHouses;

          for (const child of [...node.buildingAnchor.children]) {
            disposeObject3D(child);
            node.buildingAnchor.remove(child);
          }

          const structure = create3DPlotStructure(
            tile,
            houses,
            ownerColor,
            isMortgaged
          );
          node.buildingAnchor.add(structure);
          node.hotelStarMesh = houses === 5 ? findHotelSpinStar(structure) : null;

          // Khi mới mua đất hoặc xây/nâng cấp nhà -> công trình mọc lên có độ nảy mượt + viền sáng màu chủ sở hữu ~1.8s
          if (justBuiltOrUpgraded || justBought) {
            node.buildAnimProgress = 0;
            node.buildingAnchor.scale.set(0.84, 0.05, 0.84);
            if (ownerColor && node.upgradeGlowGroup && node.upgradeGlowMat) {
              node.upgradeGlowMat.color.set(ownerColor);
              node.upgradeGlowGroup.visible = true;
              node.upgradeGlowTimer = 1.8;
            }
          } else {
            node.buildAnimProgress = 1;
            node.buildingAnchor.scale.set(1, 1, 1);
          }

          node.currentBuildingSignature = bldSig;
        }
      }
    }

    // 2. Đồng bộ 6 quân cờ 3D trên đại lộ
    const activeIds = new Set<string>();
    const move = currentGame.lastMove;

    for (const player of currentRoom.players) {
      activeIds.add(player.id);
      let entry = rt.tokenMap.get(player.id);

      if (
        !entry ||
        entry.tokenId !== player.tokenId ||
        entry.color !== player.color
      ) {
        if (entry) {
          disposeObject3D(entry.group);
          rt.tokensGroup.remove(entry.group);
        }

        const created = create3DTokenMesh(player.tokenId, player.color);
        const startLayout = BOARD_3D_LAYOUTS[player.position] ?? BOARD_3D_LAYOUTS[0];
        const initYaw = Math.atan2(
          startLayout.forwardDir.x,
          startLayout.forwardDir.z
        );
        created.group.position.copy(startLayout.lanePoint);
        created.group.rotation.y = initYaw;
        rt.tokensGroup.add(created.group);

        entry = {
          playerId: player.id,
          tokenId: player.tokenId,
          color: player.color,
          group: created.group,
          bodyGroup: created.bodyGroup,
          activeRing: created.activeRing,
          particles: created.particles,
          displayPos: player.position,
          remainingSteps: 0,
          targetTile: player.position,
          lastMoveId: move?.playerId === player.id ? move.moveId : null,
          currentYaw: initYaw,
        };
        rt.tokenMap.set(player.id, entry);
      }

      const isActiveTurnToken = !player.isBankrupt && currentActive?.id === player.id;
      entry.group.visible = !player.isBankrupt;
      entry.activeRing.visible = isActiveTurnToken;
      entry.particles.visible = isActiveTurnToken && !smoothModeRef.current;

      if (isInitialSync) {
        entry.displayPos = player.position;
        entry.remainingSteps = 0;
        entry.targetTile = player.position;
        if (move?.playerId === player.id) {
          entry.lastMoveId = move.moveId;
        }
      } else if (
        move &&
        move.playerId === player.id &&
        move.moveId !== entry.lastMoveId
      ) {
        entry.lastMoveId = move.moveId;
        entry.targetTile = player.position;
        if (move.steps === 0) {
          entry.displayPos = player.position;
          entry.remainingSteps = 0;
        } else {
          const curWrapped = ((entry.displayPos % 40) + 40) % 40;
          if (move.steps > 0) {
            let delta = (player.position - curWrapped + 40) % 40;
            if (delta === 0 && move.steps > 0) delta = move.steps;
            entry.remainingSteps = delta;
          } else {
            let backDelta = (curWrapped - player.position + 40) % 40;
            if (backDelta === 0) backDelta = Math.abs(move.steps);
            entry.remainingSteps = -backDelta;
          }
        }
      } else if (entry.targetTile !== player.position) {
        const curWrapped = ((entry.displayPos % 40) + 40) % 40;
        const fwd = (player.position - curWrapped + 40) % 40;
        entry.targetTile = player.position;
        if (fwd > 0 && fwd <= 12) {
          entry.remainingSteps = fwd;
        } else {
          entry.displayPos = player.position;
          entry.remainingSteps = 0;
        }
      }
    }

    for (const [pid, entry] of [...rt.tokenMap.entries()]) {
      if (!activeIds.has(pid)) {
        disposeObject3D(entry.group);
        rt.tokensGroup.remove(entry.group);
        rt.tokenMap.delete(pid);
      }
    }
  }, []);

  // Tự động căn lại camera sát sau lưng nhân vật mỗi khi bắt đầu lượt mới
  const turnKey = `${game.turnNumber}:${activePlayer?.id ?? ''}`;
  const prevTurnKeyRef = useRef<string>(turnKey);
  useEffect(() => {
    if (prevTurnKeyRef.current === turnKey) return;
    prevTurnKeyRef.current = turnKey;
    const rt = runtimeRef.current;
    if (!rt) return;
    rt.userYawOffset = 0;
    rt.userPitchOffset = 0;
    rt.userZoom = 1;
    rt.cameraPreset = 'street_level';
    setCameraPreset('street_level');
    setHasCustomOrbit(false);
  }, [turnKey]);

  const handleRecenterCamera = useCallback(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    rt.userYawOffset = 0;
    rt.userPitchOffset = 0;
    rt.userZoom = 1;
    rt.cameraPreset = 'street_level';
    setCameraPreset('street_level');
    setHasCustomOrbit(false);
  }, []);

  const handleToggleOverview = useCallback(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    const next: CameraPreset =
      rt.cameraPreset === 'overview' ? 'street_level' : 'overview';
    rt.cameraPreset = next;
    rt.userYawOffset = 0;
    rt.userPitchOffset = 0;
    rt.userZoom = 1;
    setCameraPreset(next);
    setHasCustomOrbit(false);
  }, []);

  // Khởi tạo Scene Three.js thành phố 3D, ánh sáng phố hoàng hôn dịu mắt & dọn sạch bộ nhớ khi tắt 3D
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglError(
        'Trình duyệt hoặc thiết bị hiện không hỗ trợ WebGL 3D. Bạn có thể chuyển về bàn cờ 2D mượt mà.'
      );
      return;
    }

    const initW = Math.max(container.clientWidth, 320);
    const initH = Math.max(container.clientHeight, 320);
    const initialSmooth = smoothModeRef.current;
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, initialSmooth ? 1 : 1.5)
    );
    renderer.setSize(initW, initH, false);
    renderer.shadowMap.enabled = !initialSmooth;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.82;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.setAttribute('data-testid', 'board-3d-canvas');
    container.appendChild(renderer.domElement);

    // Tải trước song song các model `.glb` có sẵn trong `public/models/` (không gửi 404 nếu thư mục trống)
    preloadAvailableGlbModels();

    // Bầu trời Nắng Chiều Vàng Ấm + sương mù ấm dịu nhẹ (#e8dcc8, mật độ 0.0072 giữ rõ nét nhà xa)
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#e8dcc8');
    const sceneFog = new THREE.FogExp2('#e8dcc8', 0.0072);
    scene.fog = sceneFog;
    const fallbackSkyDome = createDaylightSkyDome();
    scene.add(fallbackSkyDome);

    // PMREMGenerator: Khởi tạo tức thì bằng RoomEnvironment, tự động nâng cấp sang `sunset.hdr` (CC0 Poly Haven)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    const roomEnvironment = new RoomEnvironment();
    let activeEnvRT: THREE.WebGLRenderTarget | null = pmremGenerator.fromScene(
      roomEnvironment,
      0.04
    );
    scene.environment = activeEnvRT.texture;
    scene.environmentIntensity = 0.38;

    let isDisposed = false;
    if (isTextureAssetAvailable('sunset.hdr')) {
      const hdrLoader = new HDRLoader();
      hdrLoader.load(
        getTextureAssetUrl('sunset.hdr'),
        (hdrTex) => {
          if (isDisposed) {
            hdrTex.dispose();
            return;
          }
          hdrTex.mapping = THREE.EquirectangularReflectionMapping;
          const hdrEnvRT = pmremGenerator.fromEquirectangular(hdrTex);
          hdrTex.dispose();

          const oldEnvRT = activeEnvRT;
          activeEnvRT = hdrEnvRT;
          scene.environment = hdrEnvRT.texture;
          scene.environmentIntensity = 0.42;
          scene.background = hdrEnvRT.texture;
          scene.backgroundBlurriness = 0.025;
          scene.backgroundIntensity = 0.88;
          fallbackSkyDome.visible = false;
          oldEnvRT?.dispose();
        },
        undefined,
        () => {
          // Fallback an toàn giữ nguyên RoomEnvironment + bầu trời nắng chiều procedural
        }
      );
    }

    // FOV 54° rộng thoáng chuẩn game góc nhìn thứ ba sát mặt đường
    const camera = new THREE.PerspectiveCamera(54, initW / initH, 0.25, 195);

    // Hệ ánh sáng Golden Hour cân bằng chuẩn (không cộng dồn cháy sáng):
    // - HemisphereLight trời xanh ấm #c7dff7 + phản xạ đất ấm #8c7a6b (0.52)
    // - DirectionalLight nắng chiều #ffd8a8 (1.45) chiếu góc nghiêng đổ bóng dài sắc nét
    const hemiLight = new THREE.HemisphereLight('#c7dff7', '#8c7a6b', 0.52);
    scene.add(hemiLight);

    const isMobileViewport = window.innerWidth < 768;
    const shadowSize = isMobileViewport ? 1024 : 2048;

    const sunLight = new THREE.DirectionalLight('#ffd8a8', 1.45);
    sunLight.position.set(44, 24, 20);
    sunLight.castShadow = !initialSmooth;
    sunLight.shadow.mapSize.set(shadowSize, shadowSize);
    sunLight.shadow.camera.near = 8;
    sunLight.shadow.camera.far = 128;
    sunLight.shadow.camera.left = -35;
    sunLight.shadow.camera.right = 35;
    sunLight.shadow.camera.top = 35;
    sunLight.shadow.camera.bottom = -35;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.022;
    scene.add(sunLight);

    const { boardGroup, tileNodes, pickableMeshes } = create40BoardTileNodes();
    scene.add(boardGroup);

    const tokensGroup = new THREE.Group();
    scene.add(tokensGroup);

    const runtime: ThreeSceneRuntime = {
      scene,
      camera,
      renderer,
      sunLight,
      tileNodes,
      pickableMeshes,
      tokensGroup,
      tokenMap: new Map(),
      userYawOffset: 0,
      userPitchOffset: 0,
      userZoom: 1,
      cameraPreset: 'street_level',
      camFocusPos: new THREE.Vector3(),
      camForward: new THREE.Vector3(-1, 0, 0),
      camOutward: new THREE.Vector3(0, 0, 1),
      camInitialized: false,
    };
    runtimeRef.current = runtime;

    syncSceneWithGameState(true);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('Ngữ cảnh đồ họa 3D tạm gián đoạn. Bấm Quay lại 2D để tiếp tục ván đấu.');
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    // Kéo xoay nhẹ quan sát xung quanh / cuộn-pinch zoom / chạm ô đất hoặc nhà mở Sổ Đỏ
    const activePointers = new Map<number, { x: number; y: number }>();
    let totalDragDist = 0;
    let lastPinchDist: number | null = null;
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();

    const onPointerDown = (e: PointerEvent) => {
      renderer.domElement.setPointerCapture(e.pointerId);
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 1) {
        totalDragDist = 0;
        lastPinchDist = null;
      } else if (activePointers.size === 2) {
        const pts = [...activePointers.values()];
        lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        totalDragDist = 999;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const prev = activePointers.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 1) {
        totalDragDist += Math.hypot(dx, dy);
        if (totalDragDist > 4) {
          runtime.userYawOffset = clamp(
            runtime.userYawOffset - dx * 0.006,
            -Math.PI * 0.85,
            Math.PI * 0.85
          );
          runtime.userPitchOffset = clamp(
            runtime.userPitchOffset + dy * 0.004,
            -0.25,
            0.55
          );
          setHasCustomOrbit(true);
        }
      } else if (activePointers.size === 2) {
        const pts = [...activePointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        if (lastPinchDist && dist > 10) {
          const ratio = dist / lastPinchDist;
          runtime.userZoom = clamp(runtime.userZoom / ratio, 0.72, 1.75);
          setHasCustomOrbit(true);
        }
        lastPinchDist = dist;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const wasSingleClick = activePointers.size === 1 && totalDragDist < 8;
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) lastPinchDist = null;
      if (renderer.domElement.hasPointerCapture(e.pointerId)) {
        renderer.domElement.releasePointerCapture(e.pointerId);
      }

      if (wasSingleClick) {
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(ndc, camera);
          const hits = raycaster.intersectObjects(runtime.pickableMeshes, false);
          if (hits.length > 0) {
            const tileId = hits[0].object.userData.tileId;
            if (typeof tileId === 'number') {
              onSelectTileRef.current(tileId);
            }
          }
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      runtime.userZoom = clamp(
        runtime.userZoom + e.deltaY * 0.0008,
        0.72,
        1.75
      );
      setHasCustomOrbit(true);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    // Co giãn canvas sắc nét bằng rAF (không bao giờ phát sinh cảnh báo ResizeObserver loop)
    let lastResizeW = initW;
    let lastResizeH = initH;
    let resizeRafId = 0;

    const applyResize = (rawW: number, rawH: number) => {
      const w = Math.max(Math.floor(rawW), 200);
      const h = Math.max(Math.floor(rawH), 200);
      if (w === lastResizeW && h === lastResizeH) return;
      lastResizeW = w;
      lastResizeH = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (resizeRafId) window.cancelAnimationFrame(resizeRafId);
      resizeRafId = window.requestAnimationFrame(() => {
        resizeRafId = 0;
        applyResize(width, height);
      });
    });
    resizeObserver.observe(container);

    // Biến tạm tái sử dụng mỗi frame (zero GC trong vòng lặp 60fps)
    const tmpPos = new THREE.Vector3();
    const tmpFwd = new THREE.Vector3();
    const tmpOut = new THREE.Vector3();
    const tmpCamOffset = new THREE.Vector3();
    const tmpCamDesiredPos = new THREE.Vector3();
    const tmpLookTarget = new THREE.Vector3();
    const tmpLookOffset = new THREE.Vector3();
    const yAxis = new THREE.Vector3(0, 1, 0);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let lastSignFocusX = Number.NaN;
    let lastSignFocusZ = Number.NaN;
    let lastSignPreset: CameraPreset | null = null;

    const animate = (now: number) => {
      if (isDisposed || document.hidden) {
        rafId = 0;
        return;
      }
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

      // 1. Hiệu ứng mọc lên mượt (có độ nảy nhẹ), viền sáng ~1.8s khi xây mới & xoay êm sao nóc Khách sạn
      for (let i = 0; i < runtime.tileNodes.length; i += 1) {
        const node = runtime.tileNodes[i];
        if (node.buildAnimProgress < 1) {
          node.buildAnimProgress = Math.min(1, node.buildAnimProgress + dt * 1.85);
          const eased = easeOutBack(node.buildAnimProgress);
          const sy = Math.max(0.05, eased);
          const sh = 0.84 + 0.16 * Math.min(1, node.buildAnimProgress);
          node.buildingAnchor.scale.set(sh, sy, sh);
          if (node.buildAnimProgress >= 1) {
            node.buildingAnchor.scale.set(1, 1, 1);
          }
        }

        if (node.upgradeGlowTimer > 0 && node.upgradeGlowGroup && node.upgradeGlowMat) {
          node.upgradeGlowTimer = Math.max(0, node.upgradeGlowTimer - dt);
          const progress = 1 - node.upgradeGlowTimer / 1.8;
          const swell = Math.sin(progress * Math.PI);
          node.upgradeGlowMat.opacity = swell * 0.85;
          const scalePulse = 1 + swell * 0.06;
          node.upgradeGlowGroup.scale.set(scalePulse, 1 + swell * 0.45, scalePulse);
          node.upgradeGlowGroup.position.y = SIDEWALK_Y + 0.16 + swell * 0.32;
          if (node.upgradeGlowTimer <= 0) {
            node.upgradeGlowGroup.visible = false;
            node.upgradeGlowMat.opacity = 0;
          }
        }

        // Ngôi sao vàng trên nóc Khách sạn cấp 5 xoay chậm êm dịu (cache trực tiếp, không traverse)
        if (node.hotelStarMesh) {
          node.hotelStarMesh.rotation.y += dt * 0.85;
        }
      }

      // 2. Gom nhóm người chơi đứng chung ô để xếp gọn trên 2 làn đường
      const tileOccupants = new Map<number, string[]>();
      for (const entry of runtime.tokenMap.values()) {
        if (!entry.group.visible) continue;
        const tileKey = ((Math.round(entry.displayPos) % 40) + 40) % 40;
        const arr = tileOccupants.get(tileKey);
        if (arr) arr.push(entry.playerId);
        else tileOccupants.set(tileKey, [entry.playerId]);
      }

      // 3. Di chuyển mượt từng bước dọc lòng đường kèm nhịp chạy/nhún nhẹ
      for (const entry of runtime.tokenMap.values()) {
        if (!entry.group.visible) continue;

        let isMoving = false;
        let hopHeight = 0;
        let leanPitch = 0;
        let leanRoll = 0;

        if (Math.abs(entry.remainingSteps) > 0.001) {
          isMoving = true;
          const speed = Math.abs(entry.remainingSteps) > 10 ? 9.5 : 5.6;
          const stepDelta =
            Math.sign(entry.remainingSteps) *
            Math.min(Math.abs(entry.remainingSteps), speed * dt);
          entry.displayPos = ((entry.displayPos + stepDelta) % 40 + 40) % 40;
          entry.remainingSteps -= stepDelta;

          if (Math.abs(entry.remainingSteps) <= 0.002) {
            entry.displayPos = entry.targetTile;
            entry.remainingSteps = 0;
          }

          const stepFrac = entry.displayPos - Math.floor(entry.displayPos);
          hopHeight = Math.sin(stepFrac * Math.PI) * 0.42;
          leanPitch = 0.16 * Math.sin(stepFrac * Math.PI);
          leanRoll = Math.sin(elapsed * 16) * 0.08;
        }

        sampleBoardTrack(entry.displayPos, tmpPos, tmpFwd, tmpOut);

        if (!isMoving) {
          const tileKey = ((Math.round(entry.displayPos) % 40) + 40) % 40;
          const occupants = tileOccupants.get(tileKey);
          if (occupants && occupants.length > 1) {
            const idx = occupants.indexOf(entry.playerId);
            const count = occupants.length;
            const along = ((idx % 3) - (Math.min(count, 3) - 1) / 2) * 0.92;
            const across = (Math.floor(idx / 3) - (count > 3 ? 0.5 : 0)) * 0.85;
            tmpPos.addScaledVector(tmpFwd, along);
            tmpPos.addScaledVector(tmpOut, across);
          }
        }

        entry.group.position.set(tmpPos.x, ROAD_Y + hopHeight, tmpPos.z);

        const desiredYaw = Math.atan2(tmpFwd.x, tmpFwd.z);
        const yawDiff = shortestAngleDiff(entry.currentYaw, desiredYaw);
        entry.currentYaw += yawDiff * (1 - Math.exp(-9.5 * dt));
        entry.group.rotation.y = entry.currentYaw;

        entry.bodyGroup.rotation.x = THREE.MathUtils.lerp(
          entry.bodyGroup.rotation.x,
          leanPitch,
          1 - Math.exp(-12 * dt)
        );
        entry.bodyGroup.rotation.z = THREE.MathUtils.lerp(
          entry.bodyGroup.rotation.z,
          leanRoll,
          1 - Math.exp(-12 * dt)
        );

        if (entry.activeRing.visible) {
          const pulse = 1 + Math.sin(elapsed * 2.2) * 0.06;
          entry.activeRing.scale.set(pulse, pulse, 1);
        }

        // Hạt ánh sáng vàng/xanh bay xoay thuần GPU transform (không cập nhật BufferAttribute mỗi frame)
        if (entry.particles.visible && !smoothModeRef.current) {
          entry.particles.rotation.y += dt * 0.95;
          entry.particles.position.y = Math.sin(elapsed * 2.4) * 0.08;
        }
      }

      // 4. CAMERA SÁT MẶT ĐƯỜNG (OVER-THE-SHOULDER / STREET-LEVEL THIRD-PERSON)
      // - Đặt thấp ngang vai/lưng nhân vật, hơi lệch phải để nhân vật nằm ở ~1/3 dưới hơi lệch trái màn hình
      // - Nhìn thẳng dọc đại lộ thấy rõ dãy nhà cao tầng hai bên & cổng chào/biển hiệu phía trước
      // - Tự xoay mượt 90° qua 4 góc giao lộ thoáng rộng, không bao giờ xuyên tường hay bị nhà che
      const activeId = livePropsRef.current.activePlayer?.id;
      const focusToken =
        (activeId ? runtime.tokenMap.get(activeId) : undefined) ??
        runtime.tokenMap.values().next().value;

      if (focusToken) {
        sampleBoardTrack(focusToken.displayPos, tmpPos, tmpFwd, tmpOut);
      } else {
        sampleBoardTrack(0, tmpPos, tmpFwd, tmpOut);
      }

      if (!runtime.camInitialized) {
        runtime.camFocusPos.copy(tmpPos);
        runtime.camForward.copy(tmpFwd);
        runtime.camOutward.copy(tmpOut);
        runtime.camInitialized = true;
      } else {
        const posAlpha = 1 - Math.exp(-6.0 * dt);
        const dirAlpha = 1 - Math.exp(-3.8 * dt);
        runtime.camFocusPos.lerp(tmpPos, posAlpha);
        runtime.camForward.lerp(tmpFwd, dirAlpha).normalize();
        runtime.camOutward.lerp(tmpOut, dirAlpha).normalize();
      }

      if (runtime.cameraPreset === 'overview') {
        // Góc nhìn Toàn thành phố (xoay & zoom tự do quan sát toàn bộ 40 ô phố 3D)
        const baseRadius = 38 * runtime.userZoom;
        const baseElev = clamp(32 * runtime.userZoom + runtime.userPitchOffset * 18, 12, 54);
        const orbitAngle = Math.PI * 0.25 + runtime.userYawOffset;
        tmpCamDesiredPos.set(
          Math.cos(orbitAngle) * baseRadius,
          baseElev,
          Math.sin(orbitAngle) * baseRadius
        );
        tmpLookTarget.set(0, 0.8, 0);
      } else {
        // Góc nhìn thứ ba sát vai / mặt đường (Over-the-Shoulder Street-Level)
        // Lùi sau lưng nhân vật 4.65m, dịch nhẹ sang bên phải tim đường (-camOutward * 0.65)
        // -> Toàn bộ nhân vật + vòng sáng dưới chân nằm thoáng ở khoảng 1/3 dưới (trên thanh HUD đáy) & hơi lệch trái màn hình!
        const distBack = 4.65 * runtime.userZoom;
        const shoulderRight = 0.65;
        const camHeight = clamp(
          (1.82 + runtime.userPitchOffset * 2.8) * runtime.userZoom,
          1.2,
          6.2
        );

        tmpCamOffset
          .set(0, 0, 0)
          .addScaledVector(runtime.camForward, -distBack)
          .addScaledVector(runtime.camOutward, -shoulderRight);

        if (Math.abs(runtime.userYawOffset) > 0.0001) {
          tmpCamOffset.applyAxisAngle(yAxis, runtime.userYawOffset);
        }

        tmpCamDesiredPos.set(
          runtime.camFocusPos.x + tmpCamOffset.x,
          ROAD_Y + camHeight,
          runtime.camFocusPos.z + tmpCamOffset.z
        );

        // Hướng nhìn thẳng dọc con đường phía trước (hơi lệch phải nhìn xuyên qua dãy nhà & biển hiệu)
        tmpLookOffset
          .set(0, 0, 0)
          .addScaledVector(runtime.camForward, 13.5)
          .addScaledVector(runtime.camOutward, -0.88);

        if (Math.abs(runtime.userYawOffset) > 0.0001) {
          tmpLookOffset.applyAxisAngle(yAxis, runtime.userYawOffset);
        }

        tmpLookTarget.set(
          runtime.camFocusPos.x + tmpLookOffset.x,
          ROAD_Y + clamp(1.02 - runtime.userPitchOffset * 2.2, 0.35, 3.6),
          runtime.camFocusPos.z + tmpLookOffset.z
        );
      }

      const camSmooth = 1 - Math.exp(-7.2 * dt);
      if (elapsed < 0.06) {
        camera.position.copy(tmpCamDesiredPos);
      } else {
        camera.position.lerp(tmpCamDesiredPos, camSmooth);
      }
      camera.lookAt(tmpLookTarget);

      // Chỉnh mật độ sương mù linh hoạt: 0.0072 ở Góc sát đường (giữ rõ đường nét dãy nhà xa) và 0.0045 ở Toàn bàn
      const targetFogDensity =
        runtime.cameraPreset === 'overview' ? 0.0045 : 0.0072;
      sceneFog.density = THREE.MathUtils.lerp(
        sceneFog.density,
        targetFogDensity,
        1 - Math.exp(-5.0 * dt)
      );

      // 5. Dọn gọn tầm nhìn Góc sát đường: chỉ cập nhật opacity biển báo khi tiêu điểm camera dịch chuyển đủ xa
      const focusAheadX = runtime.camFocusPos.x + runtime.camForward.x * 3.8;
      const focusAheadZ = runtime.camFocusPos.z + runtime.camForward.z * 3.8;
      const signNeedsUpdate =
        lastSignPreset !== runtime.cameraPreset ||
        Number.isNaN(lastSignFocusX) ||
        Math.hypot(focusAheadX - lastSignFocusX, focusAheadZ - lastSignFocusZ) >= 0.04;

      if (signNeedsUpdate) {
        lastSignPreset = runtime.cameraPreset;
        lastSignFocusX = focusAheadX;
        lastSignFocusZ = focusAheadZ;

        for (let i = 0; i < runtime.tileNodes.length; i += 1) {
          const node = runtime.tileNodes[i];
          if (!node.signGroup || node.signFadeMaterials.length === 0) continue;

          if (runtime.cameraPreset === 'overview') {
            node.signGroup.visible = true;
            for (let m = 0; m < node.signFadeMaterials.length; m += 1) {
              node.signFadeMaterials[m].opacity = 0.85;
            }
            continue;
          }

          const layout = BOARD_3D_LAYOUTS[i];
          const dx = layout.center.x - focusAheadX;
          const dz = layout.center.z - focusAheadZ;
          const dist = Math.hypot(dx, dz);

          let targetOpacity = 0;
          if (dist <= 9.2) {
            targetOpacity = 1;
          } else if (dist < 16.5) {
            targetOpacity = 1 - (dist - 9.2) / (16.5 - 9.2);
          }

          const visible = targetOpacity > 0.06;
          node.signGroup.visible = visible;
          if (visible) {
            for (let m = 0; m < node.signFadeMaterials.length; m += 1) {
              node.signFadeMaterials[m].opacity = targetOpacity;
            }
          }
        }
      }

      renderer.render(scene, camera);
    };

    // Tạm dừng hoàn toàn vòng lặp WebGL 3D khi người chơi chuyển sang tab khác
    const handleVisibilityChange = () => {
      if (isDisposed) return;
      if (document.hidden) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(animate);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    if (!document.hidden) {
      rafId = window.requestAnimationFrame(animate);
    }

    // Giải phóng hoàn toàn vòng lặp render, listener, HDR/PBR Environment, GLB cache và tài nguyên GPU khi chuyển về 2D
    return () => {
      isDisposed = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (rafId) window.cancelAnimationFrame(rafId);
      if (resizeRafId) window.cancelAnimationFrame(resizeRafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);

      scene.environment = null;
      scene.background = null;
      activeEnvRT?.dispose();
      activeEnvRT = null;
      roomEnvironment.dispose();
      pmremGenerator.dispose();
      disposeObject3D(scene);
      disposeSharedProceduralTextures();
      disposeModel3DCache();
      runtime.tokenMap.clear();
      renderer.dispose();
      try {
        renderer.forceContextLoss();
      } catch {
        // Ignore if context already lost
      }
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      runtimeRef.current = null;
    };
  }, [syncSceneWithGameState]);

  useEffect(() => {
    syncSceneWithGameState(false);
  }, [room, activePlayer?.id, highlightedTileId, syncSceneWithGameState]);

  // Cập nhật ngay pixelRatio, bóng đổ và hạt ánh sáng khi bật/tắt Chế độ Mượt trong lúc đang xem 3D
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    rt.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, smoothMode ? 1 : 1.5)
    );
    rt.renderer.shadowMap.enabled = !smoothMode;
    rt.sunLight.castShadow = !smoothMode;
    rt.renderer.shadowMap.needsUpdate = true;
    const activeId = livePropsRef.current.activePlayer?.id;
    for (const entry of rt.tokenMap.values()) {
      entry.particles.visible =
        !smoothMode && entry.group.visible && entry.playerId === activeId;
    }
  }, [smoothMode]);

  const activeTile = activePlayer
    ? BOARD_TILES[activePlayer.position]
    : undefined;
  const activeTileOwner = activeTile
    ? (() => {
        const prop = game.properties[activeTile.id];
        return prop ? playersById.get(prop.ownerId) : undefined;
      })()
    : undefined;

  // Tự động thu gọn & làm mờ nhẹ khung xúc xắc khi đang di chuyển hoặc lượt của người khác/Bot
  const isPassiveHud =
    room.status === 'playing' &&
    (game.turnPhase === 'MOVING' ||
      (!isMyTurn &&
        game.turnPhase !== 'DEBT_RESOLUTION' &&
        game.turnPhase !== 'AUCTION'));

  const isSingleActionCompact =
    room.status === 'playing' &&
    isMyTurn &&
    !activePlayer?.inJail &&
    (game.turnPhase === 'WAITING_ROLL' || game.turnPhase === 'END_TURN');

  if (webglError) {
    return (
      <div
        data-testid="board-3d-fallback"
        className="w-full h-full min-h-[360px] rounded-2xl bg-slate-900/90 border border-white/10 flex flex-col items-center justify-center p-6 text-center gap-3"
      >
        <AlertTriangle className="w-10 h-10 text-amber-400" />
        <p className="text-sm font-bold text-slate-200 max-w-sm">
          {webglError}
        </p>
        <button
          type="button"
          onClick={onFallbackTo2D}
          className="min-h-[44px] px-5 py-2.5 rounded-xl font-extrabold text-sm bg-gradient-to-b from-emerald-400 to-teal-600 text-white border-b-4 border-emerald-900 active:border-b-0 active:translate-y-1 transition-all cursor-pointer"
        >
          Quay lại chế độ 2D
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="board-3d-viewport"
      className="relative w-full h-full rounded-2xl overflow-hidden bg-[#9ecae8] select-none"
    >
      {/* WebGL Canvas Container tách tuyệt đối khỏi flow để HUD & Minimap luôn phủ nổi chính xác */}
      <div ref={containerRef} className="absolute inset-0 w-full h-full" />

      {/* GÓC TRÊN BÊN TRÁI: MINIMAP 2D (RADAR 40 Ô CÓ NÚT THU GỌN/MỞ RỘNG CHO ĐIỆN THOẠI DỌC) */}
      <div className="pointer-events-none absolute top-2 left-2 sm:top-3 sm:left-3 z-20">
        <Minimap2D
          room={room}
          activePlayer={activePlayer}
          highlightedTileId={highlightedTileId}
          collapsed={minimapCollapsed}
          onToggleCollapse={() => setMinimapCollapsed((prev) => !prev)}
          onSelectTile={onSelectTile}
        />
      </div>

      {/* GÓC TRÊN BÊN PHẢI: NÚT CAMERA SÁT VAI / TOÀN BÀN + THÔNG TIN LƯỢT (CHỐNG ĐÈ MINIMAP Ở 360px) */}
      <div
        className={`pointer-events-none absolute top-2 right-2 sm:top-3 sm:right-3 z-20 flex flex-col items-end gap-1.5 sm:gap-2 ${
          minimapCollapsed
            ? 'max-w-[calc(100%-122px)] sm:max-w-[65%]'
            : 'max-w-[calc(100%-114px)] sm:max-w-[calc(100%-180px)]'
        }`}
      >
        <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="camera-recenter-btn"
            onClick={handleRecenterCamera}
            title="Căn lại camera góc nhìn thứ ba sát vai nhân vật"
            className={`min-h-[40px] min-w-[40px] sm:min-h-[36px] px-2 sm:px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border backdrop-blur-md inline-flex items-center justify-center gap-1.5 transition cursor-pointer shadow-lg ${
              cameraPreset === 'street_level' && !hasCustomOrbit
                ? 'bg-emerald-600/95 border-emerald-300/80 text-white'
                : 'bg-slate-950/85 border-white/20 text-slate-100 hover:bg-slate-900'
            }`}
          >
            <LocateFixed className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Góc sát đường</span>
          </button>

          <button
            type="button"
            data-testid="camera-overview-btn"
            onClick={handleToggleOverview}
            title="Chuyển nhanh sang góc nhìn toàn thành phố 3D"
            className={`min-h-[40px] min-w-[40px] sm:min-h-[36px] px-2 sm:px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border backdrop-blur-md inline-flex items-center justify-center gap-1.5 transition cursor-pointer shadow-lg ${
              cameraPreset === 'overview'
                ? 'bg-indigo-600/95 border-indigo-300/80 text-white'
                : 'bg-slate-950/85 border-white/20 text-slate-100 hover:bg-slate-900'
            }`}
          >
            {cameraPreset === 'overview' ? (
              <Layers className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Eye className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="hidden sm:inline">Toàn bàn</span>
          </button>
        </div>

        {/* Thẻ trạng thái người chơi đang giữ lượt (tự thu gọn chữ đẹp trên 360px) */}
        <div
          data-testid="hud-3d-turn-card"
          className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 bg-slate-950/80 backdrop-blur-md border border-white/15 rounded-xl px-2 py-1 sm:px-2.5 sm:py-1.5 shadow-xl max-w-full"
        >
          {activePlayer && (
            <span
              className="relative w-5 h-5 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-white border-2 border-white/90 shrink-0 shadow"
              style={{
                backgroundColor: activePlayer.color,
                boxShadow: `0 0 10px ${activePlayer.color}88`,
              }}
            >
              <EmoteFloatingBubble
                emote={activeEmotes[activePlayer.id]}
                size="sm"
                positionClass="top-full mt-1.5 left-1/2"
              />
              <TokenVectorIcon
                tokenId={activePlayer.tokenId}
                className="w-3 h-3 sm:w-3.5 sm:h-3.5"
              />
            </span>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1">
              <span className="text-[11px] sm:text-xs font-extrabold text-white truncate">
                {activePlayer?.name ?? '...'}
              </span>
              {activePlayer?.isBot && (
                <span className="text-[8.5px] sm:text-[9px] font-extrabold uppercase px-1 py-0.5 rounded bg-violet-500/45 text-violet-100 shrink-0">
                  BOT
                </span>
              )}
              {isMyTurn && (
                <span className="text-[8.5px] sm:text-[9px] font-extrabold uppercase px-1 sm:px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 shrink-0">
                  Lượt bạn
                </span>
              )}
            </div>
            <div className="text-[9.5px] sm:text-[10px] text-emerald-200/85 truncate">
              {phaseLabel}
              {activeTile ? ` • #${activeTile.id} ${activeTile.shortName}` : ''}
              {activeTileOwner ? ` (${activeTileOwner.name})` : ''}
            </div>
          </div>

          <TurnTimerBadge
            deadlineAt={game.turnDeadlineAt}
            durationMs={game.turnTimerDurationMs}
            clockSyncedAt={game.clockSyncedAt}
            isMyTurn={isMyTurn}
            enableWarningTick
            compact
          />

          <div className="hidden xl:flex items-center gap-1.5 pl-2 ml-1 border-l border-white/10 text-[11px] font-extrabold">
            <span
              data-testid="deck-chance"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-400/30"
              title="Thẻ Cơ Hội"
            >
              <HelpCircle className="w-3 h-3" />
              {game.chanceDeck.length}
            </span>
            <span
              data-testid="deck-chest"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-sky-500/15 text-sky-300 border border-sky-400/30"
              title="Thẻ Khí Vận"
            >
              <Gift className="w-3 h-3" />
              {game.communityChestDeck.length}
            </span>
          </div>
        </div>
      </div>

      {/* MOBILE BOTTOM-RIGHT MINI-BAR: Chuyển hộp xúc xắc sang góc dưới PHẢI để không che quân cờ ở góc dưới trái */}
      <div className="sm:hidden pointer-events-none absolute bottom-2 left-2 right-2 z-20 flex items-end justify-between gap-2">
        <div className="bg-slate-950/62 backdrop-blur-sm border border-white/10 rounded-lg px-1.5 py-0.5 text-[9px] font-medium text-slate-200/90 inline-flex items-center gap-1">
          <Compass className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
          <span>Vuốt xoay</span>
        </div>
        <div
          data-testid="hud-3d-mobile-dice"
          className={`bg-slate-950/75 backdrop-blur-md border border-white/15 rounded-xl px-2 py-1 shadow-lg transition-opacity duration-300 ${
            isPassiveHud ? 'opacity-65' : 'opacity-100'
          }`}
        >
          <DiceDisplay
            lastDice={game.lastDice}
            isRolling={isRolling}
            smoothMode={smoothMode}
            playSound
            mini
          />
        </div>
      </div>

      {/* DESKTOP BOTTOM-RIGHT FLOATING HUD (sm+): Kính mờ Glassmorphism tinh tế (blur 10px), viền mảnh sáng */}
      <div className="hidden sm:flex pointer-events-none absolute bottom-2 right-2 z-20 flex-col items-end gap-1">
        {isPassiveHud ? (
          <div
            data-testid="hud-3d-passive"
            className="pointer-events-auto max-w-[260px] bg-slate-950/60 backdrop-blur-[10px] border border-white/20 rounded-2xl px-2.5 py-1.5 shadow-[0_12px_32px_rgba(2,6,23,0.45)] opacity-80 hover:opacity-100 transition-all duration-300 flex items-center gap-2.5"
          >
            <DiceDisplay
              lastDice={game.lastDice}
              isRolling={isRolling}
              smoothMode={smoothMode}
              playSound
              mini
            />
            <p
              data-testid="turn-status-message"
              className="text-[11px] font-semibold text-slate-100 truncate"
              title={game.statusMessage}
            >
              {game.statusMessage}
            </p>
          </div>
        ) : (
          <div
            data-testid="hud-3d-active"
            className={`hud-3d-compact pointer-events-auto w-full bg-slate-950/65 backdrop-blur-[10px] border border-white/20 rounded-2xl p-2 shadow-[0_18px_42px_-8px_rgba(2,6,23,0.68),inset_0_1px_0_rgba(255,255,255,0.16)] space-y-1.5 transition-all duration-200 ${
              isSingleActionCompact ? 'max-w-[292px]' : 'max-w-[332px]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 px-0.5">
              <DiceDisplay
                lastDice={game.lastDice}
                isRolling={isRolling}
                smoothMode={smoothMode}
                playSound
                mini
              />
              <p
                data-testid="turn-status-message"
                className="flex-1 text-[11px] font-semibold text-emerald-50/95 text-right line-clamp-2 leading-tight"
              >
                {game.statusMessage}
              </p>
            </div>
            {renderActionPanel(false)}
          </div>
        )}

        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-950/60 backdrop-blur-sm border border-white/10 text-[9.5px] font-medium text-slate-200/85">
          <Compass className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
          <span>Kéo xoay • Cuộn zoom • Chạm Minimap/biển hiệu xem Sổ Đỏ</span>
        </span>
      </div>
    </div>
  );
}

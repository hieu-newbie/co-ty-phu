import type { GameRoom, PlayerTokenId } from '@shared/types';
import { randomUUID } from '../engine/random';

export type SessionRole = 'host' | 'guest' | 'spectator';
export type BoardViewMode = '2d' | '3d';

export interface StoredSession {
  roomCode: string;
  playerId: string;
  role: SessionRole;
}

export interface StoredProfile {
  playerName: string;
  tokenId: PlayerTokenId;
}

const KEYS = {
  PLAYER_ID: 'ctp_player_id',
  ROOM_CODE: 'ctp_room_code',
  ROLE: 'ctp_session_role',
  PLAYER_NAME: 'ctp_player_name',
  TOKEN_ID: 'ctp_token_id',
  TAB_SESSION: 'ctp_tab_session',
  HOST_SNAPSHOT: 'ctp_host_room_snapshot',
  BOARD_VIEW_MODE: 'ctp_board_view_mode',
  SMOOTH_MODE: 'ctp_smooth_mode',
} as const;

const CHANNEL_NAME = 'co-ty-phu-session-sync';

export function saveProfile(profile: StoredProfile): void {
  try {
    localStorage.setItem(KEYS.PLAYER_NAME, profile.playerName);
    localStorage.setItem(KEYS.TOKEN_ID, profile.tokenId);
  } catch {
    // Ignore storage errors
  }
}

export function loadProfile(): StoredProfile {
  try {
    const playerName = localStorage.getItem(KEYS.PLAYER_NAME) ?? '';
    const tokenId =
      (localStorage.getItem(KEYS.TOKEN_ID) as PlayerTokenId | null) ?? 'xe-may';
    return { playerName, tokenId };
  } catch {
    return { playerName: '', tokenId: 'xe-may' };
  }
}

export function loadBoardViewMode(): BoardViewMode {
  try {
    const saved = localStorage.getItem(KEYS.BOARD_VIEW_MODE);
    return saved === '3d' ? '3d' : '2d';
  } catch {
    return '2d';
  }
}

export function saveBoardViewMode(mode: BoardViewMode): void {
  try {
    localStorage.setItem(KEYS.BOARD_VIEW_MODE, mode);
  } catch {
    // Ignore storage errors
  }
}

export function loadSmoothMode(): boolean {
  try {
    return localStorage.getItem(KEYS.SMOOTH_MODE) === '1';
  } catch {
    return false;
  }
}

export function saveSmoothMode(enabled: boolean): void {
  try {
    localStorage.setItem(KEYS.SMOOTH_MODE, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

export function saveSession(session: StoredSession): void {
  try {
    localStorage.setItem(KEYS.PLAYER_ID, session.playerId);
    localStorage.setItem(KEYS.ROOM_CODE, session.roomCode);
    localStorage.setItem(KEYS.ROLE, session.role);
    sessionStorage.setItem(KEYS.TAB_SESSION, JSON.stringify(session));
  } catch {
    // Ignore storage errors
  }
}

export function loadTabSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(KEYS.TAB_SESSION);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (parsed.roomCode && parsed.playerId) {
      return {
        roomCode: parsed.roomCode,
        playerId: parsed.playerId,
        role:
          parsed.role === 'host'
            ? 'host'
            : parsed.role === 'spectator'
              ? 'spectator'
              : 'guest',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function loadLocalSession(): StoredSession | null {
  try {
    const playerId = localStorage.getItem(KEYS.PLAYER_ID);
    const roomCode = localStorage.getItem(KEYS.ROOM_CODE);
    const roleRaw = localStorage.getItem(KEYS.ROLE);
    if (roomCode && playerId) {
      return {
        roomCode,
        playerId,
        role:
          roleRaw === 'host'
            ? 'host'
            : roleRaw === 'spectator'
              ? 'spectator'
              : 'guest',
      };
    }
    return null;
  } catch {
    return null;
  }
}

let pendingSnapshotRoom: GameRoom | null = null;
let snapshotDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let snapshotIdleHandle: number | null = null;
let unloadFlushBound = false;

function writeHostSnapshotNow(room: GameRoom): void {
  try {
    const serialized = JSON.stringify(room);
    sessionStorage.setItem(KEYS.HOST_SNAPSHOT, serialized);
    localStorage.setItem(KEYS.HOST_SNAPSHOT, serialized);
  } catch {
    // Ignore storage errors
  }
}

export function saveHostRoomSnapshot(room: GameRoom): void {
  cancelScheduledHostRoomSnapshot();
  writeHostSnapshotNow(room);
}

/**
 * Lưu snapshot phòng Host bằng debounce (mặc định 500ms) + requestIdleCallback
 * để không bao giờ chặn luồng chính (JSON.stringify + localStorage) lúc đang bấm Tung Xúc Xắc / chạy animation.
 */
export function scheduleHostRoomSnapshot(
  room: GameRoom,
  debounceMs = 500
): void {
  pendingSnapshotRoom = room;

  if (!unloadFlushBound && typeof window !== 'undefined') {
    unloadFlushBound = true;
    window.addEventListener('pagehide', flushHostRoomSnapshot);
    window.addEventListener('beforeunload', flushHostRoomSnapshot);
  }

  if (snapshotDebounceTimer !== null) {
    clearTimeout(snapshotDebounceTimer);
  }
  if (
    snapshotIdleHandle !== null &&
    typeof window !== 'undefined' &&
    'cancelIdleCallback' in window
  ) {
    (
      window as Window & { cancelIdleCallback: (id: number) => void }
    ).cancelIdleCallback(snapshotIdleHandle);
    snapshotIdleHandle = null;
  }

  snapshotDebounceTimer = setTimeout(() => {
    snapshotDebounceTimer = null;
    const toSave = pendingSnapshotRoom;
    if (!toSave) return;

    const commit = () => {
      snapshotIdleHandle = null;
      const latest = pendingSnapshotRoom;
      pendingSnapshotRoom = null;
      if (latest) writeHostSnapshotNow(latest);
    };

    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      snapshotIdleHandle = (
        window as Window & {
          requestIdleCallback: (
            cb: () => void,
            opts?: { timeout: number }
          ) => number;
        }
      ).requestIdleCallback(commit, { timeout: 600 });
    } else {
      commit();
    }
  }, debounceMs);
}

export function flushHostRoomSnapshot(): void {
  if (snapshotDebounceTimer !== null) {
    clearTimeout(snapshotDebounceTimer);
    snapshotDebounceTimer = null;
  }
  if (
    snapshotIdleHandle !== null &&
    typeof window !== 'undefined' &&
    'cancelIdleCallback' in window
  ) {
    (
      window as Window & { cancelIdleCallback: (id: number) => void }
    ).cancelIdleCallback(snapshotIdleHandle);
    snapshotIdleHandle = null;
  }
  if (pendingSnapshotRoom) {
    const latest = pendingSnapshotRoom;
    pendingSnapshotRoom = null;
    writeHostSnapshotNow(latest);
  }
}

export function cancelScheduledHostRoomSnapshot(): void {
  pendingSnapshotRoom = null;
  if (snapshotDebounceTimer !== null) {
    clearTimeout(snapshotDebounceTimer);
    snapshotDebounceTimer = null;
  }
  if (
    snapshotIdleHandle !== null &&
    typeof window !== 'undefined' &&
    'cancelIdleCallback' in window
  ) {
    (
      window as Window & { cancelIdleCallback: (id: number) => void }
    ).cancelIdleCallback(snapshotIdleHandle);
    snapshotIdleHandle = null;
  }
}

export function loadHostRoomSnapshot(expectedCode: string): GameRoom | null {
  try {
    const raw =
      sessionStorage.getItem(KEYS.HOST_SNAPSHOT) ??
      localStorage.getItem(KEYS.HOST_SNAPSHOT);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GameRoom;
    if (
      parsed &&
      parsed.code === expectedCode &&
      Array.isArray(parsed.players)
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearHostRoomSnapshot(): void {
  cancelScheduledHostRoomSnapshot();
  try {
    sessionStorage.removeItem(KEYS.HOST_SNAPSHOT);
    localStorage.removeItem(KEYS.HOST_SNAPSHOT);
  } catch {
    // Ignore storage errors
  }
}

export function clearSession(onlyIfMatches?: StoredSession): void {
  try {
    sessionStorage.removeItem(KEYS.TAB_SESSION);
    sessionStorage.removeItem(KEYS.HOST_SNAPSHOT);
    if (onlyIfMatches) {
      const currentPlayerId = localStorage.getItem(KEYS.PLAYER_ID);
      const currentRoomCode = localStorage.getItem(KEYS.ROOM_CODE);
      if (
        currentPlayerId === onlyIfMatches.playerId &&
        currentRoomCode === onlyIfMatches.roomCode
      ) {
        localStorage.removeItem(KEYS.PLAYER_ID);
        localStorage.removeItem(KEYS.ROOM_CODE);
        localStorage.removeItem(KEYS.ROLE);
        localStorage.removeItem(KEYS.HOST_SNAPSHOT);
      }
    } else {
      localStorage.removeItem(KEYS.PLAYER_ID);
      localStorage.removeItem(KEYS.ROOM_CODE);
      localStorage.removeItem(KEYS.ROLE);
      localStorage.removeItem(KEYS.HOST_SNAPSHOT);
    }
  } catch {
    // Ignore storage errors
  }
}

export function isSessionActiveInOtherTab(session: StoredSession): Promise<boolean> {
  if (typeof BroadcastChannel === 'undefined') {
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    const probeId = randomUUID();
    const channel = new BroadcastChannel(CHANNEL_NAME);
    let settled = false;

    const finish = (active: boolean) => {
      if (settled) return;
      settled = true;
      channel.close();
      resolve(active);
    };

    channel.onmessage = (event) => {
      const data = event.data as
        | { type?: string; probeId?: string; playerId?: string; roomCode?: string }
        | undefined;
      if (
        data?.type === 'SESSION_ACTIVE_ACK' &&
        data.probeId === probeId &&
        data.playerId === session.playerId &&
        data.roomCode === session.roomCode
      ) {
        finish(true);
      }
    };

    channel.postMessage({
      type: 'SESSION_ACTIVE_PROBE',
      probeId,
      playerId: session.playerId,
      roomCode: session.roomCode,
    });

    setTimeout(() => finish(false), 160);
  });
}

export function subscribeTabSessionResponder(
  getActiveSession: () => StoredSession | null
): () => void {
  if (typeof BroadcastChannel === 'undefined') {
    return () => undefined;
  }

  const channel = new BroadcastChannel(CHANNEL_NAME);
  channel.onmessage = (event) => {
    const data = event.data as
      | { type?: string; probeId?: string; playerId?: string; roomCode?: string }
      | undefined;
    if (data?.type !== 'SESSION_ACTIVE_PROBE' || !data.probeId) return;

    const current = getActiveSession();
    if (
      current &&
      current.playerId === data.playerId &&
      current.roomCode === data.roomCode
    ) {
      channel.postMessage({
        type: 'SESSION_ACTIVE_ACK',
        probeId: data.probeId,
        playerId: current.playerId,
        roomCode: current.roomCode,
      });
    }
  };

  return () => channel.close();
}

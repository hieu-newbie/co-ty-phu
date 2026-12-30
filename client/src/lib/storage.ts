import type { GameRoom, PlayerTokenId } from '@shared/types';
import { randomUUID } from '../engine/random';

export type SessionRole = 'host' | 'guest';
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
        role: parsed.role === 'host' ? 'host' : 'guest',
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
        role: roleRaw === 'host' ? 'host' : 'guest',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveHostRoomSnapshot(room: GameRoom): void {
  try {
    const serialized = JSON.stringify(room);
    sessionStorage.setItem(KEYS.HOST_SNAPSHOT, serialized);
    localStorage.setItem(KEYS.HOST_SNAPSHOT, serialized);
  } catch {
    // Ignore storage errors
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

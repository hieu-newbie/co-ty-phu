import Peer, { type DataConnection } from 'peerjs';
import type {
  AuctionBidPayload,
  ChatMessage,
  CreateRoomPayload,
  GameRoom,
  JoinRoomPayload,
  PropertyActionPayload,
  ProposeTradePayload,
  ReconnectRoomPayload,
  RemoveBotPayload,
  RespondTradePayload,
  RoomActionResponse,
  RoomControlPayload,
  SelectTokenPayload,
  SendChatPayload,
  SimpleActionResponse,
} from '@shared/types';
import { BotController } from '../engine/botController';
import { randomUUID } from '../engine/random';
import { HostRoomManager, generateRoomPin } from '../engine/roomManager';
import { clearHostRoomSnapshot, saveHostRoomSnapshot } from './storage';

const PEER_PREFIX = 'cotyphu-';
const HOST_LOCAL_PEER_KEY = 'host-local';

const PEER_OPTIONS = {
  debug: 0,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
    ],
  },
};

export type P2PEventName =
  | 'room:join'
  | 'room:reconnect'
  | 'room:leave'
  | 'room:selectToken'
  | 'room:chat'
  | 'room:start'
  | 'room:playAgain'
  | 'room:addBot'
  | 'room:removeBot'
  | 'game:rollDice'
  | 'game:payJailBail'
  | 'game:useJailCard'
  | 'game:buyProperty'
  | 'game:skipProperty'
  | 'game:resolveCard'
  | 'game:endTurn'
  | 'game:buildHouse'
  | 'game:sellHouse'
  | 'game:mortgageProperty'
  | 'game:unmortgageProperty'
  | 'game:auctionBid'
  | 'game:auctionPass'
  | 'game:proposeTrade'
  | 'game:respondTrade'
  | 'game:cancelTrade'
  | 'game:settleDebt'
  | 'game:declareBankruptcy';

type P2PRequestPacket = {
  kind: 'request';
  reqId: string;
  event: P2PEventName;
  payload: unknown;
};

type P2PHostPacket =
  | {
      kind: 'response';
      reqId: string;
      response: RoomActionResponse | SimpleActionResponse;
    }
  | { kind: 'room:updated'; room: GameRoom }
  | { kind: 'room:chatMessage'; message: ChatMessage }
  | { kind: 'game:started'; room: GameRoom }
  | { kind: 'room:closed'; message: string };

export interface P2PListeners {
  onConnectionChange: (connected: boolean) => void;
  onRoomUpdated: (room: GameRoom) => void;
  onChatMessage: (message: ChatMessage) => void;
  onGameStarted: (room: GameRoom) => void;
  onRoomClosed: (reason: string) => void;
}

function cloneRoom(room: GameRoom): GameRoom {
  if (typeof structuredClone === 'function') {
    return structuredClone(room);
  }
  return JSON.parse(JSON.stringify(room)) as GameRoom;
}

function makeHostPeerId(roomCode: string): string {
  return `${PEER_PREFIX}${roomCode.trim().toUpperCase()}`;
}

export class P2PGameClient {
  private mode: 'idle' | 'host' | 'guest' = 'idle';
  private peer: Peer | null = null;
  private hostConn: DataConnection | null = null;
  private readonly guestConns = new Map<string, DataConnection>();
  private readonly pendingRequests = new Map<
    string,
    {
      resolve: (res: RoomActionResponse | SimpleActionResponse) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();

  private readonly roomManager = new HostRoomManager();
  private readonly botController: BotController;
  private listeners: P2PListeners | null = null;
  private currentRoomCode: string | null = null;
  private currentPlayerId: string | null = null;
  private lastAppliedStateVersion = 0;
  private intentionalClose = false;
  private guestReconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.botController = new BotController(this.roomManager.gameEngine);
  }

  public setListeners(listeners: P2PListeners | null): void {
    this.listeners = listeners;
  }

  public getMode(): 'idle' | 'host' | 'guest' {
    return this.mode;
  }

  private clearGuestReconnectTimer(): void {
    if (this.guestReconnectTimer) {
      clearTimeout(this.guestReconnectTimer);
      this.guestReconnectTimer = null;
    }
  }

  private rejectAllPendingRequests(message: string): void {
    for (const [reqId, entry] of this.pendingRequests.entries()) {
      clearTimeout(entry.timer);
      entry.resolve({
        ok: false,
        code: 'UNKNOWN_ERROR',
        message,
      });
      this.pendingRequests.delete(reqId);
    }
  }

  public teardown(notifyGuestsClosed = false): void {
    this.intentionalClose = true;
    this.clearGuestReconnectTimer();
    this.rejectAllPendingRequests('Kết nối đã đóng.');

    if (this.mode === 'host') {
      if (notifyGuestsClosed) {
        const closedPacket: P2PHostPacket = {
          kind: 'room:closed',
          message: 'Chủ phòng đã rời khỏi phòng chơi.',
        };
        for (const conn of this.guestConns.values()) {
          if (conn.open) {
            try {
              conn.send(closedPacket);
            } catch {
              // ignore send error during close
            }
          }
        }
      }
      if (this.currentRoomCode) {
        this.botController.cancelRoomBot(this.currentRoomCode);
      }
      this.roomManager.clearAll();
      clearHostRoomSnapshot();
    }

    for (const conn of this.guestConns.values()) {
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.guestConns.clear();

    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {
        // ignore
      }
      this.hostConn = null;
    }

    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }

    this.mode = 'idle';
    this.currentRoomCode = null;
    this.currentPlayerId = null;
    this.lastAppliedStateVersion = 0;
    this.listeners?.onConnectionChange(true);
  }

  // ==========================================================================
  // CHỦ PHÒNG (HOST): Tạo phòng, mở Peer cotyphu-<PIN>, xử lý toàn bộ Engine
  // ==========================================================================

  private openHostPeer(
    roomCode: string
  ): Promise<{ ok: true; peer: Peer } | { ok: false; code: string; message: string }> {
    return new Promise((resolve) => {
      let settled = false;
      const peerId = makeHostPeerId(roomCode);
      const peer = new Peer(peerId, PEER_OPTIONS);

      const timeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        resolve({
          ok: false,
          code: 'timeout',
          message: 'Không thể kết nối máy chủ tín hiệu P2P lúc này.',
        });
      }, 6500);

      peer.on('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        resolve({ ok: true, peer });
      });

      peer.on('error', (err) => {
        const errType = (err as { type?: string }).type ?? 'unknown';
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          try {
            peer.destroy();
          } catch {
            // ignore
          }
          resolve({
            ok: false,
            code: errType,
            message: err.message || 'Lỗi khởi tạo PeerJS.',
          });
        }
      });
    });
  }

  private attachHostPeerHandlers(peer: Peer): void {
    this.peer = peer;

    peer.on('connection', (conn) => {
      this.guestConns.set(conn.peer, conn);

      conn.on('data', (raw) => {
        const packet = raw as Partial<P2PRequestPacket> | null;
        if (!packet || packet.kind !== 'request' || !packet.reqId || !packet.event) {
          return;
        }
        const response = this.handleAuthoritativeRequest(
          conn.peer,
          packet.event,
          packet.payload
        );
        if (conn.open) {
          const reply: P2PHostPacket = {
            kind: 'response',
            reqId: packet.reqId,
            response,
          };
          try {
            conn.send(reply);
          } catch {
            // ignore
          }
        }
      });

      const handleDrop = () => {
        if (this.guestConns.get(conn.peer) === conn) {
          this.guestConns.delete(conn.peer);
        }
        if (this.mode !== 'host') return;
        const result = this.roomManager.handleDisconnect(conn.peer);
        if (result) {
          this.broadcastRoomFromHost(result.room);
          if (result.systemMessage) {
            this.broadcastChatFromHost(result.systemMessage);
          }
        }
      };

      conn.on('close', handleDrop);
      conn.on('error', handleDrop);
    });

    peer.on('disconnected', () => {
      if (this.intentionalClose || this.mode !== 'host') return;
      try {
        peer.reconnect();
      } catch {
        // ignore
      }
    });
  }

  private broadcastRoomFromHost = (room: GameRoom): void => {
    this.roomManager.bumpStateVersion(room);
    const snapshot = cloneRoom(room);
    saveHostRoomSnapshot(snapshot);

    const packet: P2PHostPacket = { kind: 'room:updated', room: snapshot };
    for (const conn of this.guestConns.values()) {
      if (conn.open) {
        try {
          conn.send(packet);
        } catch {
          // ignore
        }
      }
    }

    this.listeners?.onRoomUpdated(snapshot);
    this.botController.scheduleNextAction(room, this.broadcastRoomFromHost);
  };

  private broadcastChatFromHost(message: ChatMessage): void {
    const packet: P2PHostPacket = { kind: 'room:chatMessage', message };
    for (const conn of this.guestConns.values()) {
      if (conn.open) {
        try {
          conn.send(packet);
        } catch {
          // ignore
        }
      }
    }
    this.listeners?.onChatMessage(message);
  }

  private broadcastGameStartedFromHost(room: GameRoom): void {
    this.roomManager.bumpStateVersion(room);
    const snapshot = cloneRoom(room);
    saveHostRoomSnapshot(snapshot);
    const packet: P2PHostPacket = { kind: 'game:started', room: snapshot };
    for (const conn of this.guestConns.values()) {
      if (conn.open) {
        try {
          conn.send(packet);
        } catch {
          // ignore
        }
      }
    }
    this.listeners?.onGameStarted(snapshot);
  }

  public async createRoom(payload: CreateRoomPayload): Promise<RoomActionResponse> {
    this.teardown(false);
    this.intentionalClose = false;

    const trimmedName = payload.playerName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 20) {
      return {
        ok: false,
        code: 'INVALID_NAME',
        message: 'Tên hiển thị phải từ 2 đến 20 ký tự.',
      };
    }

    // Thử đăng ký mã PIN duy nhất trên PeerJS signaling server (tối đa 3 lần nếu trùng ID)
    let chosenCode = generateRoomPin();
    let openedPeer: Peer | null = null;
    let p2pNotice: string | undefined;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const res = await this.openHostPeer(chosenCode);
      if (res.ok) {
        openedPeer = res.peer;
        break;
      }
      if (res.code === 'unavailable-id') {
        chosenCode = generateRoomPin();
        continue;
      }
      // Nếu mất mạng / signaling tạm bận -> vẫn tạo phòng cục bộ chơi với Bot được ngay!
      p2pNotice =
        'Đã tạo phòng cục bộ (chơi ngay với Bot). Kết nối P2P đang tạm gián đoạn.';
      break;
    }

    const { response } = this.roomManager.createRoom(
      HOST_LOCAL_PEER_KEY,
      trimmedName,
      payload.tokenId,
      chosenCode
    );

    if (!response.ok) {
      openedPeer?.destroy();
      return response;
    }

    this.mode = 'host';
    this.currentRoomCode = response.room.code;
    this.currentPlayerId = response.playerId;

    if (openedPeer) {
      this.attachHostPeerHandlers(openedPeer);
    }

    const snapshot = cloneRoom(response.room);
    saveHostRoomSnapshot(snapshot);
    this.listeners?.onConnectionChange(true);

    return {
      ok: true,
      room: snapshot,
      playerId: response.playerId,
      notice: p2pNotice,
    };
  }

  public async restoreHostRoom(
    savedRoom: GameRoom,
    playerId: string
  ): Promise<RoomActionResponse> {
    this.teardown(false);
    this.intentionalClose = false;

    const restored = this.roomManager.restoreHostRoom(
      savedRoom,
      HOST_LOCAL_PEER_KEY
    );
    const hostPlayer = restored.players.find(
      (p) => p.id === playerId && p.isHost
    );
    if (!hostPlayer) {
      this.roomManager.clearAll();
      return {
        ok: false,
        code: 'SESSION_EXPIRED',
        message: 'Không thể khôi phục phiên chủ phòng.',
      };
    }

    this.mode = 'host';
    this.currentRoomCode = restored.code;
    this.currentPlayerId = playerId;

    const openRes = await this.openHostPeer(restored.code);
    if (openRes.ok) {
      this.attachHostPeerHandlers(openRes.peer);
    }

    if (restored.status === 'playing') {
      this.roomManager.gameEngine.resumeStalledTimers(
        restored,
        this.broadcastRoomFromHost
      );
      this.botController.scheduleNextAction(
        restored,
        this.broadcastRoomFromHost
      );
    }

    const snapshot = cloneRoom(restored);
    saveHostRoomSnapshot(snapshot);
    this.listeners?.onConnectionChange(true);

    return {
      ok: true,
      room: snapshot,
      playerId,
      notice: 'Đã tự động khôi phục phòng chơi của bạn!',
    };
  }

  // ==========================================================================
  // KHÁCH (GUEST): Kết nối P2P trực tiếp tới cotyphu-<PIN> của Chủ phòng
  // ==========================================================================

  private connectToHostPeer(
    roomCode: string
  ): Promise<
    { ok: true; peer: Peer; conn: DataConnection } | { ok: false; message: string }
  > {
    return new Promise((resolve) => {
      let settled = false;
      const targetPeerId = makeHostPeerId(roomCode);
      const peer = new Peer(PEER_OPTIONS);
      let activeConn: DataConnection | null = null;

      const finish = (
        result:
          | { ok: true; peer: Peer; conn: DataConnection }
          | { ok: false; message: string }
      ) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        if (!result.ok) {
          try {
            activeConn?.close();
          } catch {
            // ignore
          }
          try {
            peer.destroy();
          } catch {
            // ignore
          }
        }
        resolve(result);
      };

      const timeout = setTimeout(() => {
        finish({
          ok: false,
          message: `Không tìm thấy phòng "${roomCode}" hoặc chủ phòng không phản hồi. Vui lòng kiểm tra lại mã PIN.`,
        });
      }, 9500);

      peer.on('open', () => {
        if (settled) return;
        const conn = peer.connect(targetPeerId, { reliable: true });
        activeConn = conn;

        conn.on('open', () => {
          finish({ ok: true, peer, conn });
        });

        conn.on('error', () => {
          finish({
            ok: false,
            message: `Không thể kết nối tới phòng "${roomCode}". Vui lòng thử lại.`,
          });
        });
      });

      peer.on('error', (err) => {
        const errType = (err as { type?: string }).type ?? '';
        if (errType === 'peer-unavailable') {
          finish({
            ok: false,
            message: `Không tìm thấy phòng "${roomCode}". Vui lòng kiểm tra lại mã PIN hoặc chắc chắn chủ phòng đang mở phòng.`,
          });
          return;
        }
        finish({
          ok: false,
          message:
            'Không thể kết nối mạng P2P (WebRTC). Vui lòng kiểm tra kết nối internet và thử lại.',
        });
      });
    });
  }

  private attachGuestConnectionHandlers(
    peer: Peer,
    conn: DataConnection,
    roomCode: string
  ): void {
    this.peer = peer;
    this.hostConn = conn;

    conn.on('data', (raw) => {
      const packet = raw as P2PHostPacket | null;
      if (!packet || typeof packet !== 'object' || !('kind' in packet)) return;

      switch (packet.kind) {
        case 'response': {
          const pending = this.pendingRequests.get(packet.reqId);
          if (pending) {
            clearTimeout(pending.timer);
            this.pendingRequests.delete(packet.reqId);
            pending.resolve(packet.response);
          }
          break;
        }
        case 'room:updated': {
          const incomingVersion = packet.room.stateVersion ?? 0;
          if (incomingVersion > 0 && incomingVersion < this.lastAppliedStateVersion) {
            break;
          }
          if (incomingVersion > this.lastAppliedStateVersion) {
            this.lastAppliedStateVersion = incomingVersion;
          }
          this.listeners?.onRoomUpdated(packet.room);
          break;
        }
        case 'room:chatMessage':
          this.listeners?.onChatMessage(packet.message);
          break;
        case 'game:started': {
          const incomingVersion = packet.room.stateVersion ?? 0;
          if (incomingVersion > this.lastAppliedStateVersion) {
            this.lastAppliedStateVersion = incomingVersion;
          }
          this.listeners?.onGameStarted(packet.room);
          break;
        }
        case 'room:closed':
          this.intentionalClose = true;
          this.teardown(false);
          this.listeners?.onRoomClosed(packet.message);
          break;
      }
    });

    conn.on('close', () => {
      if (this.intentionalClose || this.mode !== 'guest') return;
      this.listeners?.onConnectionChange(false);
      this.rejectAllPendingRequests('Mất kết nối tới chủ phòng...');
      // Thử kết nối lại tự động (trường hợp chủ phòng vừa F5)
      if (this.currentPlayerId) {
        const pid = this.currentPlayerId;
        this.scheduleGuestAutoReconnect(roomCode, pid, 1);
      }
    });
  }

  private scheduleGuestAutoReconnect(
    roomCode: string,
    playerId: string,
    attempt: number
  ): void {
    this.clearGuestReconnectTimer();
    if (attempt > 4 || this.intentionalClose) {
      this.teardown(false);
      this.listeners?.onRoomClosed(
        'Mất kết nối tới chủ phòng. Phòng chơi có thể đã đóng.'
      );
      return;
    }

    this.guestReconnectTimer = setTimeout(async () => {
      if (this.intentionalClose) return;
      const res = await this.reconnectGuest({ roomCode, playerId });
      if (res.ok) {
        this.listeners?.onRoomUpdated(res.room);
      } else {
        this.scheduleGuestAutoReconnect(roomCode, playerId, attempt + 1);
      }
    }, 1800);
  }

  private sendGuestRequest<T extends RoomActionResponse | SimpleActionResponse>(
    event: P2PEventName,
    payload: unknown
  ): Promise<T> {
    if (!this.hostConn || !this.hostConn.open) {
      return Promise.resolve({
        ok: false,
        code: 'UNKNOWN_ERROR',
        message: 'Chưa kết nối tới chủ phòng.',
      } as T);
    }

    return new Promise<T>((resolve) => {
      const reqId = randomUUID();
      const timer = setTimeout(() => {
        this.pendingRequests.delete(reqId);
        resolve({
          ok: false,
          code: 'UNKNOWN_ERROR',
          message: 'Yêu cầu quá thời gian chờ phản hồi từ chủ phòng.',
        } as T);
      }, 7000);

      this.pendingRequests.set(reqId, {
        resolve: resolve as (
          res: RoomActionResponse | SimpleActionResponse
        ) => void,
        timer,
      });

      const packet: P2PRequestPacket = {
        kind: 'request',
        reqId,
        event,
        payload,
      };
      try {
        this.hostConn!.send(packet);
      } catch {
        clearTimeout(timer);
        this.pendingRequests.delete(reqId);
        resolve({
          ok: false,
          code: 'UNKNOWN_ERROR',
          message: 'Không thể gửi dữ liệu tới chủ phòng.',
        } as T);
      }
    });
  }

  public async joinRoom(payload: JoinRoomPayload): Promise<RoomActionResponse> {
    this.teardown(false);
    this.intentionalClose = false;

    const normalizedCode = payload.roomCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');

    if (normalizedCode.length !== 6) {
      return {
        ok: false,
        code: 'INVALID_ROOM_CODE',
        message: 'Mã PIN phòng phải gồm đúng 6 ký tự.',
      };
    }

    const connRes = await this.connectToHostPeer(normalizedCode);
    if (!connRes.ok) {
      return {
        ok: false,
        code: 'ROOM_NOT_FOUND',
        message: connRes.message,
      };
    }

    this.mode = 'guest';
    this.attachGuestConnectionHandlers(connRes.peer, connRes.conn, normalizedCode);

    const response = await this.sendGuestRequest<RoomActionResponse>('room:join', {
      ...payload,
      roomCode: normalizedCode,
    });

    if (!response.ok) {
      this.teardown(false);
      return response;
    }

    this.currentRoomCode = response.room.code;
    this.currentPlayerId = response.playerId;
    this.lastAppliedStateVersion = response.room.stateVersion ?? 0;
    this.listeners?.onConnectionChange(true);
    return response;
  }

  public async reconnectGuest(
    payload: ReconnectRoomPayload
  ): Promise<RoomActionResponse> {
    this.teardown(false);
    this.intentionalClose = false;

    const normalizedCode = payload.roomCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');

    const connRes = await this.connectToHostPeer(normalizedCode);
    if (!connRes.ok) {
      return {
        ok: false,
        code: 'SESSION_EXPIRED',
        message: connRes.message,
      };
    }

    this.mode = 'guest';
    this.attachGuestConnectionHandlers(connRes.peer, connRes.conn, normalizedCode);

    const response = await this.sendGuestRequest<RoomActionResponse>(
      'room:reconnect',
      { roomCode: normalizedCode, playerId: payload.playerId }
    );

    if (!response.ok) {
      this.teardown(false);
      return response;
    }

    this.currentRoomCode = response.room.code;
    this.currentPlayerId = response.playerId;
    this.lastAppliedStateVersion = response.room.stateVersion ?? 0;
    this.listeners?.onConnectionChange(true);
    return response;
  }

  // ==========================================================================
  // DISPATCH CHUNG: Host thực thi trực tiếp, Guest gửi WebRTC tới Host
  // ==========================================================================

  public async emitAction(
    event: P2PEventName,
    payload: unknown
  ): Promise<SimpleActionResponse> {
    if (event === 'room:leave') {
      if (this.mode === 'host') {
        this.teardown(true);
        return { ok: true };
      }
      if (this.mode === 'guest') {
        this.intentionalClose = true;
        if (this.hostConn?.open) {
          await this.sendGuestRequest<SimpleActionResponse>('room:leave', payload);
        }
        this.teardown(false);
        return { ok: true };
      }
      return { ok: true };
    }

    if (this.mode === 'host') {
      const res = this.handleAuthoritativeRequest(
        HOST_LOCAL_PEER_KEY,
        event,
        payload
      );
      return res;
    }

    if (this.mode === 'guest') {
      return this.sendGuestRequest<SimpleActionResponse>(event, payload);
    }

    return {
      ok: false,
      code: 'SESSION_EXPIRED',
      message: 'Bạn hiện chưa ở trong phòng chơi nào.',
    };
  }

  private handleAuthoritativeRequest(
    callerPeerId: string,
    event: P2PEventName,
    rawPayload: unknown
  ): RoomActionResponse | SimpleActionResponse {
    // Host-authoritative identity check: chặn mọi gói tin giả mạo playerId / roomCode từ Peer khác
    if (event !== 'room:join' && event !== 'room:reconnect') {
      const ctrl = rawPayload as Partial<RoomControlPayload> | null;
      const roomCode = ctrl?.roomCode ?? '';
      const claimedPlayerId = ctrl?.playerId ?? '';
      if (
        !this.roomManager.verifyCallerIdentity(
          callerPeerId,
          roomCode,
          claimedPlayerId
        )
      ) {
        return {
          ok: false,
          code: 'INVALID_ACTION',
          message:
            'Xác thực quyền người chơi thất bại (Host-authoritative validation).',
        };
      }
    }

    switch (event) {
      case 'room:join': {
        const p = rawPayload as JoinRoomPayload;
        const { response, systemMessage } = this.roomManager.joinRoom(
          callerPeerId,
          p?.roomCode ?? '',
          p?.playerName ?? '',
          p?.tokenId ?? 'xe-may'
        );
        if (response.ok) {
          this.broadcastRoomFromHost(response.room);
          if (systemMessage) this.broadcastChatFromHost(systemMessage);
          return { ...response, room: cloneRoom(response.room) };
        }
        return response;
      }

      case 'room:reconnect': {
        const p = rawPayload as ReconnectRoomPayload;
        const { response, systemMessage } = this.roomManager.reconnectPlayer(
          callerPeerId,
          p?.roomCode ?? '',
          p?.playerId ?? ''
        );
        if (response.ok) {
          this.broadcastRoomFromHost(response.room);
          if (systemMessage) this.broadcastChatFromHost(systemMessage);
          return { ...response, room: cloneRoom(response.room) };
        }
        return response;
      }

      case 'room:leave': {
        const p = rawPayload as RoomControlPayload;
        const { response, room, roomDeleted, systemMessages } =
          this.roomManager.leaveRoom(p?.roomCode ?? '', p?.playerId ?? '');
        if (room && !roomDeleted) {
          this.broadcastRoomFromHost(room);
          for (const msg of systemMessages ?? []) {
            this.broadcastChatFromHost(msg);
          }
        }
        return response;
      }

      case 'room:selectToken': {
        const p = rawPayload as SelectTokenPayload;
        const { response, room } = this.roomManager.selectToken(
          p?.roomCode ?? '',
          p?.playerId ?? '',
          p?.tokenId
        );
        if (response.ok && room) this.broadcastRoomFromHost(room);
        return response;
      }

      case 'room:chat': {
        const p = rawPayload as SendChatPayload;
        const { response, message } = this.roomManager.addChatMessage(
          p?.roomCode ?? '',
          p?.playerId ?? '',
          p?.text ?? ''
        );
        if (response.ok && message) {
          this.broadcastChatFromHost(message);
          const room = this.roomManager.getRoom(p?.roomCode ?? '');
          if (room) saveHostRoomSnapshot(cloneRoom(room));
        }
        return response;
      }

      case 'room:addBot': {
        const p = rawPayload as RoomControlPayload;
        const { response, room, systemMessage } = this.roomManager.addBot(
          p?.roomCode ?? '',
          p?.playerId ?? ''
        );
        if (response.ok && room) {
          this.broadcastRoomFromHost(room);
          if (systemMessage) this.broadcastChatFromHost(systemMessage);
        }
        return response;
      }

      case 'room:removeBot': {
        const p = rawPayload as RemoveBotPayload;
        const { response, room, systemMessage } = this.roomManager.removeBot(
          p?.roomCode ?? '',
          p?.playerId ?? '',
          p?.botId ?? ''
        );
        if (response.ok && room) {
          this.broadcastRoomFromHost(room);
          if (systemMessage) this.broadcastChatFromHost(systemMessage);
        }
        return response;
      }

      case 'room:start': {
        const p = rawPayload as RoomControlPayload;
        const { response, room, systemMessage } = this.roomManager.startGame(
          p?.roomCode ?? '',
          p?.playerId ?? ''
        );
        if (response.ok && room) {
          this.broadcastRoomFromHost(room);
          if (systemMessage) this.broadcastChatFromHost(systemMessage);
          this.broadcastGameStartedFromHost(room);
        }
        return response;
      }

      case 'room:playAgain': {
        const p = rawPayload as RoomControlPayload;
        const { response, room, systemMessage } = this.roomManager.resetToLobby(
          p?.roomCode ?? '',
          p?.playerId ?? ''
        );
        if (response.ok && room) {
          this.botController.cancelRoomBot(room.code);
          this.broadcastRoomFromHost(room);
          if (systemMessage) this.broadcastChatFromHost(systemMessage);
        }
        return response;
      }

      // ---- Core Game Engine & Phase 3 Actions ----
      case 'game:rollDice': {
        const p = rawPayload as RoomControlPayload;
        const room = this.roomManager.getRoom(p?.roomCode ?? '');
        const { response, updated } = this.roomManager.gameEngine.rollDice(
          room,
          p?.playerId ?? '',
          this.broadcastRoomFromHost
        );
        if (updated && room) this.broadcastRoomFromHost(room);
        return response;
      }

      case 'game:payJailBail': {
        const p = rawPayload as RoomControlPayload;
        const room = this.roomManager.getRoom(p?.roomCode ?? '');
        const { response, updated } = this.roomManager.gameEngine.payJailBail(
          room,
          p?.playerId ?? ''
        );
        if (updated && room) this.broadcastRoomFromHost(room);
        return response;
      }

      case 'game:useJailCard': {
        const p = rawPayload as RoomControlPayload;
        const room = this.roomManager.getRoom(p?.roomCode ?? '');
        const { response, updated } = this.roomManager.gameEngine.useJailCard(
          room,
          p?.playerId ?? ''
        );
        if (updated && room) this.broadcastRoomFromHost(room);
        return response;
      }

      case 'game:buyProperty': {
        const p = rawPayload as RoomControlPayload;
        const room = this.roomManager.getRoom(p?.roomCode ?? '');
        const { response, updated } = this.roomManager.gameEngine.buyProperty(
          room,
          p?.playerId ?? ''
        );
        if (updated && room) this.broadcastRoomFromHost(room);
        return response;
      }

      case 'game:skipProperty': {
        const p = rawPayload as RoomControlPayload;
        const room = this.roomManager.getRoom(p?.roomCode ?? '');
        const { response, updated } = this.roomManager.gameEngine.skipProperty(
          room,
          p?.playerId ?? '',
          this.broadcastRoomFromHost
        );
        if (updated && room) this.broadcastRoomFromHost(room);
        return response;
      }

      case 'game:resolveCard': {
        const p = rawPayload as RoomControlPayload;
        const room = this.roomManager.getRoom(p?.roomCode ?? '');
        const { response, updated } = this.roomManager.gameEngine.resolveCard(
          room,
          p?.playerId ?? '',
          this.broadcastRoomFromHost
        );
        if (updated && room) this.broadcastRoomFromHost(room);
        return response;
      }

      case 'game:endTurn': {
        const p = rawPayload as RoomControlPayload;
        const room = this.roomManager.getRoom(p?.roomCode ?? '');
        const { response, updated } = this.roomManager.gameEngine.endTurn(
          room,
          p?.playerId ?? ''
        );
        if (updated && room) this.broadcastRoomFromHost(room);
        return response;
      }

      case 'game:buildHouse': {
        const p = rawPayload as PropertyActionPayload;
        const room = this.roomManager.getRoom(p?.roomCode ?? '');
        const { response, updated } = this.roomManager.gameEngine.buildHouse(
          room,
          p?.playerId ?? '',
          p?.tileId
        );
        if (updated && room) this.broadcastRoomFromHost(room);
        return response;
      }

      case 'game:sellHouse': {
        const p = rawPayload as PropertyActionPayload;
        const room = this.roomManager.getRoom(p?.roomCode ?? '');
        const { response, updated } = this.roomManager.gameEngine.sellHouse(
          room,
          p?.playerId ?? '',
          p?.tileId
        );
        if (updated && room) this.broadcastRoomFromHost(room);
        return response;
      }

      case 'game:mortgageProperty': {
        const p = rawPayload as PropertyActionPayload;
        const room = this.roomManager.getRoom(p?.roomCode ?? '');
        const { response, updated } =
          this.roomManager.gameEngine.mortgageProperty(
            room,
            p?.playerId ?? '',
            p?.tileId
          );
        if (updated && room) this.broadcastRoomFromHost(room);
        return response;
      }

      case 'game:unmortgageProperty': {
        const p = rawPayload as PropertyActionPayload;
        const room = this.roomManager.getRoom(p?.roomCode ?? '');
        const { response, updated } =
          this.roomManager.gameEngine.unmortgageProperty(
            room,
            p?.playerId ?? '',
            p?.tileId
          );
        if (updated && room) this.broadcastRoomFromHost(room);
        return response;
      }

      case 'game:auctionBid': {
        const p = rawPayload as AuctionBidPayload;
        const room = this.roomManager.getRoom(p?.roomCode ?? '');
        const { response, updated } = this.roomManager.gameEngine.auctionBid(
          room,
          p?.playerId ?? '',
          p?.amount,
          this.broadcastRoomFromHost
        );
        if (updated && room) this.broadcastRoomFromHost(room);
        return response;
      }

      case 'game:auctionPass': {
        const p = rawPayload as RoomControlPayload;
        const room = this.roomManager.getRoom(p?.roomCode ?? '');
        const { response, updated } = this.roomManager.gameEngine.auctionPass(
          room,
          p?.playerId ?? '',
          this.broadcastRoomFromHost
        );
        if (updated && room) this.broadcastRoomFromHost(room);
        return response;
      }

      case 'game:proposeTrade': {
        const p = rawPayload as ProposeTradePayload;
        const room = this.roomManager.getRoom(p?.roomCode ?? '');
        const { response, updated } = this.roomManager.gameEngine.proposeTrade(
          room,
          p
        );
        if (updated && room) this.broadcastRoomFromHost(room);
        return response;
      }

      case 'game:respondTrade': {
        const p = rawPayload as RespondTradePayload;
        const room = this.roomManager.getRoom(p?.roomCode ?? '');
        const { response, updated } = this.roomManager.gameEngine.respondTrade(
          room,
          p?.playerId ?? '',
          p?.tradeId ?? '',
          Boolean(p?.accept)
        );
        if (updated && room) this.broadcastRoomFromHost(room);
        return response;
      }

      case 'game:cancelTrade': {
        const p = rawPayload as RoomControlPayload;
        const room = this.roomManager.getRoom(p?.roomCode ?? '');
        const { response, updated } = this.roomManager.gameEngine.cancelTrade(
          room,
          p?.playerId ?? ''
        );
        if (updated && room) this.broadcastRoomFromHost(room);
        return response;
      }

      case 'game:settleDebt': {
        const p = rawPayload as RoomControlPayload;
        const room = this.roomManager.getRoom(p?.roomCode ?? '');
        const { response, updated } = this.roomManager.gameEngine.settleDebt(
          room,
          p?.playerId ?? '',
          this.broadcastRoomFromHost
        );
        if (updated && room) this.broadcastRoomFromHost(room);
        return response;
      }

      case 'game:declareBankruptcy': {
        const p = rawPayload as RoomControlPayload;
        const room = this.roomManager.getRoom(p?.roomCode ?? '');
        const { response, updated } =
          this.roomManager.gameEngine.declareBankruptcy(
            room,
            p?.playerId ?? ''
          );
        if (updated && room) this.broadcastRoomFromHost(room);
        return response;
      }

      default:
        return {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Sự kiện không được hỗ trợ.',
        };
    }
  }
}

export const p2pClient = new P2PGameClient();

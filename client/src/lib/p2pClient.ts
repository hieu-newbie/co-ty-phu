import Peer, { type DataConnection, type PeerOptions } from 'peerjs';
import type {
  AuctionBidPayload,
  ChatMessage,
  CreateRoomPayload,
  GameRoom,
  HostPlayerInterventionPayload,
  JoinRoomPayload,
  PropertyActionPayload,
  ProposeTradePayload,
  ReconnectRoomPayload,
  RemoveBotPayload,
  RespondTradePayload,
  RoomActionResponse,
  RoomControlPayload,
  RoomErrorCode,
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

const HOST_OPEN_TIMEOUT_MS = 12_000;
const GUEST_CONNECT_TIMEOUT_MS = 15_000;
const GUEST_RPC_TIMEOUT_MS = 12_000;
const MAX_JOIN_ATTEMPTS = 3;
const HOST_SIGNALING_WATCHDOG_MS = 6_000;
const GUEST_HEARTBEAT_INTERVAL_MS = 3_500;
const GUEST_HEARTBEAT_TIMEOUT_MS = 9_000;

/**
 * Cấu hình PeerJS với nhiều máy chủ STUN dự phòng (Google + Cloudflare)
 * và pingInterval để giữ kết nối signaling ổn định lâu dài cho máy thứ 3..6 vào phòng.
 */
export const PEER_OPTIONS: PeerOptions = {
  debug: 0,
  pingInterval: 5000,
  config: {
    iceCandidatePoolSize: 10,
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      { urls: 'stun:stun3.l.google.com:19302' },
      { urls: 'stun:stun4.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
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
  | 'game:declareBankruptcy'
  | 'game:convertDisconnectedToBot'
  | 'game:skipDisconnectedTurn';

type P2PGuestPacket =
  | {
      kind: 'request';
      reqId: string;
      event: P2PEventName;
      payload: unknown;
    }
  | { kind: 'pong'; ts: number }
  | { kind: 'bye' };

type P2PHostPacket =
  | {
      kind: 'response';
      reqId: string;
      response: RoomActionResponse | SimpleActionResponse;
    }
  | { kind: 'room:updated'; room: GameRoom }
  | { kind: 'room:chatMessage'; message: ChatMessage }
  | { kind: 'game:started'; room: GameRoom }
  | { kind: 'room:closed'; message: string }
  | { kind: 'ping'; ts: number };

export interface P2PListeners {
  onConnectionChange: (connected: boolean) => void;
  onRoomUpdated: (room: GameRoom) => void;
  onChatMessage: (message: ChatMessage) => void;
  onGameStarted: (room: GameRoom) => void;
  onRoomClosed: (reason: string) => void;
}

export type JoinProgressCallback = (attempt: number, maxAttempts: number) => void;

type ConnectAttemptResult =
  | { ok: true; peer: Peer; conn: DataConnection }
  | {
      ok: false;
      code: RoomErrorCode;
      message: string;
      retryable: boolean;
    };

function cloneRoom(room: GameRoom): GameRoom {
  if (typeof structuredClone === 'function') {
    return structuredClone(room);
  }
  return JSON.parse(JSON.stringify(room)) as GameRoom;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Chuẩn hóa mã PIN 6 ký tự (hỗ trợ cả khi người dùng dán mã có khoảng trắng, chữ thường
 * hoặc dán nguyên link mời ?room=XXXXXX từ Zalo/Messenger).
 */
export function normalizeRoomPin(raw: string): string {
  const trimmed = raw.trim();
  const roomQueryMatch = trimmed.match(/[?&]room=([A-Za-z0-9]{1,12})/i);
  const candidate = roomQueryMatch ? roomQueryMatch[1] : trimmed;
  return candidate.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function makeHostPeerId(roomCode: string): string {
  return `${PEER_PREFIX}${normalizeRoomPin(roomCode)}`;
}

function classifyPeerError(
  errType: string,
  roomCode: string,
  stage: 'signaling' | 'webrtc'
): { code: RoomErrorCode; message: string; retryable: boolean } {
  switch (errType) {
    case 'peer-unavailable':
      return {
        code: 'PEER_NOT_FOUND',
        message: `Không tìm thấy phòng "${roomCode}" hoặc Chủ phòng đã thoát / chưa kết nối mạng P2P [ERR_PEER_UNAVAILABLE].`,
        retryable: true, // Thử lại 1 nhịp phòng trường hợp Host vừa reconnect signaling
      };
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed':
    case 'ssl-unavailable':
      return {
        code: 'SIGNALING_FAILED',
        message: `Không kết nối được máy chủ tín hiệu PeerJS (kiểm tra mạng hoặc VPN/tường lửa) [ERR_SIGNALING:${errType}].`,
        retryable: true,
      };
    case 'webrtc':
      return {
        code: 'WEBRTC_NAT_BLOCKED',
        message:
          'Bị chặn kết nối WebRTC/NAT giữa 2 mạng. Hãy thử đổi sang cùng Wi-Fi hoặc tắt VPN/4G đối xứng [ERR_WEBRTC_NAT].',
        retryable: true,
      };
    case 'browser-incompatible':
      return {
        code: 'WEBRTC_NAT_BLOCKED',
        message:
          'Trình duyệt hiện tại không hỗ trợ đầy đủ WebRTC P2P. Vui lòng mở bằng Chrome, Safari hoặc Edge [ERR_BROWSER_WEBRTC].',
        retryable: false,
      };
    case 'invalid-id':
      return {
        code: 'INVALID_ROOM_CODE',
        message: `Mã phòng "${roomCode}" không hợp lệ [ERR_INVALID_PIN].`,
        retryable: false,
      };
    default:
      if (stage === 'signaling') {
        return {
          code: 'SIGNALING_FAILED',
          message: `Lỗi kết nối máy chủ tín hiệu PeerJS (${errType || 'unknown'}) [ERR_SIGNALING].`,
          retryable: true,
        };
      }
      return {
        code: 'WEBRTC_NAT_BLOCKED',
        message: `Không thể thiết lập kênh dữ liệu P2P tới phòng "${roomCode}" (${errType || 'webrtc'}) [ERR_WEBRTC_CONN].`,
        retryable: true,
      };
  }
}

export class P2PGameClient {
  private mode: 'idle' | 'host' | 'guest' = 'idle';
  private peer: Peer | null = null;
  private hostConn: DataConnection | null = null;

  // Host quản lý chính xác từng DataConnection theo peerId, hàng đợi gửi & heartbeat sống
  private readonly guestConns = new Map<string, DataConnection>();
  private readonly guestLastSeenAt = new Map<string, number>();
  private readonly guestDropHandlers = new Map<string, () => void>();
  private readonly connOutboundQueues = new WeakMap<
    DataConnection,
    P2PHostPacket[]
  >();

  private readonly pendingRequests = new Map<
    string,
    {
      resolve: (res: RoomActionResponse | SimpleActionResponse) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();

  private readonly roomManager = new HostRoomManager();
  private readonly botController: BotController;
  private readonly clientInstanceId = randomUUID();
  private listeners: P2PListeners | null = null;
  private currentRoomCode: string | null = null;
  private currentPlayerId: string | null = null;
  private lastAppliedStateVersion = 0;
  private intentionalClose = false;
  private guestReconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private hostSignalingWatchdog: ReturnType<typeof setInterval> | null = null;
  private hostHeartbeatInterval: ReturnType<typeof setInterval> | null = null;
  private hostReconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private hostReconnectAttempts = 0;
  private hostReopeningSignaling = false;

  constructor() {
    this.botController = new BotController(this.roomManager.gameEngine);

    // Gửi gói `bye` ngay khi tab Khách đóng/F5 để Chủ phòng phát hiện mất kết nối tức thì (< 200ms)
    if (typeof window !== 'undefined') {
      const notifyGuestBye = () => {
        if (this.mode === 'guest' && this.hostConn?.open) {
          try {
            const byePacket: P2PGuestPacket = { kind: 'bye' };
            this.hostConn.send(byePacket);
            this.hostConn.close();
          } catch {
            // ignore during page unload
          }
        }
      };
      window.addEventListener('pagehide', notifyGuestBye);
      window.addEventListener('beforeunload', notifyGuestBye);
    }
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

  private clearHostSignalingTimers(): void {
    if (this.hostSignalingWatchdog) {
      clearInterval(this.hostSignalingWatchdog);
      this.hostSignalingWatchdog = null;
    }
    if (this.hostHeartbeatInterval) {
      clearInterval(this.hostHeartbeatInterval);
      this.hostHeartbeatInterval = null;
    }
    if (this.hostReconnectTimer) {
      clearTimeout(this.hostReconnectTimer);
      this.hostReconnectTimer = null;
    }
    this.hostReconnectAttempts = 0;
    this.hostReopeningSignaling = false;
  }

  private rejectAllPendingRequests(
    message: string,
    code: RoomErrorCode = 'UNKNOWN_ERROR'
  ): void {
    for (const [reqId, entry] of this.pendingRequests.entries()) {
      clearTimeout(entry.timer);
      entry.resolve({
        ok: false,
        code,
        message,
      });
      this.pendingRequests.delete(reqId);
    }
  }

  /**
   * Gửi gói tin an toàn từ Host -> Guest:
   * Nếu DataChannel trên máy Host chưa kịp chuyển sang `conn.open === true` (race condition phổ biến trên PeerJS),
   * gói tin được đưa vào hàng đợi và đẩy ra ngay khi `conn.on('open')` kích hoạt, tuyệt đối không làm rơi gói `room:join`!
   */
  private safeSendToGuest(conn: DataConnection, packet: P2PHostPacket): void {
    if (conn.open) {
      try {
        conn.send(packet);
        return;
      } catch {
        // Fallback enqueue if channel was still transitioning
      }
    }

    const queue = this.connOutboundQueues.get(conn) ?? [];
    if (queue.length < 32) {
      queue.push(packet);
      this.connOutboundQueues.set(conn, queue);
    }
  }

  private flushGuestQueue(conn: DataConnection): void {
    if (!conn.open) return;
    const queue = this.connOutboundQueues.get(conn);
    if (!queue || queue.length === 0) return;
    this.connOutboundQueues.delete(conn);
    for (const packet of queue) {
      if (!conn.open) break;
      try {
        conn.send(packet);
      } catch {
        // ignore send error on closing channel
      }
    }
  }

  public teardown(notifyGuestsClosed = false): void {
    this.intentionalClose = true;
    this.clearGuestReconnectTimer();
    this.clearHostSignalingTimers();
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
    this.guestLastSeenAt.clear();
    this.guestDropHandlers.clear();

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
  // CHỦ PHÒNG (HOST): Mở Peer cotyphu-<PIN>, giữ tín hiệu sống & quản lý 2–6 người
  // ==========================================================================

  private openHostPeer(
    roomCode: string
  ): Promise<
    { ok: true; peer: Peer } | { ok: false; code: string; message: string }
  > {
    return new Promise((resolve) => {
      let settled = false;
      const peerId = makeHostPeerId(roomCode);
      const peer = new Peer(peerId, PEER_OPTIONS);

      const timeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          peer.destroy();
        } catch {
          // ignore
        }
        resolve({
          ok: false,
          code: 'timeout',
          message:
            'Không thể kết nối máy chủ tín hiệu PeerJS lúc này [ERR_SIGNALING_TIMEOUT].',
        });
      }, HOST_OPEN_TIMEOUT_MS);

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

  private scheduleHostSignalingReconnect(): void {
    if (this.intentionalClose || this.mode !== 'host') return;
    if (this.hostReconnectTimer) return;

    const delayMs = Math.min(
      10_000,
      1500 * Math.pow(1.6, Math.min(this.hostReconnectAttempts, 5))
    );
    this.hostReconnectAttempts += 1;

    this.hostReconnectTimer = setTimeout(() => {
      this.hostReconnectTimer = null;
      if (this.intentionalClose || this.mode !== 'host') return;

      if (this.peer && !this.peer.destroyed && this.peer.disconnected) {
        try {
          this.peer.reconnect();
        } catch {
          // Nếu reconnect không được -> watchdog sẽ mở lại Peer mới
        }
        return;
      }

      if (!this.peer || this.peer.destroyed) {
        void this.reopenHostSignalingPeer();
      }
    }, delayMs);
  }

  private async reopenHostSignalingPeer(): Promise<void> {
    if (
      this.intentionalClose ||
      this.mode !== 'host' ||
      !this.currentRoomCode ||
      this.hostReopeningSignaling
    ) {
      return;
    }

    this.hostReopeningSignaling = true;
    const roomCode = this.currentRoomCode;
    try {
      const res = await this.openHostPeer(roomCode);
      if (
        res.ok &&
        !this.intentionalClose &&
        this.mode === 'host' &&
        this.currentRoomCode === roomCode
      ) {
        this.hostReconnectAttempts = 0;
        this.attachHostPeerHandlers(res.peer);
      } else if (!res.ok) {
        this.scheduleHostSignalingReconnect();
      }
    } finally {
      this.hostReopeningSignaling = false;
    }
  }

  private startHostSignalingWatchdog(): void {
    this.clearHostSignalingTimers();
    this.hostSignalingWatchdog = setInterval(() => {
      if (this.intentionalClose || this.mode !== 'host') return;
      if (!this.peer || this.peer.destroyed) {
        void this.reopenHostSignalingPeer();
      } else if (this.peer.disconnected) {
        this.scheduleHostSignalingReconnect();
      }
    }, HOST_SIGNALING_WATCHDOG_MS);

    // Heartbeat WebRTC DataChannel (3.5s/lần): phát hiện khách rớt mạng đột ngột hoặc đóng tab <= 9 giây
    this.hostHeartbeatInterval = setInterval(() => {
      if (this.intentionalClose || this.mode !== 'host') return;
      const now = Date.now();
      const pingPacket: P2PHostPacket = { kind: 'ping', ts: now };

      for (const [remotePeerId, conn] of Array.from(this.guestConns.entries())) {
        const lastSeen = this.guestLastSeenAt.get(remotePeerId) ?? now;
        if (now - lastSeen > GUEST_HEARTBEAT_TIMEOUT_MS) {
          const drop = this.guestDropHandlers.get(remotePeerId);
          try {
            conn.close();
          } catch {
            // ignore
          }
          drop?.();
          continue;
        }
        if (conn.open) {
          try {
            conn.send(pingPacket);
          } catch {
            const drop = this.guestDropHandlers.get(remotePeerId);
            drop?.();
          }
        }
      }
    }, GUEST_HEARTBEAT_INTERVAL_MS);
  }

  private attachHostPeerHandlers(peer: Peer): void {
    if (this.peer && this.peer !== peer && !this.peer.destroyed) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
    }
    this.peer = peer;

    peer.on('open', () => {
      this.hostReconnectAttempts = 0;
    });

    peer.on('connection', (conn) => {
      const remotePeerId = conn.peer;
      const previousConn = this.guestConns.get(remotePeerId);
      if (previousConn && previousConn !== conn) {
        try {
          previousConn.close();
        } catch {
          // ignore stale connection close error
        }
      }
      this.guestConns.set(remotePeerId, conn);
      this.guestLastSeenAt.set(remotePeerId, Date.now());

      let dropped = false;
      let iceCleanup: (() => void) | null = null;

      const handleDrop = () => {
        if (dropped) return;
        dropped = true;
        iceCleanup?.();
        iceCleanup = null;
        this.connOutboundQueues.delete(conn);

        // Chỉ xử lý rớt kết nối nếu đây vẫn là kết nối hiện hành của remotePeerId
        if (this.guestConns.get(remotePeerId) !== conn) {
          return;
        }
        this.guestConns.delete(remotePeerId);
        this.guestLastSeenAt.delete(remotePeerId);
        this.guestDropHandlers.delete(remotePeerId);
        if (this.mode !== 'host') return;

        const result = this.roomManager.handleDisconnect(remotePeerId);
        if (result) {
          this.broadcastRoomFromHost(result.room);
          if (result.systemMessage) {
            this.broadcastChatFromHost(result.systemMessage);
          }
        }
      };

      this.guestDropHandlers.set(remotePeerId, handleDrop);

      const pc = (conn as unknown as { peerConnection?: RTCPeerConnection })
        .peerConnection;
      if (pc) {
        const onIceStateChange = () => {
          if (
            pc.iceConnectionState === 'failed' ||
            pc.iceConnectionState === 'closed'
          ) {
            handleDrop();
          }
        };
        pc.addEventListener('iceconnectionstatechange', onIceStateChange);
        iceCleanup = () =>
          pc.removeEventListener('iceconnectionstatechange', onIceStateChange);
      }

      conn.on('open', () => {
        if (this.guestConns.get(remotePeerId) !== conn) return;
        this.guestLastSeenAt.set(remotePeerId, Date.now());
        this.flushGuestQueue(conn);

        // Đẩy ngay snapshot mới nhất nếu Peer này đã gắn với người chơi trong phòng
        const boundRoom = this.roomManager.getRoomForPeer(remotePeerId);
        if (boundRoom) {
          this.safeSendToGuest(conn, {
            kind: 'room:updated',
            room: cloneRoom(boundRoom),
          });
        }
      });

      conn.on('data', (raw) => {
        if (this.guestConns.get(remotePeerId) !== conn) return;
        this.guestLastSeenAt.set(remotePeerId, Date.now());
        const packet = raw as Partial<P2PGuestPacket> | null;
        if (!packet || typeof packet !== 'object' || !('kind' in packet)) {
          return;
        }
        if (packet.kind === 'pong') {
          return;
        }
        if (packet.kind === 'bye') {
          handleDrop();
          return;
        }
        if (packet.kind !== 'request' || !packet.reqId || !packet.event) {
          return;
        }
        const response = this.handleAuthoritativeRequest(
          remotePeerId,
          packet.event,
          packet.payload
        );
        const reply: P2PHostPacket = {
          kind: 'response',
          reqId: packet.reqId,
          response,
        };
        this.safeSendToGuest(conn, reply);
      });

      conn.on('close', handleDrop);
      conn.on('error', handleDrop);
    });

    peer.on('disconnected', () => {
      if (this.intentionalClose || this.mode !== 'host') return;
      this.scheduleHostSignalingReconnect();
    });

    peer.on('close', () => {
      if (this.intentionalClose || this.mode !== 'host') return;
      if (this.peer === peer) {
        this.peer = null;
      }
      this.scheduleHostSignalingReconnect();
    });

    peer.on('error', (err) => {
      if (this.intentionalClose || this.mode !== 'host') return;
      const errType = (err as { type?: string }).type ?? '';
      if (
        errType === 'network' ||
        errType === 'server-error' ||
        errType === 'socket-error' ||
        errType === 'socket-closed' ||
        errType === 'disconnected'
      ) {
        this.scheduleHostSignalingReconnect();
      }
    });
  }

  private broadcastRoomFromHost = (room: GameRoom): void => {
    this.roomManager.bumpStateVersion(room);
    const snapshot = cloneRoom(room);
    saveHostRoomSnapshot(snapshot);

    const packet: P2PHostPacket = { kind: 'room:updated', room: snapshot };
    for (const conn of this.guestConns.values()) {
      this.safeSendToGuest(conn, packet);
    }

    this.listeners?.onRoomUpdated(snapshot);
    this.botController.scheduleNextAction(room, this.broadcastRoomFromHost);
  };

  private broadcastChatFromHost(message: ChatMessage): void {
    const packet: P2PHostPacket = { kind: 'room:chatMessage', message };
    for (const conn of this.guestConns.values()) {
      this.safeSendToGuest(conn, packet);
    }
    this.listeners?.onChatMessage(message);
  }

  private broadcastGameStartedFromHost(room: GameRoom): void {
    this.roomManager.bumpStateVersion(room);
    const snapshot = cloneRoom(room);
    saveHostRoomSnapshot(snapshot);
    const packet: P2PHostPacket = { kind: 'game:started', room: snapshot };
    for (const conn of this.guestConns.values()) {
      this.safeSendToGuest(conn, packet);
    }
    this.listeners?.onGameStarted(snapshot);
  }

  public async createRoom(
    payload: CreateRoomPayload
  ): Promise<RoomActionResponse> {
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
      p2pNotice =
        'Đã tạo phòng cục bộ (chơi ngay với Bot). Kết nối P2P sẽ tự thử nối lại nền [ERR_SIGNALING].';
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
    this.startHostSignalingWatchdog();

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
    this.startHostSignalingWatchdog();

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
  // KHÁCH (GUEST): Đợi peer.open -> connect JSON reliable -> Retry 3x & 15s timeout
  // ==========================================================================

  private connectToHostPeerOnce(
    roomCode: string,
    timeoutMs = GUEST_CONNECT_TIMEOUT_MS
  ): Promise<ConnectAttemptResult> {
    return new Promise((resolve) => {
      let settled = false;
      let stage: 'signaling' | 'webrtc' = 'signaling';
      const normalizedCode = normalizeRoomPin(roomCode);
      const targetPeerId = makeHostPeerId(normalizedCode);
      const peer = new Peer(PEER_OPTIONS);
      let activeConn: DataConnection | null = null;
      let iceCleanup: (() => void) | null = null;

      const finish = (result: ConnectAttemptResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        iceCleanup?.();
        iceCleanup = null;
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
        if (stage === 'signaling') {
          finish({
            ok: false,
            code: 'SIGNALING_FAILED',
            message:
              'Không kết nối được máy chủ tín hiệu PeerJS (quá thời gian 15 giây) [ERR_SIGNALING_TIMEOUT].',
            retryable: true,
          });
        } else {
          finish({
            ok: false,
            code: 'CONNECTION_TIMEOUT',
            message: `Không nhận được phản hồi WebRTC từ phòng "${normalizedCode}" sau 15 giây (có thể bị chặn NAT/Tường lửa hoặc Chủ phòng đã thoát) [ERR_TIMEOUT].`,
            retryable: true,
          });
        }
      }, timeoutMs);

      // Chỉ gọi peer.connect() SAU KHI peer đã phát sự kiện `open` hoàn toàn
      peer.on('open', () => {
        if (settled) return;
        stage = 'webrtc';

        let conn: DataConnection;
        try {
          conn = peer.connect(targetPeerId, {
            reliable: true,
            serialization: 'json',
          });
        } catch {
          finish({
            ok: false,
            code: 'WEBRTC_NAT_BLOCKED',
            message: `Không thể khởi tạo kết nối WebRTC tới phòng "${normalizedCode}" [ERR_WEBRTC_INIT].`,
            retryable: true,
          });
          return;
        }

        activeConn = conn;

        const pc = (conn as unknown as { peerConnection?: RTCPeerConnection })
          .peerConnection;
        if (pc) {
          const onIceChange = () => {
            if (pc.iceConnectionState === 'failed') {
              finish({
                ok: false,
                code: 'WEBRTC_NAT_BLOCKED',
                message:
                  'Bị chặn WebRTC/NAT giữa 2 mạng (ICE failed). Hãy thử tắt VPN hoặc chuyển sang mạng Wi-Fi khác [ERR_WEBRTC_NAT].',
                retryable: true,
              });
            }
          };
          pc.addEventListener('iceconnectionstatechange', onIceChange);
          iceCleanup = () =>
            pc.removeEventListener('iceconnectionstatechange', onIceChange);
        }

        conn.on('open', () => {
          finish({ ok: true, peer, conn });
        });

        conn.on('error', (err) => {
          const errType = (err as { type?: string })?.type ?? 'webrtc';
          const classified = classifyPeerError(errType, normalizedCode, 'webrtc');
          finish({ ok: false, ...classified });
        });

        conn.on('close', () => {
          if (!settled) {
            finish({
              ok: false,
              code: 'WEBRTC_NAT_BLOCKED',
              message: `Kênh kết nối tới phòng "${normalizedCode}" bị đóng đột ngột trước khi hoàn tất bắt tay [ERR_CONN_CLOSED].`,
              retryable: true,
            });
          }
        });
      });

      peer.on('error', (err) => {
        const errType = (err as { type?: string }).type ?? 'unknown';
        const classified = classifyPeerError(errType, normalizedCode, stage);
        finish({ ok: false, ...classified });
      });
    });
  }

  private async connectToHostWithRetries(
    roomCode: string,
    maxAttempts: number,
    onProgress?: JoinProgressCallback
  ): Promise<ConnectAttemptResult> {
    let lastError: ConnectAttemptResult = {
      ok: false,
      code: 'CONNECTION_TIMEOUT',
      message: `Không thể kết nối tới phòng "${roomCode}" [ERR_TIMEOUT].`,
      retryable: false,
    };

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (this.intentionalClose) {
        return {
          ok: false,
          code: 'UNKNOWN_ERROR',
          message: 'Đã hủy kết nối.',
          retryable: false,
        };
      }

      onProgress?.(attempt, maxAttempts);
      const res = await this.connectToHostPeerOnce(
        roomCode,
        GUEST_CONNECT_TIMEOUT_MS
      );
      if (res.ok) return res;
      lastError = res;

      // Nếu peer-unavailable ở lần thử thứ 2 liên tiếp thì phòng thật sự không tồn tại -> dừng sớm
      if (!res.retryable || (res.code === 'PEER_NOT_FOUND' && attempt >= 2)) {
        break;
      }

      if (attempt < maxAttempts) {
        await sleep(900 * attempt);
      }
    }

    return lastError;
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
          if (
            incomingVersion > 0 &&
            incomingVersion < this.lastAppliedStateVersion
          ) {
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
        case 'ping': {
          if (conn.open) {
            const pongPacket: P2PGuestPacket = { kind: 'pong', ts: packet.ts };
            try {
              conn.send(pongPacket);
            } catch {
              // ignore
            }
          }
          break;
        }
      }
    });

    const handleHostDisconnect = () => {
      if (this.intentionalClose || this.mode !== 'guest') return;
      if (this.hostConn !== conn) return;
      this.listeners?.onConnectionChange(false);
      this.rejectAllPendingRequests(
        'Mất kết nối tới chủ phòng... Đang tự động nối lại.',
        'CONNECTION_TIMEOUT'
      );
      if (this.currentPlayerId) {
        const pid = this.currentPlayerId;
        this.scheduleGuestAutoReconnect(roomCode, pid, 1);
      }
    };

    conn.on('close', handleHostDisconnect);
    conn.on('error', handleHostDisconnect);
  }

  private scheduleGuestAutoReconnect(
    roomCode: string,
    playerId: string,
    attempt: number
  ): void {
    this.clearGuestReconnectTimer();
    if (attempt > 5 || this.intentionalClose) {
      this.teardown(false);
      this.listeners?.onRoomClosed(
        'Mất kết nối tới chủ phòng quá lâu. Phòng chơi có thể đã đóng [ERR_HOST_DISCONNECTED].'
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
    }, 1800 * Math.min(attempt, 3));
  }

  private sendGuestRequest<T extends RoomActionResponse | SimpleActionResponse>(
    event: P2PEventName,
    payload: unknown
  ): Promise<T> {
    if (!this.hostConn || !this.hostConn.open) {
      return Promise.resolve({
        ok: false,
        code: 'CONNECTION_TIMEOUT',
        message: 'Chưa kết nối tới chủ phòng [ERR_NOT_CONNECTED].',
      } as T);
    }

    return new Promise<T>((resolve) => {
      const reqId = randomUUID();
      const timer = setTimeout(() => {
        this.pendingRequests.delete(reqId);
        resolve({
          ok: false,
          code: 'HOST_RESPONSE_TIMEOUT',
          message:
            'Đã kết nối tới phòng nhưng Chủ phòng không phản hồi yêu cầu (timeout) [ERR_RPC_TIMEOUT].',
        } as T);
      }, GUEST_RPC_TIMEOUT_MS);

      this.pendingRequests.set(reqId, {
        resolve: resolve as (
          res: RoomActionResponse | SimpleActionResponse
        ) => void,
        timer,
      });

      const packet: P2PGuestPacket = {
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
          code: 'WEBRTC_NAT_BLOCKED',
          message: 'Không thể gửi dữ liệu tới chủ phòng [ERR_SEND_FAILED].',
        } as T);
      }
    });
  }

  public async joinRoom(
    payload: JoinRoomPayload,
    onProgress?: JoinProgressCallback
  ): Promise<RoomActionResponse> {
    this.teardown(false);
    this.intentionalClose = false;

    const normalizedCode = normalizeRoomPin(payload.roomCode);
    if (normalizedCode.length !== 6) {
      return {
        ok: false,
        code: 'INVALID_ROOM_CODE',
        message: 'Mã PIN phòng phải gồm đúng 6 ký tự [ERR_INVALID_PIN].',
      };
    }

    const trimmedName = payload.playerName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 20) {
      return {
        ok: false,
        code: 'INVALID_NAME',
        message: 'Tên hiển thị phải từ 2 đến 20 ký tự.',
      };
    }

    // Tự động thử kết nối lại tối đa 3 lần (bao gồm cả trường hợp kênh mở nhưng RPC timeout)
    let lastError: RoomActionResponse = {
      ok: false,
      code: 'CONNECTION_TIMEOUT',
      message: `Không thể tham gia phòng "${normalizedCode}" [ERR_TIMEOUT].`,
    };

    for (let round = 1; round <= MAX_JOIN_ATTEMPTS; round += 1) {
      if (this.intentionalClose) {
        return {
          ok: false,
          code: 'UNKNOWN_ERROR',
          message: 'Đã hủy tham gia phòng.',
        };
      }

      onProgress?.(round, MAX_JOIN_ATTEMPTS);
      const connRes = await this.connectToHostPeerOnce(
        normalizedCode,
        GUEST_CONNECT_TIMEOUT_MS
      );

      if (!connRes.ok) {
        lastError = {
          ok: false,
          code: connRes.code,
          message: connRes.message,
        };
        if (
          !connRes.retryable ||
          (connRes.code === 'PEER_NOT_FOUND' && round >= 2)
        ) {
          return lastError;
        }
        if (round < MAX_JOIN_ATTEMPTS) {
          await sleep(900 * round);
        }
        continue;
      }

      this.mode = 'guest';
      this.attachGuestConnectionHandlers(
        connRes.peer,
        connRes.conn,
        normalizedCode
      );

      const response = await this.sendGuestRequest<RoomActionResponse>(
        'room:join',
        {
          ...payload,
          playerName: trimmedName,
          roomCode: normalizedCode,
          clientInstanceId: payload.clientInstanceId ?? this.clientInstanceId,
        }
      );

      if (response.ok) {
        this.currentRoomCode = response.room.code;
        this.currentPlayerId = response.playerId;
        this.lastAppliedStateVersion = response.room.stateVersion ?? 0;
        this.listeners?.onConnectionChange(true);
        return response;
      }

      this.teardown(false);
      this.intentionalClose = false;
      lastError = response;

      // Chỉ thử lại nếu lỗi do timeout mạng tạm thời, KHÔNG thử lại nếu phòng đầy / đã bắt đầu
      if (
        response.code !== 'HOST_RESPONSE_TIMEOUT' &&
        response.code !== 'CONNECTION_TIMEOUT' &&
        response.code !== 'WEBRTC_NAT_BLOCKED'
      ) {
        return response;
      }

      if (round < MAX_JOIN_ATTEMPTS) {
        await sleep(900 * round);
      }
    }

    return lastError;
  }

  public async reconnectGuest(
    payload: ReconnectRoomPayload
  ): Promise<RoomActionResponse> {
    this.teardown(false);
    this.intentionalClose = false;

    const normalizedCode = normalizeRoomPin(payload.roomCode);
    if (normalizedCode.length !== 6) {
      return {
        ok: false,
        code: 'SESSION_EXPIRED',
        message: 'Mã phòng cũ không hợp lệ.',
      };
    }

    const connRes = await this.connectToHostWithRetries(normalizedCode, 2);
    if (!connRes.ok) {
      return {
        ok: false,
        code: 'SESSION_EXPIRED',
        message: connRes.message,
      };
    }

    this.mode = 'guest';
    this.attachGuestConnectionHandlers(
      connRes.peer,
      connRes.conn,
      normalizedCode
    );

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
          await this.sendGuestRequest<SimpleActionResponse>(
            'room:leave',
            payload
          );
        }
        this.teardown(false);
        return { ok: true };
      }
      return { ok: true };
    }

    if (this.mode === 'host') {
      return this.handleAuthoritativeRequest(
        HOST_LOCAL_PEER_KEY,
        event,
        payload
      );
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
          p?.tokenId ?? 'xe-may',
          p?.clientInstanceId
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

      // ---- Xử lý người mất kết nối giữa ván (Chủ phòng chủ động cứu bàn) ----
      case 'game:convertDisconnectedToBot': {
        const p = rawPayload as HostPlayerInterventionPayload;
        const { response, room, systemMessage } =
          this.roomManager.convertDisconnectedToBot(
            p?.roomCode ?? '',
            p?.playerId ?? '',
            p?.targetPlayerId ?? ''
          );
        if (response.ok && room) {
          this.broadcastRoomFromHost(room);
          if (systemMessage) this.broadcastChatFromHost(systemMessage);
        }
        return response;
      }

      case 'game:skipDisconnectedTurn': {
        const p = rawPayload as HostPlayerInterventionPayload;
        const { response, room, systemMessage } =
          this.roomManager.skipDisconnectedTurn(
            p?.roomCode ?? '',
            p?.playerId ?? '',
            p?.targetPlayerId ?? '',
            this.broadcastRoomFromHost
          );
        if (response.ok && room) {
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

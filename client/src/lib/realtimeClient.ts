import type { RealtimeChannel } from '@supabase/supabase-js';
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
  SetRuleModePayload,
  SimpleActionResponse,
} from '@shared/types';
import { BotController } from '../engine/botController';
import { randomUUID } from '../engine/random';
import { HostRoomManager, generateRoomPin } from '../engine/roomManager';
import {
  cancelScheduledHostRoomSnapshot,
  clearHostRoomSnapshot,
  scheduleHostRoomSnapshot,
} from './storage';
import { getSupabaseClient } from './supabaseClient';

const HOST_LOCAL_SENDER_KEY = 'host-local';

const CHANNEL_SUBSCRIBE_TIMEOUT_MS = 10_000;
const GUEST_JOIN_TIMEOUT_MS = 10_000;
const GUEST_JOIN_RETRY_INTERVAL_MS = 3_200;
const GUEST_ACTION_TIMEOUT_MS = 10_000;
const PRESENCE_DISCONNECT_GRACE_MS = 2_200;
const HOST_ABSENT_CLOSE_GRACE_MS = 15_000;

export type RealtimeEventName =
  | 'room:join'
  | 'room:reconnect'
  | 'room:leave'
  | 'room:selectToken'
  | 'room:setRuleMode'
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

type BroadcastRequestPayload = {
  reqId: string;
  senderKey: string;
  event: RealtimeEventName;
  payload: unknown;
};

type BroadcastResponsePayload = {
  reqId: string;
  targetKey: string;
  response: RoomActionResponse | SimpleActionResponse;
};

type PresenceMeta = {
  playerId: string;
  role: 'host' | 'guest';
  name?: string;
  onlineAt: number;
};

export interface RealtimeListeners {
  onConnectionChange: (connected: boolean) => void;
  onRoomUpdated: (room: GameRoom) => void;
  onChatMessage: (message: ChatMessage) => void;
  onGameStarted: (room: GameRoom) => void;
  onRoomClosed: (reason: string) => void;
}

export type JoinProgressCallback = (attempt: number, maxAttempts: number) => void;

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
 * Chuẩn hóa mã PIN 6 ký tự (loại bỏ khoảng trắng thừa, viết hoa toàn bộ,
 * hỗ trợ cả khi người chơi dán nguyên link mời `?room=XXXXXX`).
 */
export function normalizeRoomPin(raw: string): string {
  const trimmed = raw.trim();
  const roomQueryMatch = trimmed.match(/[?&]room=([A-Za-z0-9]{1,12})/i);
  const candidate = roomQueryMatch ? roomQueryMatch[1] : trimmed;
  return candidate.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function makeRoomChannelName(roomCode: string): string {
  return `room:${normalizeRoomPin(roomCode)}`;
}

export class SupabaseRealtimeGameClient {
  private mode: 'idle' | 'host' | 'guest' = 'idle';
  private channel: RealtimeChannel | null = null;
  private readonly roomManager = new HostRoomManager();
  private readonly botController: BotController;
  private readonly clientInstanceId = randomUUID();

  private readonly pendingRequests = new Map<
    string,
    {
      resolve: (res: RoomActionResponse | SimpleActionResponse) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();

  // Độ trễ ngắn (2.2s) để lọc nhấp nháy sync của Supabase Presence trước khi đánh dấu mất kết nối
  private readonly disconnectGraceTimers = new Map<
    string,
    ReturnType<typeof setTimeout>
  >();
  private hostAbsentTimer: ReturnType<typeof setTimeout> | null = null;

  private listeners: RealtimeListeners | null = null;
  private currentRoomCode: string | null = null;
  private currentPlayerId: string | null = null;
  private guestSenderKey: string | null = null;
  private lastAppliedStateVersion = 0;
  private intentionalClose = false;
  // Hàng đợi tuần tự hóa đóng/mở kênh Supabase + bộ đếm opId chống race condition khi F5 / StrictMode
  private opSeq = 0;
  private channelLifecycleTail: Promise<void> = Promise.resolve();
  private pendingNetworkSyncRoom: GameRoom | null = null;
  private networkSyncScheduled = false;

  constructor() {
    this.botController = new BotController(this.roomManager.gameEngine);

    // Gửi tín hiệu rời kênh ngay khi tab Khách đóng/F5 để Chủ phòng nhận biết nhanh qua Presence + Broadcast
    if (typeof window !== 'undefined') {
      const handleUnload = () => {
        if (this.mode === 'guest' && this.channel && this.currentPlayerId) {
          try {
            void this.channel.send({
              type: 'broadcast',
              event: 'guest_bye',
              payload: {
                playerId: this.currentPlayerId,
                senderKey: this.guestSenderKey ?? this.currentPlayerId,
              },
            });
            void this.channel.untrack();
          } catch {
            // ignore during page unload
          }
        }
      };
      window.addEventListener('pagehide', handleUnload);
      window.addEventListener('beforeunload', handleUnload);
    }
  }

  public setListeners(listeners: RealtimeListeners | null): void {
    this.listeners = listeners;
  }

  public getMode(): 'idle' | 'host' | 'guest' {
    return this.mode;
  }

  private clearAllGraceTimers(): void {
    for (const timer of this.disconnectGraceTimers.values()) {
      clearTimeout(timer);
    }
    this.disconnectGraceTimers.clear();
    if (this.hostAbsentTimer) {
      clearTimeout(this.hostAbsentTimer);
      this.hostAbsentTimer = null;
    }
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

  private async removeChannelSafely(ch: RealtimeChannel | null): Promise<void> {
    if (!ch) return;
    try {
      await ch.untrack();
    } catch {
      // ignore untrack error
    }
    try {
      await getSupabaseClient().removeChannel(ch);
    } catch {
      // ignore removeChannel error
    }
  }

  private enqueueChannelRemoval(ch: RealtimeChannel | null): Promise<void> {
    if (!ch) return this.channelLifecycleTail;
    const task = this.channelLifecycleTail
      .catch(() => undefined)
      .then(() => this.removeChannelSafely(ch));
    this.channelLifecycleTail = task;
    return task;
  }

  private async cleanupExistingTopicChannel(channelName: string): Promise<void> {
    await this.channelLifecycleTail.catch(() => undefined);
    const supabase = getSupabaseClient();
    const matching = supabase
      .getChannels()
      .filter(
        (ch) =>
          ch.topic === channelName || ch.topic === `realtime:${channelName}`
      );
    for (const ch of matching) {
      await this.removeChannelSafely(ch);
    }
  }

  private subscribeChannel(
    channel: RealtimeChannel,
    timeoutMs = CHANNEL_SUBSCRIBE_TIMEOUT_MS
  ): Promise<{ ok: true } | { ok: false; code: RoomErrorCode; message: string }> {
    return new Promise((resolve) => {
      let settled = false;

      const finish = (
        result:
          | { ok: true }
          | { ok: false; code: RoomErrorCode; message: string }
      ) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(result);
      };

      const timer = setTimeout(() => {
        finish({
          ok: false,
          code: 'REALTIME_CONNECT_FAILED',
          message:
            'Không kết nối được máy chủ Supabase Realtime (quá thời gian chờ) [ERR_REALTIME_TIMEOUT].',
        });
      }, timeoutMs);

      channel.subscribe((status, err) => {
        if (status === 'SUBSCRIBED') {
          finish({ ok: true });
          return;
        }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          const detail = err?.message ? ` (${err.message})` : '';
          finish({
            ok: false,
            code: 'REALTIME_CONNECT_FAILED',
            message: `Lỗi kết nối kênh Supabase Realtime${detail} [ERR_REALTIME_${status}].`,
          });
          return;
        }
        if (status === 'CLOSED' && !settled) {
          finish({
            ok: false,
            code: 'REALTIME_CONNECT_FAILED',
            message:
              'Kênh Supabase Realtime đã đóng trước khi hoàn tất kết nối [ERR_REALTIME_CLOSED].',
          });
        }
      });
    });
  }

  private sendBroadcast(
    channel: RealtimeChannel | null,
    event: string,
    payload: Record<string, unknown>
  ): Promise<string> {
    if (!channel) return Promise.resolve('error');
    return channel
      .send({
        type: 'broadcast',
        event,
        payload,
      })
      .catch(() => 'error');
  }

  public teardown(notifyGuestsClosed = false): void {
    this.opSeq += 1;
    this.intentionalClose = true;
    this.clearAllGraceTimers();
    this.rejectAllPendingRequests('Kết nối phòng đã đóng.');

    const ch = this.channel;
    this.channel = null;

    if (this.mode === 'host') {
      this.pendingNetworkSyncRoom = null;
      this.networkSyncScheduled = false;
      cancelScheduledHostRoomSnapshot();

      if (notifyGuestsClosed && ch) {
        this.channelLifecycleTail = this.channelLifecycleTail
          .catch(() => undefined)
          .then(async () => {
            await this.sendBroadcast(ch, 'room_closed', {
              message: 'Chủ phòng đã rời khỏi phòng chơi.',
            });
          })
          .finally(() => this.removeChannelSafely(ch));
      } else if (ch) {
        void this.enqueueChannelRemoval(ch);
      }

      if (this.currentRoomCode) {
        this.botController.cancelRoomBot(this.currentRoomCode);
      }
      this.roomManager.clearAll();
      clearHostRoomSnapshot();
    } else if (ch) {
      void this.enqueueChannelRemoval(ch);
    }

    this.mode = 'idle';
    this.currentRoomCode = null;
    this.currentPlayerId = null;
    this.guestSenderKey = null;
    this.lastAppliedStateVersion = 0;
    this.listeners?.onConnectionChange(true);
  }

  private async resetForNewOperation(): Promise<number> {
    this.teardown(false);
    await this.channelLifecycleTail.catch(() => undefined);
    this.intentionalClose = false;
    return this.opSeq;
  }

  // ==========================================================================
  // CHỦ PHÒNG (HOST): Đăng ký kênh `room:<PIN>`, theo dõi Presence & phát `state_sync`
  // ==========================================================================

  private hasOtherHostInPresence(
    channel: RealtimeChannel,
    myPlayerId: string
  ): boolean {
    const state = channel.presenceState<PresenceMeta>();
    for (const [key, metas] of Object.entries(state)) {
      if (key === myPlayerId) continue;
      if (metas.some((m) => m.role === 'host')) {
        return true;
      }
    }
    return false;
  }

  private reconcileHostPresence(channel: RealtimeChannel, roomCode: string): void {
    if (this.intentionalClose || this.mode !== 'host' || this.channel !== channel) {
      return;
    }
    const room = this.roomManager.getRoom(roomCode);
    if (!room) return;

    const presenceState = channel.presenceState<PresenceMeta>();
    const onlinePlayerIds = new Set<string>();
    for (const [key, metas] of Object.entries(presenceState)) {
      onlinePlayerIds.add(key);
      for (const m of metas) {
        if (m.playerId) onlinePlayerIds.add(m.playerId);
      }
    }

    let stateChanged = false;
    const sysMessages: ChatMessage[] = [];

    for (const player of room.players) {
      if (player.isHost || player.isBot) continue;

      if (onlinePlayerIds.has(player.id)) {
        const pendingTimer = this.disconnectGraceTimers.get(player.id);
        if (pendingTimer) {
          clearTimeout(pendingTimer);
          this.disconnectGraceTimers.delete(player.id);
        }

        if (!player.isConnected) {
          const synced = this.roomManager.syncPlayerOnlineFromPresence(
            roomCode,
            player.id,
            player.id
          );
          if (synced) {
            stateChanged = true;
            if (synced.systemMessage) sysMessages.push(synced.systemMessage);
          }
        }
      } else if (player.isConnected && !this.disconnectGraceTimers.has(player.id)) {
        // Đợi 2.2s rồi kiểm tra lại Presence State để tránh nhầm lẫn lúc Supabase đang reconcile
        const targetId = player.id;
        const timer = setTimeout(() => {
          this.disconnectGraceTimers.delete(targetId);
          if (this.mode !== 'host' || this.channel !== channel) return;

          const latestState = channel.presenceState<PresenceMeta>();
          const stillOnline =
            Boolean(latestState[targetId]?.length) ||
            Object.values(latestState).some((metas) =>
              metas.some((m) => m.playerId === targetId)
            );
          if (stillOnline) return;

          const res = this.roomManager.handleDisconnectByPlayerId(
            roomCode,
            targetId
          );
          if (res) {
            this.broadcastRoomFromHost(res.room);
            if (res.systemMessage) {
              this.broadcastChatFromHost(res.systemMessage);
            }
          }
        }, PRESENCE_DISCONNECT_GRACE_MS);

        this.disconnectGraceTimers.set(targetId, timer);
      }
    }

    if (stateChanged) {
      this.broadcastRoomFromHost(room);
      for (const msg of sysMessages) {
        this.broadcastChatFromHost(msg);
      }
    }
  }

  private async openHostChannel(
    roomCode: string,
    hostPlayerId: string,
    hostName: string,
    checkPinCollision: boolean,
    expectedOp: number
  ): Promise<
    | { ok: true; channel: RealtimeChannel }
    | { ok: false; code: 'PIN_IN_USE' | RoomErrorCode; message: string }
  > {
    const channelName = makeRoomChannelName(roomCode);
    await this.cleanupExistingTopicChannel(channelName);
    if (this.opSeq !== expectedOp) {
      return {
        ok: false,
        code: 'UNKNOWN_ERROR',
        message: 'Thao tác kết nối cũ đã bị hủy.',
      };
    }

    const supabase = getSupabaseClient();
    let channel: RealtimeChannel;
    try {
      channel = supabase.channel(channelName, {
        config: {
          broadcast: { self: false, ack: false },
          presence: { key: hostPlayerId },
        },
      });
    } catch (err) {
      return {
        ok: false,
        code: 'REALTIME_CONNECT_FAILED',
        message: `Không thể khởi tạo kênh Supabase Realtime (${err instanceof Error ? err.message : 'unknown'}) [ERR_REALTIME_INIT].`,
      };
    }

    const handleInboundRequest = (raw: unknown) => {
      if (this.mode !== 'host' || this.channel !== channel) return;
      const packet = raw as Partial<BroadcastRequestPayload> | null;
      if (
        !packet ||
        !packet.reqId ||
        !packet.senderKey ||
        !packet.event
      ) {
        return;
      }

      const response = this.handleAuthoritativeRequest(
        packet.senderKey,
        packet.event,
        packet.payload
      );

      const reply: BroadcastResponsePayload = {
        reqId: packet.reqId,
        targetKey: packet.senderKey,
        response,
      };
      void this.sendBroadcast(channel, 'action_response', reply);
    };

    try {
      // Đăng ký 3 kênh Broadcast chuẩn: join_request, player_action, chat (+ guest_bye)
      channel
        .on('broadcast', { event: 'join_request' }, ({ payload }) => {
          handleInboundRequest(payload);
        })
        .on('broadcast', { event: 'player_action' }, ({ payload }) => {
          handleInboundRequest(payload);
        })
        .on('broadcast', { event: 'chat' }, ({ payload }) => {
          handleInboundRequest(payload);
        })
        .on('broadcast', { event: 'guest_bye' }, ({ payload }) => {
          if (this.mode !== 'host' || this.channel !== channel) return;
          const data = payload as { playerId?: string; senderKey?: string } | null;
          const targetId = data?.playerId ?? data?.senderKey;
          if (!targetId) return;
          const existingTimer = this.disconnectGraceTimers.get(targetId);
          if (existingTimer) {
            clearTimeout(existingTimer);
            this.disconnectGraceTimers.delete(targetId);
          }
          const res = this.roomManager.handleDisconnectByPlayerId(
            roomCode,
            targetId
          );
          if (res) {
            this.broadcastRoomFromHost(res.room);
            if (res.systemMessage) {
              this.broadcastChatFromHost(res.systemMessage);
            }
          }
        })
        .on('presence', { event: 'sync' }, () => {
          this.reconcileHostPresence(channel, roomCode);
        })
        .on('presence', { event: 'leave' }, () => {
          this.reconcileHostPresence(channel, roomCode);
        });
    } catch (err) {
      await this.removeChannelSafely(channel);
      return {
        ok: false,
        code: 'REALTIME_CONNECT_FAILED',
        message: `Không thể đăng ký kênh phòng (${err instanceof Error ? err.message : 'unknown'}) [ERR_REALTIME_BIND].`,
      };
    }

    const subRes = await this.subscribeChannel(channel);
    if (!subRes.ok || this.opSeq !== expectedOp) {
      await this.removeChannelSafely(channel);
      return subRes.ok
        ? {
            ok: false,
            code: 'UNKNOWN_ERROR',
            message: 'Thao tác kết nối cũ đã bị hủy.',
          }
        : subRes;
    }

    if (checkPinCollision) {
      // Đợi nhịp ngắn để Presence sync ban đầu nếu PIN ngẫu nhiên trùng phòng khác đang mở
      await sleep(140);
      if (this.opSeq !== expectedOp) {
        await this.removeChannelSafely(channel);
        return {
          ok: false,
          code: 'UNKNOWN_ERROR',
          message: 'Thao tác kết nối cũ đã bị hủy.',
        };
      }
      if (this.hasOtherHostInPresence(channel, hostPlayerId)) {
        await this.removeChannelSafely(channel);
        return {
          ok: false,
          code: 'PIN_IN_USE',
          message: 'Mã phòng trùng với phòng đang hoạt động.',
        };
      }
    }

    // Gắn active channel ngay trước khi phát Presence Host để không bỏ lỡ join_request đầu tiên
    this.channel = channel;

    const hostMeta: PresenceMeta = {
      playerId: hostPlayerId,
      role: 'host',
      name: hostName,
      onlineAt: Date.now(),
    };
    try {
      await channel.track(hostMeta);
    } catch {
      // Presence track sẽ tự đồng bộ khi socket ổn định
    }

    return { ok: true, channel };
  }

  private hasRemoteHumanGuests(room: GameRoom): boolean {
    return room.players.some((p) => !p.isHost && !p.isBot);
  }

  /** Gom gói `state_sync` trong cùng microtask để tránh bắn nhiều gói tin dồn dập khi cập nhật liên tiếp */
  private scheduleNetworkStateSync(snapshot: GameRoom): void {
    if (!this.channel || !this.hasRemoteHumanGuests(snapshot)) return;
    this.pendingNetworkSyncRoom = snapshot;
    if (this.networkSyncScheduled) return;
    this.networkSyncScheduled = true;
    queueMicrotask(() => {
      this.networkSyncScheduled = false;
      const latest = this.pendingNetworkSyncRoom;
      this.pendingNetworkSyncRoom = null;
      if (!latest || this.mode !== 'host' || !this.channel) return;
      void this.sendBroadcast(this.channel, 'state_sync', { room: latest });
    });
  }

  private broadcastRoomFromHost = (room: GameRoom): void => {
    this.roomManager.bumpStateVersion(room);
    const snapshot = cloneRoom(room);
    const isMovingPhase = room.gameState?.turnPhase === 'MOVING';

    // Không ghi localStorage và không bắn broadcast trung gian lúc đang quay/di chuyển;
    // đợi chốt kết quả lượt rồi mới lưu debounce 500ms và gửi 1 gói state_sync gọn nhẹ.
    if (!isMovingPhase) {
      scheduleHostRoomSnapshot(snapshot, 500);
      this.scheduleNetworkStateSync(snapshot);
    }

    this.listeners?.onRoomUpdated(snapshot);
    this.botController.scheduleNextAction(room, this.broadcastRoomFromHost);
  };

  private broadcastChatFromHost(message: ChatMessage): void {
    void this.sendBroadcast(this.channel, 'chat_broadcast', { message });
    this.listeners?.onChatMessage(message);
  }

  private broadcastGameStartedFromHost(room: GameRoom): void {
    this.roomManager.bumpStateVersion(room);
    const snapshot = cloneRoom(room);
    scheduleHostRoomSnapshot(snapshot, 500);
    if (this.channel && this.hasRemoteHumanGuests(snapshot)) {
      void this.sendBroadcast(this.channel, 'game_started', { room: snapshot });
    }
    this.listeners?.onGameStarted(snapshot);
    this.botController.scheduleNextAction(room, this.broadcastRoomFromHost);
  }

  public async createRoom(
    payload: CreateRoomPayload
  ): Promise<RoomActionResponse> {
    const myOp = await this.resetForNewOperation();

    const trimmedName = payload.playerName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 20) {
      return {
        ok: false,
        code: 'INVALID_NAME',
        message: 'Tên hiển thị phải từ 2 đến 20 ký tự.',
      };
    }

    let chosenCode = generateRoomPin();
    let createdResponse: RoomActionResponse | null = null;
    let openedChannel: RealtimeChannel | null = null;
    let realtimeNotice: string | undefined;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (this.opSeq !== myOp) {
        return {
          ok: false,
          code: 'UNKNOWN_ERROR',
          message: 'Đã hủy tạo phòng.',
        };
      }

      this.roomManager.clearAll();
      const { response } = this.roomManager.createRoom(
        HOST_LOCAL_SENDER_KEY,
        trimmedName,
        payload.tokenId,
        chosenCode,
        payload.ruleMode ?? 'VN'
      );
      if (!response.ok) return response;

      createdResponse = response;
      this.mode = 'host';
      this.currentRoomCode = response.room.code;
      this.currentPlayerId = response.playerId;

      const chRes = await this.openHostChannel(
        response.room.code,
        response.playerId,
        trimmedName,
        true,
        myOp
      );
      if (this.opSeq !== myOp) {
        return {
          ok: false,
          code: 'UNKNOWN_ERROR',
          message: 'Đã hủy tạo phòng.',
        };
      }
      if (chRes.ok) {
        openedChannel = chRes.channel;
        break;
      }
      if (chRes.code === 'PIN_IN_USE') {
        chosenCode = generateRoomPin();
        continue;
      }

      // Nếu mất mạng / Supabase Realtime tạm gián đoạn -> vẫn mở phòng cục bộ chơi ngay với Bot
      realtimeNotice =
        'Đã tạo phòng cục bộ (chơi ngay với Bot). Kênh Supabase Realtime đang tạm gián đoạn [ERR_REALTIME_OFFLINE].';
      break;
    }

    if (!createdResponse || !createdResponse.ok) {
      this.teardown(false);
      return {
        ok: false,
        code: 'UNKNOWN_ERROR',
        message: 'Không thể khởi tạo phòng chơi lúc này.',
      };
    }

    this.channel = openedChannel;
    const snapshot = cloneRoom(createdResponse.room);
    scheduleHostRoomSnapshot(snapshot, 300);
    this.listeners?.onConnectionChange(true);

    return {
      ok: true,
      room: snapshot,
      playerId: createdResponse.playerId,
      notice: realtimeNotice,
    };
  }

  public async restoreHostRoom(
    savedRoom: GameRoom,
    playerId: string
  ): Promise<RoomActionResponse> {
    const myOp = await this.resetForNewOperation();

    const restored = this.roomManager.restoreHostRoom(
      savedRoom,
      HOST_LOCAL_SENDER_KEY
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

    const chRes = await this.openHostChannel(
      restored.code,
      playerId,
      hostPlayer.name,
      false,
      myOp
    );
    if (this.opSeq !== myOp) {
      return {
        ok: false,
        code: 'SESSION_EXPIRED',
        message: 'Phiên khôi phục cũ đã được thay thế.',
      };
    }
    if (chRes.ok) {
      this.channel = chRes.channel;
      // Ngay sau khi Host F5 xong, tự khớp lại các khách vẫn đang online trên Presence và đẩy state_sync
      setTimeout(() => {
        if (this.mode !== 'host' || this.channel !== chRes.channel) return;
        this.reconcileHostPresence(chRes.channel, restored.code);
        const latestRoom = this.roomManager.getRoom(restored.code);
        if (latestRoom) {
          void this.sendBroadcast(chRes.channel, 'state_sync', {
            room: cloneRoom(latestRoom),
          });
        }
      }, 450);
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
    scheduleHostRoomSnapshot(snapshot, 300);
    this.listeners?.onConnectionChange(true);

    return {
      ok: true,
      room: snapshot,
      playerId,
      notice: 'Đã tự động khôi phục phòng chơi của bạn!',
    };
  }

  // ==========================================================================
  // KHÁCH (GUEST): Tham gia kênh `room:<PIN>`, gửi `join_request` & nhận `state_sync`
  // ==========================================================================

  private handleGuestPresenceUpdate(channel: RealtimeChannel): void {
    if (this.intentionalClose || this.mode !== 'guest' || this.channel !== channel) {
      return;
    }
    if (!this.currentPlayerId) return; // Đang trong pha chờ join_request, chưa vào phòng

    const state = channel.presenceState<PresenceMeta>();
    const hostPresent = Object.values(state).some((metas) =>
      metas.some((m) => m.role === 'host')
    );

    if (hostPresent) {
      if (this.hostAbsentTimer) {
        clearTimeout(this.hostAbsentTimer);
        this.hostAbsentTimer = null;
      }
      this.listeners?.onConnectionChange(true);
    } else if (!this.hostAbsentTimer) {
      this.listeners?.onConnectionChange(false);
      // Chờ 15s phòng trường hợp Chủ phòng vừa F5; quá 15s không thấy Host thì báo phòng đã đóng
      this.hostAbsentTimer = setTimeout(() => {
        this.hostAbsentTimer = null;
        if (this.mode !== 'guest' || this.channel !== channel) return;
        const latest = channel.presenceState<PresenceMeta>();
        const backOnline = Object.values(latest).some((metas) =>
          metas.some((m) => m.role === 'host')
        );
        if (backOnline) {
          this.listeners?.onConnectionChange(true);
          return;
        }
        this.teardown(false);
        this.listeners?.onRoomClosed(
          'Chủ phòng đã thoát hoặc mất kết nối quá lâu [ERR_HOST_DISCONNECTED].'
        );
      }, HOST_ABSENT_CLOSE_GRACE_MS);
    }
  }

  private async openGuestChannel(
    roomCode: string,
    presenceKey: string,
    expectedOp: number,
    playerName?: string
  ): Promise<
    | { ok: true; channel: RealtimeChannel }
    | { ok: false; code: RoomErrorCode; message: string }
  > {
    const channelName = makeRoomChannelName(roomCode);
    await this.cleanupExistingTopicChannel(channelName);
    if (this.opSeq !== expectedOp) {
      return {
        ok: false,
        code: 'UNKNOWN_ERROR',
        message: 'Thao tác kết nối cũ đã bị hủy.',
      };
    }

    const supabase = getSupabaseClient();
    let channel: RealtimeChannel;
    try {
      channel = supabase.channel(channelName, {
        config: {
          broadcast: { self: false, ack: false },
          presence: { key: presenceKey },
        },
      });
    } catch (err) {
      return {
        ok: false,
        code: 'REALTIME_CONNECT_FAILED',
        message: `Không thể mở kênh Supabase Realtime (${err instanceof Error ? err.message : 'unknown'}) [ERR_REALTIME_INIT].`,
      };
    }

    try {
      channel
        .on('broadcast', { event: 'action_response' }, ({ payload }) => {
          const data = payload as Partial<BroadcastResponsePayload> | null;
          if (!data || !data.reqId || !data.response) return;
          if (data.targetKey && data.targetKey !== this.guestSenderKey) return;

          const pending = this.pendingRequests.get(data.reqId);
          if (pending) {
            clearTimeout(pending.timer);
            this.pendingRequests.delete(data.reqId);
            pending.resolve(data.response);
          }
        })
        .on('broadcast', { event: 'state_sync' }, ({ payload }) => {
          if (this.mode !== 'guest' || !this.currentPlayerId) return;
          const data = payload as { room?: GameRoom } | null;
          const room = data?.room;
          if (!room) return;
          const incomingVersion = room.stateVersion ?? 0;
          if (
            incomingVersion > 0 &&
            incomingVersion < this.lastAppliedStateVersion
          ) {
            return;
          }
          if (incomingVersion > this.lastAppliedStateVersion) {
            this.lastAppliedStateVersion = incomingVersion;
          }
          if (this.hostAbsentTimer) {
            clearTimeout(this.hostAbsentTimer);
            this.hostAbsentTimer = null;
          }
          this.listeners?.onConnectionChange(true);
          this.listeners?.onRoomUpdated(room);
        })
        .on('broadcast', { event: 'chat_broadcast' }, ({ payload }) => {
          if (this.mode !== 'guest' || !this.currentPlayerId) return;
          const data = payload as { message?: ChatMessage } | null;
          if (data?.message) {
            this.listeners?.onChatMessage(data.message);
          }
        })
        .on('broadcast', { event: 'game_started' }, ({ payload }) => {
          if (this.mode !== 'guest' || !this.currentPlayerId) return;
          const data = payload as { room?: GameRoom } | null;
          const room = data?.room;
          if (!room) return;
          const incomingVersion = room.stateVersion ?? 0;
          if (incomingVersion > this.lastAppliedStateVersion) {
            this.lastAppliedStateVersion = incomingVersion;
          }
          this.listeners?.onGameStarted(room);
        })
        .on('broadcast', { event: 'room_closed' }, ({ payload }) => {
          if (this.mode !== 'guest' || !this.currentPlayerId) return;
          const data = payload as { message?: string } | null;
          this.intentionalClose = true;
          this.teardown(false);
          this.listeners?.onRoomClosed(
            data?.message ?? 'Chủ phòng đã đóng phòng chơi.'
          );
        })
        .on('presence', { event: 'sync' }, () => {
          this.handleGuestPresenceUpdate(channel);
        })
        .on('presence', { event: 'leave' }, () => {
          this.handleGuestPresenceUpdate(channel);
        });
    } catch (err) {
      await this.removeChannelSafely(channel);
      return {
        ok: false,
        code: 'REALTIME_CONNECT_FAILED',
        message: `Không thể đăng ký sự kiện kênh phòng (${err instanceof Error ? err.message : 'unknown'}) [ERR_REALTIME_BIND].`,
      };
    }

    const subRes = await this.subscribeChannel(channel);
    if (!subRes.ok || this.opSeq !== expectedOp) {
      await this.removeChannelSafely(channel);
      return subRes.ok
        ? {
            ok: false,
            code: 'UNKNOWN_ERROR',
            message: 'Thao tác kết nối cũ đã bị hủy.',
          }
        : subRes;
    }

    try {
      const meta: PresenceMeta = {
        playerId: presenceKey,
        role: 'guest',
        name: playerName,
        onlineAt: Date.now(),
      };
      await channel.track(meta);
    } catch {
      // Presence track error should not block join broadcast
    }

    return { ok: true, channel };
  }

  private mapEventToBroadcastName(event: RealtimeEventName): string {
    if (event === 'room:join' || event === 'room:reconnect') {
      return 'join_request';
    }
    if (event === 'room:chat') {
      return 'chat';
    }
    return 'player_action';
  }

  private sendGuestRequest<T extends RoomActionResponse | SimpleActionResponse>(
    event: RealtimeEventName,
    payload: unknown,
    options?: {
      timeoutMs?: number;
      timeoutMessage?: string;
      timeoutCode?: RoomErrorCode;
      resendEveryMs?: number;
      onResendAttempt?: (attempt: number, maxAttempts: number) => void;
    }
  ): Promise<T> {
    const ch = this.channel;
    const senderKey = this.guestSenderKey;
    if (!ch || !senderKey) {
      return Promise.resolve({
        ok: false,
        code: 'CONNECTION_TIMEOUT',
        message: 'Chưa kết nối tới kênh phòng chơi [ERR_NOT_CONNECTED].',
      } as T);
    }

    const timeoutMs = options?.timeoutMs ?? GUEST_ACTION_TIMEOUT_MS;
    const timeoutCode = options?.timeoutCode ?? 'HOST_RESPONSE_TIMEOUT';
    const timeoutMessage =
      options?.timeoutMessage ??
      'Chủ phòng không phản hồi yêu cầu (quá thời gian chờ) [ERR_HOST_TIMEOUT].';

    return new Promise<T>((resolve) => {
      const reqId = randomUUID();
      const broadcastEvent = this.mapEventToBroadcastName(event);
      const packet: BroadcastRequestPayload = {
        reqId,
        senderKey,
        event,
        payload,
      };

      let resendTimer: ReturnType<typeof setInterval> | null = null;
      let attemptCount = 1;
      const maxResends = options?.resendEveryMs
        ? Math.max(1, Math.floor(timeoutMs / options.resendEveryMs))
        : 1;

      const clearTimers = () => {
        if (resendTimer) {
          clearInterval(resendTimer);
          resendTimer = null;
        }
      };

      const timer = setTimeout(() => {
        clearTimers();
        this.pendingRequests.delete(reqId);
        resolve({
          ok: false,
          code: timeoutCode,
          message: timeoutMessage,
        } as T);
      }, timeoutMs);

      this.pendingRequests.set(reqId, {
        resolve: (res) => {
          clearTimers();
          resolve(res as T);
        },
        timer,
      });

      options?.onResendAttempt?.(1, maxResends);
      void this.sendBroadcast(ch, broadcastEvent, packet);

      if (options?.resendEveryMs && options.resendEveryMs < timeoutMs) {
        resendTimer = setInterval(() => {
          if (!this.pendingRequests.has(reqId)) {
            clearTimers();
            return;
          }
          attemptCount += 1;
          options.onResendAttempt?.(
            Math.min(attemptCount, maxResends),
            maxResends
          );
          void this.sendBroadcast(ch, broadcastEvent, packet);
        }, options.resendEveryMs);
      }
    });
  }

  public async joinRoom(
    payload: JoinRoomPayload,
    onProgress?: JoinProgressCallback
  ): Promise<RoomActionResponse> {
    const myOp = await this.resetForNewOperation();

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

    // Tạo sẵn playerId cho khách để dùng trực tiếp làm Supabase Presence key (`presence: { key: playerId }`)
    const guestPlayerId = randomUUID();
    this.guestSenderKey = guestPlayerId;
    this.mode = 'guest';

    onProgress?.(1, 3);
    const chRes = await this.openGuestChannel(
      normalizedCode,
      guestPlayerId,
      myOp,
      trimmedName
    );
    if (!chRes.ok || this.opSeq !== myOp) {
      if (this.opSeq === myOp) this.teardown(false);
      return chRes.ok
        ? {
            ok: false,
            code: 'UNKNOWN_ERROR',
            message: 'Đã hủy tham gia phòng.',
          }
        : {
            ok: false,
            code: chRes.code,
            message: chRes.message,
          };
    }

    this.channel = chRes.channel;

    const response = await this.sendGuestRequest<RoomActionResponse>(
      'room:join',
      {
        ...payload,
        playerName: trimmedName,
        roomCode: normalizedCode,
        clientInstanceId: payload.clientInstanceId ?? this.clientInstanceId,
        preferredPlayerId: guestPlayerId,
      },
      {
        timeoutMs: GUEST_JOIN_TIMEOUT_MS,
        timeoutCode: 'ROOM_NOT_FOUND',
        timeoutMessage: `Không tìm thấy phòng "${normalizedCode}" hoặc Chủ phòng đã thoát [ERR_ROOM_NOT_FOUND].`,
        resendEveryMs: GUEST_JOIN_RETRY_INTERVAL_MS,
        onResendAttempt: onProgress,
      }
    );

    if (this.opSeq !== myOp) {
      return {
        ok: false,
        code: 'UNKNOWN_ERROR',
        message: 'Đã hủy tham gia phòng.',
      };
    }

    if (!response.ok) {
      this.teardown(false);
      return response;
    }

    this.currentRoomCode = response.room.code;
    this.currentPlayerId = response.playerId;
    this.lastAppliedStateVersion = response.room.stateVersion ?? 0;

    // Nếu Host gán lại ID (ví dụ retry khớp người cũ) -> cập nhật Presence payload ngay
    if (response.playerId !== guestPlayerId && this.channel) {
      try {
        await this.channel.track({
          playerId: response.playerId,
          role: 'guest',
          name: trimmedName,
          onlineAt: Date.now(),
        } satisfies PresenceMeta);
      } catch {
        // ignore
      }
    }

    this.listeners?.onConnectionChange(true);
    return response;
  }

  public async reconnectGuest(
    payload: ReconnectRoomPayload
  ): Promise<RoomActionResponse> {
    const myOp = await this.resetForNewOperation();

    const normalizedCode = normalizeRoomPin(payload.roomCode);
    if (normalizedCode.length !== 6 || !payload.playerId) {
      return {
        ok: false,
        code: 'SESSION_EXPIRED',
        message: 'Phiên phòng trước đó không hợp lệ.',
      };
    }

    this.guestSenderKey = payload.playerId;
    this.mode = 'guest';

    const chRes = await this.openGuestChannel(
      normalizedCode,
      payload.playerId,
      myOp
    );
    if (!chRes.ok || this.opSeq !== myOp) {
      if (this.opSeq === myOp) this.teardown(false);
      return {
        ok: false,
        code: 'SESSION_EXPIRED',
        message: chRes.ok ? 'Phiên khôi phục cũ đã bị hủy.' : chRes.message,
      };
    }

    this.channel = chRes.channel;

    const response = await this.sendGuestRequest<RoomActionResponse>(
      'room:reconnect',
      { roomCode: normalizedCode, playerId: payload.playerId },
      {
        timeoutMs: GUEST_JOIN_TIMEOUT_MS,
        timeoutCode: 'SESSION_EXPIRED',
        timeoutMessage: `Không tìm thấy phòng "${normalizedCode}" hoặc Chủ phòng đã thoát [ERR_ROOM_NOT_FOUND].`,
        resendEveryMs: GUEST_JOIN_RETRY_INTERVAL_MS,
      }
    );

    if (this.opSeq !== myOp) {
      return {
        ok: false,
        code: 'SESSION_EXPIRED',
        message: 'Phiên khôi phục cũ đã bị hủy.',
      };
    }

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
  // DISPATCH CHUNG: Host thực thi trực tiếp, Guest gửi Broadcast tới Host
  // ==========================================================================

  public async emitAction(
    event: RealtimeEventName,
    payload: unknown
  ): Promise<SimpleActionResponse> {
    if (event === 'room:leave') {
      if (this.mode === 'host') {
        this.teardown(true);
        return { ok: true };
      }
      if (this.mode === 'guest') {
        this.intentionalClose = true;
        if (this.channel) {
          await this.sendGuestRequest<SimpleActionResponse>(
            'room:leave',
            payload,
            { timeoutMs: 2500 }
          );
        }
        this.teardown(false);
        return { ok: true };
      }
      return { ok: true };
    }

    if (this.mode === 'host') {
      return this.handleAuthoritativeRequest(
        HOST_LOCAL_SENDER_KEY,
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
    callerSenderKey: string,
    event: RealtimeEventName,
    rawPayload: unknown
  ): RoomActionResponse | SimpleActionResponse {
    // Host-authoritative identity check: chặn mọi gói tin giả mạo playerId / roomCode
    if (event !== 'room:join' && event !== 'room:reconnect') {
      const ctrl = rawPayload as Partial<RoomControlPayload> | null;
      const roomCode = ctrl?.roomCode ?? '';
      const claimedPlayerId = ctrl?.playerId ?? '';
      if (
        !this.roomManager.verifyCallerIdentity(
          callerSenderKey,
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
          callerSenderKey,
          p?.roomCode ?? '',
          p?.playerName ?? '',
          p?.tokenId ?? 'xe-may',
          p?.clientInstanceId,
          p?.preferredPlayerId
        );
        if (response.ok) {
          const pendingTimer = this.disconnectGraceTimers.get(response.playerId);
          if (pendingTimer) {
            clearTimeout(pendingTimer);
            this.disconnectGraceTimers.delete(response.playerId);
          }
          this.broadcastRoomFromHost(response.room);
          if (systemMessage) this.broadcastChatFromHost(systemMessage);
          return { ...response, room: cloneRoom(response.room) };
        }
        return response;
      }

      case 'room:reconnect': {
        const p = rawPayload as ReconnectRoomPayload;
        const { response, systemMessage } = this.roomManager.reconnectPlayer(
          callerSenderKey,
          p?.roomCode ?? '',
          p?.playerId ?? ''
        );
        if (response.ok) {
          const pendingTimer = this.disconnectGraceTimers.get(response.playerId);
          if (pendingTimer) {
            clearTimeout(pendingTimer);
            this.disconnectGraceTimers.delete(response.playerId);
          }
          this.broadcastRoomFromHost(response.room);
          if (systemMessage) this.broadcastChatFromHost(systemMessage);
          return { ...response, room: cloneRoom(response.room) };
        }
        return response;
      }

      case 'room:leave': {
        const p = rawPayload as RoomControlPayload;
        const pendingTimer = this.disconnectGraceTimers.get(p?.playerId ?? '');
        if (pendingTimer) {
          clearTimeout(pendingTimer);
          this.disconnectGraceTimers.delete(p?.playerId ?? '');
        }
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

      case 'room:setRuleMode': {
        const p = rawPayload as SetRuleModePayload;
        const { response, room, systemMessage } = this.roomManager.setRuleMode(
          p?.roomCode ?? '',
          p?.playerId ?? '',
          p?.ruleMode
        );
        if (response.ok && room) {
          this.broadcastRoomFromHost(room);
          if (systemMessage) this.broadcastChatFromHost(systemMessage);
        }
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
          if (room) scheduleHostRoomSnapshot(room, 600);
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

export const realtimeClient = new SupabaseRealtimeGameClient();

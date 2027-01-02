import type { RealtimeChannel } from '@supabase/supabase-js';
import type {
  AuctionBidPayload,
  ChatMessage,
  CreateRoomPayload,
  EmoteId,
  GameRoom,
  HostPlayerInterventionPayload,
  JoinRoomPayload,
  PlayerEmoteEvent,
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
  SetRoomSettingsPayload,
  SetRuleModePayload,
  SimpleActionResponse,
} from '@shared/types';
import { BotController } from '../engine/botController';
import { randomUUID } from '../engine/random';
import {
  HostRoomManager,
  generateRoomPin,
  selectNextHostCandidate,
} from '../engine/roomManager';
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
export const HOST_MIGRATION_TIMEOUT_MS = 10_000;
const HOST_MIGRATION_FAILOVER_MS = 3_500;

export type RealtimeEventName =
  | 'room:join'
  | 'room:reconnect'
  | 'room:leave'
  | 'room:selectToken'
  | 'room:setRuleMode'
  | 'room:setSettings'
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

type HostMigratedPayload = {
  room: GameRoom;
  newHostId: string;
  oldHostId: string | null;
  hostEpoch: number;
  notice: string;
};

type PresenceMeta = {
  playerId: string;
  role: 'host' | 'guest' | 'spectator';
  hostEpoch?: number;
  name?: string;
  onlineAt: number;
};

export interface RealtimeListeners {
  onConnectionChange: (connected: boolean) => void;
  onRoomUpdated: (room: GameRoom) => void;
  onChatMessage: (message: ChatMessage) => void;
  onEmoteReceived?: (emote: PlayerEmoteEvent) => void;
  onGameStarted: (room: GameRoom) => void;
  onHostMigrated?: (
    room: GameRoom,
    newRole: 'host' | 'guest',
    notice: string
  ) => void;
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
  private hostFailoverTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly migrationExcludedIds = new Set<string>();

  private listeners: RealtimeListeners | null = null;
  private currentRoomCode: string | null = null;
  private currentPlayerId: string | null = null;
  private guestSenderKey: string | null = null;
  private isCurrentSpectator = false;
  private lastSyncedRoom: GameRoom | null = null;
  private currentHostEpoch = 1;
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
        if (!this.channel || !this.currentPlayerId) return;
        try {
          if (this.mode === 'guest') {
            void this.channel.send({
              type: 'broadcast',
              event: 'guest_bye',
              payload: {
                playerId: this.currentPlayerId,
                senderKey: this.guestSenderKey ?? this.currentPlayerId,
              },
            });
          }
          // Host lẫn Guest đều untrack Presence khi đóng tab để phòng phát hiện mất kết nối chính xác
          void this.channel.untrack();
        } catch {
          // ignore during page unload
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

  private clearHostMigrationTimers(): void {
    if (this.hostAbsentTimer) {
      clearTimeout(this.hostAbsentTimer);
      this.hostAbsentTimer = null;
    }
    if (this.hostFailoverTimer) {
      clearTimeout(this.hostFailoverTimer);
      this.hostFailoverTimer = null;
    }
    this.migrationExcludedIds.clear();
  }

  private clearAllGraceTimers(): void {
    for (const timer of this.disconnectGraceTimers.values()) {
      clearTimeout(timer);
    }
    this.disconnectGraceTimers.clear();
    this.clearHostMigrationTimers();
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
    this.isCurrentSpectator = false;
    this.lastSyncedRoom = null;
    this.currentHostEpoch = 1;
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

    // Nếu phát hiện một Host khác có hostEpoch cao hơn trên Presence -> nhường quyền ngay
    if (this.currentPlayerId) {
      const newerHost = this.findHigherEpochHostInPresence(
        channel,
        this.currentPlayerId,
        this.currentHostEpoch
      );
      if (newerHost) {
        const snapshot = cloneRoom(room);
        snapshot.hostId = newerHost.playerId;
        snapshot.hostEpoch = newerHost.hostEpoch ?? this.currentHostEpoch + 1;
        this.stepDownToGuest(
          snapshot,
          `👑 ${newerHost.name ?? 'Người chơi khác'} đã tiếp quản quyền Chủ phòng.`
        );
        return;
      }
    }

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

  private collectOnlinePlayerIds(channel: RealtimeChannel): Set<string> {
    const state = channel.presenceState<PresenceMeta>();
    const ids = new Set<string>();
    for (const [key, metas] of Object.entries(state)) {
      ids.add(key);
      for (const m of metas) {
        if (m.playerId) ids.add(m.playerId);
      }
    }
    if (this.currentPlayerId) {
      ids.add(this.currentPlayerId);
    }
    return ids;
  }

  private hasActiveHostInPresence(channel: RealtimeChannel): boolean {
    const state = channel.presenceState<PresenceMeta>();
    return Object.values(state).some((metas) =>
      metas.some((m) => m.role === 'host')
    );
  }

  private findHigherEpochHostInPresence(
    channel: RealtimeChannel,
    myPlayerId: string,
    myEpoch: number
  ): PresenceMeta | null {
    const state = channel.presenceState<PresenceMeta>();
    for (const [key, metas] of Object.entries(state)) {
      if (key === myPlayerId) continue;
      for (const m of metas) {
        if (
          m.role === 'host' &&
          m.playerId !== myPlayerId &&
          (m.hostEpoch ?? 1) > myEpoch
        ) {
          return m;
        }
      }
    }
    return null;
  }

  /**
   * Tự động hạ quyền Host cũ về Guest nếu phát hiện Host mới có `hostEpoch` cao hơn
   * (tránh tuyệt đối split-brain khi tab Host cũ ngủ đông rồi nối lại mạng).
   */
  private stepDownToGuest(incomingRoom: GameRoom, notice: string): void {
    if (this.mode !== 'host' || !this.currentPlayerId) return;

    this.pendingNetworkSyncRoom = null;
    this.networkSyncScheduled = false;
    cancelScheduledHostRoomSnapshot();
    clearHostRoomSnapshot();
    if (this.currentRoomCode) {
      this.botController.cancelRoomBot(this.currentRoomCode);
    }
    this.roomManager.clearAll();
    this.clearAllGraceTimers();

    this.mode = 'guest';
    this.guestSenderKey = this.currentPlayerId;
    this.currentHostEpoch = incomingRoom.hostEpoch ?? this.currentHostEpoch + 1;
    this.lastAppliedStateVersion = incomingRoom.stateVersion ?? 0;
    this.lastSyncedRoom = cloneRoom(incomingRoom);

    const me = incomingRoom.players.find((p) => p.id === this.currentPlayerId);
    if (this.channel) {
      void this.channel
        .track({
          playerId: this.currentPlayerId,
          role: 'guest',
          name: me?.name,
          onlineAt: Date.now(),
        } satisfies PresenceMeta)
        .catch(() => undefined);
    }

    this.listeners?.onConnectionChange(true);
    this.listeners?.onHostMigrated?.(incomingRoom, 'guest', notice);
  }

  /**
   * Gắn đầy đủ listener Broadcast + Presence theo chế độ động (`host` / `guest`) trên CÙNG một kênh
   * để khi chuyển quyền Host (Host Migration) diễn ra tức thì 0ms mà không cần ngắt kết nối kênh.
   */
  private bindUnifiedChannelHandlers(
    channel: RealtimeChannel,
    roomCode: string
  ): void {
    const handleInboundHostRequest = (raw: unknown) => {
      if (this.mode !== 'host' || this.channel !== channel) return;
      const packet = raw as Partial<BroadcastRequestPayload> | null;
      if (!packet || !packet.reqId || !packet.senderKey || !packet.event) {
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

    channel
      // ---- Sự kiện chỉ xử lý khi máy này đang là HOST ----
      .on('broadcast', { event: 'join_request' }, ({ payload }) => {
        handleInboundHostRequest(payload);
      })
      .on('broadcast', { event: 'player_action' }, ({ payload }) => {
        handleInboundHostRequest(payload);
      })
      .on('broadcast', { event: 'chat' }, ({ payload }) => {
        handleInboundHostRequest(payload);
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
      // ---- Sự kiện dành cho GUEST (và kiểm tra xung đột Host Epoch) ----
      .on('broadcast', { event: 'action_response' }, ({ payload }) => {
        if (this.mode !== 'guest' || this.channel !== channel) return;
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
        if (this.channel !== channel || !this.currentPlayerId) return;
        const data = payload as { room?: GameRoom } | null;
        const room = data?.room;
        if (!room) return;

        const incomingEpoch = room.hostEpoch ?? 1;
        // Nếu máy này từng là Host cũ nhưng nhận gói từ Host mới nhiệm kỳ cao hơn -> nhường quyền ngay
        if (this.mode === 'host') {
          if (
            room.hostId &&
            room.hostId !== this.currentPlayerId &&
            incomingEpoch > this.currentHostEpoch
          ) {
            const newHost = room.players.find((p) => p.id === room.hostId);
            this.stepDownToGuest(
              room,
              `👑 ${newHost?.name ?? 'Người chơi khác'} đã tiếp quản quyền Chủ phòng khi bạn tạm mất kết nối.`
            );
          }
          return;
        }

        if (this.mode !== 'guest') return;
        if (incomingEpoch < this.currentHostEpoch) return;

        const incomingVersion = room.stateVersion ?? 0;
        if (
          incomingEpoch === this.currentHostEpoch &&
          incomingVersion > 0 &&
          incomingVersion < this.lastAppliedStateVersion
        ) {
          return;
        }
        if (incomingEpoch > this.currentHostEpoch) {
          this.currentHostEpoch = incomingEpoch;
        }
        if (incomingVersion > this.lastAppliedStateVersion) {
          this.lastAppliedStateVersion = incomingVersion;
        }

        this.clearHostMigrationTimers();
        this.lastSyncedRoom = cloneRoom(room);
        this.listeners?.onConnectionChange(true);
        this.listeners?.onRoomUpdated(room);
      })
      .on('broadcast', { event: 'host_migrated' }, ({ payload }) => {
        if (this.channel !== channel || !this.currentPlayerId) return;
        const data = payload as Partial<HostMigratedPayload> | null;
        if (!data?.room || !data.newHostId || typeof data.hostEpoch !== 'number') {
          return;
        }
        if (data.hostEpoch < this.currentHostEpoch) return;

        if (this.mode === 'host') {
          if (data.newHostId !== this.currentPlayerId) {
            this.stepDownToGuest(
              data.room,
              data.notice ?? '👑 Quyền Chủ phòng đã được chuyển cho người chơi khác.'
            );
          }
          return;
        }

        if (this.mode !== 'guest') return;
        this.clearHostMigrationTimers();
        this.currentHostEpoch = data.hostEpoch;
        this.lastAppliedStateVersion = data.room.stateVersion ?? 0;
        this.lastSyncedRoom = cloneRoom(data.room);
        this.listeners?.onConnectionChange(true);
        this.listeners?.onHostMigrated?.(
          data.room,
          'guest',
          data.notice ?? '👑 Quyền Chủ phòng đã được chuyển tự động!'
        );
      })
      .on('broadcast', { event: 'chat_broadcast' }, ({ payload }) => {
        if (this.mode !== 'guest' || !this.currentPlayerId) return;
        const data = payload as { message?: ChatMessage } | null;
        if (data?.message) {
          if (
            this.lastSyncedRoom &&
            !this.lastSyncedRoom.chatMessages.some(
              (m) => m.id === data.message!.id
            )
          ) {
            this.lastSyncedRoom.chatMessages.push(data.message);
          }
          this.listeners?.onChatMessage(data.message);
        }
      })
      .on('broadcast', { event: 'emote' }, ({ payload }) => {
        if (this.channel !== channel || !this.currentPlayerId) return;
        const data = payload as { emote?: PlayerEmoteEvent } | null;
        const emote = data?.emote;
        if (!emote || !emote.id || !emote.playerId || !emote.emoteId) return;
        if (this.currentRoomCode && emote.roomCode !== this.currentRoomCode) {
          return;
        }
        this.listeners?.onEmoteReceived?.(emote);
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
        this.currentHostEpoch = Math.max(
          this.currentHostEpoch,
          room.hostEpoch ?? 1
        );
        this.lastSyncedRoom = cloneRoom(room);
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
      // ---- Presence định tuyến tự động theo vai trò hiện tại ----
      .on('presence', { event: 'sync' }, () => {
        if (this.channel !== channel) return;
        if (this.mode === 'host') {
          this.reconcileHostPresence(channel, roomCode);
        } else if (this.mode === 'guest') {
          this.handleGuestPresenceUpdate(channel);
        }
      })
      .on('presence', { event: 'join' }, () => {
        if (this.channel !== channel) return;
        if (this.mode === 'host') {
          this.reconcileHostPresence(channel, roomCode);
        } else if (this.mode === 'guest') {
          this.handleGuestPresenceUpdate(channel);
        }
      })
      .on('presence', { event: 'leave' }, () => {
        if (this.channel !== channel) return;
        if (this.mode === 'host') {
          this.reconcileHostPresence(channel, roomCode);
        } else if (this.mode === 'guest') {
          this.handleGuestPresenceUpdate(channel);
        }
      });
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

    try {
      this.bindUnifiedChannelHandlers(channel, roomCode);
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
      // Đợi nhịp ngắn để Presence sync ban đầu nếu PIN ngẫu nhiên trùng hoặc đã có Host mới thay thế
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
      hostEpoch: this.currentHostEpoch,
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
    return (
      room.players.some((p) => !p.isHost && !p.isBot) ||
      (room.spectators?.length ?? 0) > 0
    );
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
    this.roomManager.gameEngine.syncMatchTimers(
      room,
      this.broadcastRoomFromHost
    );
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
    this.roomManager.gameEngine.syncMatchTimers(
      room,
      this.broadcastRoomFromHost
    );
    this.roomManager.bumpStateVersion(room);
    const snapshot = cloneRoom(room);
    scheduleHostRoomSnapshot(snapshot, 500);
    if (this.channel && this.hasRemoteHumanGuests(snapshot)) {
      void this.sendBroadcast(this.channel, 'game_started', { room: snapshot });
    }
    this.listeners?.onGameStarted(snapshot);
    this.botController.scheduleNextAction(room, this.broadcastRoomFromHost);
  }

  /** Phát nhanh Emote nổi trên avatar (3 giây) trực tiếp qua Supabase Broadcast */
  public sendEmote(roomCode: string, playerId: string, emoteId: EmoteId): void {
    const event: PlayerEmoteEvent = {
      id: randomUUID(),
      roomCode,
      playerId,
      emoteId,
      timestamp: Date.now(),
    };
    this.listeners?.onEmoteReceived?.(event);
    if (this.channel) {
      void this.sendBroadcast(this.channel, 'emote', { emote: event });
    }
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
      this.currentHostEpoch = response.room.hostEpoch ?? 1;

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
    this.currentHostEpoch = restored.hostEpoch ?? 1;

    // Kiểm tra Presence xem đã có người chơi khác tự động tiếp quản quyền Host trong lúc mình mất mạng chưa
    const chRes = await this.openHostChannel(
      restored.code,
      playerId,
      hostPlayer.name,
      true,
      myOp
    );
    if (this.opSeq !== myOp) {
      return {
        ok: false,
        code: 'SESSION_EXPIRED',
        message: 'Phiên khôi phục cũ đã được thay thế.',
      };
    }
    if (!chRes.ok && chRes.code === 'PIN_IN_USE') {
      // Đã có Host mới đang điều hành phòng -> tự động vào lại với vai trò Khách (không gây split-brain)
      const guestRes = await this.reconnectGuest({
        roomCode: restored.code,
        playerId,
      });
      if (guestRes.ok) {
        return {
          ...guestRes,
          notice:
            '👑 Quyền Chủ phòng đã tự động chuyển cho người chơi khác khi bạn tạm rời mạng. Bạn đã kết nối lại vào ván!',
        };
      }
      return guestRes;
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
      this.roomManager.gameEngine.syncMatchTimers(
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
  // KHÁCH (GUEST) & TỰ ĐỘNG CHUYỂN QUYỀN CHỦ PHÒNG (HOST MIGRATION > 10s)
  // ==========================================================================

  private async promoteSelfToHost(
    channel: RealtimeChannel,
    onlinePlayerIds: Set<string>
  ): Promise<void> {
    if (
      this.intentionalClose ||
      this.mode !== 'guest' ||
      this.channel !== channel ||
      !this.currentPlayerId ||
      !this.lastSyncedRoom
    ) {
      return;
    }

    const takeover = this.roomManager.takeOverAsHost(
      this.lastSyncedRoom,
      this.currentPlayerId,
      HOST_LOCAL_SENDER_KEY,
      onlinePlayerIds
    );
    if (!takeover) return;

    const { room, systemMessage, oldHost, newHost, notice } = takeover;
    this.clearHostMigrationTimers();
    this.rejectAllPendingRequests(
      'Chủ phòng cũ đã mất kết nối — đang đồng bộ lại với Chủ phòng mới.'
    );

    this.mode = 'host';
    this.currentRoomCode = room.code;
    this.currentHostEpoch = room.hostEpoch ?? this.currentHostEpoch + 1;
    this.lastAppliedStateVersion = room.stateVersion ?? 1;
    this.lastSyncedRoom = null;

    // Cập nhật Presence lên vai trò `host` kèm nhiệm kỳ mới ngay trên kênh đang mở
    try {
      await channel.track({
        playerId: newHost.id,
        role: 'host',
        hostEpoch: this.currentHostEpoch,
        name: newHost.name,
        onlineAt: Date.now(),
      } satisfies PresenceMeta);
    } catch {
      // Presence sẽ tự đồng bộ khi socket ổn định
    }

    const snapshot = cloneRoom(room);
    scheduleHostRoomSnapshot(snapshot, 300);

    const migrationNoticeForGuests = `👑 ${newHost.name} đã tự động trở thành Chủ phòng mới!`;
    const migrationPayload: HostMigratedPayload = {
      room: snapshot,
      newHostId: newHost.id,
      oldHostId: oldHost?.id ?? null,
      hostEpoch: this.currentHostEpoch,
      notice: migrationNoticeForGuests,
    };

    // Phát sự kiện host_migrated + state_sync + thông báo chat để cả phòng đồng bộ tức thì
    void this.sendBroadcast(channel, 'host_migrated', migrationPayload);
    void this.sendBroadcast(channel, 'state_sync', { room: snapshot });
    void this.sendBroadcast(channel, 'chat_broadcast', {
      message: systemMessage,
    });

    this.listeners?.onConnectionChange(true);
    this.listeners?.onHostMigrated?.(snapshot, 'host', notice);

    // Nếu đang trong ván đấu -> khôi phục ngay các pha timer đang dở (MOVING/PAY_RENT/AUCTION), Turn Timer & lượt Bot AI
    if (room.status === 'playing') {
      this.roomManager.gameEngine.resumeStalledTimers(
        room,
        this.broadcastRoomFromHost
      );
      this.roomManager.gameEngine.syncMatchTimers(
        room,
        this.broadcastRoomFromHost
      );
      this.botController.scheduleNextAction(room, this.broadcastRoomFromHost);
    }
  }

  private attemptHostMigration(channel: RealtimeChannel): void {
    if (
      this.intentionalClose ||
      this.mode !== 'guest' ||
      this.channel !== channel ||
      !this.currentPlayerId ||
      this.isCurrentSpectator
    ) {
      return;
    }

    // Kiểm tra lại lần cuối: nếu Host đã quay lại trong lúc đếm 10s -> hủy migration
    if (this.hasActiveHostInPresence(channel)) {
      this.clearHostMigrationTimers();
      this.listeners?.onConnectionChange(true);
      return;
    }

    if (!this.lastSyncedRoom) {
      this.teardown(false);
      this.listeners?.onRoomClosed(
        'Chủ phòng đã thoát hoặc mất kết nối quá lâu [ERR_HOST_DISCONNECTED].'
      );
      return;
    }

    const onlinePlayerIds = this.collectOnlinePlayerIds(channel);
    const candidate = selectNextHostCandidate(
      this.lastSyncedRoom,
      onlinePlayerIds,
      this.migrationExcludedIds
    );

    if (!candidate) {
      this.teardown(false);
      this.listeners?.onRoomClosed(
        'Không còn người chơi trực tuyến để tiếp quản quyền Chủ phòng [ERR_NO_HOST_CANDIDATE].'
      );
      return;
    }

    if (candidate.id === this.currentPlayerId) {
      void this.promoteSelfToHost(channel, onlinePlayerIds);
      return;
    }

    // Nếu một người chơi online khác có thứ tự ưu tiên cao hơn: chờ tối đa 3.5s để họ tiếp quản,
    // nếu họ cũng rớt mạng ngay thời điểm đó thì loại họ khỏi danh sách bầu chọn và bầu lại!
    if (this.hostFailoverTimer) {
      clearTimeout(this.hostFailoverTimer);
    }
    this.hostFailoverTimer = setTimeout(() => {
      this.hostFailoverTimer = null;
      if (this.mode !== 'guest' || this.channel !== channel) return;
      if (this.hasActiveHostInPresence(channel)) {
        this.clearHostMigrationTimers();
        this.listeners?.onConnectionChange(true);
        return;
      }
      this.migrationExcludedIds.add(candidate.id);
      this.attemptHostMigration(channel);
    }, HOST_MIGRATION_FAILOVER_MS);
  }

  private handleGuestPresenceUpdate(channel: RealtimeChannel): void {
    if (this.intentionalClose || this.mode !== 'guest' || this.channel !== channel) {
      return;
    }
    if (!this.currentPlayerId) return; // Đang trong pha chờ join_request, chưa vào phòng

    const hostPresent = this.hasActiveHostInPresence(channel);

    if (hostPresent) {
      this.clearHostMigrationTimers();
      this.listeners?.onConnectionChange(true);
    } else if (!this.hostAbsentTimer && !this.hostFailoverTimer) {
      this.listeners?.onConnectionChange(false);
      if (this.isCurrentSpectator) {
        // Khán giả không tự nâng quyền Host: đợi người chơi thật tự chuyển Host hoặc đóng nếu quá 18s không còn Host
        this.hostAbsentTimer = setTimeout(() => {
          this.hostAbsentTimer = null;
          if (this.mode !== 'guest' || this.channel !== channel) return;
          if (this.hasActiveHostInPresence(channel)) {
            this.listeners?.onConnectionChange(true);
            return;
          }
          this.teardown(false);
          this.listeners?.onRoomClosed(
            'Chủ phòng đã thoát hoặc không còn người chơi trong phòng [ERR_HOST_DISCONNECTED].'
          );
        }, HOST_MIGRATION_TIMEOUT_MS + 8_000);
        return;
      }
      // Phát hiện Host ngắt kết nối quá 10 giây qua Presence -> tự động chuyển quyền Host kế tiếp
      this.hostAbsentTimer = setTimeout(() => {
        this.hostAbsentTimer = null;
        this.attemptHostMigration(channel);
      }, HOST_MIGRATION_TIMEOUT_MS);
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
      this.bindUnifiedChannelHandlers(channel, roomCode);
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
    this.guestSenderKey = response.playerId;
    this.isCurrentSpectator = Boolean(response.isSpectator);
    this.currentHostEpoch = response.room.hostEpoch ?? 1;
    this.lastAppliedStateVersion = response.room.stateVersion ?? 0;
    this.lastSyncedRoom = cloneRoom(response.room);

    // Cập nhật Presence nếu Host gán lại ID hoặc chuyển sang vai trò Khán giả (`spectator`)
    if (
      (response.playerId !== guestPlayerId || this.isCurrentSpectator) &&
      this.channel
    ) {
      try {
        await this.channel.track({
          playerId: response.playerId,
          role: this.isCurrentSpectator ? 'spectator' : 'guest',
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
    this.guestSenderKey = response.playerId;
    this.isCurrentSpectator = Boolean(response.isSpectator);
    this.currentHostEpoch = response.room.hostEpoch ?? 1;
    this.lastAppliedStateVersion = response.room.stateVersion ?? 0;
    this.lastSyncedRoom = cloneRoom(response.room);
    if (this.isCurrentSpectator && this.channel) {
      try {
        await this.channel.track({
          playerId: response.playerId,
          role: 'spectator',
          onlineAt: Date.now(),
        } satisfies PresenceMeta);
      } catch {
        // ignore
      }
    }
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

      // Khán giả chỉ được phép chat và rời phòng — chặn tuyệt đối mọi thao tác ảnh hưởng ván đấu
      if (
        event !== 'room:chat' &&
        event !== 'room:leave' &&
        this.roomManager.isSpectator(roomCode, claimedPlayerId)
      ) {
        return {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Bạn đang ở chế độ Khán giả (chỉ xem), không thể thao tác ván đấu.',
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
          p?.preferredPlayerId,
          Boolean(p?.asSpectator)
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

      case 'room:setSettings': {
        const p = rawPayload as SetRoomSettingsPayload;
        const { response, room, systemMessage } =
          this.roomManager.setRoomSettings(p?.roomCode ?? '', p?.playerId ?? '', {
            ruleMode: p?.ruleMode,
            turnTimeLimitSec: p?.turnTimeLimitSec,
            gameMode: p?.gameMode,
            startingMoney: p?.startingMoney,
          });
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

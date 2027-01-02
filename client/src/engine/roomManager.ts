import {
  GAME_CONFIG,
  PLAYER_TOKENS,
  getTokenOption,
} from '@shared/boardData';
import type {
  ChatMessage,
  GameMode,
  GameRoom,
  Player,
  PlayerTokenId,
  RoomActionResponse,
  RuleMode,
  SimpleActionResponse,
  Spectator,
  StartingMoneyOption,
  TurnTimeLimitSec,
} from '@shared/types';
import { GameEngine } from './gameEngine';
import { randomInt, randomUUID } from './random';

const PIN_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PIN_LENGTH = 6;
const MAX_CHAT_HISTORY = 100;
const BOT_NAME_POOL = [
  'Bot Tỷ Phú',
  'Bot Đại Gia',
  'Bot Địa Ốc',
  'Bot Thần Tài',
  'Bot Triệu Phú',
  'Bot Đầu Tư',
];

export function generateRoomPin(): string {
  let code = '';
  for (let i = 0; i < PIN_LENGTH; i += 1) {
    code += PIN_ALPHABET[randomInt(0, PIN_ALPHABET.length)];
  }
  return code;
}

function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function normalizePlayerName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

function isValidTokenId(tokenId: string): tokenId is PlayerTokenId {
  return PLAYER_TOKENS.some((t) => t.id === tokenId);
}

function normalizeRuleMode(mode?: string): RuleMode {
  return mode === 'INTL' ? 'INTL' : 'VN';
}

function normalizeTurnTimeLimit(sec?: number): TurnTimeLimitSec {
  if (sec === 0 || sec === 30 || sec === 45) return sec;
  return GAME_CONFIG.DEFAULT_TURN_TIME_LIMIT_SEC;
}

function normalizeGameMode(mode?: string): GameMode {
  return mode === 'fast' ? 'fast' : 'classic';
}

function normalizeStartingMoney(amount?: number): StartingMoneyOption {
  if (amount === 1000 || amount === 1500 || amount === 2000) return amount;
  return GAME_CONFIG.STARTING_MONEY;
}

const MAX_SPECTATORS = 20;

/**
 * Chọn ứng viên Chủ phòng mới hoàn toàn xác định (deterministic) khi Chủ phòng hiện tại
 * mất kết nối quá 10 giây:
 * - Trong ván đấu: duyệt vòng theo thứ tự lượt `turnOrder` bắt đầu ngay sau Chủ phòng cũ,
 *   ưu tiên người chơi thật (`!isBot`) đang online và chưa phá sản; nếu tất cả người online
 *   đều đã phá sản thì chọn người chơi thật đang online kế tiếp.
 * - Ở phòng chờ (`waiting`): duyệt vòng theo danh sách `room.players` bắt đầu ngay sau Chủ phòng cũ.
 * Mọi máy khách cùng đọc chung `room` & `onlinePlayerIds` sẽ chọn ra duy nhất 1 người -> không split-brain.
 */
export function selectNextHostCandidate(
  room: GameRoom,
  onlinePlayerIds: ReadonlySet<string>,
  excludedIds?: ReadonlySet<string>
): Player | null {
  const currentHostId =
    room.hostId ?? room.players.find((p) => p.isHost)?.id ?? null;

  const isEligible = (p: Player | undefined, requireNotBankrupt: boolean): p is Player =>
    Boolean(
      p &&
        !p.isBot &&
        p.id !== currentHostId &&
        onlinePlayerIds.has(p.id) &&
        !(excludedIds?.has(p.id) ?? false) &&
        (!requireNotBankrupt || !p.isBankrupt)
    );

  // 1. Khi đang chơi: ưu tiên theo đúng thứ tự lượt kế tiếp sau Host cũ
  if (room.gameState && room.gameState.turnOrder.length > 0) {
    const order = room.gameState.turnOrder;
    const playersById = new Map<string, Player>(room.players.map((p) => [p.id, p]));
    const hostTurnIdx = currentHostId ? order.indexOf(currentHostId) : -1;
    const startIdx = hostTurnIdx >= 0 ? (hostTurnIdx + 1) % order.length : 0;

    for (const requireNotBankrupt of [true, false]) {
      for (let offset = 0; offset < order.length; offset += 1) {
        const pid = order[(startIdx + offset) % order.length];
        const candidate = playersById.get(pid);
        if (isEligible(candidate, requireNotBankrupt)) {
          return candidate;
        }
      }
    }
  }

  // 2. Phòng chờ hoặc dự phòng: duyệt vòng theo thứ tự `room.players` ngay sau Host cũ
  const hostIdx = currentHostId
    ? room.players.findIndex((p) => p.id === currentHostId)
    : -1;
  const startIdx = hostIdx >= 0 ? (hostIdx + 1) % room.players.length : 0;

  for (const requireNotBankrupt of [true, false]) {
    for (let offset = 0; offset < room.players.length; offset += 1) {
      const candidate = room.players[(startIdx + offset) % room.players.length];
      if (isEligible(candidate, requireNotBankrupt)) {
        return candidate;
      }
    }
  }

  return null;
}

interface PeerBinding {
  roomCode: string;
  playerId: string;
}

export class HostRoomManager {
  private readonly rooms = new Map<string, GameRoom>();
  private readonly peerBindings = new Map<string, PeerBinding>();
  private readonly playerPeerIds = new Map<string, string>();
  private readonly clientInstanceBindings = new Map<string, PeerBinding>();
  public readonly gameEngine = new GameEngine();

  public getRoom(roomCode: string): GameRoom | undefined {
    return this.rooms.get(normalizeRoomCode(roomCode));
  }

  public getRoomForPeer(peerId: string): GameRoom | undefined {
    const binding = this.peerBindings.get(peerId);
    if (!binding) return undefined;
    return this.rooms.get(binding.roomCode);
  }

  /** Tăng đơn điệu stateVersion mỗi khi Chủ phòng cập nhật và phát state */
  public bumpStateVersion(room: GameRoom): number {
    room.stateVersion = (room.stateVersion ?? 0) + 1;
    return room.stateVersion;
  }

  /**
   * Xác thực Host-authoritative: kiểm tra senderKey trên kênh Supabase Realtime có đúng
   * là người chơi `claimedPlayerId` trong phòng `roomCode` hay không (chống giả mạo ID).
   */
  public verifyCallerIdentity(
    callerPeerId: string,
    roomCode: string,
    claimedPlayerId: string
  ): boolean {
    if (!callerPeerId || !claimedPlayerId) return false;
    const normalized = normalizeRoomCode(roomCode);
    const binding = this.peerBindings.get(callerPeerId);
    if (!binding) return false;
    return (
      binding.roomCode === normalized && binding.playerId === claimedPlayerId
    );
  }

  public isSpectator(roomCode: string, userId: string): boolean {
    const room = this.rooms.get(normalizeRoomCode(roomCode));
    if (!room || !room.spectators) return false;
    return room.spectators.some((s) => s.id === userId);
  }

  public clearAll(): void {
    for (const code of this.rooms.keys()) {
      this.gameEngine.cancelRoomTimer(code);
    }
    this.rooms.clear();
    this.peerBindings.clear();
    this.playerPeerIds.clear();
    this.clientInstanceBindings.clear();
  }

  /** Khôi phục phòng của Chủ phòng sau khi F5 */
  public restoreHostRoom(room: GameRoom, hostPeerKey: string): GameRoom {
    const cloned: GameRoom = JSON.parse(JSON.stringify(room)) as GameRoom;
    cloned.ruleMode = normalizeRuleMode(cloned.ruleMode);
    cloned.turnTimeLimitSec = normalizeTurnTimeLimit(cloned.turnTimeLimitSec);
    cloned.gameMode = normalizeGameMode(cloned.gameMode);
    cloned.startingMoney = normalizeStartingMoney(cloned.startingMoney);
    cloned.spectators = Array.isArray(cloned.spectators) ? cloned.spectators : [];
    cloned.stateVersion =
      typeof cloned.stateVersion === 'number' && cloned.stateVersion >= 1
        ? cloned.stateVersion
        : 1;
    cloned.hostEpoch =
      typeof cloned.hostEpoch === 'number' && cloned.hostEpoch >= 1
        ? cloned.hostEpoch
        : 1;
    for (const p of cloned.players) {
      if (p.isHost) {
        p.isConnected = true;
        cloned.hostId = p.id;
        this.bindPeer(hostPeerKey, cloned.code, p.id);
      } else if (!p.isBot) {
        // Khách sẽ tự reconnect lại khi thấy phòng mở lại
        p.isConnected = false;
      } else {
        p.isConnected = true;
      }
    }
    this.rooms.set(cloned.code, cloned);
    return cloned;
  }

  /**
   * Tự động tiếp quản quyền Chủ phòng (Host Migration) khi Host cũ mất kết nối quá 10 giây:
   * - Cập nhật `room.hostId`, tăng `room.hostEpoch` & `room.stateVersion`.
   * - Gắn lại binding `senderKey === player.id` cho toàn bộ người chơi thật đang online trên Presence
   *   để mọi thao tác tiếp theo của cả phòng thông qua xác thực Host-authoritative ngay lập tức.
   * - Đánh dấu Host cũ là `isHost: false, isConnected: false` (cho phép Host mới bấm Chuyển thành Bot AI).
   */
  public takeOverAsHost(
    snapshotRoom: GameRoom,
    newHostPlayerId: string,
    hostPeerKey: string,
    onlinePlayerIds: ReadonlySet<string>
  ): {
    room: GameRoom;
    systemMessage: ChatMessage;
    oldHost: Player | null;
    newHost: Player;
    notice: string;
  } | null {
    const cloned: GameRoom = JSON.parse(JSON.stringify(snapshotRoom)) as GameRoom;
    cloned.ruleMode = normalizeRuleMode(cloned.ruleMode);
    cloned.turnTimeLimitSec = normalizeTurnTimeLimit(cloned.turnTimeLimitSec);
    cloned.gameMode = normalizeGameMode(cloned.gameMode);
    cloned.startingMoney = normalizeStartingMoney(cloned.startingMoney);
    cloned.spectators = Array.isArray(cloned.spectators) ? cloned.spectators : [];
    const oldHost =
      cloned.players.find(
        (p) => p.id === cloned.hostId || p.isHost
      ) ?? null;
    const newHost = cloned.players.find(
      (p) => p.id === newHostPlayerId && !p.isBot
    );
    if (!newHost) return null;

    // Dọn phòng cũ (nếu có) trước khi dựng trạng thái Host mới
    this.clearAll();

    cloned.hostId = newHost.id;
    cloned.hostEpoch = (cloned.hostEpoch ?? 1) + 1;
    cloned.stateVersion = (cloned.stateVersion ?? 1) + 1;

    for (const p of cloned.players) {
      if (p.id === newHost.id) {
        p.isHost = true;
        p.isConnected = true;
        this.bindPeer(hostPeerKey, cloned.code, p.id);
      } else if (p.isBot) {
        p.isHost = false;
        p.isConnected = true;
      } else {
        p.isHost = false;
        if (onlinePlayerIds.has(p.id)) {
          p.isConnected = true;
          this.bindPeer(p.id, cloned.code, p.id);
        } else {
          p.isConnected = false;
        }
      }
    }

    const oldHostName =
      oldHost && oldHost.id !== newHost.id ? oldHost.name : 'Chủ phòng cũ';
    const text = `👑 ${newHost.name} đã tự động tiếp quản quyền Chủ phòng do ${oldHostName} mất kết nối.`;
    const systemMessage = this.createSystemMessage(cloned.code, text);
    this.appendChatMessage(cloned, systemMessage);

    if (cloned.gameState) {
      cloned.gameState.logs.push({
        id: randomUUID(),
        type: 'system',
        text,
        playerId: newHost.id,
        playerColor: newHost.color,
        timestamp: Date.now(),
      });
      if (cloned.gameState.logs.length > 100) {
        cloned.gameState.logs.splice(0, cloned.gameState.logs.length - 100);
      }
    }

    this.rooms.set(cloned.code, cloned);

    return {
      room: cloned,
      systemMessage,
      oldHost,
      newHost,
      notice: `👑 Bạn đã trở thành Chủ phòng mới do ${oldHostName} mất kết nối!`,
    };
  }

  private pickAvailableToken(room: GameRoom, preferred: PlayerTokenId): {
    tokenId: PlayerTokenId;
    reassigned: boolean;
  } {
    const taken = new Set(room.players.map((p) => p.tokenId));
    if (!taken.has(preferred)) {
      return { tokenId: preferred, reassigned: false };
    }
    const fallback = PLAYER_TOKENS.find((t) => !taken.has(t.id));
    return {
      tokenId: fallback ? fallback.id : preferred,
      reassigned: true,
    };
  }

  private createSystemMessage(roomCode: string, text: string): ChatMessage {
    return {
      id: randomUUID(),
      roomCode,
      senderId: null,
      senderName: 'Hệ thống',
      text,
      type: 'system',
      timestamp: Date.now(),
    };
  }

  private appendChatMessage(room: GameRoom, message: ChatMessage): void {
    room.chatMessages.push(message);
    if (room.chatMessages.length > MAX_CHAT_HISTORY) {
      room.chatMessages.splice(0, room.chatMessages.length - MAX_CHAT_HISTORY);
    }
  }

  private bindPeer(peerId: string, roomCode: string, playerId: string): void {
    const prevPeerId = this.playerPeerIds.get(playerId);
    if (prevPeerId && prevPeerId !== peerId) {
      this.peerBindings.delete(prevPeerId);
    }
    this.peerBindings.set(peerId, { roomCode, playerId });
    this.playerPeerIds.set(playerId, peerId);
  }

  private unbindPlayer(playerId: string): void {
    const peerId = this.playerPeerIds.get(playerId);
    if (peerId) {
      this.peerBindings.delete(peerId);
      this.playerPeerIds.delete(playerId);
    }
    for (const [instanceId, binding] of this.clientInstanceBindings.entries()) {
      if (binding.playerId === playerId) {
        this.clientInstanceBindings.delete(instanceId);
      }
    }
  }

  public createRoom(
    hostPeerKey: string,
    rawName: string,
    tokenId: PlayerTokenId,
    forcedRoomCode?: string,
    preferredRuleMode: RuleMode = 'VN'
  ): { response: RoomActionResponse; systemMessage?: ChatMessage } {
    const name = normalizePlayerName(rawName);
    if (name.length < 2 || name.length > 20) {
      return {
        response: {
          ok: false,
          code: 'INVALID_NAME',
          message: 'Tên hiển thị phải từ 2 đến 20 ký tự.',
        },
      };
    }

    const safeTokenId: PlayerTokenId = isValidTokenId(tokenId)
      ? tokenId
      : PLAYER_TOKENS[0].id;
    const safeRuleMode = normalizeRuleMode(preferredRuleMode);
    const tokenOption = getTokenOption(safeTokenId);
    const roomCode = forcedRoomCode
      ? normalizeRoomCode(forcedRoomCode)
      : generateRoomPin();
    const playerId = randomUUID();
    const now = Date.now();

    const hostPlayer: Player = {
      id: playerId,
      name,
      tokenId: tokenOption.id,
      color: tokenOption.color,
      isHost: true,
      isBot: false,
      isConnected: true,
      joinedAt: now,
      money: GAME_CONFIG.STARTING_MONEY,
      position: 0,
      inJail: false,
      jailTurns: 0,
      getOutOfJailCards: 0,
      isBankrupt: false,
    };

    const room: GameRoom = {
      code: roomCode,
      status: 'waiting',
      hostId: playerId,
      hostEpoch: 1,
      ruleMode: safeRuleMode,
      turnTimeLimitSec: GAME_CONFIG.DEFAULT_TURN_TIME_LIMIT_SEC,
      gameMode: 'classic',
      startingMoney: GAME_CONFIG.STARTING_MONEY,
      maxPlayers: GAME_CONFIG.MAX_PLAYERS,
      minPlayers: GAME_CONFIG.MIN_PLAYERS,
      createdAt: now,
      stateVersion: 1,
      players: [hostPlayer],
      spectators: [],
      chatMessages: [],
      gameState: null,
    };

    const ruleLabel =
      safeRuleMode === 'INTL' ? 'Luật Quốc Tế (Chuẩn)' : 'Luật Việt Nam (Dễ chơi)';
    const systemMessage = this.createSystemMessage(
      roomCode,
      `${name} đã tạo phòng ${roomCode} (${ruleLabel}). Gửi mã PIN cho bạn bè hoặc bấm "+ Thêm Bot" để chơi ngay!`
    );
    this.appendChatMessage(room, systemMessage);

    this.rooms.set(roomCode, room);
    this.bindPeer(hostPeerKey, roomCode, playerId);

    return {
      response: {
        ok: true,
        room,
        playerId,
      },
      systemMessage,
    };
  }

  public joinRoom(
    peerId: string,
    rawRoomCode: string,
    rawName: string,
    preferredTokenId: PlayerTokenId,
    clientInstanceId?: string,
    preferredPlayerId?: string,
    asSpectator = false
  ): { response: RoomActionResponse; systemMessage?: ChatMessage } {
    const name = normalizePlayerName(rawName);
    if (name.length < 2 || name.length > 20) {
      return {
        response: {
          ok: false,
          code: 'INVALID_NAME',
          message: 'Tên hiển thị phải từ 2 đến 20 ký tự.',
        },
      };
    }

    const roomCode = normalizeRoomCode(rawRoomCode);
    if (roomCode.length !== PIN_LENGTH) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ROOM_CODE',
          message: 'Mã PIN phòng phải gồm đúng 6 ký tự.',
        },
      };
    }

    const room = this.rooms.get(roomCode);
    if (!room) {
      return {
        response: {
          ok: false,
          code: 'ROOM_NOT_FOUND',
          message: `Không tìm thấy phòng "${roomCode}". Vui lòng kiểm tra lại mã PIN.`,
        },
      };
    }

    if (!Array.isArray(room.spectators)) {
      room.spectators = [];
    }

    // Chống tạo người chơi / khán giả trùng nếu cùng 1 máy/tab tự retry room:join
    if (clientInstanceId) {
      const existingBinding = this.clientInstanceBindings.get(clientInstanceId);
      if (existingBinding && existingBinding.roomCode === room.code) {
        const existingPlayer = room.players.find(
          (p) => p.id === existingBinding.playerId && !p.isBot
        );
        if (existingPlayer) {
          existingPlayer.isConnected = true;
          this.bindPeer(peerId, room.code, existingPlayer.id);
          return {
            response: {
              ok: true,
              room,
              playerId: existingPlayer.id,
              isSpectator: false,
              notice: 'Đã đồng bộ kết nối vào phòng!',
            },
          };
        }
        const existingSpectator = room.spectators.find(
          (s) => s.id === existingBinding.playerId
        );
        if (existingSpectator) {
          this.bindPeer(peerId, room.code, existingSpectator.id);
          return {
            response: {
              ok: true,
              room,
              playerId: existingSpectator.id,
              isSpectator: true,
              notice: 'Đã kết nối lại ở chế độ Khán giả!',
            },
          };
        }
      }
    }

    // Chế độ Khán giả: khi ván đấu đã bắt đầu (playing/finished) hoặc người chơi chủ động bấm "Vào xem"
    if (room.status !== 'waiting' || asSpectator) {
      if (room.spectators.length >= MAX_SPECTATORS) {
        return {
          response: {
            ok: false,
            code: 'ROOM_FULL',
            message: `Phòng đã đạt giới hạn tối đa ${MAX_SPECTATORS} khán giả [ERR_SPECTATORS_FULL].`,
          },
        };
      }

      const trimmedPreferredId = preferredPlayerId?.trim();
      const canUsePreferredId = Boolean(
        trimmedPreferredId &&
          trimmedPreferredId.length >= 8 &&
          trimmedPreferredId.length <= 64 &&
          !trimmedPreferredId.startsWith('bot-') &&
          !room.players.some((p) => p.id === trimmedPreferredId) &&
          !room.spectators.some((s) => s.id === trimmedPreferredId)
      );
      const spectatorId = canUsePreferredId ? trimmedPreferredId! : randomUUID();

      const spectator: Spectator = {
        id: spectatorId,
        name,
        joinedAt: Date.now(),
      };
      room.spectators.push(spectator);
      this.bindPeer(peerId, room.code, spectatorId);
      if (clientInstanceId) {
        this.clientInstanceBindings.set(clientInstanceId, {
          roomCode: room.code,
          playerId: spectatorId,
        });
      }

      const systemMessage = this.createSystemMessage(
        room.code,
        `👁️ ${name} đã vào xem trực tiếp (Khán giả).`
      );
      this.appendChatMessage(room, systemMessage);

      return {
        response: {
          ok: true,
          room,
          playerId: spectatorId,
          isSpectator: true,
          notice:
            room.status !== 'waiting'
              ? 'Ván đấu đang diễn ra — bạn đã vào phòng ở chế độ Khán giả!'
              : 'Bạn đã vào phòng ở chế độ Khán giả (chỉ xem & chat).',
        },
        systemMessage,
      };
    }

    if (room.players.length >= room.maxPlayers) {
      return {
        response: {
          ok: false,
          code: 'ROOM_FULL',
          message: `Phòng đã đầy (tối đa ${room.maxPlayers} người chơi) [ERR_ROOM_FULL].`,
        },
      };
    }

    const safePreferred: PlayerTokenId = isValidTokenId(preferredTokenId)
      ? preferredTokenId
      : PLAYER_TOKENS[0].id;
    const { tokenId, reassigned } = this.pickAvailableToken(room, safePreferred);
    const tokenOption = getTokenOption(tokenId);

    // Ưu tiên dùng preferredPlayerId hợp lệ (chưa trùng ai) để khớp trực tiếp với Supabase Presence key
    const trimmedPreferredId = preferredPlayerId?.trim();
    const canUsePreferredId = Boolean(
      trimmedPreferredId &&
        trimmedPreferredId.length >= 8 &&
        trimmedPreferredId.length <= 64 &&
        !trimmedPreferredId.startsWith('bot-') &&
        !room.players.some((p) => p.id === trimmedPreferredId)
    );
    const playerId = canUsePreferredId ? trimmedPreferredId! : randomUUID();

    const newPlayer: Player = {
      id: playerId,
      name,
      tokenId: tokenOption.id,
      color: tokenOption.color,
      isHost: false,
      isBot: false,
      isConnected: true,
      joinedAt: Date.now(),
      money: normalizeStartingMoney(room.startingMoney),
      position: 0,
      inJail: false,
      jailTurns: 0,
      getOutOfJailCards: 0,
      isBankrupt: false,
    };

    room.players.push(newPlayer);
    this.bindPeer(peerId, room.code, playerId);
    if (clientInstanceId) {
      this.clientInstanceBindings.set(clientInstanceId, {
        roomCode: room.code,
        playerId,
      });
    }

    const systemMessage = this.createSystemMessage(
      room.code,
      `${name} (${tokenOption.icon} ${tokenOption.name}) đã tham gia phòng.`
    );
    this.appendChatMessage(room, systemMessage);

    return {
      response: {
        ok: true,
        room,
        playerId,
        notice: reassigned
          ? `Quân cờ bạn chọn đã có người sử dụng, hệ thống tạm gán quân ${tokenOption.icon} ${tokenOption.name} cho bạn.`
          : undefined,
      },
      systemMessage,
    };
  }

  public reconnectPlayer(
    peerId: string,
    rawRoomCode: string,
    playerId: string
  ): { response: RoomActionResponse; systemMessage?: ChatMessage } {
    const roomCode = normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) {
      return {
        response: {
          ok: false,
          code: 'SESSION_EXPIRED',
          message: 'Phòng chơi trước đó không còn tồn tại.',
        },
      };
    }

    const player = room.players.find((p) => p.id === playerId);
    if (!player) {
      const spectator = room.spectators?.find((s) => s.id === playerId);
      if (spectator) {
        this.bindPeer(peerId, room.code, spectator.id);
        return {
          response: {
            ok: true,
            room,
            playerId: spectator.id,
            isSpectator: true,
            notice: 'Đã khôi phục kết nối chế độ Khán giả!',
          },
        };
      }
      return {
        response: {
          ok: false,
          code: 'SESSION_EXPIRED',
          message: 'Phiên chơi của bạn trong phòng đã hết hạn.',
        },
      };
    }

    const wasOffline = !player.isConnected;
    player.isConnected = true;
    this.bindPeer(peerId, room.code, player.id);

    let systemMessage: ChatMessage | undefined;
    if (wasOffline) {
      systemMessage = this.createSystemMessage(
        room.code,
        `${player.name} đã kết nối lại vào phòng.`
      );
      this.appendChatMessage(room, systemMessage);
    }

    return {
      response: {
        ok: true,
        room,
        playerId: player.id,
        notice: 'Đã tự động khôi phục kết nối vào phòng!',
      },
      systemMessage,
    };
  }

  /**
   * Tự động nối lại binding khi Chủ phòng vừa F5 và thấy khách vẫn đang hiện diện trên Supabase Presence.
   */
  public syncPlayerOnlineFromPresence(
    rawRoomCode: string,
    playerId: string,
    senderKey: string
  ): { room: GameRoom; systemMessage?: ChatMessage } | null {
    const roomCode = normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) return null;

    const player = room.players.find(
      (p) => p.id === playerId && !p.isBot && !p.isHost
    );
    if (!player) return null;

    const wasOffline = !player.isConnected;
    player.isConnected = true;
    this.bindPeer(senderKey, room.code, player.id);

    if (!wasOffline) return null;

    const systemMessage = this.createSystemMessage(
      room.code,
      `${player.name} đã kết nối lại vào phòng.`
    );
    this.appendChatMessage(room, systemMessage);
    return { room, systemMessage };
  }

  public handleDisconnectByPlayerId(
    rawRoomCode: string,
    playerId: string
  ): { room: GameRoom; systemMessage?: ChatMessage } | null {
    const roomCode = normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) return null;

    if (room.spectators) {
      const specIdx = room.spectators.findIndex((s) => s.id === playerId);
      if (specIdx !== -1) {
        room.spectators.splice(specIdx, 1);
        this.unbindPlayer(playerId);
        return { room };
      }
    }

    const player = room.players.find(
      (p) => p.id === playerId && !p.isBot && !p.isHost
    );
    if (!player || !player.isConnected) return null;

    const boundPeerId = this.playerPeerIds.get(player.id);
    if (boundPeerId) {
      this.peerBindings.delete(boundPeerId);
    }

    player.isConnected = false;
    const systemMessage = this.createSystemMessage(
      room.code,
      `${player.name} tạm mất kết nối...`
    );
    this.appendChatMessage(room, systemMessage);
    return { room, systemMessage };
  }

  public handleDisconnect(
    peerId: string
  ): { room: GameRoom; systemMessage?: ChatMessage } | null {
    const binding = this.peerBindings.get(peerId);
    if (!binding) return null;

    this.peerBindings.delete(peerId);
    if (this.playerPeerIds.get(binding.playerId) !== peerId) {
      return null;
    }

    const room = this.rooms.get(binding.roomCode);
    if (!room) {
      this.playerPeerIds.delete(binding.playerId);
      return null;
    }

    const player = room.players.find((p) => p.id === binding.playerId);
    if (!player) {
      this.playerPeerIds.delete(binding.playerId);
      return null;
    }

    player.isConnected = false;
    const systemMessage = this.createSystemMessage(
      room.code,
      `${player.name} tạm mất kết nối...`
    );
    this.appendChatMessage(room, systemMessage);

    return { room, systemMessage };
  }

  public leaveRoom(
    rawRoomCode: string,
    playerId: string
  ): {
    response: SimpleActionResponse;
    room?: GameRoom;
    roomDeleted?: boolean;
    systemMessages?: ChatMessage[];
  } {
    const roomCode = normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) {
      return { response: { ok: true } };
    }

    const index = room.players.findIndex((p) => p.id === playerId);
    if (index === -1) {
      const specIdx = room.spectators?.findIndex((s) => s.id === playerId) ?? -1;
      if (specIdx !== -1 && room.spectators) {
        const [removedSpec] = room.spectators.splice(specIdx, 1);
        this.unbindPlayer(playerId);
        const leaveMsg = this.createSystemMessage(
          room.code,
          `👁️ Khán giả ${removedSpec.name} đã rời phòng.`
        );
        this.appendChatMessage(room, leaveMsg);
        return { response: { ok: true }, room, systemMessages: [leaveMsg] };
      }
      return { response: { ok: true } };
    }

    const [removed] = room.players.splice(index, 1);
    this.unbindPlayer(playerId);

    const hasRemainingHumans = room.players.some((p) => !p.isBot);
    if (room.players.length === 0 || !hasRemainingHumans || removed.isHost) {
      this.gameEngine.cancelRoomTimer(room.code);
      this.rooms.delete(room.code);
      return { response: { ok: true }, roomDeleted: true };
    }

    if (room.status === 'playing') {
      this.gameEngine.handlePlayerLeftMidGame(room, removed.id, removed.name);
    }

    const systemMessages: ChatMessage[] = [];
    const leaveMsg = this.createSystemMessage(room.code, `${removed.name} đã rời phòng.`);
    this.appendChatMessage(room, leaveMsg);
    systemMessages.push(leaveMsg);

    return { response: { ok: true }, room, systemMessages };
  }

  public selectToken(
    rawRoomCode: string,
    playerId: string,
    tokenId: PlayerTokenId
  ): { response: SimpleActionResponse; room?: GameRoom } {
    const roomCode = normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) {
      return {
        response: {
          ok: false,
          code: 'ROOM_NOT_FOUND',
          message: 'Phòng không tồn tại.',
        },
      };
    }

    if (room.status !== 'waiting') {
      return {
        response: {
          ok: false,
          code: 'GAME_ALREADY_STARTED',
          message: 'Không thể đổi quân cờ khi ván đấu đã bắt đầu.',
        },
      };
    }

    if (!isValidTokenId(tokenId)) {
      return {
        response: {
          ok: false,
          code: 'UNKNOWN_ERROR',
          message: 'Quân cờ không hợp lệ.',
        },
      };
    }

    const player = room.players.find((p) => p.id === playerId);
    if (!player) {
      return {
        response: {
          ok: false,
          code: 'SESSION_EXPIRED',
          message: 'Không tìm thấy người chơi trong phòng.',
        },
      };
    }

    const takenByOther = room.players.some(
      (p) => p.id !== playerId && p.tokenId === tokenId
    );
    if (takenByOther) {
      return {
        response: {
          ok: false,
          code: 'TOKEN_TAKEN',
          message: 'Quân cờ này đã được người chơi khác chọn.',
        },
      };
    }

    const tokenOption = getTokenOption(tokenId);
    player.tokenId = tokenOption.id;
    player.color = tokenOption.color;

    return { response: { ok: true }, room };
  }

  /** Chủ phòng đổi chế độ luật chơi ('VN' | 'INTL') ngay tại sảnh chờ trước khi bắt đầu ván */
  public setRuleMode(
    rawRoomCode: string,
    requesterId: string,
    rawRuleMode: RuleMode
  ): {
    response: SimpleActionResponse;
    room?: GameRoom;
    systemMessage?: ChatMessage;
  } {
    const roomCode = normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) {
      return {
        response: {
          ok: false,
          code: 'ROOM_NOT_FOUND',
          message: 'Phòng không tồn tại.',
        },
      };
    }

    const caller = room.players.find((p) => p.id === requesterId);
    if (!caller || !caller.isHost) {
      return {
        response: {
          ok: false,
          code: 'NOT_HOST',
          message: 'Chỉ chủ phòng mới có quyền thay đổi chế độ luật chơi.',
        },
      };
    }

    if (room.status !== 'waiting') {
      return {
        response: {
          ok: false,
          code: 'GAME_ALREADY_STARTED',
          message: 'Không thể đổi luật chơi khi ván đấu đã bắt đầu.',
        },
      };
    }

    const nextMode = normalizeRuleMode(rawRuleMode);
    if (room.ruleMode === nextMode) {
      return { response: { ok: true }, room };
    }

    room.ruleMode = nextMode;
    const label =
      nextMode === 'INTL'
        ? 'Luật Quốc Tế (bắt buộc mua hoặc đấu giá)'
        : 'Luật Việt Nam (được bấm Bỏ qua nếu không mua)';
    const systemMessage = this.createSystemMessage(
      room.code,
      `Chủ phòng đã chuyển chế độ sang ${label}.`
    );
    this.appendChatMessage(room, systemMessage);

    return { response: { ok: true }, room, systemMessage };
  }

  /** Chủ phòng cấu hình thời gian mỗi lượt (0/30/45s), Chế độ Chơi nhanh & Vốn khởi điểm (1000/1500/2000tr) tại sảnh chờ */
  public setRoomSettings(
    rawRoomCode: string,
    requesterId: string,
    settings: {
      ruleMode?: RuleMode;
      turnTimeLimitSec?: TurnTimeLimitSec;
      gameMode?: GameMode;
      startingMoney?: StartingMoneyOption;
    }
  ): {
    response: SimpleActionResponse;
    room?: GameRoom;
    systemMessage?: ChatMessage;
  } {
    const roomCode = normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) {
      return {
        response: {
          ok: false,
          code: 'ROOM_NOT_FOUND',
          message: 'Phòng không tồn tại.',
        },
      };
    }

    const caller = room.players.find((p) => p.id === requesterId);
    if (!caller || !caller.isHost) {
      return {
        response: {
          ok: false,
          code: 'NOT_HOST',
          message: 'Chỉ chủ phòng mới có quyền thay đổi cài đặt phòng.',
        },
      };
    }

    if (room.status !== 'waiting') {
      return {
        response: {
          ok: false,
          code: 'GAME_ALREADY_STARTED',
          message: 'Không thể đổi cài đặt khi ván đấu đã bắt đầu.',
        },
      };
    }

    const changes: string[] = [];

    if (settings.ruleMode !== undefined) {
      const nextRule = normalizeRuleMode(settings.ruleMode);
      if (room.ruleMode !== nextRule) {
        room.ruleMode = nextRule;
        changes.push(
          nextRule === 'INTL' ? 'Luật Quốc Tế' : 'Luật Việt Nam'
        );
      }
    }

    if (settings.turnTimeLimitSec !== undefined) {
      const nextLimit = normalizeTurnTimeLimit(settings.turnTimeLimitSec);
      if (room.turnTimeLimitSec !== nextLimit) {
        room.turnTimeLimitSec = nextLimit;
        changes.push(
          nextLimit === 0
            ? 'Tắt giới hạn thời gian lượt'
            : `Thời gian mỗi lượt: ${nextLimit} giây`
        );
      }
    }

    if (settings.gameMode !== undefined) {
      const nextMode = normalizeGameMode(settings.gameMode);
      if (room.gameMode !== nextMode) {
        room.gameMode = nextMode;
        changes.push(
          nextMode === 'fast'
            ? 'Chế độ Chơi nhanh (20 vòng / 15 phút)'
            : 'Chế độ Truyền thống'
        );
      }
    }

    if (settings.startingMoney !== undefined) {
      const nextMoney = normalizeStartingMoney(settings.startingMoney);
      if (normalizeStartingMoney(room.startingMoney) !== nextMoney) {
        room.startingMoney = nextMoney;
        for (const p of room.players) {
          p.money = nextMoney;
        }
        changes.push(
          `Vốn khởi điểm: ${nextMoney.toLocaleString('vi-VN')} triệu`
        );
      }
    }

    if (changes.length === 0) {
      return { response: { ok: true }, room };
    }

    const systemMessage = this.createSystemMessage(
      room.code,
      `⚙️ Chủ phòng đã cập nhật: ${changes.join(' • ')}.`
    );
    this.appendChatMessage(room, systemMessage);

    return { response: { ok: true }, room, systemMessage };
  }

  public addChatMessage(
    rawRoomCode: string,
    playerId: string,
    rawText: string
  ): { response: SimpleActionResponse; message?: ChatMessage } {
    const roomCode = normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) {
      return {
        response: {
          ok: false,
          code: 'ROOM_NOT_FOUND',
          message: 'Phòng không tồn tại.',
        },
      };
    }

    const player = room.players.find((p) => p.id === playerId);
    const spectator = !player
      ? room.spectators?.find((s) => s.id === playerId)
      : undefined;
    if (!player && !spectator) {
      return {
        response: {
          ok: false,
          code: 'SESSION_EXPIRED',
          message: 'Bạn không thuộc phòng chơi này.',
        },
      };
    }

    const text = rawText.trim().slice(0, 300);
    if (!text) {
      return {
        response: {
          ok: false,
          code: 'INVALID_MESSAGE',
          message: 'Nội dung tin nhắn không được để trống.',
        },
      };
    }

    const message: ChatMessage = player
      ? {
          id: randomUUID(),
          roomCode: room.code,
          senderId: player.id,
          senderName: player.name,
          senderColor: player.color,
          senderIcon: getTokenOption(player.tokenId).icon,
          text,
          type: 'user',
          timestamp: Date.now(),
        }
      : {
          id: randomUUID(),
          roomCode: room.code,
          senderId: spectator!.id,
          senderName: `${spectator!.name} (Khán giả)`,
          senderColor: '#38BDF8',
          senderIcon: '👁️',
          text,
          type: 'user',
          timestamp: Date.now(),
        };

    this.appendChatMessage(room, message);
    return { response: { ok: true }, message };
  }

  public startGame(
    rawRoomCode: string,
    playerId: string
  ): { response: SimpleActionResponse; room?: GameRoom; systemMessage?: ChatMessage } {
    const roomCode = normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) {
      return {
        response: {
          ok: false,
          code: 'ROOM_NOT_FOUND',
          message: 'Phòng không tồn tại.',
        },
      };
    }

    const caller = room.players.find((p) => p.id === playerId);
    if (!caller || !caller.isHost) {
      return {
        response: {
          ok: false,
          code: 'NOT_HOST',
          message: 'Chỉ chủ phòng mới có quyền bắt đầu ván đấu.',
        },
      };
    }

    if (room.status !== 'waiting') {
      return {
        response: {
          ok: false,
          code: 'GAME_ALREADY_STARTED',
          message: 'Ván đấu đã bắt đầu trước đó.',
        },
      };
    }

    const connectedPlayers = room.players.filter((p) => p.isConnected);
    if (room.players.length < room.minPlayers || connectedPlayers.length < room.minPlayers) {
      return {
        response: {
          ok: false,
          code: 'NOT_ENOUGH_PLAYERS',
          message: `Cần ít nhất ${room.minPlayers} người chơi đang sẵn sàng để bắt đầu.`,
        },
      };
    }

    const startingMoney = normalizeStartingMoney(room.startingMoney);
    room.startingMoney = startingMoney;
    for (const player of room.players) {
      player.money = startingMoney;
      player.position = 0;
      player.inJail = false;
      player.jailTurns = 0;
      player.getOutOfJailCards = 0;
      player.isBankrupt = false;
    }

    room.status = 'playing';
    room.gameState = this.gameEngine.createInitialGameState(room);

    const firstPlayer = room.players.find(
      (p) => p.id === room.gameState?.turnOrder[0]
    );
    const systemMessage = this.createSystemMessage(
      room.code,
      `Ván đấu đã bắt đầu! Lượt đi đầu tiên thuộc về ${firstPlayer?.name ?? 'người chơi 1'}.`
    );
    this.appendChatMessage(room, systemMessage);

    return { response: { ok: true }, room, systemMessage };
  }

  public resetToLobby(
    rawRoomCode: string,
    playerId: string
  ): { response: SimpleActionResponse; room?: GameRoom; systemMessage?: ChatMessage } {
    const roomCode = normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) {
      return {
        response: {
          ok: false,
          code: 'ROOM_NOT_FOUND',
          message: 'Phòng không tồn tại.',
        },
      };
    }

    const caller = room.players.find((p) => p.id === playerId);
    if (!caller || !caller.isHost) {
      return {
        response: {
          ok: false,
          code: 'NOT_HOST',
          message: 'Chỉ chủ phòng mới có quyền mở lại phòng chờ.',
        },
      };
    }

    this.gameEngine.cancelRoomTimer(room.code);
    room.status = 'waiting';
    room.gameState = null;

    const startingMoney = normalizeStartingMoney(room.startingMoney);
    for (const player of room.players) {
      player.money = startingMoney;
      player.position = 0;
      player.inJail = false;
      player.jailTurns = 0;
      player.getOutOfJailCards = 0;
      player.isBankrupt = false;
    }

    const systemMessage = this.createSystemMessage(
      room.code,
      `${caller.name} đã đưa cả phòng quay lại sảnh chờ để chuẩn bị ván mới!`
    );
    this.appendChatMessage(room, systemMessage);

    return { response: { ok: true }, room, systemMessage };
  }

  public addBot(
    rawRoomCode: string,
    requesterId: string
  ): { response: SimpleActionResponse; room?: GameRoom; systemMessage?: ChatMessage } {
    const roomCode = normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) {
      return {
        response: {
          ok: false,
          code: 'ROOM_NOT_FOUND',
          message: 'Phòng không tồn tại.',
        },
      };
    }

    const caller = room.players.find((p) => p.id === requesterId);
    if (!caller || !caller.isHost) {
      return {
        response: {
          ok: false,
          code: 'NOT_HOST',
          message: 'Chỉ chủ phòng mới có quyền thêm Bot.',
        },
      };
    }

    if (room.status !== 'waiting') {
      return {
        response: {
          ok: false,
          code: 'GAME_ALREADY_STARTED',
          message: 'Không thể thêm Bot khi ván đấu đã bắt đầu.',
        },
      };
    }

    if (room.players.length >= room.maxPlayers) {
      return {
        response: {
          ok: false,
          code: 'ROOM_FULL',
          message: `Phòng đã đủ tối đa ${room.maxPlayers} người chơi.`,
        },
      };
    }

    const takenTokens = new Set(room.players.map((p) => p.tokenId));
    const availableToken =
      PLAYER_TOKENS.find((t) => !takenTokens.has(t.id)) ?? PLAYER_TOKENS[0];

    const existingNames = new Set(room.players.map((p) => p.name));
    let botName = 'Bot Tỷ Phú 1';
    for (let idx = 0; idx < 20; idx += 1) {
      const base = BOT_NAME_POOL[idx % BOT_NAME_POOL.length];
      const candidate = `${base} ${idx + 1}`;
      if (!existingNames.has(candidate)) {
        botName = candidate;
        break;
      }
    }

    const botPlayer: Player = {
      id: `bot-${randomUUID()}`,
      name: botName,
      tokenId: availableToken.id,
      color: availableToken.color,
      isHost: false,
      isBot: true,
      isConnected: true,
      joinedAt: Date.now(),
      money: normalizeStartingMoney(room.startingMoney),
      position: 0,
      inJail: false,
      jailTurns: 0,
      getOutOfJailCards: 0,
      isBankrupt: false,
    };

    room.players.push(botPlayer);

    const systemMessage = this.createSystemMessage(
      room.code,
      `🤖 ${botPlayer.name} (${availableToken.icon} ${availableToken.name}) đã tham gia phòng.`
    );
    this.appendChatMessage(room, systemMessage);

    return { response: { ok: true }, room, systemMessage };
  }

  public removeBot(
    rawRoomCode: string,
    requesterId: string,
    botId: string
  ): { response: SimpleActionResponse; room?: GameRoom; systemMessage?: ChatMessage } {
    const roomCode = normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) {
      return {
        response: {
          ok: false,
          code: 'ROOM_NOT_FOUND',
          message: 'Phòng không tồn tại.',
        },
      };
    }

    const caller = room.players.find((p) => p.id === requesterId);
    if (!caller || !caller.isHost) {
      return {
        response: {
          ok: false,
          code: 'NOT_HOST',
          message: 'Chỉ chủ phòng mới có quyền xóa Bot.',
        },
      };
    }

    if (room.status !== 'waiting') {
      return {
        response: {
          ok: false,
          code: 'GAME_ALREADY_STARTED',
          message: 'Không thể xóa Bot khi ván đấu đã bắt đầu.',
        },
      };
    }

    const idx = room.players.findIndex((p) => p.id === botId && p.isBot);
    if (idx === -1) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Không tìm thấy Bot này trong phòng.',
        },
      };
    }

    const [removedBot] = room.players.splice(idx, 1);
    const systemMessage = this.createSystemMessage(
      room.code,
      `🤖 Chủ phòng đã xóa ${removedBot.name} khỏi phòng.`
    );
    this.appendChatMessage(room, systemMessage);

    return { response: { ok: true }, room, systemMessage };
  }

  /**
   * Chủ phòng chuyển một người chơi bị mất kết nối giữa ván sang Bot AI
   * để Bot tự động đánh thay và giữ nhịp ván đấu.
   */
  public convertDisconnectedToBot(
    rawRoomCode: string,
    requesterId: string,
    targetPlayerId: string
  ): {
    response: SimpleActionResponse;
    room?: GameRoom;
    systemMessage?: ChatMessage;
  } {
    const roomCode = normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) {
      return {
        response: {
          ok: false,
          code: 'ROOM_NOT_FOUND',
          message: 'Phòng không tồn tại.',
        },
      };
    }

    const caller = room.players.find((p) => p.id === requesterId);
    if (!caller || !caller.isHost) {
      return {
        response: {
          ok: false,
          code: 'NOT_HOST',
          message: 'Chỉ chủ phòng mới có quyền chuyển người rớt mạng thành Bot AI.',
        },
      };
    }

    const target = room.players.find((p) => p.id === targetPlayerId);
    if (!target || target.isHost || target.isBot || target.isBankrupt) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: 'Không thể chuyển người chơi này thành Bot AI.',
        },
      };
    }

    if (target.isConnected) {
      return {
        response: {
          ok: false,
          code: 'INVALID_ACTION',
          message: `${target.name} hiện vẫn đang trực tuyến.`,
        },
      };
    }

    this.unbindPlayer(target.id);
    target.isBot = true;
    target.isConnected = true;

    const text = `🤖 Chủ phòng đã chuyển ${target.name} thành Bot AI để tiếp tục ván đấu.`;
    const systemMessage = this.createSystemMessage(room.code, text);
    this.appendChatMessage(room, systemMessage);

    if (room.gameState) {
      room.gameState.logs.push({
        id: randomUUID(),
        type: 'system',
        text,
        playerId: target.id,
        playerColor: target.color,
        timestamp: Date.now(),
      });
      if (room.gameState.logs.length > 100) {
        room.gameState.logs.splice(0, room.gameState.logs.length - 100);
      }
      const activeId =
        room.gameState.turnOrder[room.gameState.currentTurnIndex];
      if (activeId === target.id) {
        room.gameState.statusMessage = `🤖 Bot AI đã tiếp quản lượt của ${target.name}...`;
      }
    }

    return { response: { ok: true }, room, systemMessage };
  }

  /**
   * Chủ phòng bỏ qua lượt hiện tại của người bị mất kết nối giữa ván.
   */
  public skipDisconnectedTurn(
    rawRoomCode: string,
    requesterId: string,
    targetPlayerId: string,
    onAsyncUpdate: (updatedRoom: GameRoom) => void
  ): {
    response: SimpleActionResponse;
    room?: GameRoom;
    systemMessage?: ChatMessage;
  } {
    const room = this.rooms.get(normalizeRoomCode(rawRoomCode));
    const target = room?.players.find((p) => p.id === targetPlayerId);
    const { response, updated } = this.gameEngine.skipDisconnectedPlayerTurn(
      room,
      requesterId,
      targetPlayerId,
      onAsyncUpdate
    );
    if (!response.ok || !updated || !room) {
      return { response };
    }

    const systemMessage = target
      ? this.createSystemMessage(
          room.code,
          `⏭️ Chủ phòng đã bỏ qua lượt của ${target.name} (đang mất kết nối).`
        )
      : undefined;
    if (systemMessage) {
      this.appendChatMessage(room, systemMessage);
    }

    return { response, room, systemMessage };
  }
}

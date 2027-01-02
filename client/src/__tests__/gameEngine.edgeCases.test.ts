import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHANCE_CARDS,
  COMMUNITY_CHEST_CARDS,
  GAME_CONFIG,
} from '@shared/boardData';
import type { GameRoom, Player, RuleMode } from '@shared/types';
import { BotController } from '../engine/botController';
import { GameEngine } from '../engine/gameEngine';
import {
  isCsprngAvailable,
  rollFairDie,
  shuffleArray,
  type DiceRollerFn,
} from '../engine/random';
import {
  HostRoomManager,
  selectNextHostCandidate,
} from '../engine/roomManager';
import {
  HOST_MIGRATION_TIMEOUT_MS,
  makeRoomChannelName,
  normalizeRoomPin,
} from '../lib/realtimeClient';
import { sanitizeSupabaseUrl } from '../lib/supabaseClient';
import {
  clearSession,
  loadHostRoomSnapshot,
  loadLocalSession,
  saveHostRoomSnapshot,
  saveSession,
} from '../lib/storage';

// ============================================================================
// Helper dựng phòng & điều khiển xúc xắc xác định cho kiểm thử luồng biên
// ============================================================================

function createQueuedDiceRoller(rolls: Array<[number, number]>): DiceRollerFn {
  let cursor = 0;
  return () => {
    const next = rolls[cursor];
    if (!next) {
      throw new Error(`Hết danh sách xúc xắc mẫu tại lượt gọi #${cursor + 1}`);
    }
    cursor += 1;
    return next;
  };
}

function createPlayingRoom(
  engine: GameEngine,
  playerCount = 2,
  ruleMode: RuleMode = 'VN'
): { room: GameRoom; players: Player[] } {
  const tokenIds = [
    'xe-may',
    'thuyen-rong',
    'non-la',
    'vuong-mien',
    'den-long',
    'mu-ty-phu',
  ] as const;

  const players: Player[] = Array.from({ length: playerCount }).map((_, idx) => ({
    id: `p${idx + 1}`,
    name: `Người chơi ${idx + 1}`,
    tokenId: tokenIds[idx],
    color: ['#E11D48', '#2563EB', '#059669', '#D97706'][idx] ?? '#7C3AED',
    isHost: idx === 0,
    isBot: false,
    isConnected: true,
    joinedAt: Date.now() + idx,
    money: GAME_CONFIG.STARTING_MONEY,
    position: 0,
    inJail: false,
    jailTurns: 0,
    getOutOfJailCards: 0,
    isBankrupt: false,
  }));

  const room: GameRoom = {
    code: 'TEST01',
    status: 'playing',
    ruleMode,
    maxPlayers: GAME_CONFIG.MAX_PLAYERS,
    minPlayers: GAME_CONFIG.MIN_PLAYERS,
    createdAt: Date.now(),
    stateVersion: 1,
    players,
    chatMessages: [],
    gameState: null,
  };

  room.gameState = engine.createInitialGameState(room);
  // Cố định thứ tự lượt [p1, p2, ...] để kiểm thử xác định 100%
  room.gameState.turnOrder = players.map((p) => p.id);
  room.gameState.currentTurnIndex = 0;

  return { room, players };
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('Cờ Tỷ Phú Online — Bộ kiểm thử Luồng biên (Edge Cases)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  // ==========================================================================
  // 1. Đi qua ô Bắt Đầu kèm hiệu ứng đặc biệt
  // ==========================================================================
  describe('1. Đi qua ô Bắt Đầu (#0) kèm hiệu ứng đặc biệt', () => {
    it('đi thường qua ô #0 BẮT ĐẦU được cộng +200 triệu', () => {
      const engine = new GameEngine(createQueuedDiceRoller([[3, 2]]));
      const { room, players } = createPlayingRoom(engine, 2);
      const p1 = players[0];
      const onAsyncUpdate = vi.fn();

      // Đặt p1 ở ô #37 (Hồ Tây), tung 3+2=5 -> qua #0 đến ô #2 (Khí Vận)
      p1.position = 37;
      p1.money = 1000;

      const res = engine.rollDice(room, p1.id, onAsyncUpdate);
      expect(res.response.ok).toBe(true);
      expect(p1.position).toBe(2);
      expect(p1.money).toBe(1000 + GAME_CONFIG.PASS_GO_BONUS);
      expect(room.gameState?.lastMove?.passedGo).toBe(true);

      vi.advanceTimersByTime(1000);
      expect(onAsyncUpdate).toHaveBeenCalled();
      engine.cancelRoomTimer(room.code);
    });

    it('rút thẻ Cơ Hội "Tiến thẳng về BẮT ĐẦU" (chance-01) được cộng +200 triệu', () => {
      const engine = new GameEngine(createQueuedDiceRoller([[3, 4]]));
      const { room, players } = createPlayingRoom(engine, 2);
      const p1 = players[0];
      const onAsyncUpdate = vi.fn();

      // Đặt thẻ chance-01 ở đỉnh bộ bài Cơ Hội, đặt p1 ở ô #0, tung 7 -> ô #7 (Cơ Hội)
      room.gameState!.chanceDeck = ['chance-01'];
      p1.position = 0;
      p1.money = 1200;

      engine.rollDice(room, p1.id, onAsyncUpdate);
      vi.advanceTimersByTime(800);

      expect(room.gameState?.turnPhase).toBe('CARD_EFFECT');
      expect(room.gameState?.activeCard?.card.id).toBe('chance-01');

      const resolveRes = engine.resolveCard(room, p1.id, onAsyncUpdate);
      expect(resolveRes.response.ok).toBe(true);
      expect(p1.position).toBe(0);
      expect(p1.money).toBe(1200 + GAME_CONFIG.PASS_GO_BONUS);
      expect(room.gameState?.lastMove?.passedGo).toBe(true);

      vi.advanceTimersByTime(800);
      expect(room.gameState?.turnPhase).toBe('END_TURN');
      engine.cancelRoomTimer(room.code);
    });

    it('rút thẻ "Vào Tù ngay lập tức" (chance-15) KHÔNG được nhận +200 triệu dù đi ngang qua ô #0', () => {
      const engine = new GameEngine(createQueuedDiceRoller([[2, 4]]));
      const { room, players } = createPlayingRoom(engine, 2);
      const p1 = players[0];
      const onAsyncUpdate = vi.fn();

      // Đặt p1 ở ô #30+ -> ô #36 (Cơ Hội), nếu đi thuận về #10 sẽ qua #0 nhưng thẻ Vào Tù KHÔNG được cộng lương
      room.gameState!.chanceDeck = ['chance-15'];
      p1.position = 30; // tung 6 -> ô #36 (Cơ Hội)
      p1.money = 1200;

      engine.rollDice(room, p1.id, onAsyncUpdate);
      vi.advanceTimersByTime(800);

      expect(room.gameState?.turnPhase).toBe('CARD_EFFECT');
      expect(room.gameState?.activeCard?.card.id).toBe('chance-15');

      const resolveRes = engine.resolveCard(room, p1.id, onAsyncUpdate);
      expect(resolveRes.response.ok).toBe(true);
      expect(p1.position).toBe(GAME_CONFIG.JAIL_TILE_ID);
      expect(p1.inJail).toBe(true);
      expect(p1.money).toBe(1200); // Tuyệt đối không được +200tr
      expect(room.gameState?.lastMove?.passedGo).toBe(false);
      expect(room.gameState?.turnPhase).toBe('END_TURN');
      engine.cancelRoomTimer(room.code);
    });
  });

  // ==========================================================================
  // 2. Tung đôi 3 lần liên tiếp -> Vào Tù ngay lập tức
  // ==========================================================================
  describe('2. Tung đôi 3 lần liên tiếp trong cùng 1 lượt', () => {
    it('tung đôi 2 lần được đi thêm lượt; tung đôi lần 3 bị đưa thẳng vào Tù và kết thúc lượt ngay', () => {
      const engine = new GameEngine(
        createQueuedDiceRoller([
          [1, 1], // Lần 1: ô 0 -> ô 2 (Khí Vận) -> đổi sang ô 20/10 để gọn: đặt p1 ở 8 -> 10 (Thăm Tù)
          [5, 5], // Lần 2: ô 10 -> ô 20 (Đỗ Xe Miễn Phí)
          [3, 3], // Lần 3: Tung đôi 3 lần liên tiếp -> Vào Tù ngay!
        ])
      );
      const { room, players } = createPlayingRoom(engine, 2);
      const [p1, p2] = players;
      const onAsyncUpdate = vi.fn();

      p1.position = 8;

      // Đôi lần 1: 8 + 2 = 10 (Thăm Tù)
      engine.rollDice(room, p1.id, onAsyncUpdate);
      vi.advanceTimersByTime(800);
      expect(room.gameState?.doublesCount).toBe(1);
      expect(room.gameState?.hasExtraTurn).toBe(true);
      expect(room.gameState?.turnPhase).toBe('END_TURN');
      engine.endTurn(room, p1.id);
      expect(room.gameState?.turnPhase).toBe('WAITING_ROLL');
      expect(room.gameState?.turnOrder[room.gameState.currentTurnIndex]).toBe(p1.id);

      // Đôi lần 2: 10 + 10 = 20 (Đỗ Xe Miễn Phí)
      engine.rollDice(room, p1.id, onAsyncUpdate);
      vi.advanceTimersByTime(800);
      expect(room.gameState?.doublesCount).toBe(2);
      expect(room.gameState?.hasExtraTurn).toBe(true);
      engine.endTurn(room, p1.id);
      expect(room.gameState?.turnPhase).toBe('WAITING_ROLL');
      expect(room.gameState?.turnOrder[room.gameState.currentTurnIndex]).toBe(p1.id);

      // Đôi lần 3: Vào Tù ngay, không di chuyển và không có lượt thưởng
      const moneyBefore = p1.money;
      engine.rollDice(room, p1.id, onAsyncUpdate);
      expect(p1.inJail).toBe(true);
      expect(p1.position).toBe(GAME_CONFIG.JAIL_TILE_ID);
      expect(p1.money).toBe(moneyBefore);
      expect(room.gameState?.hasExtraTurn).toBe(false);
      expect(room.gameState?.doublesCount).toBe(0);
      expect(room.gameState?.turnPhase).toBe('END_TURN');

      // Kết thúc lượt -> chuyển sang p2
      engine.endTurn(room, p1.id);
      expect(room.gameState?.turnOrder[room.gameState.currentTurnIndex]).toBe(p2.id);
      expect(room.gameState?.turnPhase).toBe('WAITING_ROLL');
      engine.cancelRoomTimer(room.code);
    });
  });

  // ==========================================================================
  // 3. Phá sản & Xử lý Nợ (DEBT_RESOLUTION)
  // ==========================================================================
  describe('3. Xử lý Nợ (DEBT_RESOLUTION) và Phá sản', () => {
    it('nợ người chơi khác: buộc bán nhà/thế chấp trước khi trả nợ; nếu phá sản chuyển toàn bộ tài sản cho chủ nợ và loại khỏi vòng lượt', () => {
      const engine = new GameEngine(createQueuedDiceRoller([[1, 2]]));
      const { room, players } = createPlayingRoom(engine, 3);
      const [p1, p2, p3] = players;
      const onAsyncUpdate = vi.fn();
      const game = room.gameState!;

      // p2 sở hữu ô #39 (Hồ Hoàn Kiếm) có Khách sạn -> tiền thuê = 2.000 triệu
      game.properties[39] = {
        tileId: 39,
        ownerId: p2.id,
        houses: 5,
        isMortgaged: false,
      };
      // p1 sở hữu bộ Nâu (#1, #3) và đã xây 1 nhà ở #1 (giá xây 50tr, bán được +25tr; thế chấp #1=30tr, #3=30tr)
      game.properties[1] = {
        tileId: 1,
        ownerId: p1.id,
        houses: 1,
        isMortgaged: false,
      };
      game.properties[3] = {
        tileId: 3,
        ownerId: p1.id,
        houses: 0,
        isMortgaged: false,
      };

      p1.position = 36; // tung 1+2=3 -> dừng ô #39 (Hồ Hoàn Kiếm)
      p1.money = 100;
      p2.money = 500;

      engine.rollDice(room, p1.id, onAsyncUpdate);
      vi.advanceTimersByTime(800);

      // Rơi vào DEBT_RESOLUTION với số dư âm -1900
      expect(game.turnPhase).toBe('DEBT_RESOLUTION');
      expect(game.debt?.debtorId).toBe(p1.id);
      expect(game.debt?.creditorId).toBe(p2.id);
      expect(p1.money).toBe(-1900);

      // Chưa xoay đủ tiền -> settleDebt bị chặn
      const settleFail = engine.settleDebt(room, p1.id, onAsyncUpdate);
      expect(settleFail.response.ok).toBe(false);
      expect(settleFail.response.code).toBe('INSUFFICIENT_FUNDS');

      // Trong DEBT_RESOLUTION được phép bán nhà (+25tr) và thế chấp đất (+30tr)
      const sellRes = engine.sellHouse(room, p1.id, 1);
      expect(sellRes.response.ok).toBe(true);
      expect(p1.money).toBe(-1875);

      const mortgageRes = engine.mortgageProperty(room, p1.id, 3);
      expect(mortgageRes.response.ok).toBe(true);
      expect(p1.money).toBe(-1845);

      // Vẫn âm tiền -> p1 tuyên bố Phá sản
      const bankruptRes = engine.declareBankruptcy(room, p1.id);
      expect(bankruptRes.response.ok).toBe(true);
      expect(p1.isBankrupt).toBe(true);
      expect(p1.money).toBe(0);

      // Toàn bộ sổ đỏ của p1 (#1 và #3) chuyển sang chủ nợ p2
      expect(game.properties[1]?.ownerId).toBe(p2.id);
      expect(game.properties[3]?.ownerId).toBe(p2.id);
      // Tiền thanh lý còn lại của p1 (100 ban đầu + 25 bán nhà + 30 thế chấp = 155tr) chuyển cho p2
      expect(p2.money).toBe(500 + 155);

      // p1 bị loại khỏi vòng lượt -> lượt chuyển sang p2, sau đó sang p3, rồi quay lại p2 (bỏ qua p1)
      expect(room.status).toBe('playing');
      expect(game.turnOrder[game.currentTurnIndex]).toBe(p2.id);

      game.turnPhase = 'END_TURN';
      engine.endTurn(room, p2.id);
      expect(game.turnOrder[game.currentTurnIndex]).toBe(p3.id);

      game.turnPhase = 'END_TURN';
      engine.endTurn(room, p3.id);
      expect(game.turnOrder[game.currentTurnIndex]).toBe(p2.id);

      engine.cancelRoomTimer(room.code);
    });

    it('nợ Ngân hàng (ô Thuế Thu Nhập 200tr): khi phá sản toàn bộ đất trả về vô chủ và kết thúc ván nếu chỉ còn 1 người', () => {
      const engine = new GameEngine(createQueuedDiceRoller([[1, 3]]));
      const { room, players } = createPlayingRoom(engine, 2);
      const [p1, p2] = players;
      const onAsyncUpdate = vi.fn();
      const game = room.gameState!;

      game.properties[6] = {
        tileId: 6,
        ownerId: p1.id,
        houses: 0,
        isMortgaged: false,
      };
      p1.position = 0; // tung 4 -> ô #4 (Thuế Thu Nhập -200tr)
      p1.money = 50;

      engine.rollDice(room, p1.id, onAsyncUpdate);
      vi.advanceTimersByTime(800);

      expect(game.turnPhase).toBe('DEBT_RESOLUTION');
      expect(game.debt?.creditorId).toBeNull();
      expect(p1.money).toBe(-150);

      const res = engine.declareBankruptcy(room, p1.id);
      expect(res.response.ok).toBe(true);
      expect(p1.isBankrupt).toBe(true);
      // Đất #6 được trả về vô chủ (xóa khỏi properties)
      expect(game.properties[6]).toBeUndefined();
      // Chỉ còn 1 người chơi (p2) -> ván đấu kết thúc, p2 thắng
      expect(room.status).toBe('finished');
      expect(game.winnerId).toBe(p2.id);
      engine.cancelRoomTimer(room.code);
    });
  });

  // ==========================================================================
  // 4. Đấu giá & Cân bằng kinh tế (4 Bến xe & Điện/Nước)
  // ==========================================================================
  describe('4. Đấu giá & Công thức tính tiền thuê Bến xe / Điện Nước', () => {
    it('đấu giá chặn đặt giá vượt quá số tiền đang có và trao đất đúng cho người trả cao nhất', () => {
      const engine = new GameEngine(createQueuedDiceRoller([[1, 2]]));
      const { room, players } = createPlayingRoom(engine, 2, 'INTL');
      const [p1, p2] = players;
      const onAsyncUpdate = vi.fn();
      const game = room.gameState!;

      p1.position = 0; // tung 3 -> ô #3 (Phố Cổ Đồng Văn, giá 60tr)
      p2.money = 120;

      engine.rollDice(room, p1.id, onAsyncUpdate);
      vi.advanceTimersByTime(800);
      expect(game.turnPhase).toBe('DECISION_BUY');

      // p1 từ chối mua -> mở phiên đấu giá
      const skipRes = engine.skipProperty(room, p1.id, onAsyncUpdate);
      expect(skipRes.response.ok).toBe(true);
      expect(game.turnPhase).toBe('AUCTION');

      // p2 đặt giá 130tr vượt quá số dư 120tr -> phải bị từ chối với INSUFFICIENT_FUNDS
      const overBid = engine.auctionBid(room, p2.id, 130, onAsyncUpdate);
      expect(overBid.response.ok).toBe(false);
      expect(overBid.response.code).toBe('INSUFFICIENT_FUNDS');

      // p2 đặt giá hợp lệ 80tr
      const validBid = engine.auctionBid(room, p2.id, 80, onAsyncUpdate);
      expect(validBid.response.ok).toBe(true);
      expect(game.auction?.currentBid).toBe(80);
      expect(game.auction?.highestBidderId).toBe(p2.id);

      // p1 rút lui -> p2 thắng đấu giá ngay lập tức
      const passRes = engine.auctionPass(room, p1.id, onAsyncUpdate);
      expect(passRes.response.ok).toBe(true);
      expect(game.properties[3]?.ownerId).toBe(p2.id);
      expect(p2.money).toBe(40); // 120 - 80
      expect(game.turnPhase).toBe('END_TURN');
      engine.cancelRoomTimer(room.code);
    });

    it('tính chính xác tiền thuê 4 Bến xe: 25 / 50 / 100 / 200 triệu', () => {
      const stationIds = [5, 15, 25, 35];
      const expectedRents = [25, 50, 100, 200];

      expectedRents.forEach((expectedRent, index) => {
        const ownedCount = index + 1;
        const engine = new GameEngine(createQueuedDiceRoller([[2, 3]])); // tổng 5 -> từ #0 đến #5 (Bến Xe Miền Đông)
        const { room, players } = createPlayingRoom(engine, 2);
        const [p1, p2] = players;
        const game = room.gameState!;

        for (let i = 0; i < ownedCount; i += 1) {
          game.properties[stationIds[i]] = {
            tileId: stationIds[i],
            ownerId: p2.id,
            houses: 0,
            isMortgaged: false,
          };
        }

        const p1Before = p1.money;
        const p2Before = p2.money;

        engine.rollDice(room, p1.id, vi.fn());
        vi.advanceTimersByTime(800);

        expect(game.lastRentPayment?.amount).toBe(expectedRent);
        expect(p1.money).toBe(p1Before - expectedRent);
        expect(p2.money).toBe(p2Before + expectedRent);
        engine.cancelRoomTimer(room.code);
      });
    });

    it('tính chính xác tiền thuê Công ty Điện/Nước: 4× xúc xắc (1 công ty) và 10× xúc xắc (2 công ty)', () => {
      // Trường hợp 1 công ty (Điện Lực #12), tung 3+4 = 7 -> thuê = 4 × 7 = 28tr
      {
        const engine = new GameEngine(createQueuedDiceRoller([[3, 4]]));
        const { room, players } = createPlayingRoom(engine, 2);
        const [p1, p2] = players;
        const game = room.gameState!;

        p1.position = 5; // 5 + 7 = 12 (Điện Lực)
        game.properties[12] = {
          tileId: 12,
          ownerId: p2.id,
          houses: 0,
          isMortgaged: false,
        };

        engine.rollDice(room, p1.id, vi.fn());
        vi.advanceTimersByTime(800);
        expect(game.lastRentPayment?.amount).toBe(28);
        engine.cancelRoomTimer(room.code);
      }

      // Trường hợp cả 2 công ty (Điện Lực #12 & Cấp Nước #28), tung 4+5 = 9 -> thuê = 10 × 9 = 90tr
      {
        const engine = new GameEngine(createQueuedDiceRoller([[4, 5]]));
        const { room, players } = createPlayingRoom(engine, 2);
        const [p1, p2] = players;
        const game = room.gameState!;

        p1.position = 3; // 3 + 9 = 12 (Điện Lực)
        game.properties[12] = {
          tileId: 12,
          ownerId: p2.id,
          houses: 0,
          isMortgaged: false,
        };
        game.properties[28] = {
          tileId: 28,
          ownerId: p2.id,
          houses: 0,
          isMortgaged: false,
        };

        engine.rollDice(room, p1.id, vi.fn());
        vi.advanceTimersByTime(800);
        expect(game.lastRentPayment?.amount).toBe(90);
        engine.cancelRoomTimer(room.code);
      }
    });
  });

  // ==========================================================================
  // 5. Tải lại trang / Mất kết nối (Reconnect) & Host-Authoritative Validation
  // ==========================================================================
  describe('5. Khôi phục Snapshot từ localStorage (Reconnect) & Anti-cheat Host Validation', () => {
    it('lưu và khôi phục trọn vẹn vị trí, tiền mặt, sổ đỏ và stateVersion sau khi F5', () => {
      const mockLocal = createMemoryStorage();
      const mockSession = createMemoryStorage();
      vi.stubGlobal('localStorage', mockLocal);
      vi.stubGlobal('sessionStorage', mockSession);

      const manager = new HostRoomManager();
      const created = manager.createRoom('host-local', 'Minh', 'xe-may', 'VN2026');
      expect(created.response.ok).toBe(true);
      if (!created.response.ok) return;

      const hostId = created.response.playerId;
      const joined = manager.joinRoom('peer-guest-1', 'VN2026', 'Lan', 'thuyen-rong');
      expect(joined.response.ok).toBe(true);
      if (!joined.response.ok) return;
      const guestId = joined.response.playerId;

      const started = manager.startGame('VN2026', hostId);
      expect(started.response.ok).toBe(true);

      const room = manager.getRoom('VN2026')!;
      // Giả lập trạng thái giữa ván đấu: di chuyển, mua đất, xây nhà và tăng stateVersion
      room.players[0].position = 16;
      room.players[0].money = 920;
      room.players[1].position = 24;
      room.players[1].money = 1180;
      room.gameState!.properties[1] = {
        tileId: 1,
        ownerId: hostId,
        houses: 2,
        isMortgaged: false,
      };
      room.gameState!.properties[24] = {
        tileId: 24,
        ownerId: guestId,
        houses: 0,
        isMortgaged: true,
      };
      manager.bumpStateVersion(room);
      manager.bumpStateVersion(room);
      const expectedVersion = room.stateVersion;

      // Lưu phiên & snapshot
      saveSession({ roomCode: 'VN2026', playerId: hostId, role: 'host' });
      saveHostRoomSnapshot(room);

      // Giả lập F5 / đóng mở tab: xóa sessionStorage, chỉ còn localStorage
      mockSession.clear();

      const restoredSession = loadLocalSession();
      expect(restoredSession).toEqual({
        roomCode: 'VN2026',
        playerId: hostId,
        role: 'host',
      });

      const snapshot = loadHostRoomSnapshot('VN2026');
      expect(snapshot).not.toBeNull();

      // Khởi tạo HostRoomManager mới và nạp lại snapshot
      const newManager = new HostRoomManager();
      const restoredRoom = newManager.restoreHostRoom(snapshot!, 'host-local');

      expect(restoredRoom.code).toBe('VN2026');
      expect(restoredRoom.stateVersion).toBe(expectedVersion);
      expect(restoredRoom.players[0].position).toBe(16);
      expect(restoredRoom.players[0].money).toBe(920);
      expect(restoredRoom.players[1].position).toBe(24);
      expect(restoredRoom.players[1].money).toBe(1180);
      expect(restoredRoom.gameState?.properties[1]).toEqual({
        tileId: 1,
        ownerId: hostId,
        houses: 2,
        isMortgaged: false,
      });
      expect(restoredRoom.gameState?.properties[24]).toEqual({
        tileId: 24,
        ownerId: guestId,
        houses: 0,
        isMortgaged: true,
      });

      // Khách kết nối lại sau khi Host mở lại phòng
      const reconn = newManager.reconnectPlayer('peer-guest-2', 'VN2026', guestId);
      expect(reconn.response.ok).toBe(true);
      expect(
        restoredRoom.players.find((p) => p.id === guestId)?.isConnected
      ).toBe(true);

      // Xác thực Host-authoritative chặn giả mạo playerId từ Peer khác
      expect(
        newManager.verifyCallerIdentity('peer-guest-2', 'VN2026', guestId)
      ).toBe(true);
      expect(
        newManager.verifyCallerIdentity('peer-guest-2', 'VN2026', hostId)
      ).toBe(false);
      expect(
        newManager.verifyCallerIdentity('peer-attacker', 'VN2026', hostId)
      ).toBe(false);

      clearSession();
    });
  });

  // ==========================================================================
  // 6. Kiểm chứng độ đồng đều bộ sinh số ngẫu nhiên CSPRNG (10.000 lượt tung)
  // ==========================================================================
  describe('6. Kiểm chứng độ đồng đều RNG (CSPRNG crypto.getRandomValues)', () => {
    it('tung 10.000 lần xúc xắc bằng CSPRNG có tỷ lệ mỗi mặt 1–6 nằm trong [15% – 18.5%]', () => {
      expect(isCsprngAvailable()).toBe(true);

      const totalRolls = 10_000;
      const counts = [0, 0, 0, 0, 0, 0];

      for (let i = 0; i < totalRolls; i += 1) {
        const face = rollFairDie();
        expect(face).toBeGreaterThanOrEqual(1);
        expect(face).toBeLessThanOrEqual(6);
        expect(Number.isInteger(face)).toBe(true);
        counts[face - 1] += 1;
      }

      for (let face = 1; face <= 6; face += 1) {
        const ratio = counts[face - 1] / totalRolls;
        expect(ratio).toBeGreaterThanOrEqual(0.15);
        expect(ratio).toBeLessThanOrEqual(0.185);
      }

      // Kiểm tra xáo bài Cơ Hội / Khí Vận giữ nguyên đầy đủ 16 thẻ không trùng lặp
      const shuffledChance = shuffleArray(CHANCE_CARDS.map((c) => c.id));
      const shuffledChest = shuffleArray(COMMUNITY_CHEST_CARDS.map((c) => c.id));
      expect(new Set(shuffledChance).size).toBe(CHANCE_CARDS.length);
      expect(new Set(shuffledChest).size).toBe(COMMUNITY_CHEST_CARDS.length);
    });
  });

  // ==========================================================================
  // 7. Kết nối nhiều thiết bị (3–6 người), chuẩn hóa PIN & cứu bàn khi rớt mạng
  // ==========================================================================
  describe('7. Nhiều người chơi vào phòng (3–6 máy), chuẩn hóa PIN & xử lý rớt mạng giữa ván', () => {
    it('chuẩn hóa mã PIN (khoảng trắng, chữ thường, link mời), nhận đủ 6 người và retry idempotent không trùng slot', () => {
      expect(normalizeRoomPin('  vn 9988  ')).toBe('VN9988');
      expect(
        normalizeRoomPin('https://hieu-newbie.github.io/co-ty-phu/?room=ab12cd')
      ).toBe('AB12CD');
      expect(makeRoomChannelName('  vn9988 ')).toBe('room:VN9988');
      expect(
        sanitizeSupabaseUrl('https://aklekirdkkurdqatrcyv.supabase.co/rest/v1/')
      ).toBe('https://aklekirdkkurdqatrcyv.supabase.co');

      const manager = new HostRoomManager();
      const created = manager.createRoom('host-local', 'Chủ Phòng', 'xe-may', 'VN9988');
      expect(created.response.ok).toBe(true);
      if (!created.response.ok) return;

      // 5 khách (tổng 6 người) lần lượt vào phòng với các biến thể mã PIN khác nhau
      const guestInputs = [
        { peer: 'peer-2', pin: '  vn9988 ', name: 'Máy 2', instance: 'tab-2' },
        { peer: 'peer-3', pin: normalizeRoomPin('https://example.com/?room=vn9988'), name: 'Máy 3', instance: 'tab-3' },
        { peer: 'peer-4', pin: 'vn9988', name: 'Máy 4', instance: 'tab-4' },
        { peer: 'peer-5', pin: 'VN9988', name: 'Máy 5', instance: 'tab-5' },
        { peer: 'peer-6', pin: '  VN9988', name: 'Máy 6', instance: 'tab-6' },
      ];

      let guest3Id = '';
      for (const g of guestInputs) {
        const preferredId = g.name === 'Máy 3' ? 'presence-guest-3-uuid' : undefined;
        const res = manager.joinRoom(
          preferredId ?? g.peer,
          g.pin,
          g.name,
          'xe-may',
          g.instance,
          preferredId
        );
        expect(res.response.ok).toBe(true);
        if (res.response.ok && g.name === 'Máy 3') {
          guest3Id = res.response.playerId;
          expect(guest3Id).toBe('presence-guest-3-uuid');
        }
      }

      const room = manager.getRoom('VN9988')!;
      expect(room.players).toHaveLength(6);
      // Tất cả 6 người có 6 quân cờ khác nhau
      expect(new Set(room.players.map((p) => p.tokenId)).size).toBe(6);

      // Máy 3 tự retry bằng peerId mới nhưng giữ nguyên clientInstanceId -> thành công idempotent, KHÔNG báo ROOM_FULL
      const retryRes = manager.joinRoom(
        'peer-3-retry',
        'VN9988',
        'Máy 3',
        'xe-may',
        'tab-3'
      );
      expect(retryRes.response.ok).toBe(true);
      if (retryRes.response.ok) {
        expect(retryRes.response.playerId).toBe(guest3Id);
      }
      expect(room.players).toHaveLength(6);
      expect(manager.verifyCallerIdentity('peer-3-retry', 'VN9988', guest3Id)).toBe(
        true
      );
      expect(manager.verifyCallerIdentity('peer-3', 'VN9988', guest3Id)).toBe(false);

      // Máy thứ 7 hoàn toàn mới -> bị từ chối rõ ràng với ROOM_FULL
      const fullRes = manager.joinRoom(
        'peer-7',
        'VN9988',
        'Máy 7',
        'xe-may',
        'tab-7'
      );
      expect(fullRes.response.ok).toBe(false);
      if (!fullRes.response.ok) {
        expect(fullRes.response.code).toBe('ROOM_FULL');
      }
    });

    it('khi 1 người mất kết nối giữa ván: Chủ phòng có thể Bỏ qua lượt hoặc Chuyển thành Bot AI mà không treo bàn', () => {
      const manager = new HostRoomManager();
      const created = manager.createRoom('host-local', 'Chủ Phòng', 'xe-may', 'SYNC33');
      expect(created.response.ok).toBe(true);
      if (!created.response.ok) return;
      const hostId = created.response.playerId;

      const j2 = manager.joinRoom('peer-2', 'SYNC33', 'Khách 2', 'thuyen-rong');
      const j3 = manager.joinRoom('peer-3', 'SYNC33', 'Khách 3', 'non-la');
      expect(j2.response.ok && j3.response.ok).toBe(true);
      if (!j2.response.ok || !j3.response.ok) return;
      const p2Id = j2.response.playerId;
      const p3Id = j3.response.playerId;

      const start = manager.startGame('SYNC33', hostId);
      expect(start.response.ok).toBe(true);
      const room = manager.getRoom('SYNC33')!;
      room.gameState!.turnOrder = [hostId, p2Id, p3Id];
      room.gameState!.currentTurnIndex = 1; // Đang đến lượt Khách 2

      // Khách 2 bị rớt mạng giữa ván
      const disc = manager.handleDisconnect('peer-2');
      expect(disc).not.toBeNull();
      expect(room.players.find((p) => p.id === p2Id)?.isConnected).toBe(false);

      // Khách 3 không phải chủ phòng -> bị chặn NOT_HOST
      const unauthorized = manager.skipDisconnectedTurn('SYNC33', p3Id, p2Id, vi.fn());
      expect(unauthorized.response.ok).toBe(false);
      expect(unauthorized.response.code).toBe('NOT_HOST');

      // Chủ phòng bấm "Bỏ qua lượt" -> chuyển ngay sang Khách 3
      const skipped = manager.skipDisconnectedTurn('SYNC33', hostId, p2Id, vi.fn());
      expect(skipped.response.ok).toBe(true);
      expect(
        room.gameState!.turnOrder[room.gameState!.currentTurnIndex]
      ).toBe(p3Id);
      expect(room.gameState!.turnPhase).toBe('WAITING_ROLL');

      // Quay lại lượt Khách 2 (vẫn đang mất kết nối) -> Chủ phòng bấm "Chuyển thành Bot AI"
      room.gameState!.currentTurnIndex = 1;
      const converted = manager.convertDisconnectedToBot('SYNC33', hostId, p2Id);
      expect(converted.response.ok).toBe(true);
      const p2 = room.players.find((p) => p.id === p2Id)!;
      expect(p2.isBot).toBe(true);
      expect(p2.isConnected).toBe(true);

      // BotController tiếp quản ngay lập tức và tự tung xúc xắc cho Khách 2
      const botCtrl = new BotController(manager.gameEngine, 0);
      const onBroadcast = vi.fn();
      const stepped = botCtrl.executeStep(room, onBroadcast);
      expect(stepped).toBe(true);
      expect(onBroadcast).toHaveBeenCalled();
      expect(room.gameState!.lastDice).not.toBeNull();

      manager.gameEngine.cancelRoomTimer('SYNC33');
    });
  });

  // ==========================================================================
  // 8. Chế độ Luật Việt Nam ('VN') vs Luật Quốc Tế ('INTL')
  // ==========================================================================
  describe('8. Chế độ Luật chơi: Luật Việt Nam (Bỏ qua) vs Luật Quốc Tế (Đấu giá)', () => {
    it('Luật Việt Nam (mặc định): bấm Bỏ qua giữ ô đất trống, không mở đấu giá và chuyển lượt bình thường', () => {
      const engine = new GameEngine(createQueuedDiceRoller([[1, 2]]));
      const { room, players } = createPlayingRoom(engine, 2, 'VN');
      const [p1, p2] = players;
      const onAsyncUpdate = vi.fn();
      const game = room.gameState!;

      p1.position = 0; // tung 3 -> ô #3 (Phố Cổ Đồng Văn, giá 60tr)
      const p1MoneyBefore = p1.money;

      engine.rollDice(room, p1.id, onAsyncUpdate);
      vi.advanceTimersByTime(800);
      expect(game.turnPhase).toBe('DECISION_BUY');
      expect(game.pendingBuy?.tileId).toBe(3);

      // Bấm Bỏ qua trong Luật Việt Nam -> không mở đấu giá, đất vẫn trống, chuyển sang END_TURN
      const skipRes = engine.skipProperty(room, p1.id, onAsyncUpdate);
      expect(skipRes.response.ok).toBe(true);
      expect(game.turnPhase).toBe('END_TURN');
      expect(game.auction).toBeNull();
      expect(game.pendingBuy).toBeNull();
      expect(game.properties[3]).toBeUndefined();
      expect(p1.money).toBe(p1MoneyBefore);

      // Kết thúc lượt -> chuyển mượt sang p2, không kẹt lượt
      const endRes = engine.endTurn(room, p1.id);
      expect(endRes.response.ok).toBe(true);
      expect(game.turnOrder[game.currentTurnIndex]).toBe(p2.id);
      expect(game.turnPhase).toBe('WAITING_ROLL');
      engine.cancelRoomTimer(room.code);
    });

    it('Quản lý chọn luật ở phòng chờ: mặc định VN, chỉ Chủ phòng được đổi trước khi bắt đầu và đồng bộ khi F5', () => {
      const manager = new HostRoomManager();
      const created = manager.createRoom('host-local', 'Chủ Phòng', 'xe-may', 'RULE01');
      expect(created.response.ok).toBe(true);
      if (!created.response.ok) return;
      expect(created.response.room.ruleMode).toBe('VN');

      const hostId = created.response.playerId;
      const joined = manager.joinRoom('guest-1', 'RULE01', 'Khách 1', 'thuyen-rong');
      expect(joined.response.ok).toBe(true);
      if (!joined.response.ok) return;
      const guestId = joined.response.playerId;

      // Khách đổi luật -> bị chặn NOT_HOST
      const guestChange = manager.setRuleMode('RULE01', guestId, 'INTL');
      expect(guestChange.response.ok).toBe(false);
      expect(guestChange.response.code).toBe('NOT_HOST');

      // Chủ phòng đổi sang INTL -> thành công
      const hostChange = manager.setRuleMode('RULE01', hostId, 'INTL');
      expect(hostChange.response.ok).toBe(true);
      expect(manager.getRoom('RULE01')?.ruleMode).toBe('INTL');

      // Bắt đầu ván -> không được đổi luật giữa chừng
      const started = manager.startGame('RULE01', hostId);
      expect(started.response.ok).toBe(true);
      const midGameChange = manager.setRuleMode('RULE01', hostId, 'VN');
      expect(midGameChange.response.ok).toBe(false);
      expect(midGameChange.response.code).toBe('GAME_ALREADY_STARTED');

      // Khôi phục snapshot vẫn giữ nguyên ruleMode = 'INTL'
      const restored = new HostRoomManager().restoreHostRoom(
        manager.getRoom('RULE01')!,
        'host-local'
      );
      expect(restored.ruleMode).toBe('INTL');
      manager.gameEngine.cancelRoomTimer('RULE01');
    });

    it('AI Bot không mua đất: ở Luật Việt Nam tự bấm Bỏ qua và qua lượt (không đấu giá); ở Luật Quốc Tế mở Đấu giá', () => {
      // 1) AI Bot trong Luật Việt Nam ('VN')
      {
        const engine = new GameEngine(createQueuedDiceRoller([[1, 2]]));
        const { room, players } = createPlayingRoom(engine, 2, 'VN');
        const [bot, human] = players;
        bot.isBot = true;
        bot.position = 36; // tung 3 -> ô #39 (Hồ Hoàn Kiếm, giá 400tr)
        bot.money = 450; // 450 - 400 = 50 < 200 (RESERVE_CASH) -> Bot quyết định KHÔNG mua

        const botCtrl = new BotController(engine, 0);
        const onBroadcast = vi.fn();

        // Bước 1: Bot tung xúc xắc
        expect(botCtrl.executeStep(room, onBroadcast)).toBe(true);
        vi.advanceTimersByTime(800);
        expect(room.gameState?.turnPhase).toBe('DECISION_BUY');
        expect(room.gameState?.pendingBuy?.tileId).toBe(39);

        // Bước 2: Bot chọn không mua -> ở chế độ VN phải Bỏ qua (không mở đấu giá, đất giữ trống)
        expect(botCtrl.executeStep(room, onBroadcast)).toBe(true);
        expect(room.gameState?.turnPhase).toBe('END_TURN');
        expect(room.gameState?.auction).toBeNull();
        expect(room.gameState?.properties[39]).toBeUndefined();
        expect(bot.money).toBe(450);

        // Bước 3: Bot kết thúc lượt -> chuyển mượt sang người chơi tiếp theo, không kẹt lượt
        expect(botCtrl.executeStep(room, onBroadcast)).toBe(true);
        expect(
          room.gameState?.turnOrder[room.gameState.currentTurnIndex]
        ).toBe(human.id);
        expect(room.gameState?.turnPhase).toBe('WAITING_ROLL');
        engine.cancelRoomTimer(room.code);
      }

      // 2) AI Bot trong Luật Quốc Tế ('INTL')
      {
        const engine = new GameEngine(createQueuedDiceRoller([[1, 2]]));
        const { room, players } = createPlayingRoom(engine, 2, 'INTL');
        const [bot] = players;
        bot.isBot = true;
        bot.position = 36; // tung 3 -> ô #39 (Hồ Hoàn Kiếm, giá 400tr)
        bot.money = 450; // 450 - 400 < 200 -> Bot không mua thẳng

        const botCtrl = new BotController(engine, 0);
        const onBroadcast = vi.fn();

        expect(botCtrl.executeStep(room, onBroadcast)).toBe(true);
        vi.advanceTimersByTime(800);
        expect(room.gameState?.turnPhase).toBe('DECISION_BUY');

        // Ở chế độ INTL -> Bot từ chối mua bắt buộc mở phiên Đấu giá công khai
        expect(botCtrl.executeStep(room, onBroadcast)).toBe(true);
        expect(room.gameState?.turnPhase).toBe('AUCTION');
        expect(room.gameState?.auction?.tileId).toBe(39);
        engine.cancelRoomTimer(room.code);
      }
    });
  });

  // ==========================================================================
  // CA 9: Tự động chuyển quyền Chủ phòng (Host Migration) khi Host rớt mạng > 10s
  // ==========================================================================
  describe('9. Chống treo phòng khi Chủ phòng rớt mạng (Host Migration)', () => {
    it('ngưỡng phát hiện Host rớt mạng qua Presence đúng 10 giây và bầu chọn Host kế tiếp xác định theo thứ tự lượt', () => {
      expect(HOST_MIGRATION_TIMEOUT_MS).toBe(10_000);

      const engine = new GameEngine();
      const { room, players } = createPlayingRoom(engine, 4, 'VN');
      const [host, p2, p3, p4] = players;
      room.hostId = host.id;
      room.hostEpoch = 1;
      // p2 là Bot -> phải bỏ qua; p3 đang online; p4 đang online
      p2.isBot = true;
      room.gameState!.turnOrder = [host.id, p2.id, p3.id, p4.id];

      // Cả p3 & p4 đều online -> chọn chính xác p3 (người thật kế tiếp sau host)
      const online = new Set([p3.id, p4.id]);
      expect(selectNextHostCandidate(room, online)?.id).toBe(p3.id);

      // Nếu p3 cũng không phản hồi (failover excluded) -> bầu chính xác sang p4
      const excluded = new Set([p3.id]);
      expect(selectNextHostCandidate(room, online, excluded)?.id).toBe(p4.id);

      // Nếu p3 đã phá sản nhưng p4 còn chơi -> ưu tiên p4 chưa phá sản
      p3.isBankrupt = true;
      expect(selectNextHostCandidate(room, online)?.id).toBe(p4.id);

      // Nếu tất cả người online đều đã phá sản -> vẫn chọn p3 để phòng không bị treo
      p4.isBankrupt = true;
      expect(selectNextHostCandidate(room, online)?.id).toBe(p3.id);

      engine.cancelRoomTimer(room.code);
    });

    it('takeOverAsHost đồng bộ hostId/hostEpoch, giữ xác thực cho Khách online và cho phép Host mới chuyển Host cũ thành Bot AI', () => {
      const oldHostManager = new HostRoomManager();
      const created = oldHostManager.createRoom(
        'host-local',
        'Chủ Cũ',
        'xe-may',
        'MIGR01',
        'VN'
      );
      expect(created.response.ok).toBe(true);
      if (!created.response.ok) return;
      const oldHostId = created.response.playerId;

      const joined2 = oldHostManager.joinRoom(
        'guest-2-id',
        'MIGR01',
        'Khách Hai',
        'non-la',
        undefined,
        'guest-2-id'
      );
      const joined3 = oldHostManager.joinRoom(
        'guest-3-id',
        'MIGR01',
        'Khách Ba',
        'thuyen-rong',
        undefined,
        'guest-3-id'
      );
      expect(joined2.response.ok && joined3.response.ok).toBe(true);
      if (!joined2.response.ok || !joined3.response.ok) return;

      const p2Id = joined2.response.playerId;
      const p3Id = joined3.response.playerId;

      expect(oldHostManager.startGame('MIGR01', oldHostId).response.ok).toBe(true);
      const snapshotBeforeDrop = JSON.parse(
        JSON.stringify(oldHostManager.getRoom('MIGR01'))
      ) as GameRoom;
      oldHostManager.clearAll();

      // Chủ phòng cũ rớt mạng -> Khách Hai (p2Id) tiếp quản quyền Host, Khách Ba (p3Id) vẫn online
      const newHostManager = new HostRoomManager();
      const onlineIds = new Set([p2Id, p3Id]);
      const takeover = newHostManager.takeOverAsHost(
        snapshotBeforeDrop,
        p2Id,
        'host-local',
        onlineIds
      );

      expect(takeover).not.toBeNull();
      if (!takeover) return;

      expect(takeover.room.hostId).toBe(p2Id);
      expect(takeover.room.hostEpoch).toBe(2);
      expect(takeover.room.stateVersion).toBeGreaterThan(
        snapshotBeforeDrop.stateVersion
      );

      const migratedOldHost = takeover.room.players.find((p) => p.id === oldHostId);
      const migratedNewHost = takeover.room.players.find((p) => p.id === p2Id);
      const migratedGuest3 = takeover.room.players.find((p) => p.id === p3Id);

      expect(migratedNewHost?.isHost).toBe(true);
      expect(migratedNewHost?.isConnected).toBe(true);
      expect(migratedOldHost?.isHost).toBe(false);
      expect(migratedOldHost?.isConnected).toBe(false);
      expect(migratedGuest3?.isHost).toBe(false);
      expect(migratedGuest3?.isConnected).toBe(true);

      // Xác thực Host-authoritative: cả Host mới ('host-local') và Khách Ba (p3Id) đều hợp lệ ngay lập tức
      expect(
        newHostManager.verifyCallerIdentity('host-local', 'MIGR01', p2Id)
      ).toBe(true);
      expect(newHostManager.verifyCallerIdentity(p3Id, 'MIGR01', p3Id)).toBe(
        true
      );
      expect(
        newHostManager.verifyCallerIdentity('fake-sender', 'MIGR01', p3Id)
      ).toBe(false);

      // Host mới có thể bấm "Chuyển thành Bot AI" cho chính Host cũ đã mất kết nối để ván đấu chạy tiếp
      const converted = newHostManager.convertDisconnectedToBot(
        'MIGR01',
        p2Id,
        oldHostId
      );
      expect(converted.response.ok).toBe(true);
      const convertedOldHost = newHostManager
        .getRoom('MIGR01')
        ?.players.find((p) => p.id === oldHostId);
      expect(convertedOldHost?.isBot).toBe(true);
      expect(convertedOldHost?.isConnected).toBe(true);

      newHostManager.clearAll();
    });
  });

  // ==========================================================================
  // CA 10: Giai đoạn 2 — Link mời ?room=PIN, Turn Timer tự đánh & Chế độ Chơi nhanh
  // ==========================================================================
  describe('10. Link mời, Turn Timer tự động đánh & Chế độ Chơi nhanh (Fast Mode)', () => {
    it('normalizeRoomPin trích xuất chính xác mã PIN 6 ký tự từ URL link mời ?room=XXXXXX', () => {
      expect(
        normalizeRoomPin('https://hieu-newbie.github.io/co-ty-phu/?room=ab12cd')
      ).toBe('AB12CD');
      expect(normalizeRoomPin('?room=vn2026&utm=qr')).toBe('VN2026');
    });

    it('setRoomSettings chỉ cho Chủ phòng chỉnh Turn Timer (0/30/45s) & Fast Mode trước khi bắt đầu', () => {
      const manager = new HostRoomManager();
      const created = manager.createRoom(
        'host-local',
        'Chủ Phòng',
        'xe-may',
        'FAST01',
        'VN'
      );
      expect(created.response.ok).toBe(true);
      if (!created.response.ok) return;
      const hostId = created.response.playerId;

      // Mặc định: 45s và Truyền thống
      expect(created.response.room.turnTimeLimitSec).toBe(45);
      expect(created.response.room.gameMode).toBe('classic');

      const joined = manager.joinRoom('g1', 'FAST01', 'Khách', 'non-la');
      expect(joined.response.ok).toBe(true);
      if (!joined.response.ok) return;

      // Khách chỉnh cài đặt -> bị chặn NOT_HOST
      const guestTry = manager.setRoomSettings('FAST01', joined.response.playerId, {
        turnTimeLimitSec: 30,
        gameMode: 'fast',
      });
      expect(guestTry.response.ok).toBe(false);
      expect(guestTry.response.code).toBe('NOT_HOST');

      // Chủ phòng chuyển sang 30s + Chế độ Chơi nhanh -> hợp lệ
      const hostSet = manager.setRoomSettings('FAST01', hostId, {
        turnTimeLimitSec: 30,
        gameMode: 'fast',
      });
      expect(hostSet.response.ok).toBe(true);
      expect(manager.getRoom('FAST01')?.turnTimeLimitSec).toBe(30);
      expect(manager.getRoom('FAST01')?.gameMode).toBe('fast');

      // Bắt đầu ván -> gameState có maxRounds = 20 và gameEndsAt = startedAt + 15 phút
      const started = manager.startGame('FAST01', hostId);
      expect(started.response.ok).toBe(true);
      const gs = manager.getRoom('FAST01')?.gameState;
      expect(gs?.roundNumber).toBe(1);
      expect(gs?.maxRounds).toBe(GAME_CONFIG.FAST_MODE_MAX_ROUNDS);
      expect(gs?.gameEndsAt).toBe(
        (gs?.startedAt ?? 0) + GAME_CONFIG.FAST_MODE_DURATION_MS
      );

      manager.clearAll();
    });

    it('Turn Timer: khi hết 30 giây ở pha WAITING_ROLL sẽ tự động tung xúc xắc, hết giờ ở DECISION_BUY (VN) tự bỏ qua & qua lượt', () => {
      const engine = new GameEngine(createQueuedDiceRoller([[1, 2]]));
      const { room, players } = createPlayingRoom(engine, 2, 'VN');
      room.turnTimeLimitSec = 30;
      const [p1, p2] = players;
      // p1 đứng ở ô #0, tung 1+2=3 -> ô #3 (Phố Cổ Đồng Văn, vô chủ)
      const onBroadcast = vi.fn();

      engine.syncMatchTimers(room, onBroadcast);
      expect(room.gameState?.turnTimerDurationMs).toBe(30_000);
      expect(room.gameState?.turnDeadlineAt).toBeGreaterThan(Date.now());

      // Chờ đúng 30 giây -> hệ thống tự tung xúc xắc giúp p1
      vi.advanceTimersByTime(30_000);
      expect(room.gameState?.turnPhase).toBe('MOVING');
      expect(room.gameState?.lastDice?.total).toBe(3);

      // Chờ kết thúc animation di chuyển -> p1 dừng ở ô #3 pha DECISION_BUY
      vi.advanceTimersByTime(800);
      expect(p1.position).toBe(3);
      expect(room.gameState?.turnPhase).toBe('DECISION_BUY');

      // Sync lại Turn Timer cho pha DECISION_BUY -> hết 30 giây sẽ tự bỏ qua & chuyển lượt sang p2
      engine.syncMatchTimers(room, onBroadcast);
      vi.advanceTimersByTime(30_000);
      expect(room.gameState?.properties[3]).toBeUndefined();
      expect(
        room.gameState?.turnOrder[room.gameState.currentTurnIndex]
      ).toBe(p2.id);
      expect(room.gameState?.turnPhase).toBe('WAITING_ROLL');

      engine.cancelRoomTimer(room.code);
    });

    it('Chế độ Chơi nhanh (Fast Mode): hết 20 vòng hoặc hết 15 phút tự tính tổng tài sản (tiền mặt + đất/nhà) để xếp hạng và công bố người thắng', () => {
      // 1) Kết thúc do hoàn thành đủ 20 vòng
      {
        const engine = new GameEngine();
        const { room, players } = createPlayingRoom(engine, 2, 'VN');
        room.gameMode = 'fast';
        room.gameState = engine.createInitialGameState(room);
        room.gameState.turnOrder = [players[0].id, players[1].id];
        room.gameState.currentTurnIndex = 1; // Người cuối cùng của vòng 20
        room.gameState.roundNumber = 20;
        room.gameState.turnPhase = 'END_TURN';

        // p1 ít tiền mặt hơn (1.100tr) nhưng sở hữu Hồ Hoàn Kiếm (400tr) + 2 nhà (400tr) => Tổng 1.900tr
        // p2 có 1.650tr tiền mặt, 0 đất => Tổng 1.650tr -> p1 phải thắng!
        players[0].money = 1100;
        players[1].money = 1650;
        room.gameState.properties[39] = {
          tileId: 39,
          ownerId: players[0].id,
          houses: 2,
          isMortgaged: false,
        };

        const res = engine.endTurn(room, players[1].id);
        expect(res.response.ok).toBe(true);
        expect(room.status).toBe('finished');
        expect(room.gameState.finishReason).toBe('fast_rounds');
        expect(room.gameState.winnerId).toBe(players[0].id);
        engine.cancelRoomTimer(room.code);
      }

      // 2) Kết thúc do hết 15 phút qua timer tự động
      {
        const engine = new GameEngine();
        const { room, players } = createPlayingRoom(engine, 2, 'VN');
        room.gameMode = 'fast';
        room.turnTimeLimitSec = 0; // tắt turn timer để cô lập kiểm thử đồng hồ 15 phút
        room.gameState = engine.createInitialGameState(room);
        players[0].money = 1200;
        players[1].money = 1950;
        const onBroadcast = vi.fn();

        engine.syncMatchTimers(room, onBroadcast);
        vi.advanceTimersByTime(GAME_CONFIG.FAST_MODE_DURATION_MS + 100);

        expect(room.status).toBe('finished');
        expect(room.gameState.finishReason).toBe('fast_time');
        expect(room.gameState.winnerId).toBe(players[1].id);
        expect(onBroadcast).toHaveBeenCalled();
        engine.cancelRoomTimer(room.code);
      }
    });
  });

  // ==========================================================================
  // CA 11: Giai đoạn 4 — Tùy chỉnh Vốn khởi điểm & Chế độ Khán giả (Spectator)
  // ==========================================================================
  describe('11. Tùy chỉnh Vốn khởi điểm (1.000/1.500/2.000tr) & Chế độ Khán giả', () => {
    it('Chủ phòng chọn Vốn khởi điểm 2.000tr -> cấp đúng 2.000tr cho cả người chơi & Bot AI, cập nhật log khởi đầu', () => {
      const manager = new HostRoomManager();
      const created = manager.createRoom(
        'host-local',
        'Chủ Vốn',
        'xe-may',
        'CAP200',
        'VN'
      );
      expect(created.response.ok).toBe(true);
      if (!created.response.ok) return;
      const hostId = created.response.playerId;

      // Mặc định 1.500tr
      expect(created.response.room.startingMoney).toBe(1500);

      // Chủ phòng đổi sang 2.000tr
      const setRes = manager.setRoomSettings('CAP200', hostId, {
        startingMoney: 2000,
      });
      expect(setRes.response.ok).toBe(true);
      expect(manager.getRoom('CAP200')?.startingMoney).toBe(2000);

      // Thêm Bot AI & bắt đầu ván -> tất cả đều có 2.000tr và log đầu ghi 2.000 triệu
      expect(manager.addBot('CAP200', hostId).response.ok).toBe(true);
      const started = manager.startGame('CAP200', hostId);
      expect(started.response.ok).toBe(true);

      const room = manager.getRoom('CAP200')!;
      expect(room.players).toHaveLength(2);
      for (const p of room.players) {
        expect(p.money).toBe(2000);
      }
      expect(room.gameState?.logs[0]?.text).toContain('2.000 triệu tiền vốn');

      // Chuyển sang 1.000tr ở ván mới sau khi resetToLobby
      expect(manager.resetToLobby('CAP200', hostId).response.ok).toBe(true);
      expect(
        manager.setRoomSettings('CAP200', hostId, { startingMoney: 1000 })
          .response.ok
      ).toBe(true);
      expect(manager.startGame('CAP200', hostId).response.ok).toBe(true);
      for (const p of manager.getRoom('CAP200')!.players) {
        expect(p.money).toBe(1000);
      }

      manager.clearAll();
    });

    it('nhập mã PIN phòng đang chơi tự vào Chế độ Khán giả: không vào vòng lượt, được chat, không thể làm Host và rời phòng không ảnh hưởng ván đấu', () => {
      const manager = new HostRoomManager();
      const created = manager.createRoom(
        'host-local',
        'Chủ Phòng',
        'xe-may',
        'SPEC01',
        'VN'
      );
      expect(created.response.ok).toBe(true);
      if (!created.response.ok) return;
      const hostId = created.response.playerId;

      expect(manager.addBot('SPEC01', hostId).response.ok).toBe(true);
      expect(manager.startGame('SPEC01', hostId).response.ok).toBe(true);

      const room = manager.getRoom('SPEC01')!;
      const turnOrderBefore = [...room.gameState!.turnOrder];

      // Người mới nhập đúng PIN phòng đang chơi -> tự vào Chế độ Khán giả
      const specJoin = manager.joinRoom(
        'spec-peer-1',
        'SPEC01',
        'Khán Giả A',
        'non-la',
        'tab-spec-1',
        'spec-uuid-0001'
      );
      expect(specJoin.response.ok).toBe(true);
      if (!specJoin.response.ok) return;
      expect(specJoin.response.isSpectator).toBe(true);
      expect(specJoin.response.playerId).toBe('spec-uuid-0001');
      expect(manager.isSpectator('SPEC01', 'spec-uuid-0001')).toBe(true);

      // Khán giả KHÔNG nằm trong players và KHÔNG làm thay đổi vòng lượt
      expect(room.players).toHaveLength(2);
      expect(room.gameState!.turnOrder).toEqual(turnOrderBefore);
      expect(room.spectators).toHaveLength(1);

      // Khán giả gửi chat thành công (gắn nhãn Khán giả)
      const chatRes = manager.addChatMessage(
        'SPEC01',
        'spec-uuid-0001',
        'Cố lên cả nhà!'
      );
      expect(chatRes.response.ok).toBe(true);
      expect(chatRes.message?.senderName).toContain('Khán giả');

      // Khán giả KHÔNG bao giờ được chọn làm Host mới khi Host Migration
      expect(
        selectNextHostCandidate(room, new Set(['spec-uuid-0001']))
      ).toBeNull();

      // Khán giả F5 reconnect vẫn giữ trạng thái Khán giả
      const recon = manager.reconnectPlayer(
        'spec-peer-1-re',
        'SPEC01',
        'spec-uuid-0001'
      );
      expect(recon.response.ok).toBe(true);
      if (recon.response.ok) {
        expect(recon.response.isSpectator).toBe(true);
      }

      // Khán giả rời phòng -> ván đấu vẫn tiếp diễn nguyên vẹn
      const left = manager.leaveRoom('SPEC01', 'spec-uuid-0001');
      expect(left.response.ok).toBe(true);
      expect(left.roomDeleted).toBeUndefined();
      expect(room.spectators).toHaveLength(0);
      expect(room.status).toBe('playing');

      manager.clearAll();
    });
  });
});

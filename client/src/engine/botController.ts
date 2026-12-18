import {
  BOARD_TILES,
  getColorGroupTiles,
  isBuyableTile,
} from '@shared/boardData';
import type {
  GameRoom,
  GameState,
  Player,
  PropertyColorGroup,
  PropertyTile,
} from '@shared/types';
import type { GameEngine } from './gameEngine';
import { randomInt } from './random';

const COLOR_GROUPS: PropertyColorGroup[] = [
  'dark_blue',
  'green',
  'yellow',
  'red',
  'orange',
  'pink',
  'light_blue',
  'brown',
];

const RESERVE_CASH = 200;
const JAIL_BAIL_CASH_THRESHOLD = 500;
const BUILD_CASH_THRESHOLD = 400;
const AUCTION_MAX_PRICE_RATIO = 0.85;

interface ScheduledBotTask {
  timer: ReturnType<typeof setTimeout>;
  stateKey: string;
}

export class BotController {
  private readonly tasks = new Map<string, ScheduledBotTask>();
  private readonly builtTurnKeys = new Map<string, string>();
  private readonly gameEngine: GameEngine;
  private readonly delayOverrideMs: number | null;

  constructor(gameEngine: GameEngine, delayOverrideMs: number | null = null) {
    this.gameEngine = gameEngine;
    this.delayOverrideMs = delayOverrideMs;
  }

  public cancelRoomBot(roomCode: string): void {
    const existing = this.tasks.get(roomCode);
    if (existing) {
      clearTimeout(existing.timer);
      this.tasks.delete(roomCode);
    }
    this.builtTurnKeys.delete(roomCode);
  }

  private getDelay(minMs: number, maxMs: number): number {
    if (this.delayOverrideMs !== null) return this.delayOverrideMs;
    return randomInt(minMs, maxMs + 1);
  }

  private buildStateFingerprint(room: GameRoom): string {
    const g = room.gameState;
    if (!g) return `${room.status}:none`;
    const activeId = g.turnOrder[g.currentTurnIndex] ?? '';
    const active = room.players.find((p) => p.id === activeId);
    const debtor = g.debt
      ? room.players.find((p) => p.id === g.debt?.debtorId)
      : null;

    return [
      room.status,
      g.turnNumber,
      g.doublesCount,
      g.turnPhase,
      activeId,
      active?.money ?? 0,
      active?.inJail ? 1 : 0,
      g.auction?.auctionId ?? '',
      g.auction?.currentBid ?? 0,
      g.auction?.highestBidderId ?? '',
      g.auction?.passedPlayerIds.length ?? 0,
      g.pendingTrade?.id ?? '',
      g.debt?.debtorId ?? '',
      debtor?.money ?? 0,
      this.builtTurnKeys.get(room.code) ?? '',
    ].join('|');
  }

  public scheduleNextAction(
    room: GameRoom,
    onBroadcast: (updatedRoom: GameRoom) => void
  ): void {
    const game = room.gameState;
    if (room.status !== 'playing' || !game) {
      this.cancelRoomBot(room.code);
      return;
    }

    const plan = this.determineNextBotPlan(room, game);
    if (!plan) {
      const existing = this.tasks.get(room.code);
      if (existing) {
        clearTimeout(existing.timer);
        this.tasks.delete(room.code);
      }
      return;
    }

    const stateKey = this.buildStateFingerprint(room);
    const existing = this.tasks.get(room.code);
    if (existing && existing.stateKey === stateKey) {
      return;
    }

    if (existing) {
      clearTimeout(existing.timer);
      this.tasks.delete(room.code);
    }

    const delayMs = this.getDelay(plan.minDelayMs, plan.maxDelayMs);
    const timer = setTimeout(() => {
      this.tasks.delete(room.code);
      if (room.status !== 'playing' || !room.gameState) return;
      this.executeStep(room, onBroadcast);
    }, delayMs);

    this.tasks.set(room.code, { timer, stateKey });
  }

  private determineNextBotPlan(
    room: GameRoom,
    game: GameState
  ): { minDelayMs: number; maxDelayMs: number } | null {
    if (game.pendingTrade) {
      const target = room.players.find(
        (p) => p.id === game.pendingTrade?.toPlayerId && p.isBot && !p.isBankrupt
      );
      if (target) return { minDelayMs: 1050, maxDelayMs: 1350 };
    }

    if (game.turnPhase === 'AUCTION' && game.auction) {
      const auction = game.auction;
      const hasEligibleBot = room.players.some(
        (p) =>
          p.isBot &&
          !p.isBankrupt &&
          !auction.passedPlayerIds.includes(p.id) &&
          auction.highestBidderId !== p.id
      );
      if (hasEligibleBot) return { minDelayMs: 950, maxDelayMs: 1350 };
      return null;
    }

    if (game.turnPhase === 'DEBT_RESOLUTION' && game.debt) {
      const debtor = room.players.find(
        (p) => p.id === game.debt?.debtorId && p.isBot && !p.isBankrupt
      );
      if (debtor) return { minDelayMs: 950, maxDelayMs: 1250 };
      return null;
    }

    const activeId = game.turnOrder[game.currentTurnIndex];
    const activePlayer = room.players.find(
      (p) => p.id === activeId && p.isBot && !p.isBankrupt
    );
    if (!activePlayer) return null;

    if (
      game.turnPhase === 'WAITING_ROLL' ||
      game.turnPhase === 'DECISION_BUY' ||
      game.turnPhase === 'END_TURN'
    ) {
      return { minDelayMs: 1000, maxDelayMs: 1350 };
    }

    if (game.turnPhase === 'CARD_EFFECT') {
      return { minDelayMs: 1250, maxDelayMs: 1550 };
    }

    return null;
  }

  public executeStep(
    room: GameRoom,
    onBroadcast: (updatedRoom: GameRoom) => void
  ): boolean {
    const game = room.gameState;
    if (room.status !== 'playing' || !game) return false;

    if (game.pendingTrade) {
      const trade = game.pendingTrade;
      const bot = room.players.find(
        (p) => p.id === trade.toPlayerId && p.isBot && !p.isBankrupt
      );
      if (bot) {
        const accept = this.evaluateTradeForBot(game, trade);
        const res = this.gameEngine.respondTrade(room, bot.id, trade.id, accept);
        if (res.updated) {
          onBroadcast(room);
          return true;
        }
      }
    }

    if (game.turnPhase === 'AUCTION' && game.auction) {
      const auction = game.auction;
      const eligibleBots = room.players.filter(
        (p) =>
          p.isBot &&
          !p.isBankrupt &&
          !auction.passedPlayerIds.includes(p.id) &&
          auction.highestBidderId !== p.id
      );

      if (eligibleBots.length > 0) {
        const bot =
          eligibleBots.length === 1
            ? eligibleBots[0]
            : eligibleBots[randomInt(0, eligibleBots.length)];

        const maxWilling = Math.floor(
          auction.originalPrice * AUCTION_MAX_PRICE_RATIO
        );
        const stepChoice =
          auction.currentBid === 0
            ? 10
            : randomInt(0, 2) === 0
              ? 10
              : 20;
        let nextBid =
          auction.currentBid === 0 ? 10 : auction.currentBid + stepChoice;

        if (nextBid > maxWilling && auction.currentBid + 10 <= maxWilling) {
          nextBid = auction.currentBid + 10;
        }

        const canBid =
          nextBid <= maxWilling && bot.money - nextBid >= RESERVE_CASH;

        if (canBid) {
          const res = this.gameEngine.auctionBid(
            room,
            bot.id,
            nextBid,
            onBroadcast
          );
          if (res.updated) onBroadcast(room);
        } else {
          const res = this.gameEngine.auctionPass(room, bot.id, onBroadcast);
          if (res.updated) onBroadcast(room);
        }
        return true;
      }
      return false;
    }

    if (game.turnPhase === 'DEBT_RESOLUTION' && game.debt) {
      const debtor = room.players.find(
        (p) => p.id === game.debt?.debtorId && p.isBot && !p.isBankrupt
      );
      if (debtor) {
        return this.handleBotDebtStep(room, game, debtor, onBroadcast);
      }
      return false;
    }

    const activeId = game.turnOrder[game.currentTurnIndex];
    const bot = room.players.find(
      (p) => p.id === activeId && p.isBot && !p.isBankrupt
    );
    if (!bot) return false;

    if (game.turnPhase === 'WAITING_ROLL') {
      const turnBuildKey = `${game.turnNumber}:${game.doublesCount}`;
      if (
        !bot.inJail &&
        bot.money > BUILD_CASH_THRESHOLD &&
        this.builtTurnKeys.get(room.code) !== turnBuildKey
      ) {
        const buildTarget = this.findBestBuildableTile(game, bot);
        if (buildTarget) {
          this.builtTurnKeys.set(room.code, turnBuildKey);
          const res = this.gameEngine.buildHouse(room, bot.id, buildTarget.id);
          if (res.updated) {
            onBroadcast(room);
            return true;
          }
        }
      }

      if (bot.inJail) {
        if (bot.getOutOfJailCards > 0) {
          const res = this.gameEngine.useJailCard(room, bot.id);
          if (res.updated) {
            onBroadcast(room);
            return true;
          }
        }
        if (bot.money > JAIL_BAIL_CASH_THRESHOLD) {
          const res = this.gameEngine.payJailBail(room, bot.id);
          if (res.updated) {
            onBroadcast(room);
            return true;
          }
        }
      }

      const res = this.gameEngine.rollDice(room, bot.id, onBroadcast);
      if (res.updated) {
        onBroadcast(room);
        return true;
      }
      return false;
    }

    if (game.turnPhase === 'DECISION_BUY' && game.pendingBuy) {
      if (bot.money - game.pendingBuy.price >= RESERVE_CASH) {
        const res = this.gameEngine.buyProperty(room, bot.id);
        if (res.updated) {
          onBroadcast(room);
          return true;
        }
      } else {
        const res = this.gameEngine.skipProperty(room, bot.id, onBroadcast);
        if (res.updated) {
          onBroadcast(room);
          return true;
        }
      }
      return false;
    }

    if (game.turnPhase === 'CARD_EFFECT') {
      const res = this.gameEngine.resolveCard(room, bot.id, onBroadcast);
      if (res.updated) {
        onBroadcast(room);
        return true;
      }
      return false;
    }

    if (game.turnPhase === 'END_TURN') {
      const res = this.gameEngine.endTurn(room, bot.id);
      if (res.updated) {
        onBroadcast(room);
        return true;
      }
      return false;
    }

    return false;
  }

  private findBestBuildableTile(
    game: GameState,
    bot: Player
  ): PropertyTile | null {
    for (const group of COLOR_GROUPS) {
      const tiles = getColorGroupTiles(group);
      const ownsAll = tiles.every(
        (t) => game.properties[t.id]?.ownerId === bot.id
      );
      if (!ownsAll) continue;

      const anyMortgaged = tiles.some(
        (t) => game.properties[t.id]?.isMortgaged
      );
      if (anyMortgaged) continue;

      const minHouses = Math.min(
        ...tiles.map((t) => game.properties[t.id]?.houses ?? 0)
      );
      if (minHouses >= 5) continue;

      const candidate = tiles.find(
        (t) =>
          (game.properties[t.id]?.houses ?? 0) === minHouses &&
          bot.money - t.houseCost >= RESERVE_CASH
      );
      if (candidate) return candidate;
    }
    return null;
  }

  private handleBotDebtStep(
    room: GameRoom,
    game: GameState,
    debtor: Player,
    onBroadcast: (updatedRoom: GameRoom) => void
  ): boolean {
    if (debtor.money >= 0) {
      const res = this.gameEngine.settleDebt(room, debtor.id, onBroadcast);
      if (res.updated) {
        onBroadcast(room);
        return true;
      }
      return false;
    }

    const ownedProps = Object.values(game.properties).filter(
      (p) => p.ownerId === debtor.id
    );

    const standaloneMortgageable = ownedProps
      .filter((prop) => {
        if (prop.isMortgaged) return false;
        const tile = BOARD_TILES[prop.tileId];
        if (!tile || !isBuyableTile(tile)) return false;
        if (tile.type !== 'property') return true;
        const groupTiles = getColorGroupTiles(tile.colorGroup);
        const ownsFull = groupTiles.every(
          (t) => game.properties[t.id]?.ownerId === debtor.id
        );
        const anyHouse = groupTiles.some(
          (t) => (game.properties[t.id]?.houses ?? 0) > 0
        );
        return !ownsFull && !anyHouse;
      })
      .sort((a, b) => {
        const ta = BOARD_TILES[a.tileId];
        const tb = BOARD_TILES[b.tileId];
        const pa = ta && isBuyableTile(ta) ? ta.price : 0;
        const pb = tb && isBuyableTile(tb) ? tb.price : 0;
        return pa - pb;
      });

    if (standaloneMortgageable.length > 0) {
      const res = this.gameEngine.mortgageProperty(
        room,
        debtor.id,
        standaloneMortgageable[0].tileId
      );
      if (res.updated) {
        onBroadcast(room);
        return true;
      }
    }

    for (const prop of ownedProps) {
      if (prop.houses <= 0) continue;
      const tile = BOARD_TILES[prop.tileId];
      if (!tile || tile.type !== 'property') continue;
      const groupTiles = getColorGroupTiles(tile.colorGroup);
      const maxHouses = Math.max(
        ...groupTiles.map((t) => game.properties[t.id]?.houses ?? 0)
      );
      if (prop.houses === maxHouses) {
        const res = this.gameEngine.sellHouse(room, debtor.id, prop.tileId);
        if (res.updated) {
          onBroadcast(room);
          return true;
        }
      }
    }

    const remainingMortgageable = ownedProps.filter((prop) => {
      if (prop.isMortgaged) return false;
      const tile = BOARD_TILES[prop.tileId];
      if (!tile || !isBuyableTile(tile)) return false;
      if (tile.type === 'property') {
        const groupTiles = getColorGroupTiles(tile.colorGroup);
        if (groupTiles.some((t) => (game.properties[t.id]?.houses ?? 0) > 0)) {
          return false;
        }
      }
      return true;
    });

    if (remainingMortgageable.length > 0) {
      const res = this.gameEngine.mortgageProperty(
        room,
        debtor.id,
        remainingMortgageable[0].tileId
      );
      if (res.updated) {
        onBroadcast(room);
        return true;
      }
    }

    const res = this.gameEngine.declareBankruptcy(room, debtor.id);
    if (res.updated) {
      onBroadcast(room);
      return true;
    }
    return false;
  }

  private estimateTileValue(game: GameState, tileId: number): number {
    const tile = BOARD_TILES[tileId];
    if (!tile || !isBuyableTile(tile)) return 0;
    const prop = game.properties[tileId];
    return prop?.isMortgaged ? Math.floor(tile.price * 0.5) : tile.price;
  }

  public evaluateTradeForBot(
    game: GameState,
    trade: NonNullable<GameState['pendingTrade']>
  ): boolean {
    const receivedTilesVal = trade.offeredTileIds.reduce(
      (sum, tid) => sum + this.estimateTileValue(game, tid),
      0
    );
    const givenTilesVal = trade.requestedTileIds.reduce(
      (sum, tid) => sum + this.estimateTileValue(game, tid),
      0
    );

    const receivedTotal =
      trade.offeredMoney + receivedTilesVal + trade.offeredJailCards * 50;
    const givenTotal =
      trade.requestedMoney + givenTilesVal + trade.requestedJailCards * 50;

    return receivedTotal >= givenTotal;
  }
}

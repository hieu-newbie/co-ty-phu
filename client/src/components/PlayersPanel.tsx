import { memo, useMemo } from 'react';
import {
  Bot,
  Building2,
  Bus,
  Crown,
  Handshake,
  SkipForward,
  Zap,
} from 'lucide-react';
import {
  BOARD_TILES,
  COLOR_GROUP_META,
  formatMoney,
  getColorGroupTiles,
  getTokenOption,
} from '@shared/boardData';
import type {
  AuctionState,
  Player,
  PlayerEmoteEvent,
  PropertyColorGroup,
  PropertyOwnershipState,
  RoomStatus,
  TurnPhase,
} from '@shared/types';
import type { TileFloatingDelta } from './BoardTileCell';
import { EmoteFloatingBubble } from './EmoteQuickBar';
import { TokenVectorIcon } from './TokenVectorIcon';

const COLOR_GROUP_ORDER: readonly PropertyColorGroup[] = [
  'brown',
  'light_blue',
  'pink',
  'orange',
  'red',
  'yellow',
  'green',
  'dark_blue',
];

const COLOR_GROUP_TILES_MAP = new Map(
  COLOR_GROUP_ORDER.map((group) => [group, getColorGroupTiles(group)])
);

export interface PlayersPanelProps {
  mode: 'desktop' | 'mobile';
  roomStatus: RoomStatus;
  turnOrder: string[];
  turnPhase: TurnPhase;
  auction: AuctionState | null;
  playersById: Map<string, Player>;
  properties: Record<number, PropertyOwnershipState>;
  activePlayerId: string | null;
  currentPlayerId: string;
  me: Player | null;
  myOwnedCount: number;
  canOpenTrade: boolean;
  floatingByPlayer: Map<string, TileFloatingDelta>;
  activeEmotes: Record<string, PlayerEmoteEvent>;
  onSelectTile: (tileId: number) => void;
  onOpenAssets: () => void;
  onOpenTrade: (partnerId?: string) => void;
  onConvertDisconnectedToBot: (playerId: string) => void;
  onSkipDisconnectedTurn: (playerId: string) => void;
}

/**
 * Bảng Người chơi & Tài sản bọc `React.memo`:
 * - Index sẵn tài sản theo `ownerId` 1 lần (`O(28)`) thay vì lặp `Object.values().filter()` cho từng người chơi.
 * - Không re-render khi xúc xắc đang xoay, quân cờ đang nhảy bước hoặc người chơi đang gõ Chat.
 */
export const PlayersPanel = memo(function PlayersPanel({
  mode,
  roomStatus,
  turnOrder,
  turnPhase,
  auction,
  playersById,
  properties,
  activePlayerId,
  currentPlayerId,
  me,
  myOwnedCount,
  canOpenTrade,
  floatingByPlayer,
  activeEmotes,
  onSelectTile,
  onOpenAssets,
  onOpenTrade,
  onConvertDisconnectedToBot,
  onSkipDisconnectedTurn,
}: PlayersPanelProps) {
  const isDesktop = mode === 'desktop';
  const showQuickTradePerPlayer = !isDesktop;

  // Gom sẵn tài sản theo từng người chơi một lần duy nhất mỗi khi `properties` đổi
  const { totalOwnedCount, propsByOwner } = useMemo(() => {
    const map = new Map<
      string,
      {
        all: PropertyOwnershipState[];
        stations: PropertyOwnershipState[];
        utilities: PropertyOwnershipState[];
      }
    >();
    const values = Object.values(properties);
    for (const prop of values) {
      let bucket = map.get(prop.ownerId);
      if (!bucket) {
        bucket = { all: [], stations: [], utilities: [] };
        map.set(prop.ownerId, bucket);
      }
      bucket.all.push(prop);
      const tile = BOARD_TILES[prop.tileId];
      if (tile?.type === 'station') bucket.stations.push(prop);
      else if (tile?.type === 'utility') bucket.utilities.push(prop);
    }
    return { totalOwnedCount: values.length, propsByOwner: map };
  }, [properties]);

  return (
    <section
      className={
        isDesktop
          ? 'flex-[1.15] min-h-0 bg-slate-900/90 rounded-2xl shadow-xl border border-white/10 flex flex-col overflow-hidden'
          : 'bg-slate-900/90 rounded-2xl shadow-xl border border-white/10 p-4 space-y-3'
      }
    >
      <div
        className={
          isDesktop
            ? 'shrink-0 px-3 py-2 border-b border-white/10 bg-slate-950/55 space-y-1.5'
            : 'flex items-center justify-between gap-2'
        }
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-extrabold text-white truncate">
              Người chơi & Tài sản
            </h2>
            <p className="text-[11px] text-slate-400 truncate">
              {totalOwnedCount}/28 ô đã có chủ • Chạm chấm màu xem Sổ Đỏ
            </p>
          </div>
          {!isDesktop && me && !me.isBankrupt && (
            <button
              type="button"
              disabled={!canOpenTrade}
              onClick={() => onOpenTrade()}
              className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-extrabold bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white disabled:opacity-35 inline-flex items-center gap-1.5 shadow-lg cursor-pointer shrink-0"
            >
              <Handshake className="w-4 h-4" />
              Giao dịch
            </button>
          )}
        </div>

        {/* Nút thao tác Tài sản & Giao dịch trên đầu cột phải Desktop */}
        {isDesktop && me && !me.isBankrupt && roomStatus === 'playing' && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="open-assets-btn"
              onClick={onOpenAssets}
              className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-extrabold bg-gradient-to-b from-emerald-400 to-emerald-600 hover:from-emerald-300 hover:to-emerald-500 border-b-4 border-emerald-800 active:border-b-0 active:translate-y-1 text-white shadow-md transition-all cursor-pointer"
            >
              <Building2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Tài sản ({myOwnedCount})</span>
            </button>

            <button
              type="button"
              data-testid="open-trade-btn"
              disabled={!canOpenTrade}
              onClick={() => onOpenTrade()}
              className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-extrabold bg-gradient-to-b from-indigo-400 to-violet-600 hover:from-indigo-300 hover:to-violet-500 border-b-4 border-indigo-900 active:border-b-0 active:translate-y-1 text-white disabled:from-slate-800 disabled:to-slate-800 disabled:border-slate-900 disabled:text-slate-500 disabled:cursor-not-allowed shadow-md transition-all cursor-pointer"
            >
              <Handshake className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Giao dịch</span>
            </button>
          </div>
        )}
      </div>

      <div
        className={
          isDesktop
            ? 'flex-1 min-h-0 overflow-y-auto overscroll-contain touch-scroll custom-scrollbar p-2 space-y-1.5'
            : 'space-y-2.5'
        }
      >
        {turnOrder.map((pid, idx) => {
          const player = playersById.get(pid);
          if (!player) return null;
          const token = getTokenOption(player.tokenId);
          const isTurn = roomStatus === 'playing' && pid === activePlayerId;
          const isMe = pid === currentPlayerId;
          const ownerBucket = propsByOwner.get(player.id);
          const ownedProps = ownerBucket?.all ?? [];
          const ownedStations = ownerBucket?.stations ?? [];
          const ownedUtilities = ownerBucket?.utilities ?? [];

          const ownedColorGroups =
            ownedProps.length > 0
              ? COLOR_GROUP_ORDER.map((group) => {
                  const allInGroup = COLOR_GROUP_TILES_MAP.get(group) ?? [];
                  const ownedInGroup = allInGroup.filter(
                    (t) => properties[t.id]?.ownerId === player.id
                  );
                  return { group, allInGroup, ownedInGroup };
                }).filter((g) => g.ownedInGroup.length > 0)
              : [];

          const walletDelta = floatingByPlayer.get(player.id);

          return (
            <div
              key={player.id}
              data-testid={`player-wallet-${player.id}`}
              className={`${
                isDesktop ? 'p-2 rounded-xl' : 'p-3 rounded-2xl'
              } border transition-colors ${
                player.isBankrupt
                  ? 'bg-slate-900/40 border-white/5 opacity-45'
                  : isTurn
                    ? 'bg-indigo-500/15 border-indigo-400/60'
                    : 'bg-slate-800/65 border-white/10 hover:border-white/15'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="relative w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 border border-white/25"
                    style={{ backgroundColor: token.color }}
                  >
                    <EmoteFloatingBubble
                      emote={activeEmotes[player.id]}
                      size="md"
                      positionClass="-top-2 left-1/2"
                    />
                    <TokenVectorIcon
                      tokenId={player.tokenId}
                      className="w-[18px] h-[18px] stroke-[2.2]"
                    />
                    <span className="absolute -top-1 -left-1 text-[9px] font-black font-mono-pin w-4 h-4 rounded-full bg-slate-950 text-slate-300 border border-white/20 flex items-center justify-center">
                      {idx + 1}
                    </span>
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1 flex-wrap">
                      <span className="text-xs sm:text-sm font-extrabold text-white truncate">
                        {player.name}
                      </span>
                      {isMe && (
                        <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-md bg-indigo-500/80 text-white">
                          Bạn
                        </span>
                      )}
                      {player.isBot && (
                        <span className="inline-flex items-center gap-0.5 text-[9.5px] font-extrabold px-1.5 py-0.5 rounded-md bg-violet-500/30 text-violet-200 border border-violet-400/30">
                          <Bot className="w-2.5 h-2.5" />
                          BOT
                        </span>
                      )}
                      {player.isHost && (
                        <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      )}
                      {player.inJail && (
                        <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-md bg-rose-500/25 text-rose-300 border border-rose-400/35">
                          Ở Tù
                        </span>
                      )}
                      {player.isBankrupt && (
                        <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-md bg-slate-700 text-slate-300">
                          Phá sản
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate mt-0.5">
                      Ô #{player.position}: {BOARD_TILES[player.position]?.shortName}
                      {player.getOutOfJailCards > 0 &&
                        ` • ${player.getOutOfJailCards} thẻ Ra Tù`}
                    </div>
                  </div>
                </div>

                {/* Thanh tiền tệ font lớn tabular-nums */}
                <div className="text-right shrink-0 relative">
                  {walletDelta && (
                    <span
                      key={walletDelta.id}
                      data-testid={`floating-money-wallet-${player.id}`}
                      aria-hidden="true"
                      className={`animate-money-float pointer-events-none absolute left-1/2 -top-2 z-30 whitespace-nowrap font-mono-pin text-xs font-black px-2 py-0.5 rounded-full border shadow-md ${
                        walletDelta.amount >= 0
                          ? 'bg-emerald-500 text-slate-950 border-emerald-200'
                          : 'bg-rose-600 text-white border-rose-300'
                      }`}
                    >
                      {walletDelta.amount >= 0
                        ? `+${walletDelta.amount}tr`
                        : `${walletDelta.amount}tr`}
                    </span>
                  )}
                  <div
                    className={`text-base font-black font-mono-pin tabular-nums leading-tight ${
                      player.money < 0 ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {formatMoney(player.money, true)}
                  </div>
                  <div className="inline-flex items-center justify-end gap-1 text-[10px] font-semibold text-slate-400 mt-0.5">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        player.isBot
                          ? 'bg-violet-400'
                          : player.isConnected
                            ? 'bg-emerald-400'
                            : 'bg-amber-400 animate-pulse'
                      }`}
                    />
                    <span>
                      {ownedProps.length > 0
                        ? `${ownedProps.length} sổ đỏ`
                        : player.isBot
                          ? 'AI sẵn sàng'
                          : player.isConnected
                            ? 'Trực tuyến'
                            : 'Mất kết nối'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Sổ đỏ: Desktop dùng chấm màu gọn; Mobile dùng chip chạm tối thiểu 40px để xem Sổ Đỏ dễ dàng */}
              {ownedProps.length > 0 && (
                isDesktop ? (
                  <div className="mt-2 pt-2 border-t border-white/10 flex flex-wrap items-center gap-1.5">
                    {ownedColorGroups.map(({ group, allInGroup, ownedInGroup }) => {
                      const meta = COLOR_GROUP_META[group];
                      const isFullSet = ownedInGroup.length === allInGroup.length;
                      return (
                        <div
                          key={group}
                          className={`inline-flex items-center gap-1 px-1.5 py-1 rounded-lg border ${
                            isFullSet
                              ? 'bg-white/10 border-white/30'
                              : 'bg-slate-950/50 border-white/10'
                          }`}
                          title={`Nhóm ${meta.name}: ${ownedInGroup.length}/${allInGroup.length}`}
                        >
                          {allInGroup.map((tile) => {
                            const prop = properties[tile.id];
                            const ownedByThis = prop?.ownerId === player.id;
                            if (!ownedByThis) {
                              return (
                                <span
                                  key={tile.id}
                                  className="w-2.5 h-2.5 rounded-[3px] border border-white/25 bg-white/5"
                                  title={`${tile.name} (Chưa sở hữu)`}
                                />
                              );
                            }
                            return (
                              <button
                                key={tile.id}
                                type="button"
                                onClick={() => onSelectTile(tile.id)}
                                title={`${tile.name}${prop.houses > 0 ? ` (${prop.houses === 5 ? 'Khách sạn' : `${prop.houses} nhà`})` : ''}${prop.isMortgaged ? ' [THẾ CHẤP]' : ''}`}
                                className={`relative w-3 h-3 rounded-[3px] transition-transform hover:scale-125 cursor-pointer ${
                                  prop.isMortgaged ? 'opacity-40 ring-1 ring-rose-400' : ''
                                }`}
                                style={{ backgroundColor: meta.hex }}
                              >
                                {prop.houses > 0 && (
                                  <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-white text-[6px] font-black text-slate-950 flex items-center justify-center leading-none">
                                    {prop.houses === 5 ? 'H' : prop.houses}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}

                    {ownedStations.length > 0 && (
                      <div className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg bg-slate-950/50 border border-white/10">
                        <Bus className="w-3 h-3 text-sky-300" />
                        {ownedStations.map((prop) => (
                          <button
                            key={prop.tileId}
                            type="button"
                            onClick={() => onSelectTile(prop.tileId)}
                            title={BOARD_TILES[prop.tileId]?.name}
                            className={`w-2.5 h-2.5 rounded-full bg-sky-400 hover:scale-125 transition-transform cursor-pointer ${
                              prop.isMortgaged ? 'opacity-35 ring-1 ring-rose-400' : ''
                            }`}
                          />
                        ))}
                      </div>
                    )}

                    {ownedUtilities.length > 0 && (
                      <div className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg bg-slate-950/50 border border-white/10">
                        <Zap className="w-3 h-3 text-amber-400" />
                        {ownedUtilities.map((prop) => (
                          <button
                            key={prop.tileId}
                            type="button"
                            onClick={() => onSelectTile(prop.tileId)}
                            title={BOARD_TILES[prop.tileId]?.name}
                            className={`w-2.5 h-2.5 rounded-full bg-amber-400 hover:scale-125 transition-transform cursor-pointer ${
                              prop.isMortgaged ? 'opacity-35 ring-1 ring-rose-400' : ''
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mt-2.5 pt-2.5 border-t border-white/10 flex flex-wrap items-center gap-1.5">
                    {ownedProps.map((prop) => {
                      const tile = BOARD_TILES[prop.tileId];
                      if (!tile) return null;
                      const swatch =
                        tile.type === 'property'
                          ? COLOR_GROUP_META[tile.colorGroup].hex
                          : tile.type === 'station'
                            ? '#38BDF8'
                            : '#F59E0B';
                      return (
                        <button
                          key={prop.tileId}
                          type="button"
                          onClick={() => onSelectTile(prop.tileId)}
                          className={`min-h-[40px] max-w-full px-2.5 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                            prop.isMortgaged
                              ? 'bg-rose-950/50 border-rose-400/40 text-rose-200'
                              : 'bg-slate-950/65 border-white/15 hover:border-white/30 text-slate-100'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: swatch }}
                          />
                          <span className="truncate max-w-[130px]">
                            {tile.shortName}
                          </span>
                          {prop.houses > 0 && (
                            <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/25 text-emerald-300 text-[10px] font-black shrink-0">
                              {prop.houses === 5 ? 'KS' : `${prop.houses}N`}
                            </span>
                          )}
                          {prop.isMortgaged && (
                            <span className="text-[9.5px] font-extrabold text-rose-300 shrink-0">
                              TC
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )
              )}

              {/* Nút Chủ phòng cứu bàn trực tiếp trên thẻ người chơi mất kết nối */}
              {roomStatus === 'playing' &&
                me?.isHost &&
                !player.isConnected &&
                !player.isBot &&
                !player.isHost &&
                !player.isBankrupt && (
                  <div className="mt-2 pt-2 border-t border-amber-400/25 flex items-center gap-1.5">
                    <button
                      type="button"
                      data-testid={`player-convert-bot-${player.id}`}
                      onClick={() => onConvertDisconnectedToBot(player.id)}
                      className="flex-1 min-h-[40px] lg:min-h-[34px] px-2.5 py-1.5 rounded-xl lg:rounded-lg text-xs lg:text-[11px] font-extrabold text-violet-100 bg-violet-600/85 hover:bg-violet-500 border border-violet-300/30 inline-flex items-center justify-center gap-1 transition cursor-pointer"
                    >
                      <Bot className="w-3.5 h-3.5 shrink-0" />
                      <span>Chuyển Bot AI</span>
                    </button>
                    {(isTurn ||
                      (turnPhase === 'AUCTION' &&
                        auction &&
                        !auction.passedPlayerIds.includes(player.id))) && (
                      <button
                        type="button"
                        data-testid={`player-skip-turn-${player.id}`}
                        onClick={() => onSkipDisconnectedTurn(player.id)}
                        className="min-h-[40px] lg:min-h-[34px] px-3 lg:px-2.5 py-1.5 rounded-xl lg:rounded-lg text-xs lg:text-[11px] font-extrabold text-slate-950 bg-amber-400 hover:bg-amber-300 inline-flex items-center justify-center gap-1 transition cursor-pointer shrink-0"
                      >
                        <SkipForward className="w-3.5 h-3.5 shrink-0" />
                        <span>Qua lượt</span>
                      </button>
                    )}
                  </div>
                )}

              {/* Nút mời giao dịch nhanh cho từng đối thủ trên mobile (ẩn với Khán giả) */}
              {showQuickTradePerPlayer && me && !isMe && !player.isBankrupt && (
                <div className="mt-2.5 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    disabled={!canOpenTrade}
                    onClick={() => onOpenTrade(player.id)}
                    className="w-full min-h-[44px] rounded-xl text-xs font-bold text-indigo-200 bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/30 disabled:opacity-40 transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Handshake className="w-4 h-4" />
                    Gửi đề nghị trao đổi với {player.name}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
});

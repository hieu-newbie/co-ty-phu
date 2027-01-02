import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Sparkles, Volume2, VolumeX } from 'lucide-react';
import type {
  EmoteId,
  GameMode,
  GameRoom,
  PlayerEmoteEvent,
  PlayerTokenId,
  RuleMode,
  SimpleActionResponse,
  StartingMoneyOption,
  TurnTimeLimitSec,
} from '@shared/types';
import { GameBoard, type GameActions } from './components/GameBoard';
import { HomeScreen } from './components/HomeScreen';
import { usePwaInstall } from './components/InstallAppBanner';
import { LobbyScreen } from './components/LobbyScreen';
import { RulesAndVersionModal } from './components/RulesAndVersionModal';
import {
  normalizeRoomPin,
  realtimeClient,
  type RealtimeEventName,
} from './lib/realtimeClient';
import { soundEngine } from './lib/sound';
import {
  clearHostRoomSnapshot,
  clearSession,
  isSessionActiveInOtherTab,
  loadHostRoomSnapshot,
  loadLocalSession,
  loadProfile,
  loadSmoothMode,
  loadTabSession,
  saveProfile,
  saveSession,
  subscribeTabSessionResponder,
  type SessionRole,
  type StoredSession,
} from './lib/storage';

function readInitialRoomCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room') ?? '';
    return normalizeRoomPin(code);
  } catch {
    return '';
  }
}

export function App() {
  const [initialProfile] = useState(loadProfile);

  const [playerName, setPlayerName] = useState(initialProfile.playerName);
  const [tokenId, setTokenId] = useState<PlayerTokenId>(initialProfile.tokenId);
  const [ruleMode, setRuleMode] = useState<RuleMode>('VN');
  const [initialRoomCode] = useState(readInitialRoomCodeFromUrl);

  // Đồng bộ Chế độ Mượt đã lưu ngay khi khởi động trang (áp dụng cho cả sảnh chờ & bàn cờ)
  useEffect(() => {
    if (loadSmoothMode()) {
      document.documentElement.dataset.smoothMode = 'true';
    }
  }, []);

  // Kiến trúc Client-only Supabase Realtime: luôn sẵn sàng tạo/vào phòng ngay lập tức
  const [isConnected, setIsConnected] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(() => soundEngine.isEnabled());
  const pwaInstall = usePwaInstall();
  const [isRestoring, setIsRestoring] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStatusText, setSubmitStatusText] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);

  const [room, setRoom] = useState<GameRoom | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [activeEmotes, setActiveEmotes] = useState<
    Record<string, PlayerEmoteEvent>
  >({});

  const emoteTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  useEffect(() => {
    const timers = emoteTimersRef.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const openRulesModal = useCallback(() => setShowRulesModal(true), []);
  const closeRulesModal = useCallback(() => setShowRulesModal(false), []);

  const activeSessionRef = useRef<StoredSession | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
  }, []);

  const handleToggleSound = useCallback(() => {
    const next = soundEngine.toggle();
    setSoundEnabled(next);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const setActiveRoomSession = useCallback(
    (nextRoom: GameRoom, nextPlayerId: string, role: SessionRole) => {
      const session: StoredSession = {
        roomCode: nextRoom.code,
        playerId: nextPlayerId,
        role,
      };
      activeSessionRef.current = session;
      saveSession(session);
      setRoom(nextRoom);
      setPlayerId(nextPlayerId);
      setIsConnected(true);
      setErrorMessage(null);
    },
    []
  );

  // Đăng ký lắng nghe sự kiện từ tầng Supabase Realtime (cả Host lẫn Guest)
  useEffect(() => {
    realtimeClient.setListeners({
      onConnectionChange: (connected) => {
        setIsConnected(connected);
      },
      onRoomUpdated: (updatedRoom) => {
        setRoom(updatedRoom);
      },
      onChatMessage: (message) => {
        setRoom((prev) => {
          if (!prev || prev.code !== message.roomCode) return prev;
          if (prev.chatMessages.some((m) => m.id === message.id)) return prev;
          return {
            ...prev,
            chatMessages: [...prev.chatMessages, message],
          };
        });
      },
      onEmoteReceived: (emote) => {
        soundEngine.playEmote(emote.emoteId);
        setActiveEmotes((prev) => ({ ...prev, [emote.playerId]: emote }));
        const prevTimer = emoteTimersRef.current.get(emote.playerId);
        if (prevTimer) clearTimeout(prevTimer);
        const timer = setTimeout(() => {
          emoteTimersRef.current.delete(emote.playerId);
          setActiveEmotes((prev) => {
            if (prev[emote.playerId]?.id !== emote.id) return prev;
            const next = { ...prev };
            delete next[emote.playerId];
            return next;
          });
        }, 3000);
        emoteTimersRef.current.set(emote.playerId, timer);
      },
      onGameStarted: (startedRoom) => {
        setRoom(startedRoom);
        setIsStarting(false);
        showToast('Ván đấu đã bắt đầu! Chúc bạn trở thành tỷ phú!');
      },
      onHostMigrated: (migratedRoom, newRole, notice) => {
        const current = activeSessionRef.current;
        if (current && current.roomCode === migratedRoom.code) {
          const updatedSession: StoredSession = {
            ...current,
            role: newRole,
          };
          activeSessionRef.current = updatedSession;
          saveSession(updatedSession);
          if (newRole === 'guest') {
            clearHostRoomSnapshot();
          }
        }
        setRoom(migratedRoom);
        setIsConnected(true);
        setErrorMessage(null);
        showToast(notice);
      },
      onRoomClosed: (reason) => {
        const current = activeSessionRef.current;
        if (current) clearSession(current);
        activeSessionRef.current = null;
        setRoom(null);
        setPlayerId(null);
        setIsConnected(true);
        setErrorMessage(reason);
      },
    });

    return () => {
      realtimeClient.setListeners(null);
    };
  }, [showToast]);

  // Trả lời các tab khác cùng trình duyệt để mở Tab 2 không chiếm phiên Tab 1
  useEffect(() => {
    return subscribeTabSessionResponder(() => activeSessionRef.current);
  }, []);

  // Tự động khôi phục phiên khi F5 (bọc try/finally đảm bảo không bao giờ kẹt màn hình chờ)
  useEffect(() => {
    let cancelled = false;

    async function restoreOnMount() {
      let candidate: StoredSession | null = null;
      try {
        const tabSession = loadTabSession();
        const localSession = loadLocalSession();

        // Nếu người dùng mở trực tiếp link mời `?room=XXXXXX` cho một phòng khác -> ưu tiên vào tab Vào phòng điền sẵn PIN
        if (
          initialRoomCode.length === 6 &&
          tabSession?.roomCode !== initialRoomCode
        ) {
          candidate = null;
        } else if (tabSession) {
          candidate = tabSession;
        } else if (localSession && !initialRoomCode) {
          const usedByAnotherTab = await isSessionActiveInOtherTab(localSession);
          if (!usedByAnotherTab) {
            candidate = localSession;
          }
        }

        if (cancelled || !candidate) {
          return;
        }

        if (candidate.role === 'host') {
          const snapshot = loadHostRoomSnapshot(candidate.roomCode);
          if (snapshot) {
            const res = await realtimeClient.restoreHostRoom(
              snapshot,
              candidate.playerId
            );
            if (!cancelled) {
              if (res.ok) {
                const resolvedRole: SessionRole =
                  realtimeClient.getMode() === 'host' ? 'host' : 'guest';
                setActiveRoomSession(res.room, res.playerId, resolvedRole);
                if (resolvedRole === 'guest') clearHostRoomSnapshot();
                if (res.notice) showToast(res.notice);
              } else {
                clearSession(candidate);
              }
            }
            return;
          }
          clearSession(candidate);
          return;
        }

        // Guest / Spectator F5 -> kết nối lại kênh room:<PIN> trên Supabase Realtime
        const res = await realtimeClient.reconnectGuest({
          roomCode: candidate.roomCode,
          playerId: candidate.playerId,
        });
        if (!cancelled) {
          if (res.ok) {
            setActiveRoomSession(
              res.room,
              res.playerId,
              res.isSpectator ? 'spectator' : 'guest'
            );
            if (res.notice) showToast(res.notice);
          } else {
            clearSession(candidate);
          }
        }
      } catch {
        if (!cancelled && candidate) {
          clearSession(candidate);
        }
      } finally {
        if (!cancelled) {
          setIsRestoring(false);
        }
      }
    }

    void restoreOnMount();

    return () => {
      cancelled = true;
    };
  }, [initialRoomCode, setActiveRoomSession, showToast]);

  const handlePlayerNameChange = (name: string) => {
    setPlayerName(name);
    saveProfile({ playerName: name, tokenId });
  };

  const handleTokenChange = (nextTokenId: PlayerTokenId) => {
    setTokenId(nextTokenId);
    saveProfile({ playerName, tokenId: nextTokenId });
  };

  const handleCreateRoom = async () => {
    const trimmed = playerName.trim();
    if (trimmed.length < 2) {
      setErrorMessage('Vui lòng nhập tên hiển thị từ 2 đến 20 ký tự.');
      return;
    }
    // Xóa sạch phiên cũ trước khi tạo phòng mới để không xung đột localStorage
    clearSession();
    clearHostRoomSnapshot();
    activeSessionRef.current = null;

    setIsSubmitting(true);
    setSubmitStatusText('Đang khởi tạo phòng Realtime...');
    setErrorMessage(null);
    saveProfile({ playerName: trimmed, tokenId });

    const response = await realtimeClient.createRoom({
      playerName: trimmed,
      tokenId,
      ruleMode,
    });
    setIsSubmitting(false);
    setSubmitStatusText(null);

    if (response.ok) {
      setActiveRoomSession(response.room, response.playerId, 'host');
      showToast(response.notice ?? `Đã tạo phòng ${response.room.code}!`);
    } else {
      setErrorMessage(response.message);
    }
  };

  const handleJoinRoom = async (rawRoomCode: string, asSpectator = false) => {
    const trimmedName = playerName.trim();
    if (trimmedName.length < 2) {
      setErrorMessage('Vui lòng nhập tên hiển thị từ 2 đến 20 ký tự.');
      return;
    }

    const normalizedCode = normalizeRoomPin(rawRoomCode);
    if (normalizedCode.length !== 6) {
      setErrorMessage('Mã PIN phòng phải gồm đúng 6 ký tự [ERR_INVALID_PIN].');
      return;
    }

    // Chủ động vào phòng mới -> xóa sạch session / snapshot phòng cũ để tránh xung đột reconnect
    clearSession();
    clearHostRoomSnapshot();
    activeSessionRef.current = null;

    setIsSubmitting(true);
    setSubmitStatusText(
      asSpectator
        ? `Đang vào xem phòng ${normalizedCode}...`
        : `Đang tham gia phòng ${normalizedCode}...`
    );
    setErrorMessage(null);
    saveProfile({ playerName: trimmedName, tokenId });

    const response = await realtimeClient.joinRoom(
      {
        roomCode: normalizedCode,
        playerName: trimmedName,
        tokenId,
        asSpectator,
      },
      (attempt, maxAttempts) => {
        setSubmitStatusText(
          attempt > 1
            ? `Đang chờ chủ phòng ${normalizedCode} phản hồi (${attempt}/${maxAttempts})...`
            : `Đang kết nối tới phòng ${normalizedCode}...`
        );
      }
    );
    setIsSubmitting(false);
    setSubmitStatusText(null);

    if (response.ok) {
      const joinedMe = response.room.players.find(
        (p) => p.id === response.playerId
      );
      if (joinedMe) {
        setTokenId(joinedMe.tokenId);
        saveProfile({ playerName: trimmedName, tokenId: joinedMe.tokenId });
      }
      setActiveRoomSession(
        response.room,
        response.playerId,
        response.isSpectator ? 'spectator' : 'guest'
      );
      showToast(
        response.notice ??
          (response.isSpectator
            ? `Đã vào xem phòng ${response.room.code} (Khán giả)!`
            : `Đã vào phòng ${response.room.code}!`)
      );
    } else {
      setErrorMessage(response.message);
    }
  };

  const handleActionResponse = useCallback(
    (response?: SimpleActionResponse) => {
      if (response && !response.ok && response.message) {
        setErrorMessage(response.message);
      } else {
        setErrorMessage(null);
      }
    },
    []
  );

  const handleSelectTokenInLobby = (nextTokenId: PlayerTokenId) => {
    if (!room || !playerId) return;
    void realtimeClient
      .emitAction('room:selectToken', {
        roomCode: room.code,
        playerId,
        tokenId: nextTokenId,
      })
      .then((response) => {
        if (response.ok) {
          setTokenId(nextTokenId);
          saveProfile({ playerName, tokenId: nextTokenId });
          setErrorMessage(null);
        } else if (response.message) {
          setErrorMessage(response.message);
        }
      });
  };

  const handleSelectRuleModeInLobby = (nextRuleMode: RuleMode) => {
    if (!room || !playerId) return;
    setRuleMode(nextRuleMode);
    void realtimeClient
      .emitAction('room:setRuleMode', {
        roomCode: room.code,
        playerId,
        ruleMode: nextRuleMode,
      })
      .then(handleActionResponse);
  };

  const handleUpdateRoomSettingsInLobby = (settings: {
    turnTimeLimitSec?: TurnTimeLimitSec;
    gameMode?: GameMode;
    startingMoney?: StartingMoneyOption;
  }) => {
    if (!room || !playerId) return;
    void realtimeClient
      .emitAction('room:setSettings', {
        roomCode: room.code,
        playerId,
        ...settings,
      })
      .then(handleActionResponse);
  };

  const roomCode = room?.code ?? null;

  const handleSendChat = useCallback(
    (text: string) => {
      if (!roomCode || !playerId) return;
      void realtimeClient
        .emitAction('room:chat', { roomCode, playerId, text })
        .then(handleActionResponse);
    },
    [roomCode, playerId, handleActionResponse]
  );

  const handleSendEmote = useCallback(
    (emoteId: EmoteId) => {
      if (!roomCode || !playerId) return;
      realtimeClient.sendEmote(roomCode, playerId, emoteId);
    },
    [roomCode, playerId]
  );

  const handleStartGame = () => {
    if (!room || !playerId) return;
    setIsStarting(true);
    setErrorMessage(null);
    void realtimeClient
      .emitAction('room:start', { roomCode: room.code, playerId })
      .then((response) => {
        setIsStarting(false);
        handleActionResponse(response);
      });
  };

  const handleAddBot = () => {
    if (!room || !playerId) return;
    setErrorMessage(null);
    void realtimeClient
      .emitAction('room:addBot', { roomCode: room.code, playerId })
      .then(handleActionResponse);
  };

  const handleRemoveBot = (botId: string) => {
    if (!room || !playerId) return;
    setErrorMessage(null);
    void realtimeClient
      .emitAction('room:removeBot', { roomCode: room.code, playerId, botId })
      .then(handleActionResponse);
  };

  const handleLeaveRoom = useCallback(() => {
    const current = activeSessionRef.current;
    if (current) {
      void realtimeClient.emitAction('room:leave', {
        roomCode: current.roomCode,
        playerId: current.playerId,
      });
      clearSession(current);
      activeSessionRef.current = null;
    } else {
      realtimeClient.teardown(false);
      clearSession();
    }
    setRoom(null);
    setPlayerId(null);
    setIsConnected(true);
    setErrorMessage(null);
    if (window.location.search.includes('room=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const gameActions: GameActions = useMemo(() => {
    const emitSimple = (event: RealtimeEventName) => {
      if (!roomCode || !playerId) return;
      void realtimeClient
        .emitAction(event, { roomCode, playerId })
        .then(handleActionResponse);
    };

    const emitProperty = (
      event:
        | 'game:buildHouse'
        | 'game:sellHouse'
        | 'game:mortgageProperty'
        | 'game:unmortgageProperty',
      tileId: number
    ) => {
      if (!roomCode || !playerId) return;
      void realtimeClient
        .emitAction(event, { roomCode, playerId, tileId })
        .then(handleActionResponse);
    };

    return {
      onRollDice: () => emitSimple('game:rollDice'),
      onPayJailBail: () => emitSimple('game:payJailBail'),
      onUseJailCard: () => emitSimple('game:useJailCard'),
      onBuyProperty: () => emitSimple('game:buyProperty'),
      onSkipProperty: () => emitSimple('game:skipProperty'),
      onResolveCard: () => emitSimple('game:resolveCard'),
      onEndTurn: () => emitSimple('game:endTurn'),
      onBuildHouse: (tileId) => emitProperty('game:buildHouse', tileId),
      onSellHouse: (tileId) => emitProperty('game:sellHouse', tileId),
      onMortgage: (tileId) => emitProperty('game:mortgageProperty', tileId),
      onUnmortgage: (tileId) => emitProperty('game:unmortgageProperty', tileId),
      onAuctionBid: (amount) => {
        if (!roomCode || !playerId) return;
        void realtimeClient
          .emitAction('game:auctionBid', {
            roomCode,
            playerId,
            amount,
          })
          .then(handleActionResponse);
      },
      onAuctionPass: () => emitSimple('game:auctionPass'),
      onProposeTrade: (draft) => {
        if (!roomCode || !playerId) return;
        void realtimeClient
          .emitAction('game:proposeTrade', {
            roomCode,
            playerId,
            ...draft,
          })
          .then(handleActionResponse);
      },
      onRespondTrade: (tradeId, accept) => {
        if (!roomCode || !playerId) return;
        void realtimeClient
          .emitAction('game:respondTrade', {
            roomCode,
            playerId,
            tradeId,
            accept,
          })
          .then(handleActionResponse);
      },
      onCancelTrade: () => emitSimple('game:cancelTrade'),
      onSettleDebt: () => emitSimple('game:settleDebt'),
      onDeclareBankruptcy: () => emitSimple('game:declareBankruptcy'),
      onConvertDisconnectedToBot: (targetPlayerId) => {
        if (!roomCode || !playerId) return;
        void realtimeClient
          .emitAction('game:convertDisconnectedToBot', {
            roomCode,
            playerId,
            targetPlayerId,
          })
          .then(handleActionResponse);
      },
      onSkipDisconnectedTurn: (targetPlayerId) => {
        if (!roomCode || !playerId) return;
        void realtimeClient
          .emitAction('game:skipDisconnectedTurn', {
            roomCode,
            playerId,
            targetPlayerId,
          })
          .then(handleActionResponse);
      },
      onPlayAgain: () => emitSimple('room:playAgain'),
    };
  }, [roomCode, playerId, handleActionResponse]);

  const isSpectator = Boolean(
    room &&
      playerId &&
      !room.players.some((p) => p.id === playerId) &&
      (room.spectators?.some((s) => s.id === playerId) ||
        activeSessionRef.current?.role === 'spectator')
  );

  if (isRestoring) {
    return (
      <div className="min-h-dvh flex items-center justify-center px-4">
        <div className="bg-slate-900/80 backdrop-blur-md rounded-2xl px-7 py-6 shadow-2xl border border-white/10 flex items-center gap-3.5">
          <Loader2 className="w-6 h-6 text-indigo-400 animate-spin" />
          <div>
            <div className="text-sm font-bold text-slate-100">
              Đang kiểm tra phiên chơi...
            </div>
            <div className="text-xs text-slate-400">
              Tự động khôi phục kết nối Realtime vào phòng nếu có
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {(!room || room.status === 'waiting' || !room.gameState) && (
        <button
          type="button"
          data-testid="sound-toggle-btn"
          onClick={handleToggleSound}
          aria-label={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
          title={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
          className="fixed top-safe right-3 z-40 min-w-[44px] min-h-[44px] px-3 rounded-2xl bg-slate-900/80 hover:bg-slate-800/90 text-slate-100 border border-white/15 shadow-xl backdrop-blur-md inline-flex items-center justify-center gap-1.5 text-xs font-bold transition cursor-pointer"
        >
          {soundEnabled ? (
            <Volume2 className="w-4 h-4 text-indigo-400" />
          ) : (
            <VolumeX className="w-4 h-4 text-slate-500" />
          )}
          <span className="hidden sm:inline">
            {soundEnabled ? 'Âm thanh: Bật' : 'Âm thanh: Tắt'}
          </span>
        </button>
      )}

      {toastMessage && (
        <div className="fixed bottom-20 lg:bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 w-full max-w-md pointer-events-none">
          <div className="bg-slate-900/95 text-slate-100 border border-indigo-400/35 rounded-2xl px-4 py-3 shadow-2xl flex items-center gap-2.5 text-sm font-medium backdrop-blur-md">
            <Sparkles className="w-4 h-4 text-indigo-400 shrink-0" />
            <span>{toastMessage}</span>
          </div>
        </div>
      )}

      {!room || !playerId ? (
        <HomeScreen
          playerName={playerName}
          tokenId={tokenId}
          ruleMode={ruleMode}
          initialRoomCode={initialRoomCode}
          isSubmitting={isSubmitting}
          submitStatusText={submitStatusText}
          errorMessage={errorMessage}
          canInstallApp={pwaInstall.canInstallNative}
          showIosInstallHint={pwaInstall.showIosHint}
          onInstallApp={pwaInstall.promptInstall}
          onDismissIosHint={pwaInstall.dismissIos}
          onPlayerNameChange={handlePlayerNameChange}
          onTokenChange={handleTokenChange}
          onRuleModeChange={setRuleMode}
          onCreateRoom={() => {
            void handleCreateRoom();
          }}
          onJoinRoom={(code, asSpectator) => {
            void handleJoinRoom(code, asSpectator);
          }}
          onClearError={() => setErrorMessage(null)}
          onOpenRules={openRulesModal}
        />
      ) : room.status === 'waiting' || !room.gameState ? (
        <LobbyScreen
          room={room}
          currentPlayerId={playerId}
          isSpectator={isSpectator}
          isConnected={isConnected}
          isStarting={isStarting}
          errorMessage={errorMessage}
          canInstallApp={pwaInstall.canInstallNative}
          showIosInstallHint={pwaInstall.showIosHint}
          onInstallApp={pwaInstall.promptInstall}
          onDismissIosHint={pwaInstall.dismissIos}
          onSelectToken={handleSelectTokenInLobby}
          onSelectRuleMode={handleSelectRuleModeInLobby}
          onUpdateRoomSettings={handleUpdateRoomSettingsInLobby}
          onAddBot={handleAddBot}
          onRemoveBot={handleRemoveBot}
          onSendChat={handleSendChat}
          onStartGame={handleStartGame}
          onLeaveRoom={handleLeaveRoom}
          onOpenRules={openRulesModal}
        />
      ) : (
        <GameBoard
          room={room}
          currentPlayerId={playerId}
          isSpectator={isSpectator}
          isConnected={isConnected}
          soundEnabled={soundEnabled}
          errorMessage={errorMessage}
          activeEmotes={activeEmotes}
          actions={gameActions}
          onToggleSound={handleToggleSound}
          onSendChat={handleSendChat}
          onSendEmote={handleSendEmote}
          onLeaveRoom={handleLeaveRoom}
          onOpenRules={openRulesModal}
        />
      )}

      <RulesAndVersionModal
        isOpen={showRulesModal}
        onClose={closeRulesModal}
      />
    </>
  );
}

export default App;

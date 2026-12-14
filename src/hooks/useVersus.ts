import { useCallback, useEffect, useRef, useState } from "react";
import { getToken, wsUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useGameActivity } from "@/lib/activeGame";
import {
  listQuickSeekers,
  publishPublicRoom,
  publishQuickSeeker,
  removePublicRoom,
  removeQuickSeeker,
} from "@/lib/lobbyInvites";
import { recordRankMatch } from "@/lib/ranks";

function getWsBase() {
  return wsUrl("/api/ws/versus");
}

export interface VersusInfo {
  secondsLeft?: number;
  botPromptReady?: boolean;
  isQuickMatch?: boolean;
  online?: Record<string, number>;
  roomCode?: string;
  me?: { id: string; username: string; cpu: boolean };
  opponent?: { id: string; username: string; cpu: boolean } | null;
  wager?: number;
  pot?: number;
  note?: string;
  error?: string;
  isHost?: boolean;
  visibility?: "public" | "private";
  readyToStart?: boolean;
  onStartMatch?: () => void;
  onSetVisibility?: (v: "public" | "private") => void;
  result?: {
    winner_id: string | null;
    winner: string;
    you_won: boolean;
    draw?: boolean;
    reason: string;
    coins_awarded: number;
    xp_awarded?: number;
    level_up?: boolean;
    new_level?: number;
    wager: number;
    bounty_bonus: number;
  };
}

export function useVersus(game: string, onMessage?: (msg: Record<string, unknown>) => void) {
  const { user } = useAuth();
  const wsRef = useRef<WebSocket | null>(null);
  const cbRef = useRef(onMessage);
  const isHostRef = useRef(false);
  const visibilityRef = useRef<"public" | "private">("private");
  const roomCodeRef = useRef("");
  const holdForLeaderRef = useRef(false);
  const isQuickSearchRef = useRef(false);
  const quickWagerRef = useRef(0);
  const quickTimerRef = useRef<number | null>(null);
  const opponentIsCpuRef = useRef(false);
  const pendingStartMsgsRef = useRef<Record<string, unknown>[]>([]);
  const usernameRef = useRef(user?.username || "Host");

  const [phase, setPhase] = useState<"idle" | "queue" | "room" | "matched" | "playing" | "over">("idle");
  const [info, setInfo] = useState<VersusInfo>({});

  useEffect(() => {
    usernameRef.current = user?.username || "Host";
  }, [user?.username]);

  useGameActivity(`versus-hook-${game}`, phase === "matched" || phase === "playing");

  useEffect(() => {
    cbRef.current = onMessage;
  }, [onMessage]);

  const stopQuickTimer = useCallback(() => {
    if (quickTimerRef.current != null) {
      window.clearInterval(quickTimerRef.current);
      quickTimerRef.current = null;
    }
  }, []);

  const clearListedRoom = useCallback(() => {
    if (roomCodeRef.current) {
      removePublicRoom(game, roomCodeRef.current);
      removeQuickSeeker(game, roomCodeRef.current);
    }
  }, [game]);

  const flushPendingStart = useCallback(() => {
    holdForLeaderRef.current = false;
    clearListedRoom();
    const queued = [...pendingStartMsgsRef.current];
    pendingStartMsgsRef.current = [];

    setInfo((i) => ({ ...i, readyToStart: false }));
    for (const m of queued) {
      if (m.type === "placing") {
        setPhase("matched");
      } else if (m.type === "start") {
        setPhase("playing");
      }
      cbRef.current?.(m);
    }
  }, [clearListedRoom]);

  const startMatch = useCallback(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "leader_start_game" }));
    }
    flushPendingStart();
  }, [flushPendingStart]);

  const setVisibility = useCallback(
    (v: "public" | "private") => {
      visibilityRef.current = v;
      const code = roomCodeRef.current;
      if (code) {
        if (v === "public") {
          publishPublicRoom({
            id: `${game}:${code}`,
            game,
            code,
            hostUsername: usernameRef.current,
            label: `${game.toUpperCase()} PUBLIC LOBBY`,
            players: 1,
            maxPlayers: 2,
            visibility: "public",
          });
        } else {
          removePublicRoom(game, code);
        }
      }
      setInfo((i) => ({ ...i, visibility: v }));
    },
    [game]
  );

  const close = useCallback(() => {
    stopQuickTimer();
    clearListedRoom();
    roomCodeRef.current = "";
    holdForLeaderRef.current = false;
    isQuickSearchRef.current = false;
    opponentIsCpuRef.current = false;
    pendingStartMsgsRef.current = [];
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: "quit" }));
      } catch {
        // noop
      }
    }
    if (ws) ws.close();
  }, [clearListedRoom, stopQuickTimer]);

  useEffect(() => () => close(), [close]);

  const send = useCallback((msg: unknown) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }, []);

  const startQuickCountdown = useCallback(() => {
    stopQuickTimer();
    let left = 15;
    setInfo((i) => ({ ...i, secondsLeft: left, botPromptReady: false, isQuickMatch: true }));
    quickTimerRef.current = window.setInterval(() => {
      left -= 1;
      if (left <= 0) {
        stopQuickTimer();
        setInfo((i) => ({ ...i, secondsLeft: 0, botPromptReady: true, isQuickMatch: true }));
      } else {
        setInfo((i) => ({ ...i, secondsLeft: left, botPromptReady: false, isQuickMatch: true }));
      }
    }, 1000);
  }, [stopQuickTimer]);

  const connect = useCallback(
    ({
      mode = "quick",
      room = "",
      wager = 0,
      diff = "medium",
      visibility = "private",
    }: {
      mode?: string;
      room?: string;
      wager?: number;
      diff?: string;
      visibility?: "public" | "private";
    } = {}) => {
      close();

      let actualMode = mode;
      let actualRoom = room;
      let quickWaiting = false;

      if (mode === "quick" && !room) {
        const seekers = listQuickSeekers(game).filter(
          (s) => s.username.toLowerCase() !== usernameRef.current.toLowerCase()
        );
        if (seekers.length > 0) {
          actualMode = "private";
          actualRoom = seekers[0].roomCode;
          removeQuickSeeker(game, actualRoom);
        } else {
          // Create a waiting room so backend never forces an automatic bot at 15s
          actualMode = "private";
          actualRoom = "";
          quickWaiting = true;
        }
      }

      const isHostedRoom = actualMode === "private" && !quickWaiting;
      const amHost = actualMode === "private" && !actualRoom;
      isHostRef.current = amHost;
      isQuickSearchRef.current = quickWaiting;
      quickWagerRef.current = wager;
      visibilityRef.current = quickWaiting ? "private" : visibility;
      holdForLeaderRef.current = isHostedRoom;
      pendingStartMsgsRef.current = [];
      roomCodeRef.current = actualRoom ? actualRoom.toUpperCase() : "";

      setInfo({
        isHost: amHost,
        visibility: visibilityRef.current,
        readyToStart: false,
        isQuickMatch: quickWaiting,
        botPromptReady: false,
        secondsLeft: quickWaiting ? 15 : undefined,
        roomCode: actualRoom ? actualRoom.toUpperCase() : undefined,
        onStartMatch: startMatch,
        onSetVisibility: setVisibility,
      });
      setPhase(quickWaiting ? "queue" : isHostedRoom ? "room" : "queue");

      if (quickWaiting) {
        startQuickCountdown();
      }

      const q = new URLSearchParams({
        token: getToken() || "",
        game: game === "pinpoint" ? "reaction" : game,
        mode: actualMode,
        room: actualRoom,
        wager: String(wager),
        diff,
      });
      const ws = new WebSocket(`${getWsBase()}?${q.toString()}`);
      wsRef.current = ws;

      ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data);

        if (msg.type === "leader_start_game") {
          flushPendingStart();
          return;
        }

        if (holdForLeaderRef.current && (msg.type === "placing" || msg.type === "start")) {
          pendingStartMsgsRef.current.push(msg);
          return;
        }

        switch (msg.type) {
          case "queue":
            if (!isQuickSearchRef.current) {
              setInfo((i) => ({ ...i, secondsLeft: msg.seconds_left, online: msg.online }));
            } else {
              setInfo((i) => ({ ...i, online: msg.online }));
            }
            break;
          case "room_code":
            roomCodeRef.current = msg.room;
            if (isQuickSearchRef.current) {
              publishQuickSeeker({
                id: `${game}:${msg.room}`,
                game,
                gameLabel: game.toUpperCase(),
                roomCode: msg.room,
                username: usernameRef.current,
                wager: quickWagerRef.current,
              });
              setInfo((i) => ({
                ...i,
                roomCode: msg.room,
                isHost: true,
                isQuickMatch: true,
                visibility: "private",
                onStartMatch: startMatch,
                onSetVisibility: setVisibility,
              }));
              setPhase("queue");
            } else {
              if (visibilityRef.current === "public" && isHostRef.current) {
                publishPublicRoom({
                  id: `${game}:${msg.room}`,
                  game,
                  code: msg.room,
                  hostUsername: usernameRef.current,
                  label: `${game.toUpperCase()} PUBLIC LOBBY`,
                  players: 1,
                  maxPlayers: 2,
                  visibility: "public",
                });
              }
              setInfo((i) => ({
                ...i,
                roomCode: msg.room,
                isHost: isHostRef.current,
                visibility: visibilityRef.current,
                onStartMatch: startMatch,
                onSetVisibility: setVisibility,
              }));
              setPhase("room");
            }
            break;
          case "matched":
            stopQuickTimer();
            isQuickSearchRef.current = false;
            roomCodeRef.current = msg.room || roomCodeRef.current;
            opponentIsCpuRef.current = Boolean(msg.opponent?.cpu);
            clearListedRoom();
            if (msg.opponent?.cpu || !holdForLeaderRef.current) {
              holdForLeaderRef.current = false;
              setInfo((i) => ({
                ...i,
                me: msg.you,
                opponent: msg.opponent,
                roomCode: msg.room,
                readyToStart: false,
                botPromptReady: false,
                isQuickMatch: false,
              }));
              setPhase("matched");
            } else {
              setInfo((i) => ({
                ...i,
                me: msg.you,
                opponent: msg.opponent,
                roomCode: msg.room,
                readyToStart: true,
                botPromptReady: false,
                isHost: isHostRef.current,
                onStartMatch: startMatch,
                onSetVisibility: setVisibility,
              }));
              setPhase("room");
            }
            break;
          case "wager":
            setInfo((i) => ({ ...i, wager: msg.wager, pot: msg.pot }));
            break;
          case "info":
            setInfo((i) => ({ ...i, note: msg.message }));
            break;
          case "start":
            setPhase("playing");
            break;
          case "error":
          case "opponent_left":
            stopQuickTimer();
            clearListedRoom();
            holdForLeaderRef.current = false;
            isQuickSearchRef.current = false;
            pendingStartMsgsRef.current = [];
            setInfo((i) => ({
              ...i,
              error: msg.message,
              readyToStart: false,
              botPromptReady: false,
              isQuickMatch: false,
            }));
            setPhase("idle");
            break;
          case "result":
            stopQuickTimer();
            clearListedRoom();
            if (!msg.draw && !opponentIsCpuRef.current) {
              recordRankMatch(usernameRef.current, Boolean(msg.you_won));
            }
            setInfo((i) => ({ ...i, result: msg, botPromptReady: false, isQuickMatch: false }));
            setPhase("over");
            break;
          default:
            break;
        }
        cbRef.current?.(msg);
      };

      const keepalive = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "ping" }));
      }, 25000);

      ws.onclose = () => {
        clearInterval(keepalive);
        stopQuickTimer();
        clearListedRoom();
        if (wsRef.current === ws) wsRef.current = null;
      };
    },
    [game, close, clearListedRoom, flushPendingStart, startMatch, setVisibility, startQuickCountdown, stopQuickTimer]
  );

  const reset = useCallback(() => {
    close();
    setPhase("idle");
    setInfo({});
  }, [close]);

  return { phase, info, connect, send, close, reset, setInfo };
}

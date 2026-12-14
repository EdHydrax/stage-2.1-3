import React, { useEffect, useRef, useState } from "react";
import {
  Award,
  Car,
  CircleDot,
  Crosshair,
  Crown,
  Disc,
  Eye,
  Flag,
  Gamepad2,
  Globe,
  Play,
  Radio,
  Ship,
  Swords,
  Users,
} from "lucide-react";
import Battleships from "@/components/versus/Battleships";
import OnlinePong from "@/components/versus/OnlinePong";
import OnlinePool from "@/components/versus/OnlinePool";
import OnlineBowling from "@/components/versus/OnlineBowling";
import OnlineMiniGolf from "@/components/versus/OnlineMiniGolf";
import OnlineDragRace from "@/components/versus/OnlineDragRace";
import OnlineChess from "@/components/versus/OnlineChess";
import OnlineRoyale3D from "@/components/versus/OnlineRoyale3D";
import OnlineGolf3D from "@/components/versus/OnlineGolf3D";
import OnlinePinpoint from "@/components/versus/OnlinePinpoint";
import PropHunt3D from "@/components/games/PropHunt3D";
import StumblRush from "@/components/games/StumblRush";
import Roulette from "@/components/games/Roulette";
import BountyBoard from "@/components/versus/BountyBoard";
import FullscreenStage from "@/components/FullscreenStage";
import RoomBrowserModal from "@/components/RoomBrowserModal";
import RankBadge from "@/components/RankBadge";
import { useAuth } from "@/context/AuthContext";
import { useOnlinePresence } from "@/lib/presence";
import {
  listPublicRooms,
  listQuickSeekers,
  subscribePublicRooms,
  subscribeQuickSeekers,
  triggerLobbyJoin,
  usePendingLobbyJoin,
  type PublicRoomListing,
  type QuickSeekerListing,
} from "@/lib/lobbyInvites";

function ChessPawnIcon({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <circle cx="12" cy="6" r="3" />
      <path d="M9 10h6l-1 3 3 5H7l3-5-1-3Z" />
      <path d="M6 21h12" />
    </svg>
  );
}

interface ModeEntry {
  id: string;
  name: string;
  tag: string;
  badge?: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  hoverAnim: string;
}

const MODES: ModeEntry[] = [
  { id: "prophunt", name: "3D PROP HUNT", tag: "Campsite, House & Office · 2–16 players · Public/Private lobbies", badge: "3D", icon: Eye, hoverAnim: "group-hover:scale-125 group-hover:text-[var(--eb-cyan)]" },
  { id: "pinpoint", name: "PINPOINT ONLINE", tag: "1v1 GeoGuessr duel · free real 360° street view & OpenStreetMap", icon: Globe, hoverAnim: "group-hover:rotate-12 group-hover:scale-125 group-hover:text-[var(--eb-lime)]" },
  { id: "stumbl", name: "STUMBL RUSH", tag: "Fall Guys 3D obstacle race, 5 courses & custom bean skins", badge: "3D", icon: Crown, hoverAnim: "group-hover:-translate-y-0.5 group-hover:scale-125 group-hover:text-[#facc15]" },
  { id: "chess", name: "CHESS ONLINE", tag: "real-time 1v1 FIDE chess + CPU", icon: ChessPawnIcon, hoverAnim: "group-hover:-translate-y-0.5 group-hover:scale-125 group-hover:text-[var(--eb-lime)]" },
  { id: "royale3d", name: "PAINTBALL BATTLEFIELD", tag: "multiplayer Solos/Duos paintball, Hyper Bloc & Raptor Isle", badge: "3D", icon: Crosshair, hoverAnim: "group-hover:scale-125 group-hover:rotate-45 group-hover:text-[var(--eb-lime)]" },
  { id: "battleships", name: "BATTLESHIPS", tag: "10x10 grids, draggable fleet", icon: Ship, hoverAnim: "group-hover:translate-x-1 group-hover:scale-110 group-hover:text-[var(--eb-cyan)]" },
  { id: "dragrace", name: "DRAG RACE LIVE", tag: "1v1 strip showdown with your garage cars", icon: Car, hoverAnim: "group-hover:translate-x-1 group-hover:scale-110 group-hover:text-[var(--eb-magenta)]" },
  { id: "bowling", name: "BOWLING 3D", tag: "3D pro online lanes + CPU", badge: "3D", icon: Award, hoverAnim: "group-hover:rotate-12 group-hover:scale-125 group-hover:text-[var(--eb-lime)]" },
  { id: "golf3d", name: "PRO 3D GOLF ONLINE", tag: "3–12 holes per course across Goodwood, Zandvoort, LA, Tokyo & Florida", badge: "3D", icon: Flag, hoverAnim: "group-hover:-rotate-12 group-hover:scale-125 group-hover:text-[var(--eb-lime)]" },
  { id: "golf", name: "MINI GOLF ONLINE", tag: "9-hole live multiplayer race + custom balls", icon: Flag, hoverAnim: "group-hover:-rotate-12 group-hover:scale-125 group-hover:text-[var(--eb-lime)]" },
  { id: "roulette", name: "ROULETTE LIVE", tag: "multiplayer European table & draggable chips", icon: Disc, hoverAnim: "group-hover:rotate-180 group-hover:scale-110 group-hover:text-[var(--eb-lime)]" },
  { id: "pong", name: "PONG ONLINE", tag: "real-time multiplayer paddle duel", icon: Gamepad2, hoverAnim: "group-hover:scale-125 group-hover:-rotate-6 group-hover:text-[var(--eb-cyan)]" },
  { id: "pool", name: "8-BALL POOL ONLINE", tag: "online 1v1 8-ball duels & wagers", icon: CircleDot, hoverAnim: "group-hover:scale-125 group-hover:rotate-12 group-hover:text-[var(--eb-cyan)]" },
  { id: "bounty", name: "BOUNTY BOARD", tag: "hunt the win streaks", icon: Crosshair, hoverAnim: "group-hover:scale-125 group-hover:rotate-45 group-hover:text-[var(--eb-magenta)]" },
];

export default function Versus({ onLogin }: { onLogin: () => void }) {
  const { user } = useAuth();
  const { onlineCount, onlineUsers } = useOnlinePresence(user?.username, "versus");
  const [pick, setPick] = useState("battleships");
  const [browserOpen, setBrowserOpen] = useState(false);
  const [publicRooms, setPublicRooms] = useState<PublicRoomListing[]>(() => listPublicRooms());
  const [quickSeekers, setQuickSeekers] = useState<QuickSeekerListing[]>(() => listQuickSeekers());
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pendingJoin = usePendingLobbyJoin();

  const selectMode = (id: string, scroll = true) => {
    setPick(id);
    if (scroll) {
      requestAnimationFrame(() => {
        stageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  };

  useEffect(() => {
    const syncLists = () => {
      setPublicRooms(listPublicRooms());
      setQuickSeekers(listQuickSeekers());
    };
    syncLists();
    const unsubRooms = subscribePublicRooms(syncLists);
    const unsubSeekers = subscribeQuickSeekers(syncLists);
    const id = window.setInterval(syncLists, 4000);
    return () => {
      unsubRooms();
      unsubSeekers();
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    if (!pendingJoin?.game) return;
    if (MODES.some((m) => m.id === pendingJoin.game)) {
      selectMode(pendingJoin.game, true);
    }
  }, [pendingJoin]);

  return (
    <section className="eb-section" data-testid="section-versus">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
        <h2 className="eb-h2 mb-0">
          <Swords size={22} /> MULTIPLAYER
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-[var(--eb-line)] bg-[var(--eb-surface)] text-xs font-mono font-bold text-[var(--eb-lime)]"
            data-testid="versus-online-counter"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            {onlineCount} ONLINE NOW
          </span>
          <button
            type="button"
            className="eb-btn eb-btn-sm"
            onClick={() => setBrowserOpen(true)}
            data-testid="versus-room-browser-btn"
          >
            <Globe size={14} /> PUBLIC ROOMS &amp; QUICK MATCH
          </button>
        </div>
      </div>
      <p className="eb-section-sub">
        play real people online for coins &amp; rank points — create public or private rooms, invite friends, wait for
        the leader to start, or opt into a CPU stand-in after 15s.
      </p>

      {/* Live Online Players & Public Rooms Strip directly on Multiplayer page */}
      <div
        className="mb-4 p-3 border border-[var(--eb-line)] bg-[var(--eb-bg-soft)] space-y-2.5"
        data-testid="versus-live-activity"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-mono font-bold text-[var(--eb-cyan)] flex items-center gap-1.5">
            <Users size={13} /> WHO&apos;S ONLINE ({onlineCount})
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {onlineUsers.slice(0, 12).map((p, idx) => (
              <span
                key={`${p.username}-${idx}`}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 border border-[var(--eb-line)] bg-[var(--eb-surface)] text-[11px] font-mono text-white"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span>{p.username}</span>
                {p.username !== "Guest" && <RankBadge username={p.username} size="xs" />}
              </span>
            ))}
          </div>
        </div>

        {(quickSeekers.length > 0 || publicRooms.length > 0) ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1 border-t border-[var(--eb-line)]">
            {quickSeekers.map((s) => (
              <div
                key={`seeker-${s.game}-${s.roomCode}`}
                className="p-2 border border-[#facc15]/60 bg-[var(--eb-surface)] flex items-center justify-between gap-2 text-xs font-mono"
              >
                <div className="min-w-0">
                  <div className="text-[#facc15] font-bold flex items-center gap-1 text-[10px]">
                    <Radio size={11} className="animate-pulse" /> QUICK MATCH SEEKER
                  </div>
                  <div className="truncate font-bold text-white flex items-center gap-1">
                    <span>{s.username}</span>
                    <RankBadge username={s.username} size="xs" />
                  </div>
                  <div className="text-[10px] eb-muted">
                    {s.gameLabel} · Code <b>{s.roomCode}</b>
                  </div>
                </div>
                <button
                  type="button"
                  className="eb-btn eb-btn-sm shrink-0"
                  onClick={() => {
                    selectMode(s.game, true);
                    setTimeout(() => triggerLobbyJoin(s.game, s.roomCode), 50);
                  }}
                >
                  <Play size={11} /> MATCH
                </button>
              </div>
            ))}
            {publicRooms.map((r) => (
              <div
                key={`pub-${r.game}-${r.code}`}
                className="p-2 border border-[var(--eb-lime)]/60 bg-[var(--eb-surface)] flex items-center justify-between gap-2 text-xs font-mono"
              >
                <div className="min-w-0">
                  <div className="text-[var(--eb-lime)] font-bold text-[10px]">
                    OPEN PUBLIC ROOM ({r.players}/{r.maxPlayers})
                  </div>
                  <div className="truncate font-bold text-white flex items-center gap-1">
                    <span>{r.hostUsername}</span>
                    <RankBadge username={r.hostUsername} size="xs" />
                  </div>
                  <div className="text-[10px] eb-muted truncate">
                    {r.label} · <b>{r.code}</b>
                  </div>
                </div>
                <button
                  type="button"
                  className="eb-btn eb-btn-sm shrink-0"
                  onClick={() => {
                    selectMode(r.game, true);
                    setTimeout(() => triggerLobbyJoin(r.game, r.code), 50);
                  }}
                >
                  <Play size={11} /> JOIN
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-[11px] font-mono eb-muted pt-1 border-t border-[var(--eb-line)]">
            No public rooms open right now — pick any game below to start a Public Lobby or Quick Match!
          </div>
        )}
      </div>

      <div className="eb-game-picker" data-testid="versus-picker">
        {MODES.map(({ id, name, tag, badge, icon: Icon, hoverAnim }) => (
          <button
            key={id}
            className={`eb-pick group ${pick === id ? "on" : ""}`}
            onClick={() => selectMode(id, true)}
            data-testid={`vs-pick-${id}`}
          >
            <div className="flex items-center justify-between w-full gap-2">
              <span className="eb-pick-name flex items-center gap-2">
                <Icon
                  size={16}
                  className={`shrink-0 transition-transform duration-200 ${hoverAnim}`}
                />
                <span>{name}</span>
              </span>
              {badge && (
                <span
                  className="eb-tag font-bold"
                  style={{ color: "var(--eb-cyan)", borderColor: "var(--eb-cyan)" }}
                >
                  {badge}
                </span>
              )}
            </div>
            <small>{tag}</small>
          </button>
        ))}
      </div>
      <div ref={stageRef} className="scroll-mt-24">
        <FullscreenStage testid="versus-stage">
          <div className="eb-game-stage">
            {pick === "prophunt" && <PropHunt3D onLogin={onLogin} initialNetMode="online" />}
            {pick === "pinpoint" && <OnlinePinpoint onLogin={onLogin} />}
            {pick === "stumbl" && <StumblRush onLogin={onLogin} />}
            {pick === "chess" && <OnlineChess onLogin={onLogin} />}
            {pick === "royale3d" && <OnlineRoyale3D onLogin={onLogin} />}
            {pick === "battleships" && <Battleships onLogin={onLogin} />}
            {pick === "dragrace" && <OnlineDragRace onLogin={onLogin} />}
            {pick === "bowling" && <OnlineBowling onLogin={onLogin} />}
            {pick === "golf3d" && <OnlineGolf3D onLogin={onLogin} />}
            {pick === "golf" && <OnlineMiniGolf onLogin={onLogin} />}
            {pick === "roulette" && <Roulette onLogin={onLogin} initialMultiplayer />}
            {pick === "pong" && <OnlinePong onLogin={onLogin} />}
            {pick === "pool" && <OnlinePool onLogin={onLogin} />}
            {pick === "bounty" && <BountyBoard />}
          </div>
        </FullscreenStage>
      </div>
      <RoomBrowserModal
        open={browserOpen}
        onClose={() => setBrowserOpen(false)}
        onJoinPublicRoom={(room) => {
          selectMode(room.game, true);
          setTimeout(() => triggerLobbyJoin(room.game, room.code), 50);
        }}
        onJoinQuickSeeker={(seeker) => {
          selectMode(seeker.game, true);
          setTimeout(() => triggerLobbyJoin(seeker.game, seeker.roomCode), 50);
        }}
      />
    </section>
  );
}

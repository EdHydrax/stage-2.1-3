import React, { useEffect, useState } from "react";
import { Globe, Play, Radio, RefreshCw, Users, X } from "lucide-react";
import {
  listPublicRooms,
  listQuickSeekers,
  subscribePublicRooms,
  subscribeQuickSeekers,
  type PublicRoomListing,
  type QuickSeekerListing,
} from "@/lib/lobbyInvites";
import RankBadge from "@/components/RankBadge";

export default function RoomBrowserModal({
  open,
  onClose,
  onJoinPublicRoom,
  onJoinQuickSeeker,
}: {
  open: boolean;
  onClose: () => void;
  onJoinPublicRoom: (room: PublicRoomListing) => void;
  onJoinQuickSeeker: (seeker: QuickSeekerListing) => void;
}) {
  const [rooms, setRooms] = useState<PublicRoomListing[]>(() => listPublicRooms());
  const [seekers, setSeekers] = useState<QuickSeekerListing[]>(() => listQuickSeekers());

  const refresh = () => {
    setRooms(listPublicRooms());
    setSeekers(listQuickSeekers());
  };

  useEffect(() => {
    if (!open) return;
    refresh();
    const unsubRooms = subscribePublicRooms(refresh);
    const unsubSeekers = subscribeQuickSeekers(refresh);
    const id = window.setInterval(refresh, 4000);
    return () => {
      unsubRooms();
      unsubSeekers();
      window.clearInterval(id);
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-[130]"
      onClick={onClose}
      data-testid="room-browser-modal"
    >
      <div
        className="w-full max-w-2xl border-2 border-[var(--eb-cyan)] bg-[var(--eb-surface,#11131a)] p-5 space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--eb-line)] pb-2.5">
          <div className="flex items-center gap-2 text-sm font-mono font-bold text-[var(--eb-cyan)]">
            <Globe size={16} /> PUBLIC ROOMS &amp; QUICK MATCH BROWSER
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={refresh}
              className="eb-mini-btn"
              title="Refresh rooms & seekers"
            >
              <RefreshCw size={12} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="eb-icon"
              aria-label="Close room browser"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Active Quick Match Seekers */}
        <div className="space-y-2">
          <div className="text-xs font-mono font-bold text-[#facc15] flex items-center gap-1.5">
            <Radio size={13} className="animate-pulse" /> PLAYERS LOOKING FOR QUICK MATCH ({seekers.length})
          </div>
          {seekers.length === 0 ? (
            <div className="p-3 border border-[var(--eb-line)] bg-[var(--eb-bg-soft)] text-xs font-mono eb-muted">
              No one is currently waiting in Quick Match. Click Quick Match in any game to appear here!
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-2">
              {seekers.map((s) => (
                <div
                  key={`${s.game}-${s.roomCode}`}
                  className="p-2.5 border border-[#facc15]/60 bg-[var(--eb-bg-soft)] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-white truncate">
                      <span>{s.username}</span>
                      <RankBadge username={s.username} size="xs" />
                    </div>
                    <div className="text-[11px] font-mono eb-muted">
                      {s.gameLabel} · Code <b>{s.roomCode}</b>
                      {s.wager ? ` · ${s.wager}c wager` : ""}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="eb-btn eb-btn-sm shrink-0"
                    onClick={() => {
                      onJoinQuickSeeker(s);
                      onClose();
                    }}
                  >
                    <Play size={11} /> JOIN
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Public Rooms Only */}
        <div className="space-y-2">
          <div className="text-xs font-mono font-bold text-[var(--eb-lime)] flex items-center gap-1.5">
            <Users size={13} /> OPEN PUBLIC ROOMS ({rooms.length})
          </div>
          {rooms.length === 0 ? (
            <div className="p-3 border border-[var(--eb-line)] bg-[var(--eb-bg-soft)] text-xs font-mono eb-muted">
              No public rooms open right now. Private rooms stay hidden unless you receive a room code!
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-2">
              {rooms.map((r) => (
                <div
                  key={`${r.game}-${r.code}`}
                  className="p-2.5 border border-[var(--eb-lime)]/60 bg-[var(--eb-bg-soft)] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-white truncate">
                      <span>{r.hostUsername}</span>
                      <RankBadge username={r.hostUsername} size="xs" />
                    </div>
                    <div className="text-[11px] font-mono eb-muted truncate">
                      {r.label} · {r.players}/{r.maxPlayers} players · <b>{r.code}</b>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="eb-btn eb-btn-sm shrink-0"
                    onClick={() => {
                      onJoinPublicRoom(r);
                      onClose();
                    }}
                  >
                    <Play size={11} /> JOIN
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

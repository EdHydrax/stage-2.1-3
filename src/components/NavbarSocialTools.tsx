import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  Check,
  Gamepad2,
  MessageSquare,
  Play,
  Send,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  getDirectMessages,
  getSocialOverview,
  respondFriendRequest,
  sendDirectMessage,
  sendFriendRequest,
} from "@/lib/api";
import { AvatarIcon } from "@/lib/avatars";
import {
  encodeLobbyInvite,
  isInviteSeen,
  markInviteSeen,
  parseLobbyInvite,
  triggerLobbyJoin,
  type LobbyInvitePayload,
} from "@/lib/lobbyInvites";
import { useOnlinePresence } from "@/lib/presence";
import RankBadge from "@/components/RankBadge";
import { toast } from "@/components/ui/sonner";

interface FriendItem {
  id: string;
  username: string;
  avatar?: string;
  level?: number;
  online_wins?: number;
  unread_count?: number;
  last_message?: {
    id: string;
    from_id: string;
    body: string;
    created_at: string;
  } | null;
}

interface IncomingReq {
  id: string;
  from?: { id: string; username: string; avatar?: string; level?: number };
}

interface InviteItem extends LobbyInvitePayload {
  friendId: string;
}

export default function NavbarSocialTools({
  activeTab,
  onNavigateVersus,
  onNavigateSocial,
  onAccount,
}: {
  activeTab: string;
  onNavigateVersus: () => void;
  onNavigateSocial: () => void;
  onAccount: () => void;
}) {
  const { user } = useAuth();
  const { onlineCount, isOnline } = useOnlinePresence(user?.username, activeTab);

  const [openMenu, setOpenMenu] = useState<"none" | "friends" | "notifications">("none");
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [incoming, setIncoming] = useState<IncomingReq[]>([]);
  const [invites, setInvites] = useState<InviteItem[]>([]);
  const [addUsername, setAddUsername] = useState("");
  const [adding, setAdding] = useState(false);

  // Quick DM composer inside Friends drawer
  const [chatFriend, setChatFriend] = useState<FriendItem | null>(null);
  const [chatMessages, setChatMessages] = useState<Array<{ id: string; from_id: string; body: string }>>([]);
  const [chatDraft, setChatDraft] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);

  const pollSocial = useCallback(async () => {
    if (!user) {
      setFriends([]);
      setIncoming([]);
      setInvites([]);
      return;
    }
    try {
      const overview = await getSocialOverview();
      const fList: FriendItem[] = Array.isArray(overview?.friends) ? overview.friends : [];
      const reqList: IncomingReq[] = Array.isArray(overview?.incoming_requests)
        ? overview.incoming_requests
        : [];
      setFriends(fList);
      setIncoming(reqList);

      const now = Date.now();
      const foundInvites: InviteItem[] = [];
      for (const f of fList) {
        if (f.last_message && f.last_message.from_id !== user.id) {
          const parsed = parseLobbyInvite(f.last_message.body);
          if (parsed && !isInviteSeen(parsed.id) && now - (parsed.createdAt || 0) < 20 * 60 * 1000) {
            foundInvites.push({ ...parsed, friendId: f.id });
          }
        }
      }
      setInvites(foundInvites);
    } catch {
      // silent poll
    }
  }, [user]);

  useEffect(() => {
    pollSocial();
    const id = window.setInterval(pollSocial, 8000);
    return () => window.clearInterval(id);
  }, [pollSocial]);

  useEffect(() => {
    if (!chatFriend || !user) return;
    getDirectMessages(chatFriend.id)
      .then((d) => setChatMessages(Array.isArray(d?.messages) ? d.messages.slice(-12) : []))
      .catch(() => {});
  }, [chatFriend, user]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpenMenu("none");
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const unreadMessagesCount = friends.reduce((acc, f) => acc + (f.unread_count || 0), 0);
  const notificationCount = incoming.length + invites.length + unreadMessagesCount;
  const onlineFriendsCount = friends.filter((f) => isOnline(f.username)).length;

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = addUsername.trim();
    if (!target) return;
    setAdding(true);
    try {
      const res = await sendFriendRequest({ username: target });
      toast.success(res?.message || `Friend request sent to ${target}`);
      setAddUsername("");
      pollSocial();
    } catch (err: any) {
      toast.error(err?.message || "Could not send friend request.");
    }
    setAdding(false);
  };

  const handleRespondReq = async (reqId: string, action: "accept" | "decline") => {
    try {
      await respondFriendRequest(reqId, action);
      toast.success(action === "accept" ? "Friend request accepted!" : "Friend request declined.");
      pollSocial();
    } catch (err: any) {
      toast.error(err?.message || "Action failed.");
    }
  };

  const handleInviteFriend = async (friend: FriendItem) => {
    if (!user) return;
    const code = Math.random().toString(36).slice(2, 7).toUpperCase();
    try {
      const body = encodeLobbyInvite({
        game: "chess",
        gameLabel: "Multiplayer Room",
        code,
        fromUsername: user.username,
        visibility: "private",
      });
      await sendDirectMessage(friend.id, body);
      toast.success(`Sent multiplayer invite (${code}) to ${friend.username}!`);
      setOpenMenu("none");
      onNavigateVersus();
      setTimeout(() => triggerLobbyJoin("chess", code), 60);
    } catch (err: any) {
      toast.error(err?.message || "Could not send invite.");
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatFriend || !chatDraft.trim() || sendingMsg) return;
    setSendingMsg(true);
    try {
      const res = await sendDirectMessage(chatFriend.id, chatDraft.trim());
      setChatDraft("");
      if (res?.message) {
        setChatMessages((prev) => [...prev.slice(-11), res.message]);
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to send message.");
    }
    setSendingMsg(false);
  };

  return (
    <div ref={containerRef} className="relative flex items-center gap-1.5">
      {/* Quick Friends Button */}
      <button
        type="button"
        onClick={() => setOpenMenu((m) => (m === "friends" ? "none" : "friends"))}
        className={`eb-sound relative ${openMenu === "friends" ? "on" : ""}`}
        title="Friends — add, invite & message"
        aria-label="Friends menu"
        data-testid="nav-friends-btn"
      >
        <Users size={15} />
        {onlineFriendsCount > 0 && (
          <span className="absolute -top-1 -right-1 px-1 min-w-[14px] h-[14px] rounded-full bg-emerald-500 text-black text-[9px] font-black flex items-center justify-center">
            {onlineFriendsCount}
          </span>
        )}
      </button>

      {/* Notification Centre Button right beside Friends */}
      <button
        type="button"
        onClick={() => setOpenMenu((m) => (m === "notifications" ? "none" : "notifications"))}
        className={`eb-sound relative ${openMenu === "notifications" ? "on" : ""}`}
        title="Notification Centre — invites, friend requests & messages"
        aria-label="Notification Centre"
        data-testid="nav-notifications-btn"
      >
        <Bell size={15} />
        {notificationCount > 0 && (
          <span className="absolute -top-1 -right-1 px-1 min-w-[14px] h-[14px] rounded-full bg-[#ff2fb9] text-white text-[9px] font-black flex items-center justify-center">
            {notificationCount}
          </span>
        )}
      </button>

      {/* Friends Popover */}
      {openMenu === "friends" && (
        <div
          className="fixed sm:absolute right-2 sm:right-0 top-14 sm:top-full sm:mt-2 w-[320px] max-w-[94vw] border-2 border-[var(--eb-cyan)] bg-[var(--eb-surface,#11131a)] p-3 shadow-2xl space-y-2.5 z-[120]"
          data-testid="nav-friends-popover"
        >
          <div className="flex items-center justify-between border-b border-[var(--eb-line)] pb-2">
            <span className="text-xs font-mono font-bold text-[var(--eb-cyan)] flex items-center gap-1.5">
              <Users size={13} /> FRIENDS ({friends.length} · {onlineFriendsCount} ONLINE)
            </span>
            <button
              type="button"
              onClick={() => setOpenMenu("none")}
              className="text-slate-400 hover:text-white bg-transparent border-0 p-0 cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>

          {!user ? (
            <div className="text-center py-3 space-y-2">
              <div className="text-xs font-mono eb-muted">Sign in to add, invite & message friends.</div>
              <button
                type="button"
                className="eb-btn eb-btn-sm"
                onClick={() => {
                  setOpenMenu("none");
                  onAccount();
                }}
              >
                SIGN IN
              </button>
            </div>
          ) : (
            <>
              <form onSubmit={handleAddFriend} className="flex gap-1.5">
                <input
                  className="eb-field eb-field-sm flex-1"
                  placeholder="Add friend by username..."
                  value={addUsername}
                  onChange={(e) => setAddUsername(e.target.value)}
                  data-testid="nav-add-friend-input"
                />
                <button
                  type="submit"
                  disabled={adding || !addUsername.trim()}
                  className="eb-btn eb-btn-sm shrink-0"
                  title="Send friend request"
                >
                  <UserPlus size={12} /> ADD
                </button>
              </form>

              {chatFriend ? (
                <div className="space-y-2 border border-[var(--eb-line)] bg-[var(--eb-bg-soft)] p-2">
                  <div className="flex items-center justify-between text-xs font-mono border-b border-[var(--eb-line)] pb-1">
                    <span className="font-bold flex items-center gap-1.5">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          isOnline(chatFriend.username) ? "bg-emerald-400" : "bg-slate-500"
                        }`}
                      />
                      {chatFriend.username}
                    </span>
                    <button
                      type="button"
                      onClick={() => setChatFriend(null)}
                      className="text-[10px] text-[var(--eb-cyan)] bg-transparent border-0 cursor-pointer"
                    >
                      BACK
                    </button>
                  </div>
                  <div className="max-h-36 overflow-y-auto space-y-1 text-xs font-mono">
                    {chatMessages.length === 0 ? (
                      <div className="text-[11px] eb-muted py-2 text-center">No recent messages.</div>
                    ) : (
                      chatMessages.map((m) => (
                        <div
                          key={m.id}
                          className={`px-2 py-1 rounded ${
                            m.from_id === user.id
                              ? "bg-[var(--eb-cyan)]/15 text-right ml-4"
                              : "bg-white/5 mr-4"
                          }`}
                        >
                          {parseLobbyInvite(m.body) ? "🎮 Sent a lobby invite" : m.body}
                        </div>
                      ))
                    )}
                  </div>
                  <form onSubmit={handleSendChat} className="flex gap-1.5">
                    <input
                      className="eb-field eb-field-sm flex-1"
                      placeholder="Message..."
                      value={chatDraft}
                      onChange={(e) => setChatDraft(e.target.value)}
                    />
                    <button type="submit" disabled={sendingMsg} className="eb-btn eb-btn-sm">
                      <Send size={11} />
                    </button>
                  </form>
                </div>
              ) : (
                <div className="max-h-60 overflow-y-auto space-y-1.5">
                  {friends.length === 0 ? (
                    <div className="text-xs font-mono eb-muted py-3 text-center">
                      No friends yet. Type a username above!
                    </div>
                  ) : (
                    friends.map((f) => {
                      const online = isOnline(f.username);
                      return (
                        <div
                          key={f.id}
                          className="flex items-center justify-between gap-2 p-1.5 border border-[var(--eb-line)] bg-[var(--eb-bg-soft)]"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="relative shrink-0">
                              <AvatarIcon name={f.avatar} size={18} />
                              <span
                                className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-black ${
                                  online ? "bg-emerald-400" : "bg-slate-500"
                                }`}
                                title={online ? "Online" : "Offline"}
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold truncate flex items-center gap-1">
                                <span>{f.username}</span>
                                <RankBadge username={f.username} fallbackWins={f.online_wins || 0} size="xs" />
                              </div>
                              <div className="text-[10px] font-mono eb-muted">
                                {online ? "Online now" : "Offline"}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleInviteFriend(f)}
                              className="eb-mini-btn"
                              title="Invite to Multiplayer"
                            >
                              <Gamepad2 size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setChatFriend(f)}
                              className="eb-mini-btn relative"
                              title="Message friend"
                            >
                              <MessageSquare size={12} />
                              {(f.unread_count || 0) > 0 && (
                                <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-[#ff2fb9]" />
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              <button
                type="button"
                className="eb-toggle w-full justify-center text-[11px]"
                onClick={() => {
                  setOpenMenu("none");
                  onNavigateSocial();
                }}
              >
                OPEN FULL SOCIAL HUB
              </button>
            </>
          )}
        </div>
      )}

      {/* Notification Centre Popover */}
      {openMenu === "notifications" && (
        <div
          className="fixed sm:absolute right-2 sm:right-0 top-14 sm:top-full sm:mt-2 w-[330px] max-w-[94vw] border-2 border-[#ff2fb9] bg-[var(--eb-surface,#11131a)] p-3 shadow-2xl space-y-2.5 z-[120]"
          data-testid="nav-notifications-popover"
        >
          <div className="flex items-center justify-between border-b border-[var(--eb-line)] pb-2">
            <span className="text-xs font-mono font-bold text-[#ff2fb9] flex items-center gap-1.5">
              <Bell size={13} /> NOTIFICATION CENTRE ({notificationCount})
            </span>
            <button
              type="button"
              onClick={() => setOpenMenu("none")}
              className="text-slate-400 hover:text-white bg-transparent border-0 p-0 cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>

          {!user ? (
            <div className="text-xs font-mono eb-muted py-3 text-center">
              Sign in to receive game invites, friend requests & messages.
            </div>
          ) : notificationCount === 0 ? (
            <div className="text-xs font-mono eb-muted py-4 text-center">
              All caught up! No pending invites or friend requests.
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto space-y-2">
              {invites.map((inv) => (
                <div
                  key={inv.id}
                  className="p-2 border border-[var(--eb-lime)] bg-[var(--eb-lime)]/10 space-y-1.5 text-xs font-mono"
                >
                  <div className="font-bold text-[var(--eb-lime)] flex items-center gap-1">
                    <Gamepad2 size={12} /> GAME INVITE FROM {inv.fromUsername.toUpperCase()}
                  </div>
                  <div className="text-slate-200">
                    {inv.gameLabel} · Code <b>{inv.code}</b>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      className="eb-btn eb-btn-sm flex-1 justify-center"
                      onClick={() => {
                        markInviteSeen(inv.id);
                        setInvites((p) => p.filter((x) => x.id !== inv.id));
                        setOpenMenu("none");
                        onNavigateVersus();
                        setTimeout(() => triggerLobbyJoin(inv.game, inv.code), 50);
                      }}
                    >
                      <Play size={11} /> JOIN
                    </button>
                    <button
                      type="button"
                      className="eb-toggle text-[10px]"
                      onClick={() => {
                        markInviteSeen(inv.id);
                        setInvites((p) => p.filter((x) => x.id !== inv.id));
                      }}
                    >
                      DISMISS
                    </button>
                  </div>
                </div>
              ))}

              {incoming.map((req) => (
                <div
                  key={req.id}
                  className="p-2 border border-[var(--eb-cyan)] bg-[var(--eb-cyan)]/10 flex items-center justify-between gap-2 text-xs font-mono"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">
                      {req.from?.username || "Player"}
                    </div>
                    <div className="text-[10px] eb-muted">Friend request</div>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <button
                      type="button"
                      className="eb-mini-btn on"
                      onClick={() => handleRespondReq(req.id, "accept")}
                      title="Accept friend request"
                    >
                      <Check size={12} />
                    </button>
                    <button
                      type="button"
                      className="eb-mini-btn on-red"
                      onClick={() => handleRespondReq(req.id, "decline")}
                      title="Decline friend request"
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>
              ))}

              {friends
                .filter((f) => (f.unread_count || 0) > 0)
                .map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setChatFriend(f);
                      setOpenMenu("friends");
                    }}
                    className="w-full p-2 border border-[var(--eb-line)] bg-[var(--eb-bg-soft)] flex items-center justify-between gap-2 text-xs font-mono text-left cursor-pointer hover:border-[var(--eb-cyan)]"
                  >
                    <span className="truncate">
                      <b>{f.username}</b> sent {f.unread_count} unread message{(f.unread_count || 0) > 1 ? "s" : ""}
                    </span>
                    <MessageSquare size={12} className="text-[var(--eb-cyan)] shrink-0" />
                  </button>
                ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

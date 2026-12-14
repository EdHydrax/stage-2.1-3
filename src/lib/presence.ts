import { useEffect, useSyncExternalStore } from "react";
import { api } from "@/lib/api";

const STORAGE_KEY = "eb_online_presence_v1";
const CHANNEL_NAME = "eb_online_presence_bc";
const STALE_MS = 35_000;

export interface PresencePeer {
  username: string;
  lastSeen: number;
  tab?: string;
}

type PresenceMap = Record<string, PresencePeer>;

const subs = new Set<() => void>();
let bc: BroadcastChannel | null = null;
let serverOnlineEstimate = 0;

function readMap(): PresenceMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as PresenceMap) : {};
    const now = Date.now();
    const cleaned: PresenceMap = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v && now - v.lastSeen < STALE_MS) cleaned[k] = v;
    }
    return cleaned;
  } catch {
    return {};
  }
}

let mapCache: PresenceMap = typeof window !== "undefined" ? readMap() : {};

function emit() {
  subs.forEach((fn) => fn());
}

function writeMap(next: PresenceMap, broadcast = true) {
  mapCache = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  if (broadcast && bc) {
    try {
      bc.postMessage({ type: "presence", map: next });
    } catch {
      // ignore
    }
  }
  emit();
}

export function heartbeatPresence(username?: string | null, tab?: string) {
  const clean = (username || "").trim();
  const key = clean ? clean.toLowerCase() : `guest_${getGuestTabId()}`;
  const current = readMap();
  current[key] = {
    username: clean || "Guest",
    lastSeen: Date.now(),
    tab,
  };
  writeMap(current, true);
}

let guestTabId = "";
function getGuestTabId() {
  if (!guestTabId) {
    guestTabId = Math.random().toString(36).slice(2, 8);
  }
  return guestTabId;
}

if (typeof window !== "undefined") {
  try {
    bc = new BroadcastChannel(CHANNEL_NAME);
    bc.onmessage = (ev) => {
      if (ev.data?.type === "presence" && ev.data?.map) {
        const now = Date.now();
        const merged = { ...readMap(), ...(ev.data.map as PresenceMap) };
        for (const k of Object.keys(merged)) {
          if (now - merged[k].lastSeen >= STALE_MS) delete merged[k];
        }
        mapCache = merged;
        emit();
      }
    };
  } catch {
    // ignore
  }
  window.addEventListener("storage", (ev) => {
    if (ev.key === STORAGE_KEY) {
      mapCache = readMap();
      emit();
    }
  });
}

export function isUserOnline(username?: string | null): boolean {
  if (!username) return false;
  const rec = mapCache[username.trim().toLowerCase()];
  return Boolean(rec && Date.now() - rec.lastSeen < STALE_MS);
}

export function useOnlinePresence(username?: string | null, activeTab?: string) {
  useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    () => `${Object.keys(mapCache).length}:${serverOnlineEstimate}:${Object.values(mapCache).map((p) => p.lastSeen).join(",")}`
  );

  useEffect(() => {
    heartbeatPresence(username, activeTab);
    const id = window.setInterval(() => heartbeatPresence(username, activeTab), 10_000);
    return () => window.clearInterval(id);
  }, [username, activeTab]);

  useEffect(() => {
    let alive = true;
    const pull = () => {
      api("/versus/stats", { auth: false })
        .then((d: any) => {
          if (!alive) return;
          const n = Number(d?.online_players ?? d?.active_players ?? d?.players_online ?? 0);
          if (Number.isFinite(n) && n >= 0) {
            serverOnlineEstimate = n;
            emit();
          }
        })
        .catch(() => {});
    };
    pull();
    const id = window.setInterval(pull, 20_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  const peers = Object.values(mapCache).filter((p) => Date.now() - p.lastSeen < STALE_MS);
  const onlineCount = Math.max(peers.length, serverOnlineEstimate, 1);

  return {
    onlineCount,
    onlineUsers: peers,
    isOnline: isUserOnline,
  };
}

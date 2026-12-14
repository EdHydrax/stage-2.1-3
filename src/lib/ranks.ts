import { useSyncExternalStore } from "react";

export type RankTier =
  | "Bronze"
  | "Silver"
  | "Gold"
  | "Platinum"
  | "Diamond"
  | "Emerald"
  | "Super";

export interface RankTierDef {
  tier: RankTier;
  minRp: number;
  color: string;
  bg: string;
  border: string;
  winGain: number;
  lossDrop: number;
}

export const RANK_TIERS: RankTierDef[] = [
  { tier: "Bronze", minRp: 0, color: "#d97706", bg: "rgba(217,119,6,0.14)", border: "#d97706", winGain: 28, lossDrop: 10 },
  { tier: "Silver", minRp: 100, color: "#cbd5e1", bg: "rgba(203,213,225,0.14)", border: "#94a3b8", winGain: 24, lossDrop: 14 },
  { tier: "Gold", minRp: 260, color: "#facc15", bg: "rgba(250,204,21,0.15)", border: "#eab308", winGain: 20, lossDrop: 17 },
  { tier: "Platinum", minRp: 480, color: "#38bdf8", bg: "rgba(56,189,248,0.15)", border: "#0ea5e9", winGain: 16, lossDrop: 20 },
  { tier: "Diamond", minRp: 780, color: "#a855f7", bg: "rgba(168,85,247,0.16)", border: "#9333ea", winGain: 13, lossDrop: 23 },
  { tier: "Emerald", minRp: 1180, color: "#10b981", bg: "rgba(16,185,129,0.16)", border: "#059669", winGain: 10, lossDrop: 26 },
  { tier: "Super", minRp: 1700, color: "#ff2fb9", bg: "rgba(255,47,185,0.18)", border: "#ff2fb9", winGain: 8, lossDrop: 30 },
];

export interface PlayerRankRecord {
  username: string;
  rp: number;
  wins: number;
  losses: number;
  forcedTier?: RankTier | null;
  updatedAt: number;
}

const STORAGE_KEY = "eb_overall_online_ranks_v1";
const CHANNEL_NAME = "eb_overall_online_ranks_bc";

type RankStoreMap = Record<string, PlayerRankRecord>;

const subs = new Set<() => void>();
let bc: BroadcastChannel | null = null;

function normKey(username: string): string {
  return username.trim().toLowerCase();
}

function loadStore(): RankStoreMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as RankStoreMap) : {};
  } catch {
    return {};
  }
}

let cache: RankStoreMap = loadStore();

function saveStore(next: RankStoreMap, broadcast = true) {
  cache = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  if (broadcast && bc) {
    try {
      bc.postMessage({ type: "sync", data: next });
    } catch {
      // ignore
    }
  }
  subs.forEach((fn) => fn());
}

if (typeof window !== "undefined") {
  try {
    bc = new BroadcastChannel(CHANNEL_NAME);
    bc.onmessage = (ev) => {
      if (ev.data?.type === "sync" && ev.data?.data) {
        cache = ev.data.data;
        subs.forEach((fn) => fn());
      }
    };
  } catch {
    // ignore
  }
  window.addEventListener("storage", (ev) => {
    if (ev.key === STORAGE_KEY) {
      cache = loadStore();
      subs.forEach((fn) => fn());
    }
  });
}

export function useRankStore(): RankStoreMap {
  return useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    () => cache
  );
}

export function getTierDefForRp(rp: number): RankTierDef {
  let out = RANK_TIERS[0];
  for (const t of RANK_TIERS) {
    if (rp >= t.minRp) out = t;
  }
  return out;
}

export function getTierDef(tier: RankTier): RankTierDef {
  return RANK_TIERS.find((t) => t.tier === tier) || RANK_TIERS[0];
}

export function getNextTierDef(tier: RankTier): RankTierDef | null {
  const idx = RANK_TIERS.findIndex((t) => t.tier === tier);
  if (idx < 0 || idx >= RANK_TIERS.length - 1) return null;
  return RANK_TIERS[idx + 1];
}

export interface ResolvedPlayerRank {
  username: string;
  tier: RankTier;
  def: RankTierDef;
  rp: number;
  wins: number;
  losses: number;
  nextTier: RankTierDef | null;
  progressPct: number;
  forcedTier?: RankTier | null;
}

export function resolveRankFromData(rec?: PlayerRankRecord | null, fallbackWins = 0, username = "Player"): ResolvedPlayerRank {
  const baseRp = rec ? rec.rp : Math.max(0, Math.round(fallbackWins * 24));
  const def = rec?.forcedTier ? getTierDef(rec.forcedTier) : getTierDefForRp(baseRp);
  const next = getNextTierDef(def.tier);
  let progressPct = 100;
  if (next) {
    const span = Math.max(1, next.minRp - def.minRp);
    progressPct = Math.max(0, Math.min(100, Math.round(((baseRp - def.minRp) / span) * 100)));
  }
  return {
    username: rec?.username || username,
    tier: def.tier,
    def,
    rp: baseRp,
    wins: rec?.wins ?? fallbackWins,
    losses: rec?.losses ?? 0,
    nextTier: next,
    progressPct,
    forcedTier: rec?.forcedTier ?? null,
  };
}

export function getPlayerRank(username?: string | null, fallbackWins = 0): ResolvedPlayerRank {
  const name = (username || "Player").trim() || "Player";
  const key = normKey(name);
  const rec = cache[key];
  return resolveRankFromData(rec, fallbackWins, name);
}

export function recordRankMatch(username: string | undefined | null, won: boolean): ResolvedPlayerRank | null {
  const name = (username || "").trim();
  if (!name || name.toLowerCase() === "player" || name.toLowerCase() === "guest") return null;
  const key = normKey(name);
  const prev = cache[key] || { username: name, rp: 0, wins: 0, losses: 0, updatedAt: Date.now() };
  const curDef = getTierDefForRp(prev.rp);
  const delta = won ? curDef.winGain : -curDef.lossDrop;
  const nextRp = Math.max(0, prev.rp + delta);
  const nextRec: PlayerRankRecord = {
    username: prev.username || name,
    rp: nextRp,
    wins: prev.wins + (won ? 1 : 0),
    losses: prev.losses + (won ? 0 : 1),
    forcedTier: prev.forcedTier ?? null,
    updatedAt: Date.now(),
  };
  saveStore({ ...cache, [key]: nextRec });
  return resolveRankFromData(nextRec, nextRec.wins, name);
}

export function adminSetPlayerRankTier(username: string, tier: RankTier, resetForced = false) {
  const name = username.trim();
  if (!name) return;
  const key = normKey(name);
  const def = getTierDef(tier);
  const prev = cache[key] || { username: name, rp: def.minRp, wins: 0, losses: 0, updatedAt: Date.now() };
  const nextRec: PlayerRankRecord = {
    ...prev,
    username: name,
    rp: def.minRp,
    forcedTier: resetForced ? null : tier,
    updatedAt: Date.now(),
  };
  saveStore({ ...cache, [key]: nextRec });
}

export function adminSetPlayerRp(username: string, rp: number) {
  const name = username.trim();
  if (!name) return;
  const key = normKey(name);
  const cleanRp = Math.max(0, Math.round(rp));
  const prev = cache[key] || { username: name, rp: cleanRp, wins: 0, losses: 0, updatedAt: Date.now() };
  const nextRec: PlayerRankRecord = {
    ...prev,
    username: name,
    rp: cleanRp,
    forcedTier: null,
    updatedAt: Date.now(),
  };
  saveStore({ ...cache, [key]: nextRec });
}

export function listAllRankedPlayers(): ResolvedPlayerRank[] {
  return Object.values(cache)
    .map((r) => resolveRankFromData(r, r.wins, r.username))
    .sort((a, b) => b.rp - a.rp);
}

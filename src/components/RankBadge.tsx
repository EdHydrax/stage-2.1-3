import React from "react";
import { Award, Crown, Diamond, Gem, Shield, Sparkles, Trophy } from "lucide-react";
import { getPlayerRank, useRankStore, type RankTier } from "@/lib/ranks";

const TIER_ICONS: Record<RankTier, React.ComponentType<{ size?: number; className?: string }>> = {
  Bronze: Shield,
  Silver: Shield,
  Gold: Award,
  Platinum: Trophy,
  Diamond: Diamond,
  Emerald: Gem,
  Super: Crown,
};

export default function RankBadge({
  username,
  fallbackWins = 0,
  size = "sm",
  showRp = false,
  testid,
}: {
  username?: string | null;
  fallbackWins?: number;
  size?: "xs" | "sm" | "md";
  showRp?: boolean;
  testid?: string;
}) {
  useRankStore();
  const resolved = getPlayerRank(username, fallbackWins);
  const Icon = TIER_ICONS[resolved.tier] || Sparkles;
  const pad =
    size === "xs"
      ? "px-1.5 py-0.5 text-[10px]"
      : size === "md"
      ? "px-2.5 py-1 text-xs"
      : "px-2 py-0.5 text-[11px]";
  const iconSz = size === "xs" ? 10 : size === "md" ? 13 : 11;

  return (
    <span
      data-testid={testid}
      title={`${resolved.tier} Rank · ${resolved.rp} RP (${resolved.wins}W / ${resolved.losses}L)`}
      className={`inline-flex items-center gap-1 font-mono font-bold uppercase tracking-wide border rounded ${pad}`}
      style={{
        color: resolved.def.color,
        background: resolved.def.bg,
        borderColor: resolved.def.border,
      }}
    >
      <Icon size={iconSz} />
      <span>{resolved.tier}</span>
      {showRp && <span className="opacity-80">· {resolved.rp} RP</span>}
    </span>
  );
}

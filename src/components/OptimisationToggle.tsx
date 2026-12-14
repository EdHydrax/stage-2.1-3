import React from "react";
import { Gauge } from "lucide-react";
import { useOptimisationMode } from "@/lib/optimisationMode";

export default function OptimisationToggle({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
}) {
  const { optimised, toggle } = useOptimisationMode();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={optimised}
      onClick={toggle}
      data-testid="optimisation-mode-toggle"
      title="Optimises 3D graphics (resolution, shadows & geometry) for lower-end PCs. Saved to your profile."
      className={`eb-toggle ${optimised ? "on" : ""} ${compact ? "" : "justify-between gap-2"} ${className}`.trim()}
    >
      <span className="inline-flex items-center gap-1.5">
        <Gauge size={13} />
        <span>OPTIMISATION MODE</span>
      </span>
      <span
        className={`px-1.5 py-0.5 text-[10px] font-mono font-bold rounded ${
          optimised ? "bg-black/25 text-current" : "bg-white/10 text-slate-300"
        }`}
      >
        {optimised ? "ON" : "OFF"}
      </span>
    </button>
  );
}

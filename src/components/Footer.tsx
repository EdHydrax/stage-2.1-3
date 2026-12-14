import React, { useEffect, useState } from "react";
import { apiUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useOnlinePresence } from "@/lib/presence";

export default function Footer() {
  const { user } = useAuth();
  const { onlineCount } = useOnlinePresence(user?.username);
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    const hit = sessionStorage.getItem("eb_hit");
    const endpoint = hit ? "/api/visits/count" : "/api/visits/hit";
    const opts: RequestInit = hit ? {} : { method: "POST" };
    fetch(apiUrl(endpoint), opts)
      .then((r) => r.json())
      .then((d) => {
        setCount(d.count);
        sessionStorage.setItem("eb_hit", "1");
      })
      .catch(() => setCount(0));
  }, []);

  const digits = String(count ?? 0).padStart(6, "0").split("");
  const onlineDigits = String(onlineCount).padStart(4, "0").split("");

  return (
    <footer className="eb-footer" data-testid="footer">
      <div className="flex flex-wrap items-center gap-4">
        <div className="eb-counter" data-testid="visitor-counter">
          <span className="eb-counter-label">VISITORS</span>
          <span className="eb-counter-digits">
            {digits.map((d, i) => (
              <span key={i} className="eb-digit">
                {d}
              </span>
            ))}
          </span>
        </div>

        <div className="eb-counter" data-testid="footer-online-counter" title="Players online right now (0 API cost)">
          <span className="eb-counter-label flex items-center gap-1.5" style={{ color: "var(--eb-lime)" }}>
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            ONLINE
          </span>
          <span className="eb-counter-digits">
            {onlineDigits.map((d, i) => (
              <span key={i} className="eb-digit">
                {d}
              </span>
            ))}
          </span>
        </div>
      </div>

      <div className="eb-footer-mid">
        made with ★ &amp; 3am energy ·{" "}
        <span className="eb-version" data-testid="site-version">
          version 2.1
        </span>
      </div>
      <div className="eb-footer-right">© {new Date().getFullYear()} edwardlongiscool.com</div>
    </footer>
  );
}

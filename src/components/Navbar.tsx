import React, { useEffect, useRef, useState } from "react";
import {
  Coins,
  Contrast,
  Gem,
  LogIn,
  Moon,
  Pin,
  PinOff,
  Snowflake,
  Sun,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { AvatarIcon } from "@/lib/avatars";
import { api } from "@/lib/api";
import { previewTheme, setMode, usePreview, useThemeMode } from "@/lib/themes";
import {
  clearClientSlotOverride,
  equipClientItem,
  getClientEquipped,
  getEffectiveCoins,
  getEffectiveDiamonds,
  useClientCosmetics,
} from "@/lib/clientCosmetics";
import A11yMenu from "@/components/A11yMenu";
import LevelBadge from "@/components/LevelBadge";
import RankBadge from "@/components/RankBadge";
import NavbarSocialTools from "@/components/NavbarSocialTools";

const MODES: [string, React.ComponentType<{ size?: number }>, string][] = [
  ["auto", Contrast, "Theme default"],
  ["dark", Moon, "Dark mode"],
  ["light", Sun, "Light mode"],
];

export function ModeToggle() {
  const mode = useThemeMode();
  return (
    <div className="eb-mode" role="group" aria-label="Light or dark mode" data-testid="mode-toggle">
      {MODES.map(([id, Icon, label]) => (
        <button
          key={id}
          className={mode === id ? "on" : ""}
          onClick={() => setMode(id)}
          title={label}
          aria-label={label}
          aria-pressed={mode === id}
          data-testid={`mode-${id}`}
        >
          <Icon size={14} />
        </button>
      ))}
    </div>
  );
}

export default function Navbar({
  tabs,
  tab,
  onTab,
  soundOn,
  onToggleSound,
  sfx,
  onAccount,
}: {
  tabs: [string, string, React.ComponentType<{ size?: number }>][];
  tab: string;
  onTab: (id: string) => void;
  soundOn: boolean;
  onToggleSound: () => void;
  sfx: { click: () => void; hover: () => void };
  onAccount: () => void;
}) {
  const { user, setUser } = useAuth();
  const cosmetics = useClientCosmetics();
  const preview = usePreview();

  const [fixedNav, setFixedNav] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("eb_nav_fixed");
      return saved == null ? true : saved === "1";
    } catch {
      return true;
    }
  });
  const [navHeight, setNavHeight] = useState(96);
  const navRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    const updateH = () => setNavHeight(el.offsetHeight || 96);
    updateH();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(updateH);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", updateH);
    return () => window.removeEventListener("resize", updateH);
  }, [tab, user]);

  const toggleFixedNav = () => {
    sfx.click();
    setFixedNav((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("eb_nav_fixed", next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  };

  const activeSiteTheme = preview || getClientEquipped("site") || cosmetics.equipped.site || user?.equipped?.site || "site_default";
  const winterThemes = ["site_christmas", "site_cozy_winter", "site_red_santa"];
  const christmasActive = winterThemes.includes(activeSiteTheme);

  const toggleChristmas = async () => {
    sfx.click();
    if (preview) previewTheme(null);
    const nextId = christmasActive ? "site_default" : "site_christmas";
    if (user) {
      if (nextId === "site_default") {
        clearClientSlotOverride("site");
      } else {
        equipClientItem("site", nextId);
      }
      try {
        const updated = await api("/shop/equip", {
          method: "POST",
          body: { item_id: nextId },
        });
        setUser(updated);
        if (nextId === "site_default") clearClientSlotOverride("site");
      } catch {
        // Keep applied client override active so snowflake ALWAYS applies the theme rather than previewing
        if (nextId === "site_default") {
          equipClientItem("site", "site_default");
        } else {
          equipClientItem("site", nextId);
        }
      }
    } else {
      if (nextId === "site_default") {
        clearClientSlotOverride("site");
      } else {
        equipClientItem("site", nextId);
      }
    }
  };

  const displayCoins = getEffectiveCoins(user?.coins);
  const displayDiamonds = getEffectiveDiamonds(user?.diamonds);

  return (
    <>
      <nav
        ref={navRef}
        className={`eb-nav eb-nav2 ${fixedNav ? "eb-nav-fixed" : "eb-nav-unfixed"}`}
        data-testid="navbar"
      >
        <div className="eb-nav-top">
          <button
            className="eb-nav-logo"
            onClick={() => {
              sfx.click();
              onTab("home");
            }}
            onMouseEnter={sfx.hover}
            data-testid="nav-logo"
          >
            edwardlongiscool<span className="eb-blink">_</span>
          </button>

          <div className="eb-nav-tools">
            <ModeToggle />
            <button
              data-testid="christmas-toggle"
              className={`eb-sound ${christmasActive ? "on" : ""}`}
              onClick={toggleChristmas}
              title={christmasActive ? "Disable Christmas/Winter theme" : "Apply Christmas Wonderland theme"}
              aria-label="Apply Christmas theme"
              aria-pressed={christmasActive}
            >
              <Snowflake size={15} />
            </button>
            <button
              data-testid="sound-toggle"
              className={`eb-sound ${soundOn ? "on" : ""}`}
              onClick={onToggleSound}
              title="Toggle sound"
              aria-label="Toggle sound"
            >
              {soundOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
            </button>
            <button
              data-testid="nav-pin-toggle"
              className={`eb-sound ${fixedNav ? "on" : ""}`}
              onClick={toggleFixedNav}
              title={fixedNav ? "Unfix top bar (scrolls with page)" : "Fix top bar to screen"}
              aria-label={fixedNav ? "Unfix top bar" : "Fix top bar"}
              aria-pressed={fixedNav}
            >
              {fixedNav ? <Pin size={14} /> : <PinOff size={14} />}
            </button>
            <A11yMenu />
            <NavbarSocialTools
              activeTab={tab}
              onNavigateVersus={() => onTab("versus")}
              onNavigateSocial={() => onTab("social")}
              onAccount={onAccount}
            />
            {user ? (
              <button className="eb-account" onClick={onAccount} data-testid="account-chip">
                <span className="eb-nav-avatar">
                  <AvatarIcon name={user.avatar} size={14} />
                </span>
                <span className="eb-account-name">{user.username}</span>
                <RankBadge username={user.username} size="xs" testid="nav-rank" />
                <LevelBadge level={user.level} xp={user.xp} size="sm" testid="nav-level" />
                <span className="eb-coin-pill" data-testid="nav-coins">
                  <Coins size={12} /> {displayCoins.toLocaleString()}
                </span>
                <span
                  className="eb-coin-pill"
                  style={{ color: "var(--eb-cyan)", borderColor: "var(--eb-cyan)" }}
                  data-testid="nav-diamonds"
                  title="Diamonds (Used for Bundles, The Diamond Vault crate & rare avatars)"
                >
                  <Gem size={12} /> {displayDiamonds.toLocaleString()}
                </span>
              </button>
            ) : (
              <button className="eb-account" onClick={onAccount} data-testid="login-btn">
                <LogIn size={13} /> LOG IN
              </button>
            )}
          </div>
        </div>

        <div className="eb-nav-links" data-testid="tabs">
          {tabs.map(([id, label, Icon]) => (
            <button
              key={id}
              data-testid={`tab-${id}`}
              className={`eb-nav-link ${tab === id ? "active" : ""}`}
              onClick={() => {
                sfx.click();
                onTab(id);
              }}
              onMouseEnter={sfx.hover}
            >
              <Icon size={14} /> <span>{label}</span>
            </button>
          ))}
        </div>
      </nav>
      {fixedNav && <div style={{ height: navHeight }} aria-hidden="true" />}
    </>
  );
}

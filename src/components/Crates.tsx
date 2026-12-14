import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Box, Coins, Gift, LogIn, Send, Sparkles, Users, X } from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { api, getCrates, getDrops, getSocialOverview, openCrate, sendDirectMessage } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useThemeMode } from "@/lib/themes";
import SkinPreview from "@/components/SkinPreview";
import EditionCard, { RARITY_COLORS, RarityTag } from "@/components/crates/EditionCard";
import Collection from "@/components/crates/Collection";
import TradeMarket from "@/components/crates/TradeMarket";
import LuckyBlockOpener from "@/components/crates/LuckyBlockOpener";
import {
  CHRISTMAS_BOX_ITEMS,
  SANTA_FESTIVE_BOX,
  addFreeFestiveBoxes,
  clearClientSlotOverride,
  encodeFestiveDmGift,
  encodeFestiveGiftTag,
  equipClientItem,
  getEffectiveCoins,
  openSantaFestiveBox,
  spendForFestiveGift,
  useClientCosmetics,
} from "@/lib/clientCosmetics";

const TABS = [
  ["open", "OPEN CRATES"],
  ["mine", "MY COLLECTION"],
  ["market", "TRADE MARKET"],
];

const inPool = (crate: any, i: any) =>
  crate.pool === "santa_festive"
    ? i.pool === "santa_festive"
    : crate.pool === "themes"
    ? i.slot === "site"
    : crate.pool === "motorsport"
    ? i.theme?.style === "motorsport"
    : crate.pool === "diamond"
    ? Boolean(i.diamond_exclusive)
    : !i.pool;

function CrateCard({
  c,
  rarities,
  user,
  effectiveCoins,
  freeFestiveCount,
  busy,
  onOpen,
  onGiftFestive,
}: {
  c: any;
  rarities: string[];
  user: any;
  effectiveCoins: number;
  freeFestiveCount: number;
  busy: boolean;
  onOpen: (c: any) => void;
  onGiftFestive?: () => void;
}) {
  const isDiamonds = c.currency === "diamonds";
  const isFestive = c.id === SANTA_FESTIVE_BOX.id;
  const balance = isDiamonds ? user?.diamonds ?? 0 : effectiveCoins;
  const freeCount = isFestive ? freeFestiveCount : user?.free_crates?.[c.id] || 0;
  const canOpen = Boolean(user) && !busy && (freeCount > 0 || balance >= c.price);

  return (
    <div
      className={`eb-crate-card crate-${c.id}`}
      style={
        freeCount > 0
          ? { borderColor: "var(--eb-lime)", boxShadow: "0 0 18px rgba(182,255,0,0.28)" }
          : isDiamonds
          ? { borderColor: "var(--eb-cyan)", boxShadow: "var(--eb-shadow)" }
          : undefined
      }
      data-testid={`crate-${c.id}`}
    >
      {freeCount > 0 ? (
        <span
          className="eb-totw-badge"
          style={{ background: "var(--eb-lime)", color: "#000" }}
          data-testid={`free-crate-badge-${c.id}`}
        >
          FREE ×{freeCount}
        </span>
      ) : c.preset ? (
        <span
          className="eb-totw-badge"
          style={{ background: "linear-gradient(90deg, #dc2626, #16a34a)", color: "#fffdf7", border: "1px solid #fde047" }}
          data-testid={`preset-crate-badge-${c.id}`}
        >
          🎅 PRESET
        </span>
      ) : null}
      <div className={`eb-cube crate-${c.id} ${isDiamonds ? "diamond" : ""}`}>
        <span>{isFestive ? "🎁" : isDiamonds ? "💎" : "?"}</span>
      </div>
      <div className="eb-crate-name">{c.name}</div>
      <p className="eb-muted">{c.blurb}</p>
      <div className="eb-odds-bar" aria-hidden={true}>
        {rarities.map((r) => (
          <i
            key={r}
            style={{
              width: `${(c.odds[r] || 0) * 100}%`,
              background: (RARITY_COLORS as Record<string, string>)[r],
            }}
          />
        ))}
      </div>
      <ul className="eb-odds">
        {rarities.map((r) => (
          <li
            key={r}
            style={{
              color: (RARITY_COLORS as Record<string, string>)[r],
              opacity: c.odds[r] ? 1 : 0.35,
            }}
          >
            {r} {((c.odds[r] || 0) * 100).toFixed(1)}%
          </li>
        ))}
      </ul>
      <div
        className="eb-crate-price"
        style={
          freeCount > 0
            ? { color: "var(--eb-lime)" }
            : isDiamonds
            ? { color: "var(--eb-cyan)" }
            : isFestive
            ? { color: "#fde047" }
            : undefined
        }
      >
        {freeCount > 0 ? (
          <>
            <s>{c.price.toLocaleString()}</s> FREE ({freeCount} LEFT)
          </>
        ) : isDiamonds ? (
          <>💎 {c.price.toLocaleString()} DIAMONDS</>
        ) : (
          <>
            <Coins size={14} /> {c.price.toLocaleString()}
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-2 w-full justify-center">
        <button
          className="eb-btn"
          disabled={!canOpen}
          onClick={() => onOpen(c)}
          data-testid={`open-${c.id}`}
        >
          <Sparkles size={14} /> {freeCount > 0 ? `OPEN FREE (${freeCount})` : "OPEN"}
        </button>
        {isFestive && user && onGiftFestive && (
          <button
            type="button"
            className="eb-toggle"
            style={{ borderColor: "#fde047", color: "#fef08a" }}
            onClick={onGiftFestive}
            data-testid="gift-santas_festive_box"
          >
            <Gift size={14} /> GIVE TO PEOPLE
          </button>
        )}
      </div>
    </div>
  );
}

export default function Crates({ onLogin, sfx }: { onLogin: () => void; sfx: any }) {
  const { user, setUser } = useAuth();
  const cosmetics = useClientCosmetics();
  const mode = useThemeMode();
  const [tab, setTab] = useState("open");
  const [pool, setPool] = useState<{ crates: any[]; items: any[]; rarities: string[] }>({
    crates: [],
    items: [],
    rarities: [],
  });
  const [drops, setDrops] = useState<any[]>([]);
  const [opening, setOpening] = useState<{ crate: any; n: number } | null>(null);
  const [rarityFilter, setRarityFilter] = useState("all");
  const [refreshKey, setRefreshKey] = useState(0);
  const [giftModalOpen, setGiftModalOpen] = useState(false);
  const [giftMode, setGiftMode] = useState<"admin" | "friend">("friend");
  const [giftQty, setGiftQty] = useState("1");
  const [giftTargetUserId, setGiftTargetUserId] = useState("");
  const [giftFriendId, setGiftFriendId] = useState("");
  const [giftAnnounce, setGiftAnnounce] = useState(true);
  const [giftBusy, setGiftBusy] = useState(false);
  const [allPlayers, setAllPlayers] = useState<any[]>([]);
  const [friendsList, setFriendsList] = useState<any[]>([]);

  const effectiveCoins = getEffectiveCoins(user?.coins);
  const freeFestiveCount = cosmetics.freeFestiveBoxes || 0;

  const openGiftModal = () => {
    setGiftMode(user?.is_admin ? "admin" : "friend");
    setGiftQty("1");
    setGiftTargetUserId("");
    setGiftModalOpen(true);
    if (user?.is_admin) {
      api("/admin/users")
        .then((list) => Array.isArray(list) && setAllPlayers(list))
        .catch(() => {});
    }
    getSocialOverview()
      .then((res) => {
        const fl = Array.isArray(res?.friends) ? res.friends : [];
        setFriendsList(fl);
        if (fl.length > 0 && !giftFriendId) setGiftFriendId(fl[0].id);
      })
      .catch(() => {});
  };

  const handleSendFestiveGift = async () => {
    if (!user || giftBusy) return;
    const qty = Math.max(1, Math.min(25, Math.floor(Number(giftQty) || 1)));
    setGiftBusy(true);
    try {
      if (giftMode === "admin" && user.is_admin) {
        const target = giftTargetUserId ? allPlayers.find((u) => u.id === giftTargetUserId) || null : null;
        if (target && target.id === user.id) {
          addFreeFestiveBoxes(qty);
        } else {
          await api("/admin/grant-all", {
            method: "POST",
            body: {
              title: target ? `Festive Box for ${target.username}` : "FREE Santa's Festive Box!",
              message: `${user.username} dropped ${qty}x FREE Santa's Festive Box${qty > 1 ? "es" : ""} ${
                target ? `for ${target.username}` : "for everyone"
              }! Open to claim in Lucky Blocks! ${encodeFestiveGiftTag(qty, target?.id || null)}`,
              coins: 0,
              diamonds: 0,
              xp: 0,
              popup: true,
              expires_in_minutes: 1440,
            },
          });
        }
        if (giftAnnounce) {
          await api("/admin/abuse/popup", {
            method: "POST",
            body: {
              title: "FREE SANTA'S FESTIVE BOX!",
              message: `${user.username} just gave ${qty} FREE Santa's Festive Box${qty > 1 ? "es" : ""} to ${
                target ? target.username : "EVERYONE"
              }!`,
              style: "snow",
              cta_tab: "crates",
              cta_label: "OPEN FESTIVE BOX",
              duration_sec: 90,
            },
          }).catch(() => {});
        }
        toast.success(
          `Gave ${qty}× FREE Santa's Festive Box to ${target ? target.username : "ALL PLAYERS"}!`
        );
        setGiftModalOpen(false);
      } else {
        const friend = friendsList.find((f) => f.id === giftFriendId);
        if (!friend) {
          toast.error("Select a friend to gift first (add friends in the Social tab).");
          setGiftBusy(false);
          return;
        }
        const paid = spendForFestiveGift(qty, user.coins);
        if (!paid.ok) {
          toast.error(paid.error || "Not enough coins.");
          setGiftBusy(false);
          return;
        }
        await sendDirectMessage(friend.id, encodeFestiveDmGift(qty, user.username));
        toast.success(`Sent ${qty}× Santa's Festive Box to ${friend.username}!`);
        setGiftModalOpen(false);
      }
    } catch (e: any) {
      toast.error(e?.message || "Could not send Festive Box.");
    } finally {
      setGiftBusy(false);
    }
  };

  const load = useCallback(() => {
    getCrates().then(setPool).catch(() => {});
    getDrops().then(setDrops).catch(() => {});
  }, []);

  useEffect(() => {
    load();
    window.addEventListener("eb:server-awake", load);
    return () => window.removeEventListener("eb:server-awake", load);
  }, [load]);

  const mergedCrates = useMemo(() => {
    const hasSanta = pool.crates.some((c) => c.id === SANTA_FESTIVE_BOX.id);
    return hasSanta ? pool.crates : [SANTA_FESTIVE_BOX, ...pool.crates];
  }, [pool.crates]);

  const mergedItems = useMemo(() => {
    const ids = new Set(pool.items.map((i) => i.id));
    const extras = CHRISTMAS_BOX_ITEMS.filter((i) => !ids.has(i.id));
    return [...pool.items, ...extras];
  }, [pool.items]);

  const rarities = useMemo(
    () =>
      pool.rarities && pool.rarities.length
        ? pool.rarities
        : ["common", "rare", "epic", "legendary", "mythic"],
    [pool.rarities]
  );

  const mergedDrops = useMemo(() => {
    const localDrops = (cosmetics.pulledEditions || []).slice(0, 6).map((ed) => ({
      ...ed,
      owner: user?.username || "you",
    }));
    return [...localDrops, ...drops].slice(0, 20);
  }, [cosmetics.pulledEditions, drops, user?.username]);

  const run = useCallback(async () => {
    if (opening?.crate?.id === SANTA_FESTIVE_BOX.id) {
      return openSantaFestiveBox(user?.coins);
    }
    const d = await openCrate(opening!.crate.id);
    setUser(d.user);
    return d;
  }, [opening, setUser, user?.coins]);

  const close = () => {
    setOpening(null);
    load();
    setRefreshKey((k) => k + 1);
  };

  const equip = async (ed: any) => {
    if (ed.client_only) {
      equipClientItem(ed.slot, ed.item_id);
      toast.success(`${ed.name} equipped`);
      close();
      return;
    }
    try {
      clearClientSlotOverride(ed.slot);
      const { api } = await import("@/lib/api");
      const u = await api("/shop/equip", { method: "POST", body: { item_id: ed.item_id } });
      setUser(u);
      toast.success(`${ed.name} equipped`);
      close();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const shownPool = useMemo(
    () => mergedItems.filter((i) => rarityFilter === "all" || i.rarity === rarityFilter),
    [mergedItems, rarityFilter]
  );

  return (
    <section className="eb-section" data-testid="section-crates">
      <h2 className="eb-h2">
        <Box size={22} /> LUCKY BLOCKS
      </h2>
      <p className="eb-section-sub">
        crates drop numbered skins, 3D ball orbs, chess boards, and whole-site themes. unlock
        special Diamond Vault crates using 💎 earned from Daily Missions!
      </p>

      <div className="eb-crate-tabs" data-testid="crate-tabs">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            className={`eb-toggle ${tab === id ? "on" : ""}`}
            onClick={() => setTab(id)}
            data-testid={`crate-tab-${id}`}
          >
            {label}
          </button>
        ))}
        {user ? (
          <div className="flex items-center gap-3">
            <span className="eb-acc-coins">
              <Coins size={16} /> <b data-testid="crate-coins">{effectiveCoins.toLocaleString()}</b>
            </span>
            <span className="eb-acc-coins" style={{ color: "var(--eb-cyan)", borderColor: "var(--eb-cyan)" }}>
              💎 <b data-testid="crate-diamonds">{(user.diamonds ?? 10).toLocaleString()}</b>
            </span>
          </div>
        ) : (
          <button className="eb-btn" onClick={onLogin} data-testid="crate-login">
            <LogIn size={14} /> LOG IN
          </button>
        )}
      </div>

      {tab === "open" && (
        <>
          <div className="eb-crate-grid">
            {mergedCrates.map((c) => (
              <CrateCard
                key={c.id}
                c={c}
                rarities={rarities}
                user={user}
                effectiveCoins={effectiveCoins}
                freeFestiveCount={freeFestiveCount}
                busy={!!opening}
                onOpen={(crate) => setOpening({ crate, n: Date.now() })}
                onGiftFestive={c.id === SANTA_FESTIVE_BOX.id ? openGiftModal : undefined}
              />
            ))}
          </div>

          <div className="eb-shop-group">
            <h3 className="eb-shop-head">LATEST DROPS</h3>
            {!mergedDrops.length && (
              <div className="eb-muted" data-testid="drops-empty">
                no one has opened a crate yet. be the first.
              </div>
            )}
            <ol className="eb-drops" data-testid="drops-feed">
              {mergedDrops.map((d) => (
                <li key={d.id}>
                  <div style={{ width: 40, flex: "none" }}>
                    <SkinPreview item={d} mode={mode} mini />
                  </div>
                  <b>{d.owner}</b> pulled {d.name} <RarityTag rarity={d.rarity} />{" "}
                  <span className="eb-muted">#{d.serial}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="eb-shop-group">
            <h3 className="eb-shop-head">THE FULL POOL · {mergedItems.length} ITEMS</h3>
            <div className="eb-chips" data-testid="pool-rarity-filter">
              {["all", ...rarities].map((r) => (
                <button
                  key={r}
                  className={`eb-chip-btn ${rarityFilter === r ? "on" : ""}`}
                  style={
                    r !== "all"
                      ? { color: (RARITY_COLORS as Record<string, string>)[r] }
                      : undefined
                  }
                  onClick={() => setRarityFilter(r)}
                  data-testid={`pool-filter-${r}`}
                >
                  {r.toUpperCase()}
                </button>
              ))}
            </div>
            <div className="eb-ed-grid">
              {shownPool.map((i) => (
                <EditionCard
                  key={i.id}
                  edition={{ ...i, serial: null, supply: null }}
                  testid={`pool-${i.id}`}
                  footer={
                    <div className="eb-muted">
                      {i.diamond_exclusive
                        ? "💎 Diamond Vault · "
                        : i.pool === "santa_festive"
                        ? "🎅 Santa's Festive Box · "
                        : ""}
                      unlimited · {i.minted ?? (cosmetics.serialCounters?.[i.id] || 0)} pulled
                    </div>
                  }
                />
              ))}
            </div>
          </div>
        </>
      )}

      {tab === "mine" &&
        (user ? (
          <Collection onChanged={() => setRefreshKey((k) => k + 1)} refreshKey={refreshKey} />
        ) : (
          <div className="eb-muted" data-testid="crate-need-login">
            log in to see your collection.
          </div>
        ))}

      {tab === "market" &&
        (user ? (
          <TradeMarket refreshKey={refreshKey} />
        ) : (
          <div className="eb-muted" data-testid="market-need-login">
            log in to trade with other players.
          </div>
        ))}

      {opening && (
        <LuckyBlockOpener
          key={opening.n}
          crate={opening.crate}
          pool={mergedItems.filter((i) => inPool(opening.crate, i))}
          run={run}
          sfx={sfx}
          onClose={close}
          onEquip={equip}
          canAgain={
            opening.crate.id === SANTA_FESTIVE_BOX.id
              ? freeFestiveCount > 0 || effectiveCoins >= opening.crate.price
              : opening.crate.currency === "diamonds"
              ? (user?.diamonds ?? 0) >= opening.crate.price
              : effectiveCoins >= opening.crate.price
          }
          onAgain={() => {
            load();
            setOpening({ crate: opening.crate, n: Date.now() });
          }}
        />
      )}

      {giftModalOpen && (
        <div
          className="eb-modal-back"
          onClick={() => !giftBusy && setGiftModalOpen(false)}
          data-testid="festive-gift-modal"
        >
          <div
            className="eb-modal"
            style={{ maxWidth: 460, borderColor: "#fde047", backgroundColor: "var(--eb-surface, #121216)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="eb-header">
              <div className="eb-title" style={{ color: "#fde047" }}>
                <Gift size={16} /> GIVE SANTA&apos;S FESTIVE BOX
              </div>
              <button className="eb-icon" onClick={() => setGiftModalOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="eb-modal-body space-y-3 text-xs font-mono">
              {user?.is_admin && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={`eb-toggle flex-1 ${giftMode === "admin" ? "on" : ""}`}
                    onClick={() => setGiftMode("admin")}
                  >
                    <Users size={13} /> ADMIN FREE DROP
                  </button>
                  <button
                    type="button"
                    className={`eb-toggle flex-1 ${giftMode === "friend" ? "on" : ""}`}
                    onClick={() => setGiftMode("friend")}
                  >
                    <Send size={13} /> GIFT TO FRIEND
                  </button>
                </div>
              )}

              {giftMode === "admin" && user?.is_admin ? (
                <div className="space-y-2.5">
                  <p className="text-slate-300 leading-relaxed">
                    Drop free Santa&apos;s Festive Boxes to <b>everyone</b> or pick a specific player. They receive a gift pop-up to claim and open it in Lucky Blocks!
                  </p>
                  <label className="block space-y-1">
                    <span className="text-[10px] opacity-75">RECIPIENT</span>
                    <select
                      className="eb-field w-full"
                      value={giftTargetUserId}
                      onChange={(e) => setGiftTargetUserId(e.target.value)}
                      data-testid="festive-admin-target"
                    >
                      <option value="">ALL PLAYERS ({allPlayers.length || "everyone"})</option>
                      {allPlayers.map((u) => (
                        <option key={u.id} value={u.id}>
                          Only: {u.username}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5">
                      <span>QTY</span>
                      <input
                        className="eb-mini-field"
                        style={{ width: 64 }}
                        type="number"
                        min={1}
                        max={25}
                        value={giftQty}
                        onChange={(e) => setGiftQty(e.target.value)}
                      />
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={giftAnnounce}
                        onChange={(e) => setGiftAnnounce(e.target.checked)}
                      />
                      <span>LIVE ANNOUNCEMENT POPUP</span>
                    </label>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-slate-300 leading-relaxed">
                    Send Santa&apos;s Festive Box to a friend in your Social list! Uses your free Festive Boxes first ({freeFestiveCount} free), or {SANTA_FESTIVE_BOX.price.toLocaleString()} coins each.
                  </p>
                  <label className="block space-y-1">
                    <span className="text-[10px] opacity-75">FRIEND</span>
                    <select
                      className="eb-field w-full"
                      value={giftFriendId}
                      onChange={(e) => setGiftFriendId(e.target.value)}
                      data-testid="festive-friend-target"
                    >
                      {friendsList.length === 0 ? (
                        <option value="">No friends yet — add one in Social</option>
                      ) : (
                        friendsList.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.username} (LV {f.level})
                          </option>
                        ))
                      )}
                    </select>
                  </label>
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5">
                      <span>QTY</span>
                      <input
                        className="eb-mini-field"
                        style={{ width: 64 }}
                        type="number"
                        min={1}
                        max={10}
                        value={giftQty}
                        onChange={(e) => setGiftQty(e.target.value)}
                      />
                    </label>
                    <span className="text-[#fde047]">
                      Cost:{" "}
                      {Math.max(
                        0,
                        Math.max(1, Math.floor(Number(giftQty) || 1)) - freeFestiveCount
                      ) * SANTA_FESTIVE_BOX.price === 0
                        ? "FREE"
                        : `${(
                            Math.max(
                              0,
                              Math.max(1, Math.floor(Number(giftQty) || 1)) - freeFestiveCount
                            ) * SANTA_FESTIVE_BOX.price
                          ).toLocaleString()} coins`}
                    </span>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  className="eb-toggle"
                  disabled={giftBusy}
                  onClick={() => setGiftModalOpen(false)}
                >
                  CANCEL
                </button>
                <button
                  type="button"
                  className="eb-btn"
                  disabled={giftBusy || (giftMode === "friend" && friendsList.length === 0)}
                  onClick={handleSendFestiveGift}
                  data-testid="festive-gift-confirm"
                >
                  <Gift size={14} /> {giftBusy ? "SENDING..." : "SEND FESTIVE BOX"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

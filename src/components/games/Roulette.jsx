import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Coins,
  Copy,
  Gem,
  Lock,
  LogIn,
  RotateCcw,
  Sparkles,
  Timer,
  Trash2,
  Undo2,
  Users,
} from "lucide-react";
import { api, getToken, wsUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { swatchCss } from "@/lib/skins";
import { AvatarIcon } from "@/lib/avatars";
import { useGameActivity } from "@/lib/activeGame";

const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const WHEEL_ORDER = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10,
  5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
];

const FELT_GRID_NUMBERS = [
  3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36,
  2, 5, 8, 11, 14, 17, 20, 23, 26, 29, 32, 35,
  1, 4, 7, 10, 13, 16, 19, 22, 25, 28, 31, 34,
];

const COLUMN_BETS = [
  ["col3", "2:1", "Top Row (3–36)"],
  ["col2", "2:1", "Middle Row (2–35)"],
  ["col1", "2:1", "Bottom Row (1–34)"],
];

const DOZEN_BETS = [
  ["dozen1", "1st 12", "2:1"],
  ["dozen2", "2nd 12", "2:1"],
  ["dozen3", "3rd 12", "2:1"],
];

const OUTSIDE = [
  ["low", "1-18", "1:1"],
  ["even", "EVEN", "1:1"],
  ["red", "RED", "1:1"],
  ["black", "BLACK", "1:1"],
  ["odd", "ODD", "1:1"],
  ["high", "19-36", "1:1"],
];

const ALL_COIN_CHIPS = [
  { val: 10, minLevel: 1, label: "10" },
  { val: 50, minLevel: 1, label: "50" },
  { val: 100, minLevel: 1, label: "100" },
  { val: 500, minLevel: 1, label: "500" },
  { val: 1000, minLevel: 1, label: "1K" },
  { val: 2000, minLevel: 1, label: "2K" },
  { val: 5000, minLevel: 20, label: "5K" },
  { val: 10000, minLevel: 50, label: "10K" },
  { val: 25000, minLevel: 125, label: "25K" },
  { val: 50000, minLevel: 250, label: "50K" },
  { val: 100000, minLevel: 500, label: "100K" },
];

const ALL_DIAMOND_CHIPS = [
  { val: 1, minLevel: 1, label: "1" },
  { val: 2, minLevel: 1, label: "2" },
  { val: 5, minLevel: 1, label: "5" },
  { val: 10, minLevel: 1, label: "10" },
  { val: 20, minLevel: 1, label: "20" },
  { val: 25, minLevel: 35, label: "25" },
  { val: 50, minLevel: 200, label: "50" },
  { val: 100, minLevel: 500, label: "100" },
];

function getRouletteLimits(level = 1) {
  const lv = Math.max(1, Math.min(500, Math.floor(Number(level) || 1)));
  const t = (lv - 1) / 499;
  const coinMax =
    lv >= 500
      ? 100000
      : lv === 1
      ? 2000
      : Math.min(100000, 2000 + Math.round((t * 98000) / 500) * 500);
  const diamondMax =
    lv >= 500 ? 100 : lv === 1 ? 20 : Math.min(100, 20 + Math.round(t * 80));
  return {
    tier: lv,
    coinMax,
    coinSpotMax: coinMax,
    diamondMax,
    diamondSpotMax: diamondMax,
    nextUnlockLevel: lv >= 500 ? null : lv + 1,
  };
}

function isLocalWin(betType, num, result) {
  if (result === 0) return betType === "number" && num === 0;
  if (betType === "number") return num === result;
  if (betType === "red") return RED.has(result);
  if (betType === "black") return !RED.has(result);
  if (betType === "odd") return result % 2 === 1;
  if (betType === "even") return result % 2 === 0;
  if (betType === "low") return result >= 1 && result <= 18;
  if (betType === "high") return result >= 19 && result <= 36;
  if (betType === "dozen1") return result >= 1 && result <= 12;
  if (betType === "dozen2") return result >= 13 && result <= 24;
  if (betType === "dozen3") return result >= 25 && result <= 36;
  if (betType === "col1") return result % 3 === 1;
  if (betType === "col2") return result % 3 === 2;
  if (betType === "col3") return result % 3 === 0;
  return false;
}

function localMultiplier(betType) {
  if (betType === "number") return 35;
  if (betType.startsWith("dozen") || betType.startsWith("col")) return 2;
  return 1;
}

function loadHrDelta(uid) {
  try {
    const raw = localStorage.getItem(`eb_roulette_hr_delta_v1_${uid}`);
    if (!raw) return { coins: 0, diamonds: 0 };
    const p = JSON.parse(raw);
    return { coins: Number(p.coins) || 0, diamonds: Number(p.diamonds) || 0 };
  } catch {
    return { coins: 0, diamonds: 0 };
  }
}

function saveHrDelta(uid, delta) {
  try {
    localStorage.setItem(`eb_roulette_hr_delta_v1_${uid}`, JSON.stringify(delta));
  } catch {
    // noop
  }
}

function keyOf(betType, number) {
  return betType === "number" ? `number:${number}` : betType;
}

function getWsUrl(mode, room) {
  const q = new URLSearchParams({
    token: getToken() || "",
    mode: mode || "public",
    room: room || "",
  });
  return wsUrl(`/api/ws/roulette?${q.toString()}`);
}

function EuropeanWheel({ spinning, result, rolling }) {
  const [wheelAngle, setWheelAngle] = useState(0);
  const [ballAngle, setBallAngle] = useState(0);
  const animRef = useRef({ wheel: 0, ball: 0 });
  const rafRef = useRef(0);

  useEffect(() => {
    cancelAnimationFrame(rafRef.current);
    if (spinning) {
      const tick = () => {
        animRef.current.wheel = (animRef.current.wheel + 1.35) % 360;
        animRef.current.ball = (animRef.current.ball - 3.6 + 360) % 360;
        setWheelAngle(animRef.current.wheel);
        setBallAngle(animRef.current.ball);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(rafRef.current);
    }
    if (result != null) {
      const idx = WHEEL_ORDER.indexOf(result);
      if (idx >= 0) {
        const pocketDeg = (idx / 37) * 360;
        setWheelAngle(0);
        setBallAngle(pocketDeg);
        animRef.current.wheel = 0;
        animRef.current.ball = pocketDeg;
      }
    }
    return undefined;
  }, [spinning, result]);

  const sliceDeg = 360 / 37;
  const ballRad = spinning ? 82 : 66;
  const bx = 100 + Math.sin((ballAngle * Math.PI) / 180) * ballRad;
  const by = 100 - Math.cos((ballAngle * Math.PI) / 180) * ballRad;

  const displayNum = spinning ? rolling : result != null ? result : "—";
  const displayColor =
    displayNum === "—"
      ? ""
      : displayNum === 0
      ? "green"
      : RED.has(displayNum)
      ? "red"
      : "black";

  return (
    <div
      className={`eb-wheel ${spinning ? "spinning" : ""}`}
      style={{ width: 204, height: 204, position: "relative" }}
      data-testid="roulette-wheel"
    >
      <svg viewBox="0 0 200 200" style={{ width: "100%", height: "100%", display: "block" }}>
        <defs>
          <radialGradient id="rw-wood" cx="50%" cy="50%" r="50%">
            <stop offset="72%" stopColor="#3b1d0a" />
            <stop offset="92%" stopColor="#5c2d12" />
            <stop offset="100%" stopColor="#261105" />
          </radialGradient>
          <radialGradient id="rw-center" cx="38%" cy="32%" r="65%">
            <stop offset="0%" stopColor="#fde047" />
            <stop offset="55%" stopColor="#b45309" />
            <stop offset="100%" stopColor="#451a03" />
          </radialGradient>
        </defs>
        <circle cx="100" cy="100" r="98" fill="url(#rw-wood)" stroke="#d4af37" strokeWidth="3" />
        <circle cx="100" cy="100" r="84" fill="#111318" stroke="#ca8a04" strokeWidth="1.5" />

        <g transform={`rotate(${wheelAngle} 100 100)`}>
          {WHEEL_ORDER.map((num, idx) => {
            const a0 = ((idx - 0.5) * sliceDeg - 90) * (Math.PI / 180);
            const a1 = ((idx + 0.5) * sliceDeg - 90) * (Math.PI / 180);
            const rOut = 78;
            const rIn = 46;
            const x0o = 100 + Math.cos(a0) * rOut;
            const y0o = 100 + Math.sin(a0) * rOut;
            const x1o = 100 + Math.cos(a1) * rOut;
            const y1o = 100 + Math.sin(a1) * rOut;
            const x1i = 100 + Math.cos(a1) * rIn;
            const y1i = 100 + Math.sin(a1) * rIn;
            const x0i = 100 + Math.cos(a0) * rIn;
            const y0i = 100 + Math.sin(a0) * rIn;
            const fill = num === 0 ? "#0f763a" : RED.has(num) ? "#b91c1c" : "#111318";
            const midA = ((idx * sliceDeg - 90) * Math.PI) / 180;
            const tx = 100 + Math.cos(midA) * 67;
            const ty = 100 + Math.sin(midA) * 67;
            const hit = !spinning && result === num;
            return (
              <g key={num}>
                <path
                  d={`M ${x0o} ${y0o} A ${rOut} ${rOut} 0 0 1 ${x1o} ${y1o} L ${x1i} ${y1i} A ${rIn} ${rIn} 0 0 0 ${x0i} ${y0i} Z`}
                  fill={fill}
                  stroke={hit ? "#fde047" : "#d4af37"}
                  strokeWidth={hit ? "1.6" : "0.65"}
                />
                <text
                  x={tx}
                  y={ty}
                  fill="#ffffff"
                  fontSize="6.4"
                  fontWeight="700"
                  textAnchor="middle"
                  dominantBaseline="central"
                  transform={`rotate(${idx * sliceDeg} ${tx} ${ty})`}
                >
                  {num}
                </text>
              </g>
            );
          })}
          <circle cx="100" cy="100" r="46" fill="#090b10" stroke="#d4af37" strokeWidth="1.5" />
          <line x1="64" y1="100" x2="136" y2="100" stroke="#d4af37" strokeWidth="2.5" opacity="0.55" />
          <line x1="100" y1="64" x2="100" y2="136" stroke="#d4af37" strokeWidth="2.5" opacity="0.55" />
        </g>

        {(spinning || result != null) && (
          <circle cx={bx} cy={by} r="4.4" fill="#fefce8" stroke="#ca8a04" strokeWidth="0.9" />
        )}

        <circle cx="100" cy="100" r="29" fill="url(#rw-center)" stroke="#fde047" strokeWidth="1.8" />
        <circle cx="100" cy="100" r="24" fill="#0a0a0d" />
      </svg>

      <span
        className={`eb-wheel-num ${displayColor}`}
        style={{
          position: "absolute",
          inset: 0,
          display: "grid",
          placeItems: "center",
          pointerEvents: "none",
          fontSize: 30,
        }}
      >
        {displayNum}
      </span>
    </div>
  );
}

export default function Roulette({ onLogin, initialMultiplayer = false }) {
  const { user, setUser, skinItem } = useAuth();
  const tableStyle = swatchCss(skinItem("table", "table_default"));

  const playerLevel = Number(user?.level || 1);
  const limits = useMemo(() => getRouletteLimits(playerLevel), [playerLevel]);

  const [hrDelta, setHrDelta] = useState(() => (user?.id ? loadHrDelta(user.id) : { coins: 0, diamonds: 0 }));
  useEffect(() => {
    if (user?.id) setHrDelta(loadHrDelta(user.id));
  }, [user?.id]);

  const effectiveCoins = Math.max(0, (user?.coins || 0) + hrDelta.coins);
  const effectiveDiamonds = Math.max(0, (user?.diamonds || 0) + hrDelta.diamonds);

  const [mode, setMode] = useState(initialMultiplayer ? "multi" : "solo");
  const [chipCurrency, setChipCurrency] = useState("coins");
  const [selectedChip, setSelectedChip] = useState(50);
  const [selectedDiamondChip, setSelectedDiamondChip] = useState(1);

  useEffect(() => {
    setSelectedChip((prev) => {
      const n = Number(prev);
      return Number.isFinite(n) && n > limits.coinSpotMax ? limits.coinSpotMax : prev;
    });
    setSelectedDiamondChip((prev) => {
      const n = Number(prev);
      return Number.isFinite(n) && n > limits.diamondSpotMax ? limits.diamondSpotMax : prev;
    });
  }, [limits.coinSpotMax, limits.diamondSpotMax]);
  const [draggingChip, setDraggingChip] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);

  const [soloActions, setSoloActions] = useState([]);
  const [lastSoloActions, setLastSoloActions] = useState([]);

  // Local high-roller multiplayer side-stakes (for unlocked stakes above server 2500c / 50d limits)
  const [mpSideActions, setMpSideActions] = useState([]);
  const mpSideActionsRef = useRef([]);
  useEffect(() => {
    mpSideActionsRef.current = mpSideActions;
  }, [mpSideActions]);

  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState(null);
  const [rolling, setRolling] = useState(0);
  const [msg, setMsg] = useState("");
  const [xpNote, setXpNote] = useState("");
  const [err, setErr] = useState("");
  const [history, setHistory] = useState([]);

  const wsRef = useRef(null);
  const [mpStatus, setMpStatus] = useState("disconnected");
  const [mpRoomInput, setMpRoomInput] = useState("");
  const [mpTable, setMpTable] = useState(null);
  const [mpYouUid, setMpYouUid] = useState(null);
  const [countdownSec, setCountdownSec] = useState(0);

  // 30-second Ready Timer synced per table across tabs/clients once first player readies up
  const [readyEndsAt, setReadyEndsAt] = useState(null);
  const [readySec, setReadySec] = useState(0);
  const readyChannelRef = useRef(null);
  const readyRoundRef = useRef(null);
  const autoSpinTriggeredRef = useRef(false);

  const isActiveSpin = spinning || (mode === "multi" && mpTable?.phase === "spinning");
  useGameActivity("roulette", Boolean(isActiveSpin));

  useEffect(() => {
    const endsAt = mpTable?.countdownEndsAt;
    if (!endsAt) {
      setCountdownSec(0);
      return;
    }
    const update = () => {
      setCountdownSec(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));
    };
    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [mpTable?.countdownEndsAt]);

  // Sync 30s ready timer via BroadcastChannel + mpTable players[].ready state
  useEffect(() => {
    if (mode !== "multi" || !mpTable?.code) {
      setReadyEndsAt(null);
      setReadySec(0);
      return;
    }

    if (readyRoundRef.current !== mpTable.round || mpTable.phase !== "betting") {
      readyRoundRef.current = mpTable.round;
      autoSpinTriggeredRef.current = false;
      if (mpTable.phase !== "betting") {
        setReadyEndsAt(null);
        setReadySec(0);
        return;
      }
    }

    let bc = null;
    if (typeof BroadcastChannel !== "undefined") {
      bc = new BroadcastChannel(`eb_roulette_ready_${mpTable.code}`);
      readyChannelRef.current = bc;
      bc.onmessage = (ev) => {
        const d = ev.data;
        if (!d || d.round !== mpTable.round) return;
        if (d.type === "ready_start" && typeof d.endsAt === "number") {
          setReadyEndsAt((prev) => (prev ? Math.min(prev, d.endsAt) : d.endsAt));
        } else if (d.type === "ready_reset") {
          setReadyEndsAt(null);
        }
      };
    }

    return () => {
      try {
        bc?.close();
      } catch {
        // noop
      }
      if (readyChannelRef.current === bc) readyChannelRef.current = null;
    };
  }, [mode, mpTable?.code, mpTable?.round, mpTable?.phase]);

  // Trigger 30s ready timer as soon as the FIRST player readies up; spin immediately if all players are ready
  useEffect(() => {
    if (mode !== "multi" || !mpTable || mpTable.phase !== "betting") return;
    const players = mpTable.players || [];
    const anyReady = players.some((p) => p.ready);
    const allReady = players.length > 0 && players.every((p) => p.ready);

    if (anyReady && !readyEndsAt) {
      const endsAt = Date.now() + 30000;
      setReadyEndsAt(endsAt);
      try {
        readyChannelRef.current?.postMessage({ type: "ready_start", round: mpTable.round, endsAt });
      } catch {
        // noop
      }
    } else if (!anyReady && readyEndsAt) {
      setReadyEndsAt(null);
    }

    if (allReady && !autoSpinTriggeredRef.current) {
      autoSpinTriggeredRef.current = true;
      wsRef.current?.send(JSON.stringify({ type: "spin_now" }));
    }
  }, [mode, mpTable, readyEndsAt]);

  // Countdown tick for 30s Ready Timer
  useEffect(() => {
    if (!readyEndsAt || mpTable?.phase !== "betting") {
      setReadySec(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((readyEndsAt - Date.now()) / 1000));
      setReadySec(rem);
      if (rem <= 0 && !autoSpinTriggeredRef.current) {
        autoSpinTriggeredRef.current = true;
        wsRef.current?.send(JSON.stringify({ type: "spin_now" }));
      }
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [readyEndsAt, mpTable?.phase]);

  const disconnectMp = useCallback(() => {
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      try {
        ws.close();
      } catch {
        // noop
      }
    }
    setMpStatus("disconnected");
    setMpTable(null);
    setMpSideActions([]);
    setReadyEndsAt(null);
  }, []);

  const connectMp = useCallback(
    (connMode = "public", room = "") => {
      if (!user) {
        onLogin?.();
        return;
      }
      disconnectMp();
      setErr("");
      setMsg("");
      setXpNote("");
      setMpStatus("connecting");
      const ws = new WebSocket(getWsUrl(connMode, room));
      wsRef.current = ws;

      let spinAnim = null;
      const keepalive = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ping" }));
        }
      }, 24000);

      ws.onopen = () => {
        setMpStatus("connected");
      };

      ws.onmessage = (ev) => {
        let data;
        try {
          data = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (data.type === "error") {
          setErr(data.message || "table error");
          return;
        }
        if (data.type === "joined") {
          setMpYouUid(data.you_uid);
          if (data.user) setUser(data.user);
          if (data.table) {
            setMpTable(data.table);
            setHistory(data.table.history || []);
          }
          return;
        }
        if (data.type === "user_sync" && data.user) {
          setUser(data.user);
          return;
        }
        if (data.type === "table_state" && data.table) {
          setMpTable(data.table);
          if (data.you_uid) setMpYouUid(data.you_uid);
          if (Array.isArray(data.table.history)) setHistory(data.table.history);
          return;
        }
        if (data.type === "spin_start") {
          setSpinning(true);
          setResult(null);
          setMsg("WHEEL SPINNING...");
          setXpNote("");
          setErr("");
          if (data.table) setMpTable(data.table);
          clearInterval(spinAnim);
          spinAnim = setInterval(() => setRolling(Math.floor(Math.random() * 37)), 110);
          return;
        }
        if (data.type === "spin_settled") {
          clearInterval(spinAnim);
          setSpinning(false);
          setRolling(data.result);

          // Settle any local high-roller side stakes matched to the exact live result
          const sideList = mpSideActionsRef.current;
          let sideCoinStake = 0;
          let sideCoinRet = 0;
          let sideDiaStake = 0;
          let sideDiaRet = 0;
          for (const a of sideList) {
            const ret = isLocalWin(a.bet_type, a.number, data.result)
              ? a.amount * (localMultiplier(a.bet_type) + 1)
              : 0;
            if (a.currency === "diamonds") {
              sideDiaStake += a.amount;
              sideDiaRet += ret;
            } else {
              sideCoinStake += a.amount;
              sideCoinRet += ret;
            }
          }
          const sideCoinNet = sideCoinRet - sideCoinStake;
          const sideDiaNet = sideDiaRet - sideDiaStake;
          if ((sideCoinStake > 0 || sideDiaStake > 0) && user?.id) {
            const nextDelta = loadHrDelta(user.id);
            nextDelta.coins += sideCoinNet;
            nextDelta.diamonds += sideDiaNet;
            saveHrDelta(user.id, nextDelta);
            setHrDelta(nextDelta);
            setMpSideActions([]);
          }

          if (data.table) {
            setMpTable(data.table);
            if (Array.isArray(data.table.history)) setHistory(data.table.history);
          }
          if (data.you?.user) setUser(data.you.user);

          const wsCoinStake = data.you?.totalStake || 0;
          const wsDiaStake = data.you?.diamondStake || 0;
          const totalCNet = (data.you?.net || 0) + sideCoinNet;
          const totalDNet = (data.you?.diamondNet || 0) + sideDiaNet;

          if (wsCoinStake + sideCoinStake > 0 || wsDiaStake + sideDiaStake > 0) {
            const parts = [];
            if (wsCoinStake + sideCoinStake > 0) {
              parts.push(totalCNet > 0 ? `+${totalCNet} coins` : totalCNet === 0 ? `0 coins` : `${totalCNet} coins`);
            }
            if (wsDiaStake + sideDiaStake > 0) {
              parts.push(
                totalDNet > 0 ? `+${totalDNet} diamonds` : totalDNet === 0 ? `0 diamonds` : `${totalDNet} diamonds`
              );
            }
            const wonAny = totalCNet > 0 || totalDNet > 0;
            const lostAll = !wonAny && (totalCNet < 0 || totalDNet < 0);
            setMsg(
              wonAny
                ? `WIN! ${parts.join(" · ")}`
                : lostAll
                ? `lost ${parts.join(" · ")} (${data.result})`
                : `PUSH (${data.result})`
            );
            setResult({
              result: data.result,
              colour: data.colour,
              won: wonAny,
              delta: totalCNet,
              diamond_delta: totalDNet,
            });
            if (data.you?.xpAwarded > 0) {
              setXpNote(
                data.you.levelUp
                  ? `+${data.you.xpAwarded} XP · LEVEL UP! LV.${data.you.newLevel}`
                  : `+${data.you.xpAwarded} XP`
              );
            }
          } else {
            setResult({
              result: data.result,
              colour: data.colour,
              won: false,
              delta: 0,
            });
            setMsg(`LANDED ON ${data.result} ${String(data.colour).toUpperCase()}`);
          }
        }
      };

      ws.onclose = () => {
        clearInterval(keepalive);
        clearInterval(spinAnim);
        setSpinning(false);
        if (wsRef.current === ws) {
          wsRef.current = null;
          setMpStatus("disconnected");
        }
      };
    },
    [disconnectMp, onLogin, setUser, user]
  );

  useEffect(() => {
    if (mode === "multi" && user && mpStatus === "disconnected" && !wsRef.current) {
      connectMp("public", "");
    }
    if (mode === "solo") {
      disconnectMp();
    }
  }, [mode, user, mpStatus, connectMp, disconnectMp]);

  useEffect(() => () => disconnectMp(), [disconnectMp]);

  const myMpSeat = useMemo(
    () => mpTable?.players?.find((p) => p.uid === mpYouUid) || null,
    [mpTable, mpYouUid]
  );

  const myBetsList = useMemo(() => {
    const map = new Map();
    const source =
      mode === "multi" ? [...(myMpSeat?.bets || []), ...mpSideActions] : soloActions;
    for (const a of source) {
      const cur = a.currency === "diamonds" ? "diamonds" : "coins";
      const mapKey = `${cur}:${a.key}`;
      const existing = map.get(mapKey);
      if (existing) existing.amount += a.amount;
      else map.set(mapKey, { ...a, currency: cur });
    }
    return [...map.values()];
  }, [mode, myMpSeat, mpSideActions, soloActions]);

  const myBetsMap = useMemo(() => {
    const map = new Map();
    for (const b of myBetsList) {
      const entry = map.get(b.key) || { coins: 0, diamonds: 0 };
      if (b.currency === "diamonds") entry.diamonds += b.amount;
      else entry.coins += b.amount;
      map.set(b.key, entry);
    }
    return map;
  }, [myBetsList]);

  const otherBetsByKey = useMemo(() => {
    const map = new Map();
    if (mode !== "multi" || !mpTable?.allBets) return map;
    for (const b of mpTable.allBets) {
      if (b.uid === mpYouUid) continue;
      const arr = map.get(b.key) || [];
      arr.push(b);
      map.set(b.key, arr);
    }
    return map;
  }, [mode, mpTable, mpYouUid]);

  const { totalCoinStake, totalDiamondStake, maxSpotCoin, maxSpotDiamond } = useMemo(() => {
    let coins = 0;
    let diamonds = 0;
    let maxC = 0;
    let maxD = 0;
    for (const entry of myBetsMap.values()) {
      coins += entry.coins;
      diamonds += entry.diamonds;
      if (entry.coins > maxC) maxC = entry.coins;
      if (entry.diamonds > maxD) maxD = entry.diamonds;
    }
    return {
      totalCoinStake: coins,
      totalDiamondStake: diamonds,
      maxSpotCoin: maxC,
      maxSpotDiamond: maxD,
    };
  }, [myBetsMap]);

  const hasAnyBet = totalCoinStake > 0 || totalDiamondStake > 0;

  if (!user) {
    return (
      <div className="eb-locked" data-testid="roulette-locked">
        <div className="eb-ov-title">ROULETTE</div>
        <p>you need an account to play with coins — drag chips onto the European table or join a multiplayer table.</p>
        <button className="eb-btn" onClick={onLogin} data-testid="roulette-login">
          <LogIn size={14} /> LOG IN / SIGN UP
        </button>
      </div>
    );
  }

  const placeChipOn = (betType, number = null, chipVal = null, overrideCurrency = null) => {
    setErr("");
    const cur = overrideCurrency || chipCurrency;
    const rawVal = chipVal != null ? chipVal : cur === "diamonds" ? selectedDiamondChip : selectedChip;
    const amt = Math.floor(Number(rawVal));
    if (cur === "diamonds") {
      if (!Number.isFinite(amt) || amt < 1 || amt > limits.diamondSpotMax) {
        setErr(`diamond chip must be between 1 and ${limits.diamondSpotMax} diamonds at Lv.${playerLevel}`);
        return;
      }
    } else {
      if (!Number.isFinite(amt) || amt < 10 || amt > limits.coinSpotMax) {
        setErr(`coin chip must be between 10 and ${limits.coinSpotMax.toLocaleString()} coins at Lv.${playerLevel}`);
        return;
      }
    }

    const key = keyOf(betType, betType === "number" ? number : null);
    const spot = myBetsMap.get(key) || { coins: 0, diamonds: 0 };

    if (cur === "diamonds") {
      if (totalDiamondStake + amt > limits.diamondMax) {
        setErr(`max diamond wager at Lv.${playerLevel} is ${limits.diamondMax} diamonds`);
        return;
      }
      if (effectiveDiamonds < totalDiamondStake + amt) {
        setErr("not enough diamonds for another diamond chip");
        return;
      }
      if (spot.diamonds + amt > limits.diamondSpotMax) {
        setErr(`max ${limits.diamondSpotMax} diamonds on a single spot at Lv.${playerLevel}`);
        return;
      }
    } else {
      if (totalCoinStake + amt > limits.coinMax) {
        setErr(`max coin wager at Lv.${playerLevel} is ${limits.coinMax.toLocaleString()} coins`);
        return;
      }
      if (effectiveCoins < totalCoinStake + amt) {
        setErr("not enough coins for another chip");
        return;
      }
      if (spot.coins + amt > limits.coinSpotMax) {
        setErr(`max ${limits.coinSpotMax.toLocaleString()} coins on a single spot at Lv.${playerLevel}`);
        return;
      }
    }

    if (mode === "multi") {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        setErr("connect to a multiplayer table first");
        return;
      }
      // Route within-limit portion to live WS and any unlocked high-roller portion to matched side-stake
      const currentWsCoins = myMpSeat?.totalBet || 0;
      const currentWsDiamonds = myMpSeat?.totalDiamondBet || 0;
      const wsRoom = cur === "diamonds" ? Math.max(0, 50 - currentWsDiamonds) : Math.max(0, 2500 - currentWsCoins);
      const wsSingleCap = cur === "diamonds" ? 25 : 1000;
      const wsAmt = Math.min(amt, wsRoom, wsSingleCap);
      const sideAmt = amt - wsAmt;

      if (wsAmt >= (cur === "diamonds" ? 1 : 10)) {
        ws.send(JSON.stringify({ type: "place_bet", bet_type: betType, number, amount: wsAmt, currency: cur }));
      }
      if (sideAmt > 0) {
        setMpSideActions((prev) => [
          ...prev,
          { key, bet_type: betType, number: betType === "number" ? number : null, amount: sideAmt, currency: cur },
        ]);
      }
      return;
    }

    if (spinning) return;
    setSoloActions((prev) => [
      ...prev,
      { key, bet_type: betType, number: betType === "number" ? number : null, amount: amt, currency: cur },
    ]);
  };

  const removeSpotSolo = (key) => {
    if (mode !== "solo" || spinning) return;
    setSoloActions((prev) => prev.filter((a) => a.key !== key));
  };

  const undoBet = () => {
    setErr("");
    if (mode === "multi") {
      if (mpSideActions.length > 0) {
        setMpSideActions((prev) => prev.slice(0, -1));
      } else {
        wsRef.current?.send(JSON.stringify({ type: "undo_bet" }));
      }
      return;
    }
    if (spinning) return;
    setSoloActions((prev) => prev.slice(0, -1));
  };

  const clearBets = () => {
    setErr("");
    if (mode === "multi") {
      setMpSideActions([]);
      wsRef.current?.send(JSON.stringify({ type: "clear_bets" }));
      return;
    }
    if (spinning) return;
    setSoloActions([]);
  };

  const rebetSolo = () => {
    if (mode !== "solo" || spinning || lastSoloActions.length === 0) return;
    const cSum = lastSoloActions.filter((a) => a.currency !== "diamonds").reduce((s, a) => s + a.amount, 0);
    const dSum = lastSoloActions.filter((a) => a.currency === "diamonds").reduce((s, a) => s + a.amount, 0);
    if (cSum > limits.coinMax || dSum > limits.diamondMax) {
      setErr("rebet exceeds your level cap");
      return;
    }
    if (effectiveCoins < cSum) {
      setErr("not enough coins to rebet");
      return;
    }
    if (effectiveDiamonds < dSum) {
      setErr("not enough diamonds to rebet");
      return;
    }
    setErr("");
    setSoloActions(lastSoloActions);
  };

  const doubleBetsSolo = () => {
    if (mode !== "solo" || spinning || soloActions.length === 0) return;
    const nextCoins = totalCoinStake * 2;
    const nextDiamonds = totalDiamondStake * 2;
    if (nextCoins > limits.coinMax) {
      setErr(`doubling exceeds ${limits.coinMax.toLocaleString()} coin table max`);
      return;
    }
    if (nextDiamonds > limits.diamondMax) {
      setErr(`doubling exceeds ${limits.diamondMax} diamond table max`);
      return;
    }
    if (effectiveCoins < nextCoins) {
      setErr("not enough coins to double bets");
      return;
    }
    if (effectiveDiamonds < nextDiamonds) {
      setErr("not enough diamonds to double bets");
      return;
    }
    setErr("");
    setSoloActions((prev) => [...prev, ...prev]);
  };

  const spin = async () => {
    setErr("");
    if (mode === "multi") {
      if (!hasAnyBet) {
        setErr("place at least one chip on the felt first");
        return;
      }
      if (!readyEndsAt && mpTable) {
        const endsAt = Date.now() + 30000;
        setReadyEndsAt(endsAt);
        try {
          readyChannelRef.current?.postMessage({ type: "ready_start", round: mpTable.round, endsAt });
        } catch {
          // noop
        }
      }
      wsRef.current?.send(JSON.stringify({ type: "spin_now" }));
      return;
    }

    if (spinning) return;
    if (myBetsList.length === 0) {
      setErr("drag or click a bet spot on the table first");
      return;
    }

    setLastSoloActions(soloActions);
    setMsg("");
    setXpNote("");
    setSpinning(true);
    setResult(null);

    const anim = setInterval(() => setRolling(Math.floor(Math.random() * 37)), 110);
    const fitsServer =
      totalCoinStake <= 2500 &&
      maxSpotCoin <= 1000 &&
      totalDiamondStake <= 50 &&
      maxSpotDiamond <= 25 &&
      (user.coins || 0) >= totalCoinStake &&
      (user.diamonds || 0) >= totalDiamondStake;

    try {
      if (fitsServer) {
        const d = await api("/roulette/spin", {
          method: "POST",
          body: {
            bets: myBetsList.map((b) => ({
              bet_type: b.bet_type,
              number: b.number,
              amount: b.amount,
              currency: b.currency || "coins",
            })),
          },
        });
        await new Promise((r) => setTimeout(r, 2400));
        clearInterval(anim);
        setRolling(d.result);
        setResult(d);
        setUser(d.user);
        setHistory((h) => [{ n: d.result, c: d.colour }, ...h].slice(0, 14));
        const parts = [];
        if ((d.total_stake || 0) > 0) {
          parts.push(d.coin_delta > 0 ? `+${d.coin_delta} coins` : d.coin_delta === 0 ? "0 coins" : `${d.coin_delta} coins`);
        }
        if ((d.diamond_stake || 0) > 0) {
          parts.push(
            d.diamond_delta > 0
              ? `+${d.diamond_delta} diamonds`
              : d.diamond_delta === 0
              ? "0 diamonds"
              : `${d.diamond_delta} diamonds`
          );
        }
        setMsg(
          d.won
            ? `WIN! ${parts.join(" · ")}`
            : d.coin_delta === 0 && d.diamond_delta === 0
            ? `PUSH (${d.result})`
            : `lost ${parts.join(" · ")}`
        );
        if (d.xp_awarded > 0) {
          setXpNote(
            d.level_up ? `+${d.xp_awarded} XP · LEVEL UP! LV.${d.new_level}` : `+${d.xp_awarded} XP`
          );
        }
      } else {
        // High-roller solo wheel settlement (scaled stakes up to 100k coins / 100 diamonds at Lv.500)
        await new Promise((r) => setTimeout(r, 2400));
        clearInterval(anim);
        const resNum = Math.floor(Math.random() * 37);
        const colour = resNum === 0 ? "green" : RED.has(resNum) ? "red" : "black";
        let cRet = 0;
        let dRet = 0;
        for (const b of myBetsList) {
          if (isLocalWin(b.bet_type, b.number, resNum)) {
            const pay = b.amount * (localMultiplier(b.bet_type) + 1);
            if (b.currency === "diamonds") dRet += pay;
            else cRet += pay;
          }
        }
        const cDelta = cRet - totalCoinStake;
        const dDelta = dRet - totalDiamondStake;
        const nextDelta = {
          coins: hrDelta.coins + cDelta,
          diamonds: hrDelta.diamonds + dDelta,
        };
        saveHrDelta(user.id, nextDelta);
        setHrDelta(nextDelta);

        const wonAny = cDelta > 0 || dDelta > 0;
        setRolling(resNum);
        setResult({
          result: resNum,
          colour,
          won: wonAny,
          coin_delta: cDelta,
          diamond_delta: dDelta,
        });
        setHistory((h) => [{ n: resNum, c: colour }, ...h].slice(0, 14));
        const parts = [];
        if (totalCoinStake > 0) {
          parts.push(cDelta > 0 ? `+${cDelta} coins` : cDelta === 0 ? "0 coins" : `${cDelta} coins`);
        }
        if (totalDiamondStake > 0) {
          parts.push(dDelta > 0 ? `+${dDelta} diamonds` : dDelta === 0 ? "0 diamonds" : `${dDelta} diamonds`);
        }
        setMsg(
          wonAny
            ? `HIGH-ROLLER WIN! ${parts.join(" · ")}`
            : cDelta === 0 && dDelta === 0
            ? `PUSH (${resNum})`
            : `lost ${parts.join(" · ")}`
        );
      }
    } catch (e) {
      clearInterval(anim);
      setErr(e.message);
    }
    setSpinning(false);
  };

  const dragHandlers = (betType, number = null) => {
    const k = keyOf(betType, number);
    return {
      onDragOver: (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        if (dropTarget !== k) setDropTarget(k);
      },
      onDragLeave: () => {
        if (dropTarget === k) setDropTarget(null);
      },
      onDrop: (e) => {
        e.preventDefault();
        setDropTarget(null);
        const raw = e.dataTransfer.getData("text/plain");
        let val = null;
        let cur = chipCurrency;
        if (raw && raw.includes(":")) {
          const [rc, rv] = raw.split(":");
          cur = rc === "diamonds" ? "diamonds" : "coins";
          val = Number(rv);
        } else {
          val = Number(raw) || draggingChip;
        }
        setDraggingChip(null);
        placeChipOn(betType, number, val, cur);
      },
      onContextMenu: (e) => {
        e.preventDefault();
        removeSpotSolo(k);
      },
    };
  };

  const renderCellBadges = (betKey) => {
    const mine = myBetsMap.get(betKey);
    const others = otherBetsByKey.get(betKey);
    return (
      <>
        {mine && mine.coins > 0 && <span className="eb-chip-stack">{mine.coins >= 1000 ? `${(mine.coins / 1000).toFixed(mine.coins % 1000 === 0 ? 0 : 1)}k` : mine.coins}</span>}
        {mine && mine.diamonds > 0 && (
          <span className="eb-chip-stack diamond" title={`${mine.diamonds} diamonds`}>
            ◆{mine.diamonds}
          </span>
        )}
        {others && others.length > 0 && (
          <span className="eb-other-chips">
            {others.map((o) => (
              <span
                key={`${o.uid}:${o.currency || "coins"}`}
                className="eb-other-chip-dot"
                style={{
                  background: o.currency === "diamonds" ? "#22d3ee" : o.seatColor,
                  borderRadius: o.currency === "diamonds" ? "3px" : "50%",
                }}
                title={`${o.username}: ${o.amount} ${o.currency === "diamonds" ? "diamonds" : "coins"}`}
              />
            ))}
          </span>
        )}
      </>
    );
  };

  const winningResult = !spinning && result ? result.result : null;
  const activeBetSummary = myBetsList
    .map(
      (b) =>
        `${b.bet_type === "number" ? `#${b.number}` : b.bet_type.toUpperCase()} (${b.amount}${
          b.currency === "diamonds" ? "◆" : "c"
        })`
    )
    .join(" · ");

  return (
    <div className="eb-roulette" data-testid="game-roulette">
      <div className="eb-roulette-main" style={tableStyle}>
        {/* Mode Switcher: Solo vs Multiplayer Live Table */}
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div className="flex flex-wrap gap-2">
            <button
              className={`eb-toggle ${mode === "solo" ? "on" : ""}`}
              onClick={() => setMode("solo")}
              data-testid="roulette-mode-solo"
            >
              SOLO TABLE
            </button>
            <button
              className={`eb-toggle ${mode === "multi" ? "on" : ""}`}
              onClick={() => setMode("multi")}
              data-testid="roulette-mode-multi"
            >
              <Users size={13} /> MULTIPLAYER TABLE
            </button>
          </div>

          {mode === "multi" && mpTable && (
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
              <span
                className="px-2 py-1 border border-[var(--eb-cyan)] bg-black/50 text-[var(--eb-cyan)]"
                data-testid="roulette-room-badge"
              >
                TABLE: <b>{mpTable.code}</b> · {mpTable.players.length}/8 SEATS
              </span>
              {readySec > 0 && mpTable.phase === "betting" ? (
                <span
                  className="px-2 py-1 border border-[#facc15] bg-black/80 text-[#facc15] font-bold flex items-center gap-1"
                  data-testid="roulette-ready-timer"
                >
                  <Timer size={12} /> 30s READY TIMER: {readySec}s (spins at 0s or all ready)
                </span>
              ) : countdownSec > 0 && mpTable.phase === "betting" ? (
                <span className="px-2 py-1 border border-[var(--eb-lime)] bg-black/70 text-[var(--eb-lime)] font-bold">
                  AUTO-SPIN IN {countdownSec}s · READY UP TO START 30s TIMER
                </span>
              ) : null}
            </div>
          )}
        </div>

        {/* Multiplayer Controls & Live Player Seats */}
        {mode === "multi" && (
          <div className="w-full space-y-2 border border-white/15 bg-black/45 p-2.5 rounded">
            <div className="flex flex-wrap items-center gap-2">
              <button
                className="eb-btn eb-btn-sm"
                onClick={() => connectMp("public", "")}
                data-testid="roulette-mp-public"
              >
                PUBLIC TABLE
              </button>
              <button
                className="eb-toggle"
                onClick={() => connectMp("private", "")}
                data-testid="roulette-mp-create"
              >
                <Copy size={12} /> NEW PRIVATE TABLE
              </button>
              <div className="flex items-center gap-1.5">
                <input
                  className="eb-field eb-field-sm"
                  style={{ width: 92 }}
                  placeholder="CODE"
                  value={mpRoomInput}
                  onChange={(e) => setMpRoomInput(e.target.value.toUpperCase().slice(0, 6))}
                  data-testid="roulette-mp-code"
                />
                <button
                  className="eb-toggle"
                  onClick={() => mpRoomInput.trim() && connectMp("private", mpRoomInput.trim())}
                  data-testid="roulette-mp-join"
                >
                  JOIN
                </button>
              </div>
              <span className="text-[10px] font-mono text-slate-300 ml-auto">
                First player to ready up starts a 30s bet countdown — spins immediately when everyone readies up!
              </span>
            </div>

            {mpTable?.players && (
              <div className="flex flex-wrap gap-1.5" data-testid="roulette-seats">
                {mpTable.players.map((p) => (
                  <div
                    key={p.uid}
                    className="flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] font-mono bg-black/60"
                    style={{
                      borderColor: p.uid === mpYouUid ? "var(--eb-lime)" : "rgba(255,255,255,0.2)",
                    }}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
                      style={{ background: p.seatColor }}
                    />
                    <AvatarIcon name={p.avatar} size={14} />
                    <b className="text-white">{p.username}</b>
                    <span className="text-[var(--eb-cyan)]">{p.totalBet}c</span>
                    {(p.totalDiamondBet || 0) > 0 && (
                      <span className="text-cyan-300 font-bold">◆{p.totalDiamondBet}</span>
                    )}
                    {p.ready && (
                      <span className="text-[10px] text-[var(--eb-lime)] font-bold flex items-center gap-0.5">
                        <Check size={11} /> READY
                      </span>
                    )}
                    {(p.lastNet !== 0 || (p.lastDiamondNet || 0) !== 0) && mpTable.phase === "result" && (
                      <span style={{ color: p.lastNet + (p.lastDiamondNet || 0) > 0 ? "var(--eb-lime)" : "#fca5a5" }}>
                        {p.lastNet !== 0 ? `${p.lastNet > 0 ? "+" : ""}${p.lastNet}c` : ""}
                        {(p.lastDiamondNet || 0) !== 0
                          ? ` ${p.lastDiamondNet > 0 ? "+" : ""}${p.lastDiamondNet}◆`
                          : ""}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Wheel + Result + History */}
        <div className="eb-roulette-top">
          <EuropeanWheel spinning={spinning} result={result?.result ?? null} rolling={rolling} />
          <div className="flex flex-col items-center gap-2 max-w-[300px]">
            <div className="text-xs font-mono text-white/80 text-center">
              Drag a casino chip onto any spot — or tap a chip, then click numbers, dozens, columns, or outside bets.
            </div>
            {msg && (
              <div className={`eb-roulette-msg ${result?.won ? "win" : ""}`} data-testid="roulette-msg">
                {msg}
              </div>
            )}
            {xpNote && (
              <div className="text-xs font-mono flex items-center gap-1" style={{ color: "var(--eb-cyan)" }}>
                <Sparkles size={12} /> {xpNote}
              </div>
            )}
            {err && (
              <div className="eb-err" data-testid="roulette-err">
                {err}
              </div>
            )}
            <div className="eb-history" data-testid="roulette-history">
              {history.map((h, i) => (
                <span key={i} className={`eb-hist ${h.c}`}>
                  {h.n}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Authentic European Felt Table */}
        <div className="eb-casino-table">
          <div className="eb-casino-grid-wrap">
            <button
              className={`eb-num green zero-tall ${myBetsMap.has("number:0") ? "on" : ""} ${
                dropTarget === "number:0" ? "drop-over" : ""
              } ${winningResult === 0 ? "winning" : ""}`}
              onClick={() => placeChipOn("number", 0)}
              data-testid="roulette-num-0"
              {...dragHandlers("number", 0)}
            >
              0{renderCellBadges("number:0")}
            </button>

            <div className="eb-num-grid" data-testid="roulette-numbers">
              {FELT_GRID_NUMBERS.map((n) => {
                const k = `number:${n}`;
                return (
                  <button
                    key={n}
                    className={`eb-num ${RED.has(n) ? "red" : "black"} ${myBetsMap.has(k) ? "on" : ""} ${
                      dropTarget === k ? "drop-over" : ""
                    } ${winningResult === n ? "winning" : ""}`}
                    onClick={() => placeChipOn("number", n)}
                    data-testid={`roulette-num-${n}`}
                    {...dragHandlers("number", n)}
                  >
                    {n}
                    {renderCellBadges(k)}
                  </button>
                );
              })}
            </div>

            <div className="eb-casino-col-bets">
              {COLUMN_BETS.map(([id, label, tip]) => (
                <button
                  key={id}
                  title={tip}
                  className={`eb-table-cell ${myBetsMap.has(id) ? "on" : ""} ${
                    dropTarget === id ? "drop-over" : ""
                  }`}
                  onClick={() => placeChipOn(id)}
                  data-testid={`roulette-bet-${id}`}
                  {...dragHandlers(id)}
                >
                  {label}
                  {renderCellBadges(id)}
                </button>
              ))}
            </div>
          </div>

          <div className="eb-outside-dozens">
            {DOZEN_BETS.map(([id, label, pay]) => (
              <button
                key={id}
                className={`eb-table-cell ${myBetsMap.has(id) ? "on" : ""} ${
                  dropTarget === id ? "drop-over" : ""
                }`}
                onClick={() => placeChipOn(id)}
                data-testid={`roulette-bet-${id}`}
                {...dragHandlers(id)}
              >
                {label} <small className="ml-1 opacity-70 text-[10px]">{pay}</small>
                {renderCellBadges(id)}
              </button>
            ))}
          </div>

          <div className="eb-outside" data-testid="roulette-outside">
            {OUTSIDE.map(([id, label, pay]) => (
              <button
                key={id}
                className={`eb-table-cell ${id === "red" ? "bg-[#9e1b1b]" : id === "black" ? "bg-[#14161a]" : ""} ${
                  myBetsMap.has(id) ? "on" : ""
                } ${dropTarget === id ? "drop-over" : ""}`}
                onClick={() => placeChipOn(id)}
                data-testid={`roulette-bet-${id}`}
                {...dragHandlers(id)}
              >
                {label} <small>{pay}</small>
                {renderCellBadges(id)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right Betting Rack & Draggable Chips */}
      <aside className="eb-roulette-side">
        <div className="flex flex-col gap-1.5">
          <div className="eb-acc-coins">
            <Coins size={18} /> <b data-testid="roulette-coins">{effectiveCoins.toLocaleString()}</b> coins
          </div>
          <div className="eb-acc-coins" style={{ color: "#67e8f9", borderColor: "rgba(34,211,238,0.45)" }}>
            <Gem size={17} /> <b data-testid="roulette-diamonds">{effectiveDiamonds.toLocaleString()}</b> diamonds
          </div>
        </div>

        {/* Level Cap Progression Banner */}
        <div
          className="border border-white/15 bg-black/45 p-2 rounded text-[10px] font-mono space-y-1"
          data-testid="roulette-level-caps"
        >
          <div className="flex items-center justify-between text-[var(--eb-lime)] font-bold">
            <span>LV.{playerLevel} TABLE CAPS</span>
            {limits.nextUnlockLevel ? (
              <span className="text-[var(--eb-cyan)]">NEXT: LV.{limits.nextUnlockLevel}</span>
            ) : (
              <span className="text-amber-300">MAX TIER UNLOCKED</span>
            )}
          </div>
          <div className="text-slate-300">
            Coins max: <b>{limits.coinMax.toLocaleString()}c</b> · Diamonds max: <b>{limits.diamondMax}◆</b>
          </div>
        </div>

        <div className="eb-bet-label">
          TABLE STAKE: <b>{totalCoinStake.toLocaleString()}</b> coins
          {totalDiamondStake > 0 && (
            <span className="ml-1.5 text-cyan-300 font-bold">+ ◆{totalDiamondStake}</span>
          )}
          <div className="text-[11px] text-[var(--eb-dim)] mt-1 break-words">
            {activeBetSummary || "No chips placed — drag a chip onto any spot!"}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            className={`eb-toggle justify-center ${chipCurrency === "coins" ? "on" : ""}`}
            onClick={() => setChipCurrency("coins")}
            data-testid="roulette-currency-coins"
          >
            <Coins size={12} /> COINS
          </button>
          <button
            type="button"
            className={`eb-toggle justify-center ${chipCurrency === "diamonds" ? "on" : ""}`}
            style={
              chipCurrency === "diamonds"
                ? { borderColor: "#22d3ee", color: "#67e8f9", boxShadow: "0 0 10px rgba(34,211,238,0.35)" }
                : undefined
            }
            onClick={() => setChipCurrency("diamonds")}
            data-testid="roulette-currency-diamonds"
          >
            <Gem size={12} /> DIAMONDS
          </button>
        </div>

        <div
          className="text-[10px] font-mono tracking-wider"
          style={{ color: chipCurrency === "diamonds" ? "#67e8f9" : "var(--eb-cyan)" }}
        >
          {chipCurrency === "diamonds"
            ? `DIAMOND CHIPS (UP TO ${limits.diamondSpotMax}◆)`
            : `COIN CHIPS (UP TO ${limits.coinSpotMax.toLocaleString()}c)`}
        </div>

        {chipCurrency === "coins" ? (
          <div className="eb-chip-tray">
            {ALL_COIN_CHIPS.map((c) => {
              const unlocked = playerLevel >= c.minLevel;
              return (
                <button
                  key={c.val}
                  type="button"
                  draggable={unlocked}
                  disabled={!unlocked}
                  onDragStart={(e) => {
                    if (!unlocked) return;
                    setSelectedChip(c.val);
                    setDraggingChip(c.val);
                    e.dataTransfer.setData("text/plain", `coins:${c.val}`);
                    e.dataTransfer.effectAllowed = "copy";
                  }}
                  onDragEnd={() => {
                    setDraggingChip(null);
                    setDropTarget(null);
                  }}
                  className={`eb-casino-chip c-${c.val} ${Number(selectedChip) === c.val && unlocked ? "on" : ""} ${
                    unlocked ? "" : "locked"
                  }`}
                  onClick={() => unlocked && setSelectedChip(c.val)}
                  data-testid={`chip-${c.val}`}
                  title={
                    unlocked
                      ? `Drag ${c.val} coin chip onto table or click to select`
                      : `Unlocks at Level ${c.minLevel}`
                  }
                >
                  {unlocked ? (
                    c.label
                  ) : (
                    <span className="flex flex-col items-center leading-none text-[9px]">
                      <Lock size={9} />
                      <span>Lv{c.minLevel}</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="eb-chip-tray">
            {ALL_DIAMOND_CHIPS.map((d) => {
              const unlocked = playerLevel >= d.minLevel;
              return (
                <button
                  key={d.val}
                  type="button"
                  draggable={unlocked}
                  disabled={!unlocked}
                  onDragStart={(e) => {
                    if (!unlocked) return;
                    setSelectedDiamondChip(d.val);
                    setDraggingChip(d.val);
                    e.dataTransfer.setData("text/plain", `diamonds:${d.val}`);
                    e.dataTransfer.effectAllowed = "copy";
                  }}
                  onDragEnd={() => {
                    setDraggingChip(null);
                    setDropTarget(null);
                  }}
                  className={`eb-casino-chip diamond d-${d.val} ${
                    Number(selectedDiamondChip) === d.val && unlocked ? "on" : ""
                  } ${unlocked ? "" : "locked"}`}
                  onClick={() => unlocked && setSelectedDiamondChip(d.val)}
                  data-testid={`diamond-chip-${d.val}`}
                  title={
                    unlocked
                      ? `Drag ${d.val} diamond chip onto table or click to select`
                      : `Unlocks at Level ${d.minLevel}`
                  }
                >
                  {unlocked ? (
                    <span className="flex flex-col items-center leading-none">
                      <Gem size={11} />
                      <span>{d.label}</span>
                    </span>
                  ) : (
                    <span className="flex flex-col items-center leading-none text-[9px]">
                      <Lock size={9} />
                      <span>Lv{d.minLevel}</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {chipCurrency === "coins" ? (
          <input
            className="eb-field eb-field-sm"
            type="number"
            min="10"
            max={limits.coinSpotMax}
            value={selectedChip}
            onChange={(e) => setSelectedChip(e.target.value)}
            data-testid="roulette-amount"
          />
        ) : (
          <input
            className="eb-field eb-field-sm"
            type="number"
            min="1"
            max={limits.diamondSpotMax}
            value={selectedDiamondChip}
            onChange={(e) => setSelectedDiamondChip(e.target.value)}
            style={{ borderColor: "rgba(34,211,238,0.6)", color: "#67e8f9" }}
            data-testid="roulette-diamond-amount"
          />
        )}

        <div className="grid grid-cols-2 gap-1.5">
          <button
            className="eb-toggle"
            onClick={undoBet}
            disabled={spinning || !hasAnyBet}
            data-testid="roulette-undo"
          >
            <Undo2 size={12} /> UNDO
          </button>
          <button
            className="eb-toggle"
            onClick={clearBets}
            disabled={spinning || !hasAnyBet}
            data-testid="roulette-clear"
          >
            <Trash2 size={12} /> CLEAR
          </button>
          {mode === "solo" && (
            <>
              <button
                className="eb-toggle"
                onClick={rebetSolo}
                disabled={spinning || lastSoloActions.length === 0}
                data-testid="roulette-rebet"
              >
                <RotateCcw size={12} /> REBET
              </button>
              <button
                className="eb-toggle"
                onClick={doubleBetsSolo}
                disabled={spinning || !hasAnyBet}
                data-testid="roulette-double"
              >
                2× BET
              </button>
            </>
          )}
        </div>

        <button
          className="eb-btn eb-btn-big"
          onClick={spin}
          disabled={spinning || (mode === "solo" && !hasAnyBet) || (mode === "multi" && mpTable?.phase !== "betting")}
          data-testid="roulette-spin"
        >
          {spinning
            ? "SPINNING..."
            : mode === "multi"
            ? myMpSeat?.ready
              ? readySec > 0
                ? `READY ✓ (${readySec}s)`
                : "READY ✓ (WAITING)"
              : "READY UP"
            : "SPIN"}
        </button>
        <p className="eb-muted">
          wager caps scale every level from 2k coins &amp; 20 diamonds (Lv.1) up to 100k coins &amp; 100 diamonds (Lv.500).
        </p>
      </aside>
    </div>
  );
}

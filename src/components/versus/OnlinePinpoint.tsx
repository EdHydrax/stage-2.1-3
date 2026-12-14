import React, { useEffect, useMemo, useRef, useState } from "react";
import { Flag, Globe, Loader2, LogIn, MapPin, Timer, Trophy } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useVersus } from "@/hooks/useVersus";
import Lobby from "@/components/versus/Lobby";
import RankBadge from "@/components/RankBadge";
import { PinpointWorldMap, RealStreetView360 } from "@/components/games/PinpointGame";
import { haversineKm, scoreFromDistanceKm } from "@/data/pinpointLocations";
import {
  fetchRandomPinpointRounds,
  reverseGeocodeNominatim,
  type PinpointRealLocation,
} from "@/lib/panoramax";

interface RoundGuess {
  round: number;
  pts: number;
  km: number;
  lat: number;
  lng: number;
}

export default function OnlinePinpoint({ onLogin }: { onLogin: () => void }) {
  const { user, refreshUser } = useAuth();
  const [locations, setLocations] = useState<PinpointRealLocation[]>([]);
  const [loadingRounds, setLoadingRounds] = useState(false);
  const [roundLabels, setRoundLabels] = useState<Record<number, { city: string; country: string; road?: string }>>({});
  const [roundIdx, setRoundIdx] = useState(0);
  const [guess, setGuess] = useState<{ lat: number; lng: number } | null>(null);
  const [clueUsed, setClueUsed] = useState(false);
  const [clueText, setClueText] = useState("");
  const [myGuesses, setMyGuesses] = useState<Record<number, RoundGuess>>({});
  const [oppGuesses, setOppGuesses] = useState<Record<number, RoundGuess>>({});
  const [roundTimer, setRoundTimer] = useState(45);
  const settledRef = useRef(false);
  const oppIsCpuRef = useRef(false);
  const initializedMatchRef = useRef("");

  const curLoc = locations[roundIdx];

  const vs = useVersus("pinpoint", (msg) => {
    if (msg.type === "pinpoint_rounds" && Array.isArray(msg.rounds)) {
      setLocations(msg.rounds as PinpointRealLocation[]);
      setLoadingRounds(false);
      setRoundIdx(0);
      setGuess(null);
      setClueUsed(false);
      setClueText("");
      setRoundLabels({});
      setMyGuesses({});
      setOppGuesses({});
      settledRef.current = false;
    }
    if (msg.type === "pinpoint_guess" && typeof msg.round === "number") {
      setOppGuesses((prev) => ({
        ...prev,
        [msg.round as number]: {
          round: msg.round as number,
          pts: Number(msg.pts) || 0,
          km: Number(msg.km) || 0,
          lat: Number(msg.lat) || 0,
          lng: Number(msg.lng) || 0,
        },
      }));
    }
  });

  // Host (or CPU match player) fetches 5 genuinely random real Panoramax 360° locations & broadcasts them
  useEffect(() => {
    if (vs.phase !== "matched" && vs.phase !== "playing") {
      initializedMatchRef.current = "";
      return;
    }
    const matchKey = `${vs.info.roomCode || "cpu"}:${vs.info.opponent?.id || "opp"}`;
    if (initializedMatchRef.current === matchKey) return;
    initializedMatchRef.current = matchKey;

    oppIsCpuRef.current = Boolean(vs.info.opponent?.cpu);
    setRoundIdx(0);
    setGuess(null);
    setClueUsed(false);
    setClueText("");
    setRoundLabels({});
    setMyGuesses({});
    setOppGuesses({});
    settledRef.current = false;
    setLocations([]);
    setLoadingRounds(true);

    const shouldFetch = Boolean(vs.info.isHost || vs.info.opponent?.cpu);
    if (shouldFetch) {
      fetchRandomPinpointRounds(5)
        .then((rounds) => {
          setLocations(rounds);
          setLoadingRounds(false);
          if (!vs.info.opponent?.cpu) {
            vs.send({ type: "pinpoint_rounds", rounds });
          }
        })
        .catch(() => {
          setLoadingRounds(false);
        });
    }
  }, [vs.phase, vs.info.roomCode, vs.info.isHost, vs.info.opponent?.cpu, vs.info.opponent?.id]);

  const myCur = myGuesses[roundIdx];
  const oppCur = oppGuesses[roundIdx];
  const roundReadyToAdvance = Boolean(myCur && (oppCur || oppIsCpuRef.current));

  // Reverse geocode actual coordinates once both guesses are locked for the round
  useEffect(() => {
    if (!roundReadyToAdvance || !curLoc || roundLabels[roundIdx]) return;
    reverseGeocodeNominatim(curLoc.lat, curLoc.lng).then((lbl) => {
      setRoundLabels((prev) => ({ ...prev, [roundIdx]: lbl }));
    });
  }, [roundReadyToAdvance, curLoc, roundIdx, roundLabels]);

  // Countdown per round while waiting for guess
  useEffect(() => {
    if ((vs.phase !== "matched" && vs.phase !== "playing") || !curLoc || myCur) {
      setRoundTimer(45);
      return;
    }
    let left = 45;
    setRoundTimer(left);
    const id = window.setInterval(() => {
      left -= 1;
      setRoundTimer(Math.max(0, left));
      if (left <= 0) {
        window.clearInterval(id);
        submitGuess(guess || { lat: 0, lng: 0 });
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [vs.phase, curLoc?.id, roundIdx, Boolean(myCur)]);

  const submitGuess = (pickedPos = guess) => {
    if (!curLoc || myCur) return;
    const g = pickedPos || { lat: 0, lng: 0 };
    const km = haversineKm(g.lat, g.lng, curLoc.lat, curLoc.lng);
    const pts = Math.max(0, scoreFromDistanceKm(km) - (clueUsed ? 500 : 0));
    const entry: RoundGuess = { round: roundIdx, pts, km, lat: g.lat, lng: g.lng };
    setMyGuesses((prev) => ({ ...prev, [roundIdx]: entry }));

    if (!oppIsCpuRef.current) {
      vs.send({ type: "pinpoint_guess", round: roundIdx, pts, km, lat: g.lat, lng: g.lng });
    } else {
      window.setTimeout(() => {
        const offsetLat = (Math.random() - 0.5) * 24;
        const offsetLng = (Math.random() - 0.5) * 36;
        const cLat = Math.max(-80, Math.min(80, curLoc.lat + offsetLat));
        const cLng = curLoc.lng + offsetLng;
        const cKm = haversineKm(cLat, cLng, curLoc.lat, curLoc.lng);
        const cPts = scoreFromDistanceKm(cKm);
        setOppGuesses((prev) => ({
          ...prev,
          [roundIdx]: { round: roundIdx, pts: cPts, km: cKm, lat: cLat, lng: cLng },
        }));
      }, 650);
    }
  };

  const myTotal = useMemo(
    () => Object.values(myGuesses).reduce((s, r) => s + r.pts, 0),
    [myGuesses]
  );
  const oppTotal = useMemo(
    () => Object.values(oppGuesses).reduce((s, r) => s + r.pts, 0),
    [oppGuesses]
  );

  // Settle match once all 5 rounds completed by both players
  useEffect(() => {
    if (
      (vs.phase !== "matched" && vs.phase !== "playing") ||
      settledRef.current ||
      Object.keys(myGuesses).length < 5 ||
      Object.keys(oppGuesses).length < 5
    ) {
      return;
    }
    settledRef.current = true;
    if (myTotal > oppTotal) {
      vs.send({ type: "game_win", reason: `won Pinpoint ${myTotal.toLocaleString()} vs ${oppTotal.toLocaleString()}` });
    } else if (myTotal === oppTotal) {
      vs.send({ type: "game_draw", reason: `tied Pinpoint ${myTotal.toLocaleString()} pts` });
    } else if (oppIsCpuRef.current) {
      vs.send({ type: "forfeit" });
    }
  }, [vs.phase, myGuesses, oppGuesses, myTotal, oppTotal]);

  useEffect(() => {
    if (vs.phase === "over") refreshUser();
  }, [vs.phase, refreshUser]);

  if (!user) {
    return (
      <div className="eb-vs-lobby" data-testid="pinpoint-need-login">
        <h3 className="eb-shop-head">PINPOINT ONLINE GEOGUESSR</h3>
        <p className="eb-muted">
          log in to duel opponents across 5 real 360° Panoramax street-view locations (zero API cost).
        </p>
        <button className="eb-btn" onClick={onLogin} data-testid="pinpoint-login">
          <LogIn size={14} /> LOG IN
        </button>
      </div>
    );
  }

  if (vs.phase === "over") {
    const r = vs.info.result;
    return (
      <div className="eb-panel p-5 text-center space-y-3" data-testid="online-pinpoint-over">
        <div className="text-xl font-bold flex items-center justify-center gap-2 text-[var(--eb-lime)]">
          <Trophy size={20} />
          {r?.draw ? "DRAW MATCH!" : r?.you_won ? "VICTORY!" : "DEFEAT"}
        </div>
        <div className="text-xs font-mono text-slate-300">
          {r?.reason || `Final Score: ${myTotal.toLocaleString()} vs ${oppTotal.toLocaleString()}`}
        </div>
        {r && r.coins_awarded > 0 && (
          <div className="text-sm font-mono font-bold text-[var(--eb-cyan)]">
            +{r.coins_awarded} coins {r.xp_awarded ? `· +${r.xp_awarded} XP` : ""}
          </div>
        )}
        <button type="button" className="eb-btn" onClick={() => vs.close()}>
          PLAY AGAIN / BACK TO LOBBY
        </button>
      </div>
    );
  }

  if (vs.phase !== "matched" && vs.phase !== "playing") {
    return (
      <div className="eb-game-single" data-testid="game-online-pinpoint">
        <Lobby
          game="pinpoint"
          phase={vs.phase}
          info={vs.info}
          onConnect={vs.connect}
          onPlayCpu={() => vs.send({ type: "play_cpu" })}
          onCancel={vs.close}
        />
      </div>
    );
  }

  const revealedPlace = roundLabels[roundIdx];

  return (
    <div className="space-y-3" data-testid="online-pinpoint-arena">
      <div className="eb-panel p-3 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
        <div className="flex items-center gap-2">
          <Globe size={15} style={{ color: "var(--eb-lime)" }} />
          <b>{vs.info.me?.username || "YOU"}</b>
          {vs.info.me?.username && <RankBadge username={vs.info.me.username} size="xs" />}
          <span className="text-[var(--eb-lime)] font-bold">{myTotal.toLocaleString()}</span>
        </div>
        <div className="flex items-center gap-2 text-[var(--eb-cyan)]">
          <span>ROUND {roundIdx + 1}/5</span>
          {!myCur && curLoc && (
            <span className="px-2 py-0.5 border border-amber-400 text-amber-300 font-bold flex items-center gap-1">
              <Timer size={11} /> {roundTimer}s
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[var(--eb-magenta)] font-bold">{oppTotal.toLocaleString()}</span>
          <b>{vs.info.opponent?.username || "OPPONENT"}</b>
          {vs.info.opponent?.username && !vs.info.opponent.cpu && (
            <RankBadge username={vs.info.opponent.username} size="xs" />
          )}
        </div>
      </div>

      {loadingRounds || !curLoc ? (
        <div className="eb-panel py-16 text-center space-y-2">
          <Loader2 size={28} className="animate-spin mx-auto text-[var(--eb-cyan)]" />
          <div className="text-xs font-mono text-slate-300">
            Syncing 5 random real 360° Panoramax Street View stops across both players...
          </div>
        </div>
      ) : (
        <div className="eb-panel p-3 space-y-3">
          <RealStreetView360
            location={curLoc}
            showClue={clueUsed}
            clueText={clueText}
            onToggleClue={() => {
              if (myCur) return;
              setClueUsed(true);
              const ns = curLoc.lat >= 0 ? "Northern Hemisphere" : "Southern Hemisphere";
              const ew = curLoc.lng >= 0 ? "Eastern Hemisphere" : "Western Hemisphere";
              setClueText(`${ns}, ${ew} · Panoramax zone: ${curLoc.regionHint}`);
            }}
          />

          <PinpointWorldMap
            guess={myCur ? { lat: myCur.lat, lng: myCur.lng } : guess}
            actual={roundReadyToAdvance ? { lat: curLoc.lat, lng: curLoc.lng } : null}
            disabled={Boolean(myCur)}
            onPick={(lat, lng) => setGuess({ lat, lng })}
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            {!myCur ? (
              <>
                <span className="text-xs font-mono eb-muted">
                  {guess
                    ? "Click LOCK PINPOINT to submit your round guess."
                    : "Drag the 360° photo above, then drop your pin on OpenStreetMap."}
                </span>
                <button
                  type="button"
                  className="eb-btn"
                  disabled={!guess}
                  onClick={() => submitGuess(guess)}
                  data-testid="online-pinpoint-guess"
                >
                  <MapPin size={14} /> LOCK PINPOINT
                </button>
              </>
            ) : !roundReadyToAdvance ? (
              <span className="text-xs font-mono text-[var(--eb-cyan)]">
                Pin locked ({myCur.pts} pts)! Waiting for {vs.info.opponent?.username || "opponent"}...
              </span>
            ) : (
              <>
                <div className="text-xs font-mono text-white">
                  <Flag size={13} className="inline mr-1 text-[var(--eb-lime)]" />
                  <b>
                    {revealedPlace
                      ? `${revealedPlace.road ? `${revealedPlace.road}, ` : ""}${revealedPlace.city}, ${revealedPlace.country}`
                      : `${curLoc.regionHint} (${curLoc.lat.toFixed(2)}°, ${curLoc.lng.toFixed(2)}°)`}
                  </b>{" "}
                  · You: <b>+{myCur.pts}</b> ({Math.round(myCur.km)} km) · Opponent:{" "}
                  <b>+{oppCur?.pts ?? 0}</b> ({Math.round(oppCur?.km ?? 0)} km)
                </div>
                {roundIdx + 1 < 5 ? (
                  <button
                    type="button"
                    className="eb-btn"
                    onClick={() => {
                      setRoundIdx((i) => i + 1);
                      setGuess(null);
                      setClueUsed(false);
                      setClueText("");
                    }}
                  >
                    NEXT ROUND →
                  </button>
                ) : (
                  <span className="text-xs font-mono text-[var(--eb-lime)] font-bold">
                    SETTLING MATCH RESULT...
                  </span>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

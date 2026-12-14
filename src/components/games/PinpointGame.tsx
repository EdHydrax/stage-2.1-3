import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  Flag,
  Globe,
  HelpCircle,
  Loader2,
  MapPin,
  RefreshCw,
  RotateCcw,
  Trophy,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { haversineKm, scoreFromDistanceKm } from "@/data/pinpointLocations";
import {
  fetchRandomPinpointRounds,
  fetchReplacementPinpointRound,
  reverseGeocodeNominatim,
  stepAlongStreet,
  type PinpointRealLocation,
} from "@/lib/panoramax";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { addLocalArcadeCoins } from "@/lib/clientCosmetics";

declare global {
  interface Window {
    L?: any;
  }
}

const COMPASS_LABELS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

function headingLabel(deg: number) {
  const norm = ((deg % 360) + 360) % 360;
  return `${Math.round(norm)}° ${COMPASS_LABELS[Math.round(norm / 45) % 8]}`;
}

export function RealStreetView360({
  location,
  onLocationChange,
  onBadImageSkip,
  showClue,
  clueText,
  onToggleClue,
}: {
  location: PinpointRealLocation;
  onLocationChange?: (next: PinpointRealLocation) => void;
  onBadImageSkip?: () => void;
  showClue: boolean;
  clueText?: string;
  onToggleClue?: () => void;
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [lon, setLon] = useState(0);
  const [lat, setLat] = useState(2);
  const [fov, setFov] = useState(74);
  const [imgLoading, setImgLoading] = useState(true);
  const [imgError, setImgError] = useState<string | null>(null);
  const [stepping, setStepping] = useState(false);

  const viewStateRef = useRef({ lon: 0, lat: 2, fov: 74 });
  viewStateRef.current = { lon, lat, fov };

  const dragRef = useRef<{
    down: boolean;
    startX: number;
    startY: number;
    startLon: number;
    startLat: number;
  }>({ down: false, startX: 0, startY: 0, startLon: 0, startLat: 2 });

  // Reset vertical tilt & FOV when jumping to a new round photo
  useEffect(() => {
    setLon(0);
    setLat(2);
    setFov(74);
  }, [location.id]);

  // Mount Three.js 360° Equirectangular Sphere Renderer
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 760;
    const height = container.clientHeight || 340;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(viewStateRef.current.fov, width / height, 0.1, 1100);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const geometry = new THREE.SphereGeometry(500, 60, 40);
    // Invert sphere geometry so equirectangular panorama faces inward
    geometry.scale(-1, 1, 1);

    const material = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const sphere = new THREE.Mesh(geometry, material);
    scene.add(sphere);

    let disposed = false;
    let activeTexture: THREE.Texture | null = null;

    setImgLoading(true);
    setImgError(null);

    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");
    loader.load(
      location.imageUrl,
      (tex) => {
        if (disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        activeTexture = tex;
        material.map = tex;
        material.needsUpdate = true;
        setImgLoading(false);
        setImgError(null);
      },
      undefined,
      () => {
        if (disposed) return;
        setImgLoading(false);
        setImgError("Panorama image failed to load from host.");
      }
    );

    const onResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || 760;
      const h = container.clientHeight || 340;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    let rafId = 0;
    const animate = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      const { lon: curLon, lat: curLat, fov: curFov } = viewStateRef.current;
      if (Math.abs(camera.fov - curFov) > 0.05) {
        camera.fov = curFov;
        camera.updateProjectionMatrix();
      }
      const clampedLat = Math.max(-80, Math.min(80, curLat));
      const phi = THREE.MathUtils.degToRad(90 - clampedLat);
      const theta = THREE.MathUtils.degToRad(curLon);
      const target = new THREE.Vector3(
        500 * Math.sin(phi) * Math.cos(theta),
        500 * Math.cos(phi),
        500 * Math.sin(phi) * Math.sin(theta)
      );
      camera.lookAt(target);
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      if (activeTexture) activeTexture.dispose();
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [location.imageUrl]);

  const handleStep = async (url?: string) => {
    if (!url || !onLocationChange || stepping) return;
    setStepping(true);
    const next = await stepAlongStreet(url, location.regionHint);
    setStepping(false);
    if (next) onLocationChange(next);
  };

  const compassDeg = (location.azimuth + lon + 90) % 360;

  return (
    <div
      className="relative rounded border-2 border-[var(--eb-line)] overflow-hidden bg-slate-950 select-none"
      data-testid="pinpoint-streetview"
    >
      <div
        ref={mountRef}
        className="w-full h-[290px] sm:h-[360px] cursor-grab active:cursor-grabbing"
        onMouseDown={(e) => {
          dragRef.current = {
            down: true,
            startX: e.clientX,
            startY: e.clientY,
            startLon: lon,
            startLat: lat,
          };
        }}
        onMouseMove={(e) => {
          if (!dragRef.current.down) return;
          const speed = fov / 380;
          const dx = e.clientX - dragRef.current.startX;
          const dy = e.clientY - dragRef.current.startY;
          setLon(dragRef.current.startLon - dx * speed);
          setLat(Math.max(-78, Math.min(78, dragRef.current.startLat + dy * speed)));
        }}
        onMouseUp={() => {
          dragRef.current.down = false;
        }}
        onMouseLeave={() => {
          dragRef.current.down = false;
        }}
        onTouchStart={(e) => {
          const t = e.touches[0];
          if (!t) return;
          dragRef.current = {
            down: true,
            startX: t.clientX,
            startY: t.clientY,
            startLon: lon,
            startLat: lat,
          };
        }}
        onTouchMove={(e) => {
          if (!dragRef.current.down) return;
          const t = e.touches[0];
          if (!t) return;
          const speed = fov / 340;
          const dx = t.clientX - dragRef.current.startX;
          const dy = t.clientY - dragRef.current.startY;
          setLon(dragRef.current.startLon - dx * speed);
          setLat(Math.max(-78, Math.min(78, dragRef.current.startLat + dy * speed)));
        }}
        onTouchEnd={() => {
          dragRef.current.down = false;
        }}
        onWheel={(e) => {
          e.preventDefault();
          setFov((f) => Math.max(32, Math.min(95, f + (e.deltaY > 0 ? 5 : -5))));
        }}
      />

      {/* Loading / Error Overlay */}
      {(imgLoading || imgError) && (
        <div className="absolute inset-0 bg-slate-950/80 flex flex-col items-center justify-center gap-2 p-4 text-center pointer-events-auto">
          {imgLoading ? (
            <>
              <Loader2 size={24} className="animate-spin text-[var(--eb-cyan)]" />
              <div className="text-xs font-mono text-slate-200">
                Loading real 360° Street View from Panoramax (0 API cost)...
              </div>
            </>
          ) : (
            <>
              <div className="text-xs font-mono text-rose-300">{imgError}</div>
              {onBadImageSkip && (
                <button type="button" onClick={onBadImageSkip} className="eb-btn eb-btn-sm">
                  <RefreshCw size={12} /> LOAD ANOTHER RANDOM STREET
                </button>
              )}
            </>
          )}
        </div>
      )}

      {/* Top Compass & Controls */}
      <div className="absolute top-2 left-2 right-2 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-black/75 border border-white/25 text-[11px] font-mono text-[var(--eb-lime)]">
          <Compass size={13} />
          <span>{headingLabel(compassDeg)}</span>
          <span className="text-slate-300">· Drag to look 360°</span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1">
          {onToggleClue && (
            <button
              type="button"
              onClick={onToggleClue}
              className="px-2 py-1 rounded bg-black/80 border border-[var(--eb-cyan)] text-[10px] font-mono text-[var(--eb-cyan)] cursor-pointer flex items-center gap-1"
              data-testid="pinpoint-clue-btn"
            >
              <HelpCircle size={11} /> {showClue ? "CLUE SHOWN" : "CLUE (-500)"}
            </button>
          )}
          <button
            type="button"
            onClick={() => setFov((f) => Math.max(32, f - 12))}
            className="p-1.5 rounded bg-black/80 border border-white/25 text-white cursor-pointer"
            title="Zoom in"
          >
            <ZoomIn size={13} />
          </button>
          <button
            type="button"
            onClick={() => setFov((f) => Math.min(95, f + 12))}
            className="p-1.5 rounded bg-black/80 border border-white/25 text-white cursor-pointer"
            title="Zoom out"
          >
            <ZoomOut size={13} />
          </button>
        </div>
      </div>

      {/* Bottom Street Navigation (Step Forward / Back along real road) */}
      {(location.prevItemUrl || location.nextItemUrl || onBadImageSkip) && (
        <div className="absolute bottom-2 left-2 right-2 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-1.5">
            {location.prevItemUrl && onLocationChange && (
              <button
                type="button"
                disabled={stepping}
                onClick={() => handleStep(location.prevItemUrl)}
                className="px-2 py-1 rounded bg-black/80 border border-white/30 text-[11px] font-mono text-white cursor-pointer flex items-center gap-1 hover:border-[var(--eb-cyan)]"
              >
                <ArrowLeft size={12} /> STEP BACK
              </button>
            )}
            {location.nextItemUrl && onLocationChange && (
              <button
                type="button"
                disabled={stepping}
                onClick={() => handleStep(location.nextItemUrl)}
                className="px-2 py-1 rounded bg-black/80 border border-white/30 text-[11px] font-mono text-white cursor-pointer flex items-center gap-1 hover:border-[var(--eb-cyan)]"
              >
                STEP FORWARD <ArrowRight size={12} />
              </button>
            )}
          </div>

          <span className="px-2 py-0.5 rounded bg-black/75 border border-white/20 text-[10px] font-mono text-slate-300">
            Free Panoramax 360° CC-BY-SA
          </span>
        </div>
      )}

      {showClue && clueText && (
        <div
          className="absolute bottom-11 left-2 right-2 p-2 rounded bg-black/85 border border-[var(--eb-cyan)] text-[11px] font-mono text-cyan-200 pointer-events-none"
          data-testid="pinpoint-clue-box"
        >
          FIELD CLUE: {clueText}
        </div>
      )}
    </div>
  );
}

export function PinpointWorldMap({
  guess,
  actual,
  disabled,
  onPick,
}: {
  guess: { lat: number; lng: number } | null;
  actual: { lat: number; lng: number } | null;
  disabled?: boolean;
  onPick: (lat: number, lng: number) => void;
}) {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<any>(null);
  const guessMarkerRef = useRef<any>(null);
  const actualMarkerRef = useRef<any>(null);
  const lineRef = useRef<any>(null);
  const [leafletReady, setLeafletReady] = useState(() => Boolean(typeof window !== "undefined" && window.L));

  useEffect(() => {
    if (window.L) {
      setLeafletReady(true);
      return;
    }
    const id = window.setInterval(() => {
      if (window.L) {
        setLeafletReady(true);
        window.clearInterval(id);
      }
    }, 200);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!leafletReady || !mapElRef.current || leafletMapRef.current) return;
    const L = window.L;
    const map = L.map(mapElRef.current, {
      center: [22, 8],
      zoom: 2,
      minZoom: 1,
      worldCopyJump: true,
    });
    // 100% free open-source OpenStreetMap tiles (zero paid API key or cost)
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18,
    }).addTo(map);

    map.on("click", (e: any) => {
      if (disabled) return;
      const lat = Math.max(-85, Math.min(85, e.latlng.lat));
      const lng = ((((e.latlng.lng + 180) % 360) + 360) % 360) - 180;
      onPick(lat, lng);
    });

    leafletMapRef.current = map;
    return () => {
      map.remove();
      leafletMapRef.current = null;
      guessMarkerRef.current = null;
      actualMarkerRef.current = null;
      lineRef.current = null;
    };
  }, [leafletReady]);

  useEffect(() => {
    const map = leafletMapRef.current;
    if (!map) return;
    map.off("click");
    map.on("click", (e: any) => {
      if (disabled) return;
      const lat = Math.max(-85, Math.min(85, e.latlng.lat));
      const lng = ((((e.latlng.lng + 180) % 360) + 360) % 360) - 180;
      onPick(lat, lng);
    });
  }, [disabled, onPick]);

  useEffect(() => {
    const L = window.L;
    const map = leafletMapRef.current;
    if (!L || !map) return;

    if (guessMarkerRef.current) {
      map.removeLayer(guessMarkerRef.current);
      guessMarkerRef.current = null;
    }
    if (actualMarkerRef.current) {
      map.removeLayer(actualMarkerRef.current);
      actualMarkerRef.current = null;
    }
    if (lineRef.current) {
      map.removeLayer(lineRef.current);
      lineRef.current = null;
    }

    if (guess) {
      guessMarkerRef.current = L.circleMarker([guess.lat, guess.lng], {
        radius: 8,
        color: "#ffffff",
        weight: 2,
        fillColor: "#00e5ff",
        fillOpacity: 1,
      }).addTo(map);
    }

    if (actual) {
      actualMarkerRef.current = L.circleMarker([actual.lat, actual.lng], {
        radius: 9,
        color: "#111827",
        weight: 2,
        fillColor: "#b6ff00",
        fillOpacity: 1,
      }).addTo(map);
    }

    if (guess && actual) {
      lineRef.current = L.polyline(
        [
          [guess.lat, guess.lng],
          [actual.lat, actual.lng],
        ],
        { color: "#ff2fb9", weight: 3, dashArray: "6 6" }
      ).addTo(map);
      map.fitBounds(
        [
          [guess.lat, guess.lng],
          [actual.lat, actual.lng],
        ],
        { padding: [36, 36], maxZoom: 6 }
      );
    } else if (!actual && !guess) {
      map.setView([22, 8], 2);
    }
  }, [guess, actual]);

  if (!leafletReady) {
    const toPctX = (lng: number) => ((lng + 180) / 360) * 100;
    const toPctY = (lat: number) => ((90 - lat) / 180) * 100;
    return (
      <div
        className="relative w-full h-[270px] rounded border-2 border-[var(--eb-line)] bg-[#0b2545] overflow-hidden cursor-crosshair select-none"
        data-testid="pinpoint-fallback-map"
        onClick={(e) => {
          if (disabled) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const x = (e.clientX - rect.left) / rect.width;
          const y = (e.clientY - rect.top) / rect.height;
          onPick(90 - y * 180, x * 360 - 180);
        }}
      >
        <svg viewBox="0 0 360 180" className="w-full h-full">
          <rect width="360" height="180" fill="#0b2545" />
          <g fill="#2d6a4f" stroke="#52b788" strokeWidth="0.6">
            <path d="M35 28 L98 22 L120 48 L88 76 L62 66 L44 52 Z" />
            <path d="M84 88 L122 86 L132 115 L108 156 L92 140 Z" />
            <path d="M168 25 L208 22 L212 48 L172 52 Z" />
            <path d="M166 58 L215 56 L225 98 L198 136 L176 112 Z" />
            <path d="M214 22 L315 24 L328 65 L278 88 L228 68 Z" />
            <path d="M282 108 L334 106 L340 138 L295 142 Z" />
          </g>
          {guess && actual && (
            <line
              x1={guess.lng + 180}
              y1={90 - guess.lat}
              x2={actual.lng + 180}
              y2={90 - actual.lat}
              stroke="#ff2fb9"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />
          )}
          {guess && <circle cx={guess.lng + 180} cy={90 - guess.lat} r="3.2" fill="#00e5ff" stroke="#fff" strokeWidth="1" />}
          {actual && <circle cx={actual.lng + 180} cy={90 - actual.lat} r="3.6" fill="#b6ff00" stroke="#000" strokeWidth="1" />}
        </svg>
        {guess && (
          <div
            className="absolute text-[10px] font-mono bg-black/70 px-1.5 py-0.5 rounded text-[var(--eb-cyan)] pointer-events-none"
            style={{ left: `${toPctX(guess.lng)}%`, top: `${toPctY(guess.lat)}%`, transform: "translate(-50%, -135%)" }}
          >
            PIN
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      ref={mapElRef}
      className="w-full h-[270px] rounded border-2 border-[var(--eb-line)] bg-[#0b2545] overflow-hidden"
      data-testid="pinpoint-leaflet-map"
    />
  );
}

const PINPOINT_LOCAL_SCORES_KEY = "eb_pinpoint_solo_scores_v1";

export default function PinpointGame({ onLogin }: { onLogin?: () => void }) {
  const { user } = useAuth();
  const [locations, setLocations] = useState<PinpointRealLocation[]>([]);
  const [loadingRounds, setLoadingRounds] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [roundIdx, setRoundIdx] = useState(0);
  const [guess, setGuess] = useState<{ lat: number; lng: number } | null>(null);
  const [submittedRound, setSubmittedRound] = useState<{
    km: number;
    pts: number;
    actual: PinpointRealLocation;
    label: { city: string; country: string; road?: string };
  } | null>(null);
  const [clueUsed, setClueUsed] = useState(false);
  const [clueText, setClueText] = useState<string>("");
  const [totalScore, setTotalScore] = useState(0);
  const [roundHistory, setRoundHistory] = useState<Array<{ city: string; country: string; km: number; pts: number }>>([]);
  const [finished, setFinished] = useState(false);
  const [localScores, setLocalScores] = useState<Array<{ name: string; score: number; date: string }>>(() => {
    try {
      const raw = localStorage.getItem(PINPOINT_LOCAL_SCORES_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const loadNewExpedition = async () => {
    setLoadingRounds(true);
    setLoadError(null);
    setRoundIdx(0);
    setGuess(null);
    setSubmittedRound(null);
    setClueUsed(false);
    setClueText("");
    setTotalScore(0);
    setRoundHistory([]);
    setFinished(false);
    try {
      const rounds = await fetchRandomPinpointRounds(5);
      setLocations(rounds);
    } catch (err: any) {
      setLoadError(err?.message || "Failed to load real Street View locations.");
    } finally {
      setLoadingRounds(false);
    }
  };

  useEffect(() => {
    loadNewExpedition();
  }, []);

  const curLoc = locations[roundIdx];

  const handleToggleClue = () => {
    if (submittedRound || !curLoc) return;
    setClueUsed(true);
    const ns = curLoc.lat >= 0 ? "Northern Hemisphere" : "Southern Hemisphere";
    const ew = curLoc.lng >= 0 ? "Eastern Hemisphere" : "Western Hemisphere";
    setClueText(`${ns}, ${ew} · Panoramax zone: ${curLoc.regionHint}`);
  };

  const handleSkipBadImage = async () => {
    const seen = new Set(locations.map((l) => l.id));
    const replacement = await fetchReplacementPinpointRound(seen);
    if (replacement) {
      setLocations((prev) => prev.map((loc, idx) => (idx === roundIdx ? replacement : loc)));
    }
  };

  const handleGuess = async () => {
    if (!guess || submittedRound || !curLoc) return;
    const km = haversineKm(guess.lat, guess.lng, curLoc.lat, curLoc.lng);
    const rawPts = scoreFromDistanceKm(km);
    const pts = Math.max(0, clueUsed ? rawPts - 500 : rawPts);
    const nextTotal = totalScore + pts;
    setTotalScore(nextTotal);

    const initialLabel = {
      city: `${curLoc.lat.toFixed(2)}°, ${curLoc.lng.toFixed(2)}°`,
      country: curLoc.regionHint,
    };
    setSubmittedRound({ km, pts, actual: curLoc, label: initialLabel });
    setRoundHistory((h) => [...h, { ...initialLabel, km, pts }]);

    // Enrich with real OpenStreetMap Nominatim place name (0 cost)
    const place = await reverseGeocodeNominatim(curLoc.lat, curLoc.lng);
    setSubmittedRound((prev) => (prev ? { ...prev, label: place } : prev));
    setRoundHistory((prev) =>
      prev.map((item, idx) =>
        idx === roundIdx ? { city: place.city, country: place.country, km, pts } : item
      )
    );
  };

  const nextRound = () => {
    if (roundIdx + 1 >= locations.length) {
      setFinished(true);
      const entry = {
        name: user?.username || localStorage.getItem("eb_handle") || "Explorer",
        score: totalScore,
        date: new Date().toLocaleDateString(),
      };
      const updated = [...localScores, entry].sort((a, b) => b.score - a.score).slice(0, 10);
      setLocalScores(updated);
      try {
        localStorage.setItem(PINPOINT_LOCAL_SCORES_KEY, JSON.stringify(updated));
      } catch {
        // noop
      }
      if (!user) {
        addLocalArcadeCoins(Math.round(totalScore / 500));
      } else {
        api("/games/play-xp", {
          method: "POST",
          body: { game: "chess", score: totalScore, won: totalScore >= 15000 },
        }).catch(() => {});
      }
      return;
    }
    setRoundIdx((i) => i + 1);
    setGuess(null);
    setSubmittedRound(null);
    setClueUsed(false);
    setClueText("");
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_260px] gap-4 items-start" data-testid="game-pinpoint">
      <div className="eb-panel p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-2">
          <div className="flex items-center gap-2">
            <Globe size={18} style={{ color: "var(--eb-lime)" }} />
            <span className="font-bold text-white">PINPOINT GEOGUESSR</span>
            <span className="eb-tag" style={{ borderColor: "var(--eb-cyan)", color: "var(--eb-cyan)" }}>
              FREE REAL 360° STREET VIEW · ZERO API COST
            </span>
          </div>
          <div className="text-xs font-mono text-white">
            ROUND <b>{roundIdx + 1}</b>/{locations.length || 5} · SCORE:{" "}
            <b className="text-[var(--eb-lime)]">{totalScore.toLocaleString()}</b> / 25,000
          </div>
        </div>

        {loadingRounds ? (
          <div className="py-16 text-center space-y-2">
            <Loader2 size={28} className="animate-spin mx-auto text-[var(--eb-cyan)]" />
            <div className="text-xs font-mono text-slate-300">
              Picking 5 fresh random 360° real-world streets via Panoramax...
            </div>
          </div>
        ) : loadError ? (
          <div className="py-10 text-center space-y-3">
            <div className="text-xs font-mono text-rose-300">{loadError}</div>
            <button type="button" className="eb-btn" onClick={loadNewExpedition}>
              <RefreshCw size={14} /> RETRY RANDOM STREET VIEW
            </button>
          </div>
        ) : finished ? (
          <div className="space-y-3 py-2" data-testid="pinpoint-summary">
            <div className="text-center space-y-1">
              <div className="text-2xl font-bold text-[var(--eb-lime)]">
                FINAL SCORE: {totalScore.toLocaleString()} / 25,000
              </div>
              <div className="text-xs font-mono text-slate-300">
                100% Free &amp; Open-Source 360° Panoramax + OpenStreetMap Complete!
              </div>
            </div>
            <div className="space-y-1.5">
              {roundHistory.map((r, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between p-2 rounded border border-white/15 bg-black/40 text-xs font-mono"
                >
                  <span>
                    R{idx + 1}: <b>{r.city}</b>, {r.country}
                  </span>
                  <span>
                    {Math.round(r.km).toLocaleString()} km · <b className="text-[var(--eb-cyan)]">{r.pts} pts</b>
                  </span>
                </div>
              ))}
            </div>
            <div className="flex justify-center gap-2 pt-2">
              <button type="button" className="eb-btn" onClick={loadNewExpedition} data-testid="pinpoint-play-again">
                <RotateCcw size={14} /> PLAY NEW RANDOM EXPEDITION
              </button>
              {!user && onLogin && (
                <button type="button" className="eb-toggle" onClick={onLogin}>
                  LOG IN FOR XP
                </button>
              )}
            </div>
          </div>
        ) : (
          curLoc && (
            <>
              <RealStreetView360
                location={curLoc}
                onLocationChange={(moved) => {
                  if (!submittedRound) {
                    setLocations((prev) => prev.map((item, idx) => (idx === roundIdx ? moved : item)));
                  }
                }}
                onBadImageSkip={handleSkipBadImage}
                showClue={clueUsed}
                clueText={clueText}
                onToggleClue={handleToggleClue}
              />

              <PinpointWorldMap
                guess={guess}
                actual={submittedRound ? { lat: submittedRound.actual.lat, lng: submittedRound.actual.lng } : null}
                disabled={Boolean(submittedRound)}
                onPick={(lat, lng) => setGuess({ lat, lng })}
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                {!submittedRound ? (
                  <>
                    <span className="text-xs font-mono eb-muted">
                      {guess
                        ? `Pin dropped at ${guess.lat.toFixed(2)}°, ${guess.lng.toFixed(2)}°`
                        : "Drag the 360° photo above to look around, then click OpenStreetMap to drop your pin."}
                    </span>
                    <button
                      type="button"
                      className="eb-btn"
                      disabled={!guess}
                      onClick={handleGuess}
                      data-testid="pinpoint-guess-btn"
                    >
                      <MapPin size={14} /> GUESS PINPOINT
                    </button>
                  </>
                ) : (
                  <>
                    <div className="text-xs font-mono text-white" data-testid="pinpoint-round-result">
                      <Flag size={13} className="inline mr-1 text-[var(--eb-lime)]" />
                      Actual:{" "}
                      <b>
                        {submittedRound.label.road ? `${submittedRound.label.road}, ` : ""}
                        {submittedRound.label.city}
                      </b>
                      , {submittedRound.label.country} ·{" "}
                      <span className="text-[var(--eb-magenta)]">
                        {Math.round(submittedRound.km).toLocaleString()} km away
                      </span>{" "}
                      · <b className="text-[var(--eb-lime)]">+{submittedRound.pts} pts</b>
                    </div>
                    <button
                      type="button"
                      className="eb-btn"
                      onClick={nextRound}
                      data-testid="pinpoint-next-round"
                    >
                      {roundIdx + 1 >= locations.length ? "VIEW FINAL SCORE" : "NEXT ROUND →"}
                    </button>
                  </>
                )}
              </div>
            </>
          )
        )}
      </div>

      <aside className="eb-leaderboard space-y-3" data-testid="leaderboard-pinpoint">
        <h3>
          <Trophy size={18} /> PINPOINT BEST
        </h3>
        <p className="text-[11px] font-mono eb-muted">
          100% free real 360° Street View via Panoramax + OpenStreetMap + Nominatim. Every game generates fresh random
          coordinates across the globe.
        </p>
        {localScores.length === 0 ? (
          <div className="eb-muted text-xs">Complete a 5-round run to set the record!</div>
        ) : (
          <ol>
            {localScores.map((s, idx) => (
              <li key={`${s.name}-${idx}`}>
                <span className="eb-lb-rank">{String(idx + 1).padStart(2, "0")}</span>
                <span className="eb-lb-handle truncate">{s.name}</span>
                <span className="eb-lb-score">{s.score.toLocaleString()}</span>
              </li>
            ))}
          </ol>
        )}
      </aside>
    </div>
  );
}

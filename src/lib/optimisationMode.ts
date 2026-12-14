import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useAuth } from "@/context/AuthContext";

const LS_PREFIX = "eb_optimisation_mode_v1_";

let activeProfileKey = "guest";
let currentOptimised = false;
const listeners = new Set<() => void>();

function normalizeProfileKey(key: string | number | null | undefined): string {
  if (key === null || key === undefined) return "guest";
  const str = String(key).trim().toLowerCase();
  return str || "guest";
}

function readStoredOptimisation(profileKey: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(`${LS_PREFIX}${profileKey}`) === "1";
  } catch {
    return false;
  }
}

function writeStoredOptimisation(profileKey: string, enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (enabled) {
      localStorage.setItem(`${LS_PREFIX}${profileKey}`, "1");
    } else {
      localStorage.removeItem(`${LS_PREFIX}${profileKey}`);
    }
  } catch {
    // ignore storage errors
  }
}

function emit(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore
    }
  });
}

export function setOptimisationProfileKey(key: string | number | null | undefined): void {
  const nextKey = normalizeProfileKey(key);
  const nextVal = readStoredOptimisation(nextKey);
  if (nextKey === activeProfileKey && nextVal === currentOptimised) return;
  activeProfileKey = nextKey;
  currentOptimised = nextVal;
  emit();
}

export function getOptimisationMode(): boolean {
  return currentOptimised;
}

export function setOptimisationMode(enabled: boolean): void {
  const next = Boolean(enabled);
  writeStoredOptimisation(activeProfileKey, next);
  if (currentOptimised === next) return;
  currentOptimised = next;
  emit();
}

export function toggleOptimisationMode(): boolean {
  const next = !currentOptimised;
  setOptimisationMode(next);
  return next;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): boolean {
  return currentOptimised;
}

export function useOptimisationMode() {
  const { user } = useAuth();
  const profileKey = normalizeProfileKey(user?.id ?? user?.username ?? "guest");

  useEffect(() => {
    setOptimisationProfileKey(profileKey);
  }, [profileKey]);

  const optimised = useSyncExternalStore(subscribe, getSnapshot, () => false);

  const setOptimised = useCallback((next: boolean) => {
    setOptimisationProfileKey(profileKey);
    setOptimisationMode(next);
  }, [profileKey]);

  const toggle = useCallback(() => {
    setOptimisationProfileKey(profileKey);
    setOptimisationMode(!readStoredOptimisation(profileKey));
  }, [profileKey]);

  return { optimised, setOptimised, toggle };
}

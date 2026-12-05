"use client";
// Re-renders the server page every 60s so the board stays live; paused while the tab is hidden.
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { startAutoRefresh } from "./auto-refresh-timer";

export function AutoRefresh({ intervalMs = 60_000 }: { intervalMs?: number }) {
  const router = useRouter();
  useEffect(() => startAutoRefresh(() => router.refresh(), () => document.hidden, intervalMs), [router, intervalMs]);
  return null;
}

/** Calls refresh every intervalMs, skipping ticks while the tab is hidden. Returns a stop function. */
export function startAutoRefresh(refresh: () => void, isHidden: () => boolean, intervalMs: number): () => void {
  const id = setInterval(() => {
    if (!isHidden()) refresh();
  }, intervalMs);
  return () => clearInterval(id);
}

// The War Room: server-rendered per request from Linear (dashboard and dispatch log) and GitHub (cached 30s in the loader),
// refreshed every 60s in the browser while the tab is visible.
import { connection } from "next/server";
import { AutoRefresh } from "@/src/components/auto-refresh";
import { Dashboard } from "@/src/components/dashboard";
import { loadDashboard } from "@/src/data/load-dashboard";
import { loadRunMetrics } from "@/src/data/load-run-metrics";

export default async function Page() {
  await connection();
  const [data, runs] = await Promise.all([loadDashboard(), loadRunMetrics()]);
  return (
    <>
      <Dashboard data={{ ...data, runs }} now={new Date(data.fetchedAt)} />
      <AutoRefresh />
    </>
  );
}

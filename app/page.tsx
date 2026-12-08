// The War Room: server-rendered per request from Linear (dashboard, dispatch log, Factory settings) and GitHub (cached 30s in the loader),
// refreshed every 60s in the browser while the tab is visible.
import { connection } from "next/server";
import { AutoRefresh } from "@/src/components/auto-refresh";
import { Dashboard } from "@/src/components/dashboard";
import { SetupPanel } from "@/src/components/setup/setup-panel";
import { loadDashboard } from "@/src/data/load-dashboard";
import { loadRunMetrics } from "@/src/data/load-run-metrics";
import { loadSetup } from "@/src/data/setup";
import { saveSettingsAction } from "./actions";

export default async function Page() {
  await connection();
  const [data, runs, setup] = await Promise.all([loadDashboard(), loadRunMetrics(), loadSetup()]);
  return (
    <>
      <Dashboard data={{ ...data, runs }} now={new Date(data.fetchedAt)} setup={<SetupPanel setup={setup} action={saveSettingsAction} />} />
      <AutoRefresh />
    </>
  );
}

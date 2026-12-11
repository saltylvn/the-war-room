// The War Room: server-rendered per request from the GitHub queue repo (tickets, dispatch log, kill switch, Factory
// settings) and the watched repos' pull requests (cached 60s in the loader), refreshed every 60s in the browser
// while the tab is visible. Read-only: nothing here writes to GitHub.
import { connection } from "next/server";
import { AutoRefresh } from "@/src/components/auto-refresh";
import { fixtureFlags } from "@/src/config/env";
import { Dashboard } from "@/src/components/dashboard";
import { fixturesEnabled } from "@/src/data/fixture-sources";
import { loadDashboard } from "@/src/data/load-dashboard";

export default async function Page() {
  await connection();
  const data = await loadDashboard();
  return (
    <>
      <Dashboard data={data} now={new Date(data.fetchedAt)} sampleData={fixturesEnabled(fixtureFlags())} />
      <AutoRefresh />
    </>
  );
}

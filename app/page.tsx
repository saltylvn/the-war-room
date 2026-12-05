// Placeholder layout: the five regions later missions fill with live data
// (Roster and Ops board from Linear, PRs + CI from GitHub; see the OPORD).

const regions = [
  { id: "roster", title: "Roster", note: "Agents and their status.", span: "lg:col-span-1" },
  { id: "ops-board", title: "Ops board", note: "Missions by status.", span: "lg:col-span-2" },
  { id: "prs-ci", title: "PRs + CI", note: "Open pull requests and their checks.", span: "lg:col-span-2" },
  { id: "activity", title: "Activity", note: "Latest moves across the team.", span: "lg:col-span-1" },
] as const;

export default function Page() {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-10 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2"
      >
        Skip to main content
      </a>
      <header className="flex items-center justify-between border-b border-line bg-surface px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="h-3 w-3 rounded-full bg-orange" />
          <h1 className="text-base text-green">War Room</h1>
        </div>
        <p className="font-mono text-xs uppercase tracking-wider text-ink-3">Special Ops · Factory</p>
      </header>
      <main id="main" className="mx-auto grid max-w-7xl gap-4 p-4 sm:p-6 lg:grid-cols-3">
        {regions.map((r) => (
          <section key={r.id} aria-labelledby={r.id} className={`card p-4 ${r.span}`}>
            <h2 id={r.id} className="eyebrow">{r.title}</h2>
            <p className="mt-3 text-sm text-ink-2">{r.note} Live data arrives in a later mission.</p>
          </section>
        ))}
      </main>
    </>
  );
}

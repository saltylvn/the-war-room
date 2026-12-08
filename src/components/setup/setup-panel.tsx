"use client";
// Setup: the Factory mode (Guarded / Express) and each repo's setting, saved through the one Server Action.
// Without the write key everything is read-only with a notice. Errors from the server show inline.
import { useState, useTransition } from "react";
import type { Source } from "@/src/data/load-dashboard";
import { WATCHED_REPOS } from "@/src/config/repos";
import { MODES, REPO_SETTINGS, modeCap, type Mode, type RepoSetting, type SettingsInput } from "@/src/domain/settings";
import { newlyHeld, resumeSetting, setRepo, setupGroups, type SaveRequest, type SaveResult, type SetupRow, type SetupView } from "@/src/domain/setup";
import { Notice, Region, SENTINEL_TEXT } from "../mission-control/ui";

const MODE_TEXT: Record<Mode, [string, string]> = {
  guarded: ["Guarded", "Human in the loop: you approve every merge"],
  express: ["Express", "Human on the loop: you're called only for risky changes"],
};
const SETTING_TEXT: Record<RepoSetting, string> = { guarded: "Guarded", express: "Express", prototype: "Prototype", off: "On hold" };
const OPTION = "flex cursor-pointer items-start gap-2 rounded-lg border border-line px-3 py-2 has-checked:border-ink has-checked:bg-surface-2 has-disabled:cursor-not-allowed has-disabled:opacity-60";
const BUTTON = "rounded-lg border border-ink px-3 py-1.5 text-ink hover:bg-surface-2";
const slug = (repo: string) => repo.replace(/[^A-Za-z0-9]/g, "-");

type Action = (input: SaveRequest) => Promise<SaveResult>;

type Resume = { to: RepoSetting; go: () => void };

function RepoRow({ row, value, onPick, resume }: { row: SetupRow; value: RepoSetting; onPick: (s: RepoSetting) => void; resume?: Resume }) {
  const lockId = `lock-${slug(row.repo)}`;
  return (
    <li>
      <fieldset className="flex flex-wrap items-center gap-2 py-2">
        <legend className="float-left mr-2 w-40 font-mono text-xs">{row.repo.split("/")[1]}</legend>
        {REPO_SETTINGS.map((s) => (
          <label key={s} className={OPTION}>
            <input type="radio" name={`repo-${slug(row.repo)}`} value={s} checked={value === s} disabled={!row.lock.allowed.includes(s)}
              aria-describedby={row.lock.allowed.includes(s) ? undefined : lockId} onChange={() => onPick(s)} />
            {SETTING_TEXT[s]}
          </label>
        ))}
        {resume && <button type="button" className={BUTTON} onClick={resume.go}>Resume ({SETTING_TEXT[resume.to]})</button>}
        {row.lock.reason && <p id={lockId} className="w-full text-xs text-ink-2">Locked: {row.lock.reason}</p>}
      </fieldset>
    </li>
  );
}

function Panel({ view, action }: { view: SetupView; action: Action }) {
  const initial: SettingsInput = { mode: view.settings.mode, repos: view.settings.repos };
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [previous, setPrevious] = useState<Record<string, RepoSetting>>({});
  const [confirming, setConfirming] = useState<string[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // Held in memory only (never storage), sent with each save.
  const [passphrase, setPassphrase] = useState("");
  const [pending, startTransition] = useTransition();
  const ctx = { factoryFirst: view.factoryFirst };
  const groups = setupGroups(saved.repos, WATCHED_REPOS, ctx);

  const pick = (repo: string, s: RepoSetting) => {
    const next = setRepo(draft, previous, repo, s);
    setDraft(next.draft);
    setPrevious(next.previous);
    setConfirming([]);
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const held = newlyHeld(saved, draft);
    if (held.length && !confirming.length) return setConfirming(held);
    setConfirming([]);
    startTransition(async () => {
      const r = await action({ passphrase, settings: draft });
      if (r.ok) {
        const next = { mode: r.settings.mode, repos: r.settings.repos };
        setSaved(next);
        setDraft(next);
      } else if (r.saved) setSaved(draft);
      setMessage(r.ok ? { ok: true, text: "Saved. Audit comment posted to the Factory project." } : { ok: false, text: r.error });
    });
  };
  const resumeTo = (repo: string): Resume => {
    const to = resumeSetting(repo, previous, ctx);
    return { to, go: () => pick(repo, to) };
  };
  const rows = (list: SetupRow[], held: boolean) => (
    <ul className="divide-y divide-line">
      {list.map((row) => (
        <RepoRow key={row.repo} row={row} value={draft.repos[row.repo] ?? "guarded"} onPick={(s) => pick(row.repo, s)}
          resume={held && draft.repos[row.repo] === "off" ? resumeTo(row.repo) : undefined} />
      ))}
    </ul>
  );

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {!view.canWrite && <p role="status" className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-ink-2">Setup is read-only: LINEAR_SETTINGS_KEY or SETUP_PASSPHRASE is not set.</p>}
      <p>
        Breacher builds today (UTC): <span className="font-mono">{view.buildsToday ?? "n/a"} / {modeCap(saved.mode)}</span> mode cap
        <span className="text-ink-2"> · sprint cap may be higher</span>
      </p>
      <fieldset disabled={!view.canWrite || pending} className="flex flex-col gap-4">
        <fieldset className="grid gap-2 sm:grid-cols-2">
          <legend className="eyebrow mb-2">Mode</legend>
          {MODES.map((m) => (
            <label key={m} className={OPTION}>
              <input type="radio" name="mode" value={m} checked={draft.mode === m} onChange={() => setDraft({ ...draft, mode: m })} className="mt-1" />
              <span><span className="block text-ink">{MODE_TEXT[m][0]}</span><span className="block text-xs text-ink-2">{MODE_TEXT[m][1]}</span></span>
            </label>
          ))}
        </fieldset>
        <section aria-labelledby="setup-active"><h3 id="setup-active" className="eyebrow">Active repos</h3>{rows(groups.active, false)}</section>
        <section aria-labelledby="setup-held"><h3 id="setup-held" className="eyebrow">On hold ({groups.held.length})</h3>{rows(groups.held, true)}</section>
        {confirming.length > 0 && (
          <p role="alert" className="text-ink">Put {confirming.join(", ")} on hold? Held repos get no dispatch actions.{" "}
            <button type="button" className={BUTTON} onClick={() => setConfirming([])}>Cancel</button>
          </p>
        )}
        {view.canWrite && (
          <p className="flex flex-col gap-1 self-start">
            <label htmlFor="setup-passphrase" className="eyebrow">Passphrase</label>
            <input id="setup-passphrase" type="password" autoComplete="off" required value={passphrase} onChange={(e) => setPassphrase(e.target.value)}
              className="rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-ink" />
          </p>
        )}
        {view.canWrite && <button type="submit" className={`${BUTTON} self-start`}>{pending ? "Saving…" : confirming.length ? "Confirm hold and save" : "Save"}</button>}
      </fieldset>
      {message && <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-ink-2" : SENTINEL_TEXT}>{message.text}</p>}
    </form>
  );
}

export function SetupPanel({ setup, action }: { setup: Source<SetupView>; action: Action }) {
  return (
    <Region id="setup" title="Setup · mode and repos">
      {setup.status === "ok" ? <Panel view={setup.data} action={action} /> : <Notice source="Factory settings" reason={setup.reason} announce={false} />}
    </Region>
  );
}

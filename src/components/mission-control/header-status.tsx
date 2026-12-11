// Header status notices: the kill-switch badge and the stale-data banner. Pure: props in, markup out.
// The kill-switch reason is text from a ticket comment, so it is untrusted: rendered only as plain
// React text, never as markup or a link. Times are the timezone-free ISO the data layer gives us,
// formatted as UTC, so the server and the browser print the same thing.
import { killSwitchState, type KillSwitch } from "@/src/domain/model";
import { safeText } from "@/src/domain/safe-text";
import { badgeClass, Badge, Time } from "./ui";

/** An ISO date-time we are willing to print: `YYYY-MM-DDTHH:MM…`. Anything else is dropped, not shown. */
const ISO = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/;

/** A full UTC date and time (a kill switch can stay on for days, so the date matters), or nothing. */
function Stamp({ label, iso, className }: { label: string; iso: string | null; className: string }) {
  const m = iso === null ? null : ISO.exec(iso);
  if (iso === null || m === null) return null;
  return (
    <>
      {" "}
      <span className={`font-mono ${className}`}>
        {label} <time dateTime={iso}>{m[1]} {m[2]} UTC</time>
      </span>
    </>
  );
}

/**
 * The kill switch as last reported to the queue. On reads in Sentinel red with the reason; off is
 * calm; unknown (no report, or unreadable) is neutral with a dashed outline and a "?", so it can
 * never be taken for off. Every state says so in words, not colour alone.
 */
export function KillSwitchBadge({ killSwitch }: { killSwitch: KillSwitch }) {
  const state = killSwitchState(killSwitch);
  const wrap = "flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-xs";
  if (killSwitch.on === null) {
    return (
      <div role="status" data-kill-switch="unknown" className={wrap}>
        <span data-tone="neutral" className={`${badgeClass("neutral")} border-dashed`}>
          <span aria-hidden="true">?</span>
          {" "}Kill switch: unknown
        </span>
      </div>
    );
  }
  const reason = safeText(killSwitch.reason ?? "");
  return (
    <div role="status" data-kill-switch={state} className={wrap}>
      <Badge tone={killSwitch.on ? "sentinel" : "neutral"}>{killSwitch.on ? "Kill switch ON" : "Kill switch off"}</Badge>
      {killSwitch.on && reason && <>{" "}<span className="min-w-0 text-ink wrap-anywhere"><bdi>{reason}</bdi></span></>}
      {killSwitch.on && <Stamp label="since" iso={killSwitch.since} className="text-ink-2" />}
      <Stamp label="last reported" iso={killSwitch.reportedAt} className="text-ink-3" />
    </div>
  );
}

/** Shown when GitHub could not be read and the last good data is on screen. Neutral: red is Sentinel's. */
export function StaleBanner({ since }: { since: string }) {
  return (
    <p role="status" data-stale="" className="w-full rounded-lg border border-line-strong bg-surface-2 px-3 py-2 text-xs text-ink">
      Stale: GitHub unreachable{ISO.test(since) && <> since <Time iso={since} /></>}
    </p>
  );
}

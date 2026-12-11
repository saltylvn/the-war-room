// Why a held ticket is held: a small chip with the reason slug, read from `Mission.holdReason`
// (carried on the card). The slug comes from a ticket comment, so it is untrusted: it is cleaned of bidi, zero-width and
// control characters, isolated with <bdi>, and only ever rendered as plain React text, never as markup or a link.
import { safeText } from "@/src/domain/safe-text";
import { badgeClass } from "./ui";

/** The reason slug as words: hyphens become spaces; `unexplained` (or nothing) reads "no reason given". */
export function holdReasonLabel(slug: string): string {
  const words = safeText(slug).replace(/-/g, " ").trim();
  return words === "" || words === "unexplained" ? "no reason given" : words;
}

/** A held ticket's reason. Null or absent means the ticket is not held, so nothing is drawn. */
export function HoldReasonChip({ reason }: { reason: string | null | undefined }) {
  if (reason === null || reason === undefined) return null;
  return (
    <span data-hold-chip="" className={`${badgeClass("neutral")} max-w-full wrap-anywhere`}>
      <span className="sr-only">Hold reason: </span>
      <bdi>{holdReasonLabel(reason)}</bdi>
    </span>
  );
}

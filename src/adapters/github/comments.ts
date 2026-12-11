// The signed-comment reducer for the queue's GitHub issues (moved here from the Linear adapter's
// ticket-activity.ts, which phase 7 deletes). Privacy is the point: only a comment whose very first
// characters are an agent's signature keeps anything, and then only its first line and a reason
// slug. An unsigned comment's text never leaves this file.
//
// A signature is a convention, not proof of who wrote the comment: anyone with comment access can
// type `[Sentinel]`. Read `signer` as "signed as", never as a verified identity.
import { SIGNER_TAGS } from "@/src/config/github";

type StripBrackets<T extends string> = T extends `[${infer Name}]` ? Name : never;
/** The agent names a comment may be signed with (SIGNER_TAGS without the brackets). */
export type Signer = StripBrackets<(typeof SIGNER_TAGS)[number]>;

/** Most characters kept of any text that came from GitHub. */
export const TEXT_MAX = 200;

/** A comment as the War Room may keep it: signed → first line and reason slug; unsigned → when only. */
export type ReducedComment =
  | {
      signed: true;
      at: string;
      /** The name the comment was signed with (claimed, not verified). */
      signer: Signer;
      /** The comment's first line: untrusted text, cleaned and capped. */
      firstLine: string;
      /** Slug from a `Suggested reason:` line after the first, only when it matches `^[a-z][a-z-]{0,63}$`. */
      suggestedReason: string | null;
    }
  | { signed: false; at: string };

// Anchored at the very start of the body: a quoted, indented or hidden-prefix signature never counts.
const SIGNATURES = SIGNER_TAGS.map((tag) => ({ tag, signer: tag.slice(1, -1) as Signer }));
// The whole slug or nothing: a longer or odd one is dropped, never cut down to something that fits.
const REASON = /^Suggested reason: ([a-z][a-z-]{0,63})$/;
// C0, DEL and C1 controls; zero-width and invisible characters (U+200B-200D, U+2060-2064, U+180E, U+FEFF);
// bidi marks, embeddings, overrides and isolates (U+061C, U+200E-200F, U+202A-202E, U+2066-2069); and the
// line and paragraph separators (U+2028-2029): so a line cannot hide, reorder or break text.
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;

/** Text from GitHub made safe to keep: unsafe characters stripped first, then capped by code point (hidden characters cannot use up the cap). */
export function cleanText(text: string, max: number = TEXT_MAX): string {
  return [...text.replace(UNSAFE, "")].slice(0, max).join("");
}

function signerOf(body: string): Signer | null {
  return SIGNATURES.find(({ tag }) => body.startsWith(tag))?.signer ?? null;
}

export function reduceComment({ createdAt: at, body }: { createdAt: string; body: string }): ReducedComment {
  const signer = signerOf(body);
  if (!signer) return { signed: false, at };
  const lines = body.split(/\r?\n/);
  const reason = lines.slice(1).map((l) => REASON.exec(l.trim())?.[1]).find((s) => s !== undefined) ?? null;
  return { signed: true, at, signer, firstLine: cleanText(lines[0] ?? ""), suggestedReason: reason };
}

type Signed = Extract<ReducedComment, { signed: true }>;

/** The signed comments, oldest first (a tie keeps the order given, so the later one in the list is newer). */
function signedOldestFirst(comments: readonly ReducedComment[]): Signed[] {
  return comments
    .filter((c): c is Signed => c.signed)
    .map((c, i) => ({ c, i }))
    .sort((a, b) => Date.parse(a.c.at) - Date.parse(b.c.at) || a.i - b.i)
    .map(({ c }) => c);
}

/** Who a ticket is "held by": the signer of its newest signed comment, or null when none is signed. */
export function newestSigner(comments: readonly ReducedComment[]): Signer | null {
  return signedOldestFirst(comments).at(-1)?.signer ?? null;
}

/** Why a held ticket is held: the slug from the newest signed comment that gives a `Suggested reason:`, else `unexplained`. */
export function holdReasonOf(comments: readonly ReducedComment[]): string {
  return (
    signedOldestFirst(comments)
      .map((c) => c.suggestedReason)
      .filter((r) => r !== null)
      .at(-1) ?? "unexplained"
  );
}

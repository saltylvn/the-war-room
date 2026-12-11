// Text that came from a ticket, a comment or a review is untrusted. It is cleaned here once, by the
// adapters when they read it (the one cleaner, no local copies) and again by the view before printing,
// so a component never relies on a distant layer for this: bidi overrides could reorder the text around
// it, zero-width, tag and control characters could hide or fake it.
//
// Removed: C0, DEL and C1 controls; the soft hyphen (U+00AD); zero-width and invisible characters
// (U+180E, U+200B-200D, U+2060-2064, U+FEFF); bidi marks, embeddings, overrides and isolates (U+061C,
// U+200E-200F, U+202A-202E, U+2066-2069); the line and paragraph separators (U+2028-2029); and the
// invisible "tag" block U+E0000-E007F, which can carry a whole hidden sentence.
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff\u{e0000}-\u{e007f}]/gu;

/** Longest text the War Room keeps or prints from a comment. */
export const SAFE_TEXT_MAX = 200;

/**
 * The text without the characters above, trimmed and cut to `max` characters (200 by default). It strips
 * first, so hidden characters cannot use up the cap, and cuts by code point, so a surrogate pair is never
 * split into a lone half.
 */
export function safeText(text: string, max: number = SAFE_TEXT_MAX): string {
  return Array.from(text.replace(UNSAFE, "").trim()).slice(0, max).join("").trimEnd();
}

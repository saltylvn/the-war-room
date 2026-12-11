// Text that came from a ticket comment (a hold reason, a kill-switch reason) is untrusted. The adapters
// clean it when they read it, and the view cleans it again before printing, so a component never relies on
// a distant layer for this: bidi overrides could reorder the text around it, zero-width and control
// characters could hide or fake it.
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;

/** Longest text the War Room prints from a comment. */
export const SAFE_TEXT_MAX = 200;

/** The text without control, zero-width and bidi characters, trimmed and cut to 200 characters. */
export function safeText(text: string): string {
  return text.replace(UNSAFE, "").trim().slice(0, SAFE_TEXT_MAX).trimEnd();
}

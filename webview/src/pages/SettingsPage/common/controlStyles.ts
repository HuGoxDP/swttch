/**
 * Class strings for the controls that sit next to settings rows but are not rows themselves
 * (a text field in a form, a Retry or Details button). One place, so every tab draws them alike.
 */

/** Keyboard focus ring shared by every button here; `focus-visible` keeps it off mouse clicks. */
const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary';

/** A text field, matching the inputs of the General and Appearance pages. Add a width at the call site. */
export const SETTING_INPUT_CLASS =
  'bg-surface-overlay border border-border-default rounded-lg px-3 py-1.5 text-sm text-text-primary placeholder-text-tertiary ' +
  FOCUS_RING;

/** A secondary action button (Retry, Add, Details, Edit). */
export const SETTING_BUTTON_CLASS =
  'rounded-md border border-border-default bg-surface-overlay px-3 py-1 text-xs text-text-primary transition-colors ' +
  `hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`;

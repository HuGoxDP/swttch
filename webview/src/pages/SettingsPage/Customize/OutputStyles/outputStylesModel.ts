import type { CliConfigControlResponse } from '@/types/slashCommand';

/** The style the CLI uses when `outputStyle` is not set. */
export const DEFAULT_OUTPUT_STYLE = 'default';

/** What the CLI's init response says about output styles. */
export interface OutputStylesInfo {
  /** Every style the CLI offers, in the CLI's order and spelling. */
  available: string[];
  /** The style in effect right now, or null when the CLI names none. */
  active: string | null;
}

/**
 * Reads the styles out of the CLI init response.
 *
 * Returns null while there is no init data (still loading, or the CLI never answered), so
 * the caller can tell "not known yet" from "the CLI offers none". The response comes from
 * another process, so anything that is not a string is dropped instead of trusted.
 */
export function readOutputStyles(controlResponse: CliConfigControlResponse | null): OutputStylesInfo | null {
  const init = controlResponse?.response?.response;
  if (!init) return null;
  const available = Array.isArray(init.available_output_styles)
    ? init.available_output_styles.filter((s): s is string => typeof s === 'string')
    : [];
  const active = typeof init.output_style === 'string' && init.output_style ? init.output_style : null;
  return { available, active };
}

/** The saved `outputStyle` of a settings file, or null when absent or not a string. */
export function savedOutputStyle(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

/** A saved style the CLI no longer lists (its file was removed, or the plugin that shipped it). */
export function isMissingStyle(saved: string | null, available: string[]): boolean {
  return saved !== null && !available.includes(saved);
}

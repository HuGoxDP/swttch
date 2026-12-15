/** `GET_PLUGINS` answer. `plugins` is what `claude plugin list --json` printed, unedited: an array of installed plugins, or `{installed, available}` when `available` was asked for. */
export interface GetPluginsResponse {
  plugins: unknown;
  /** Why the CLI could not answer; `plugins` is then empty. */
  error?: string;
  /** True when the installed CLI's `plugin enable`/`disable` accept `--scope`. */
  scopeSupported: boolean;
}

/** The scopes `SET_PLUGIN_ENABLED` may name; the CLI's own set. */
export const PLUGIN_SCOPES: readonly string[] = ['user', 'project', 'local'];

/** `GET_PLUGIN_DETAILS` answer: the CLI's own text, plus the always-on token forecast when the text carries one. */
export interface GetPluginDetailsResponse {
  text: string;
  tokens?: number;
}

/** `GET_PLUGIN_MARKETPLACES` answer. `marketplaces` is `claude plugin marketplace list --json`, unedited. */
export interface GetPluginMarketplacesResponse {
  marketplaces: unknown;
  error?: string;
}

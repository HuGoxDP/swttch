/** `GET_PLUGINS` answer. `plugins` is what `claude plugin list --json` printed, unedited: an array of installed plugins, or `{installed, available}` when `available` was asked for. */
export interface GetPluginsResponse {
  plugins: unknown;
  /** Why the CLI could not answer; `plugins` is then empty. */
  error?: string;
}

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

/** The states of a language in which something of it is live. */
const LIVE_STATES: ReadonlyArray<unknown> = ['Published', 'PublishedPendingChanges'];

/**
 * Whether a language in this state is live. Pure.
 * @param state The state, as Umbraco names it.
 * @returns True when something of it is.
 */
export function isLiveState(state: unknown): boolean {
  return LIVE_STATES.includes(state);
}

/**
 * Whether any language of a page is live. Pure.
 * @param saved The page as last saved, from its workspace.
 * @returns True when one is.
 */
export function isLivePage(saved: unknown): boolean {
  const variants = (saved as { variants?: ReadonlyArray<{ state?: unknown }> } | undefined)?.variants;
  return !!variants?.some((variant) => isLiveState(variant.state));
}

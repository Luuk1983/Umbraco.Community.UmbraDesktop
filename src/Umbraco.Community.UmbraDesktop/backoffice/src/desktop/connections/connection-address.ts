/**
 * Whether a typed address is one the desktop could actually fetch from.
 *
 * The same rule the server applies, deliberately: `DesktopConnectionUri.TryResolve` refuses exactly
 * what this refuses, so a connection that saves is a connection the server can use. Checking in both
 * places is not duplication - the server cannot trust the browser, and the browser can say so while
 * the person is still looking at the field.
 *
 * It exists because of a bug. An address of `https://localhost:123456` reads perfectly and no URL
 * parser will take it, because a port cannot exceed 65535, and an extra digit in a port number is an
 * ordinary typo rather than misuse. Saved, it took down the whole status screen.
 * @param value The address as typed.
 * @returns True when it parses as an http or https URL.
 */
export function isUsableConnectionAddress(value: string): boolean {
  const trimmed = value.trim();

  if (trimmed === '') {
    return false;
  }

  let url: URL;
  try {
    // `URL` is the browser's own parser, which is the same one that would resolve the address if
    // this were a link. Anything it refuses is not an address, whatever it looks like.
    url = new URL(trimmed);
  } catch {
    return false;
  }

  // A parseable URL is not necessarily a web address. Plain http stays allowed, because an instance
  // on an internal network may well not be on TLS.
  return url.protocol === 'https:' || url.protocol === 'http:';
}

/** The part of a connection that decides where its credentials go. */
export interface ConnectionDestination {
  /** The address, as typed or as stored. */
  baseUrl: string;
  /** The API user's client ID. */
  clientId: string;
}

/**
 * Whether two versions of a connection send its credentials to the same place.
 *
 * A stored secret belongs to the address and client ID it was entered for, so the server refuses to
 * keep it when either changes (`DesktopConnection.HasSameDestinationAs`). The editor asks the same
 * question to say so before saving. The path counts and the spelling does not, as on the server.
 * @param a One version.
 * @param b The other.
 * @returns True when a secret for one may be used for the other. An address that cannot be used matches nothing.
 */
export function isSameConnectionDestination(a: ConnectionDestination, b: ConnectionDestination): boolean {
  if (!isUsableConnectionAddress(a.baseUrl) || !isUsableConnectionAddress(b.baseUrl)) return false;
  const normal = (address: string) => new URL(`${address.trim().replace(/\/+$/, '')}/`).href;
  return normal(a.baseUrl) === normal(b.baseUrl) && a.clientId.trim() === b.clientId.trim();
}

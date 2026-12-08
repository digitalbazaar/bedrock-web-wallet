/*!
 * Copyright (c) 2026 Digital Bazaar, Inc.
 */

// URL schemes that start an OID4* exchange directly (e.g., from a QR code),
// mapped to the name of the protocol they start
const OID4_URL_SCHEMES = new Map([
  ['openid-credential-offer:', 'OID4VCI'],
  ['openid4vp:', 'OID4VP']
]);

/**
 * Gets the `protocols` object for an OID4VCI (`openid-credential-offer:`) or
 * OID4VP (`openid4vp:`) URL that was received without CHAPI (e.g., from a QR
 * code). An OID4VP URL must include `request_uri`.
 *
 * @param {object} options - The options to use.
 * @param {string|URL} options.url - The URL.
 *
 * @returns {object} The `protocols` object, e.g., `{OID4VCI: url}`.
 */
export function getOid4UrlProtocols({url} = {}) {
  const parsed = new URL(url);
  const protocol = OID4_URL_SCHEMES.get(parsed.protocol);
  if(!protocol) {
    const err = new Error(
      `Unsupported exchange URL "${url}": ` +
      `Unsupported protocol "${parsed.protocol}".`);
    err.name = 'NotSupportedError';
    throw err;
  }
  if(protocol === 'OID4VP' && !parsed.searchParams.has('request_uri')) {
    const err = new Error(
      `Unsupported OID4VP URL "${url}": Missing query param "request_uri".`);
    err.name = 'NotSupportedError';
    throw err;
  }
  return {[protocol]: String(url)};
}

// URL schemes that wrap an interaction URL, e.g., to invoke a native app
// (`interaction:`) or a web app (`web+interaction:`)
const INTERACTION_SCHEMES = new Set(['interaction:', 'web+interaction:']);

/**
 * Checks whether a URL is an interaction URL (`https:` with `iuv=1`), e.g.,
 * a `redirectUrl` that continues an interaction at a new exchange. The URL
 * may be wrapped in an `interaction:` or `web+interaction:` scheme.
 *
 * @param {object} options - The options to use.
 * @param {string|URL} options.url - The URL to check.
 *
 * @returns {boolean} `true` if `url` is an interaction URL.
 */
export function isInteractionUrl({url} = {}) {
  try {
    parseInteractionUrl({url});
    return true;
  } catch {
    return false;
  }
}

/**
 * Parses an interaction URL, which must use `https:` and include `iuv=1`. It
 * may be wrapped in an `interaction:` or `web+interaction:` scheme, e.g.,
 * `interaction:https://app.example/interactions/z1?iuv=1`; the wrapped URL is
 * returned.
 *
 * @param {object} options - The options to use.
 * @param {string|URL} options.url - The interaction URL.
 *
 * @returns {URL} The parsed URL.
 */
export function parseInteractionUrl({url} = {}) {
  let parsed = new URL(url);
  if(INTERACTION_SCHEMES.has(parsed.protocol)) {
    parsed = new URL(parsed.href.slice(parsed.protocol.length));
  }
  if(parsed.protocol !== 'https:') {
    const err = new Error(
      `Unsupported interaction URL "${url}": ` +
      `Unsupported protocol "${parsed.protocol}".`);
    err.name = 'NotSupportedError';
    throw err;
  }
  if(parsed.searchParams.get('iuv') !== '1') {
    const err = new Error(
      `Unsupported interaction URL "${url}": Missing query param "iuv=1".`);
    err.name = 'NotSupportedError';
    throw err;
  }
  return parsed;
}

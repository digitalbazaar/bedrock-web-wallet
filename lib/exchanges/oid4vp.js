/*!
 * Copyright (c) 2023-2026 Digital Bazaar, Inc.
 */
import * as presentations from '../presentations.js';
import {Exchange} from './Exchange.js';
import {getDIDAuthenticationOptions} from './util.js';
import {oid4vp} from '@digitalbazaar/oid4-client';

const {getAuthorizationRequest} = oid4vp;
const {getClientIdScheme} = oid4vp.authzRequest;

export class OID4VPExchange extends Exchange {
  /**
   * Creates a new Exchange that will use the OID4VP protocol.
   *
   * @param {object} options - The options to use.
   * @param {object} options.interaction - The initiating
   *   `ClientInteraction` instance.
   * @param {string} options.authorizationRequest - The OID4VP authorization
   *   request.
   * @param {string} options.verifiablePresentationRequest - The VPR produced
   *   from the OID4VP authorization request.
   * @param {string} [options.origin] - The verifier's origin; defaults to
   *   the interaction's origin.
   *
   * @returns {OID4VPExchange} - A new VcapiExchange instance.
   */
  constructor({
    interaction, authorizationRequest, verifiablePresentationRequest, origin
  } = {}) {
    super({interaction, protocol: 'OID4VP', origin});
    this.authorizationRequest = authorizationRequest;
    this.verifiablePresentationRequest = verifiablePresentationRequest;
  }

  /**
   * Performs the next step of this exchange.
   *
   * @param {object} options - The options to use.
   * @param {object} [options.verifiablePresentation] - The verifiable
   *   presentation to use in the next step.
   * @param {object} [options.signOptions] - The signing options to use
   *   if the verifiable presentation should be signed before use in the next
   *   step.
   *
   * @returns {Promise} - Resolves once the operation completes.
   */
  async next({verifiablePresentation, signOptions} = {}) {
    super.next();

    const {authorizationRequest, verifiablePresentationRequest} = this;

    // no VP given, return VPR
    if(!verifiablePresentation) {
      return {value: {verifiablePresentationRequest}, done: false};
    }

    if(verifiablePresentation) {
      // always prune VC proofs
      presentations.pruneCredentialProofs({
        presentation: verifiablePresentation, verifiablePresentationRequest
      });

      // sign presentation if `signOptions` is given
      if(signOptions) {
        // get `domain` and `challenge` from VPR
        const {
          // FIXME: throw error if challenge not provided
          challenge = globalThis.crypto.randomUUID(),
          domain
        } = getDIDAuthenticationOptions({vpr: verifiablePresentationRequest});
        const {suite} = signOptions;
        verifiablePresentation = await presentations.sign({
          challenge, domain, presentation: verifiablePresentation, suite
        });
      }
    }

    // try to complete the exchange by posting the given VP
    const {result} = await oid4vp.sendAuthorizationResponse({
      verifiablePresentation, authorizationRequest
    });
    const value = {verifiablePresentation: null};
    if(result?.redirect_uri) {
      value.redirectUrl = result.redirect_uri;
    }

    // no error thrown; exchange is finished
    this._finish({result: value});
    return {value, done: true};
  }
}

export async function createIfSupported({interaction} = {}) {
  const url = await _getAuthorizationRequestUrl({interaction});
  if(url) {
    try {
      // also returns `fetched` which indicates if it was retrieved and not
      // passed directly; see `requestUrl` for the URL it was fetched from
      // which can be compared against the verifier origin and client_id
      const {authorizationRequest} = await getAuthorizationRequest({url});
      console.log('OID4VP authorization request', authorizationRequest);

      // convert to VPR
      const {verifiablePresentationRequest} = await oid4vp.toVpr(
        {authorizationRequest});
      console.log('OID4VP VPR', verifiablePresentationRequest);

      // without a verified interaction origin (e.g., a scanned request), the
      // verifier is identified by its `client_id`, not by where the request
      // was fetched from
      const origin = interaction.origin ??
        _getVerifierOrigin({authorizationRequest});
      return new OID4VPExchange({
        interaction, authorizationRequest, verifiablePresentationRequest,
        origin
      });
    } catch(e) {
      const args =
        ['Could not create OID4VP exchange from authorization request:', e];
      if(e.cause) {
        args.push('\ncause=');
        args.push(e.cause);
      }
      console.error(...args);
    }
  }
  return null;
}

async function _getAuthorizationRequestUrl({interaction} = {}) {
  // get authorization request URL from protocols
  const protocols = await interaction.getProtocols();
  const url = protocols?.OID4VP;
  console.log('oid4vp checking authorization request URL', url);
  if(url) {
    if(typeof url !== 'string') {
      console.error(
        'OID4VP authorization request URL must be a string, url=', url);
      return null;
    }

    // allow `http` or `openid4vp` URLs
    if(url.startsWith('https://') || url.startsWith('openid4vp://')) {
      return url;
    }

    // unrecognized authorization request
    console.error(
      'Unsupported OID4VP authorization request URL protocol, url=', url);
    return null;
  }

  // no OID4VP authorization request
  return null;
}

// gets the verifier's origin from a `redirect_uri` client ID, which OID4VP
// 1.0 section 5.9.3 defines as the verifier's response URI; returns `null`
// (so the exchange is refused) for any other client ID prefix, as this wallet
// has no trust anchors for signed requests, or if `response_uri` is on
// another origin, so the origin shown is always where the response goes
function _getVerifierOrigin({authorizationRequest} = {}) {
  const {client_id: clientId, response_uri: responseUri} = authorizationRequest;
  const scheme = getClientIdScheme({authorizationRequest});
  if(scheme !== 'redirect_uri') {
    console.error(
      `OID4VP client ID prefix "${scheme}" does not identify an origin.`);
    return null;
  }
  // OID4VP 1.0 prefixes the client ID; earlier drafts passed a separate
  // `client_id_scheme` instead
  const url = clientId.startsWith('redirect_uri:') ?
    clientId.slice('redirect_uri:'.length) : clientId;
  const origin = _getHttpsOrigin({url});
  if(!origin || origin !== _getHttpsOrigin({url: responseUri})) {
    console.error(
      `OID4VP "response_uri" ("${responseUri}") must be on the same ` +
      `"https" origin as the client ID ("${clientId}").`);
    return null;
  }
  return origin;
}

function _getHttpsOrigin({url} = {}) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.origin : null;
  } catch {
    return null;
  }
}

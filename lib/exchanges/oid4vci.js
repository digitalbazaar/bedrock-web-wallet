/*!
 * Copyright (c) 2023-2026 Digital Bazaar, Inc.
 */
import * as presentations from '../presentations.js';
import {
  getCredentialOffer, OID4Client, oid4vp
} from '@digitalbazaar/oid4-client';
import {Exchange} from './Exchange.js';
import {getDIDAuthenticationOptions} from './util.js';

const VC_V1_CONTEXT_URL = 'https://www.w3.org/2018/credentials/v1';
const VC_V2_CONTEXT_URL = 'https://www.w3.org/ns/credentials/v2';

export class OID4VCIExchange extends Exchange {
  /**
   * Creates a new Exchange that will use the OID4VCI protocol.
   *
   * @param {object} options - The options to use.
   * @param {object} options.interaction - The initiating
   *   `ClientInteraction` instance.
   * @param {object} options.offer - The credential offer use.
   * @param {object} options.client - The OID4Client to use.
   * @param {string} [options.origin] - The issuer's origin; defaults to the
   *   interaction's origin.
   *
   * @returns {OID4VCIExchange} - A new VcapiExchange instance.
   */
  constructor({interaction, offer, client, origin} = {}) {
    super({interaction, protocol: 'OID4VCI', origin});
    this.offer = offer;
    this._client = client;
    // stores OID4VP information if a presentation is required
    this._oid4vp = null;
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

    // `did` and `didProofSigner` will be set if `signOptions` is given and
    // no `verifiablePresentation` is given
    let did;
    let didProofSigner;

    // sign presentation or DID proof if `signOptions` is given
    if(signOptions) {
      const {signer, suite} = signOptions;

      // perform OID4VP...
      if(verifiablePresentation && this._oid4vp) {
        const {authorizationRequest, vpr} = this._oid4vp;

        // always prune VC proofs
        presentations.pruneCredentialProofs({
          presentation: verifiablePresentation,
          verifiablePresentationRequest: vpr
        });

        // get `domain` and `challenge` from VPR
        const {
          // FIXME: throw error if challenge not provided
          challenge = globalThis.crypto.randomUUID(),
          domain
        } = getDIDAuthenticationOptions({vpr});
        verifiablePresentation = await presentations.sign({
          challenge, domain, presentation: verifiablePresentation, suite
        });
        // send OID4VP authorization response
        const {
          result, presentationSubmission
        } = await oid4vp.sendAuthorizationResponse({
          verifiablePresentation, authorizationRequest
        });
        this._oid4vp.result = result;
        this._oid4vp.presentationSubmission = presentationSubmission;
        // result successful, fall through to finish with OID4VCI...
      } else {
        did = signer.id.split('#')[0];
        didProofSigner = signer;
      }
    }

    // do OID4VCI exchange
    let result;
    try {
      result = await this._client.requestCredentials({did, didProofSigner});
    } catch(e) {
      if(e.name === 'OperationError' && e.cause?.name === 'NotAllowedError') {
        const {cause: {cause: {data}}} = e;
        const {error} = data;

        // presentation required via OID4VP
        if(error === 'presentation_required') {
          // create VPR from OID4VP authorization request
          const {authorization_request: authorizationRequest} = data;
          const {verifiablePresentationRequest} = await oid4vp.toVpr({
            authorizationRequest
          });
          this._oid4vp = {
            authorizationRequest,
            vpr: verifiablePresentationRequest
          };
          return {value: {verifiablePresentationRequest}, done: false};
        }

        // DID authentication is required via OID4VCI
        if(error === 'invalid_proof' || error === 'invalid_or_missing_proof') {
          // create VPR w/ DID Authn requirements
          const {c_nonce: nonce} = data;
          const verifiablePresentationRequest = {
            query: {
              type: 'DIDAuthentication'
            },
            challenge: nonce,
            domain: this.offer.credential_issuer
          };
          return {value: {verifiablePresentationRequest}, done: false};
        }
      }
      throw e;
    }

    // normalize result to a VP...

    // OID4VP 1.0+ response; will be:
    // {credentials: [credential, ...]}
    let credentials = result.credentials;
    if(!credentials) {
      // OID4VP Draft 13 response; could be any of these:
      // {credential_responses: [{credentials: [{credential}, ...]}, ...]}
      // {credential_responses: [{credentials: [credential, ...]}, ...]}
      // {credential_responses: [{credential}, ...]
      // {credential_responses: [credential, ...]
      credentials = result?.credential_responses ?? (result && [result]);
      credentials = credentials
        ?.map(r => r?.credentials ?? r).flat()?.map(r => r?.credential ?? r);
    }
    const contextUrl = _includesVersion2Context(credentials) ?
      VC_V2_CONTEXT_URL : VC_V1_CONTEXT_URL;
    const vp = {
      '@context': [contextUrl],
      type: ['VerifiablePresentation'],
      verifiableCredential: credentials
    };

    // exchange is finished
    this._finish({result: {verifiablePresentation: vp}});
    return {value: {verifiablePresentation: vp}, done: true};
  }
}

export async function createIfSupported({interaction} = {}) {
  const offer = await _getCredentialOffer({interaction});
  if(offer) {
    try {
      const client = await OID4Client.fromCredentialOffer({offer});
      // without a verified interaction origin (e.g., a scanned offer), the
      // issuer is identified by `credential_issuer` (an `https` URL that
      // `OID4Client` has checked against the issuer's metadata), not by where
      // the offer was hosted, per OID4VCI 1.0
      const origin = interaction.origin ??
        new URL(offer.credential_issuer).origin;
      return new OID4VCIExchange({interaction, offer, client, origin});
    } catch(e) {
      console.error('Could not create OID4VCI client from offer URL:', e);
    }
  }
  return null;
}

async function _getCredentialOffer({interaction} = {}) {
  // get credential offer URL from protocols
  const protocols = await interaction.getProtocols();
  const url = protocols?.OID4VCI ?? protocols?.OID4VC;
  if(url) {
    try {
      return getCredentialOffer({url});
    } catch(e) {
      console.error('Could not get OID4VCI credential offer:', e);
    }
  }
  return null;
}

function _includesVersion2Context(credentials) {
  return credentials.some(({'@context': ctx}) => ctx === VC_V2_CONTEXT_URL ||
    (Array.isArray(ctx) && ctx[0] === VC_V2_CONTEXT_URL));
}

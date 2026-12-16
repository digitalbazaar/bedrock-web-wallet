/*!
 * Copyright (c) 2023-2026 Digital Bazaar, Inc.
 */
import * as presentations from '../presentations.js';
import {Exchange} from './Exchange.js';
import {getDIDAuthenticationOptions} from './util.js';
import {validate} from '../validator.js';

export class ChapiDirectExchange extends Exchange {
  /**
   * Creates a new Exchange that will use the CHAPI direct protocol.
   *
   * @param {object} options - The options to use.
   * @param {object} options.interaction - The initiating
   *   `ClientInteraction` instance.
   * @param {object} options.event - The CHAPI event.
   *
   * @returns {Promise<{Exchange}>} - Resolves to a new Exchange instance.
   */
  constructor({interaction, event} = {}) {
    super({interaction, protocol: 'chapi', event});

    // store event
    this._event = event;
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

    // if a `verifiablePresentation` is given, finish exchange with it
    if(verifiablePresentation) {
      const vpr = this._event.credentialRequestOptions?.web
        .VerifiablePresentation;

      // always prune VC proofs
      presentations.pruneCredentialProofs({
        presentation: verifiablePresentation,
        verifiablePresentationRequest: vpr
      });

      // sign presentation if `signOptions` is given
      if(signOptions) {
        // get `domain` and `challenge` from VPR
        const {
          // FIXME: throw error if challenge not provided
          challenge = globalThis.crypto.randomUUID(),
          domain
        } = getDIDAuthenticationOptions({vpr});
        const {suite} = signOptions;
        verifiablePresentation = await presentations.sign({
          challenge, domain, presentation: verifiablePresentation, suite
        });
      }
      this._finish({result: {verifiablePresentation}});
      return {value: null, done: true};
    }

    // no `verifiablePresentation` given, this is the first step; return either
    // the VPR or the VP from the event
    if(this._event.type === 'credentialstore') {
      // CHAPI direct storage exchange is single step and then finished
      const verifiablePresentation = this._event.credential.data;
      this._finish({result: {verifiablePresentation}});
      return {value: {verifiablePresentation}, done: true};
    }
    return {
      value: {
        verifiablePresentationRequest:
          this._event.credentialRequestOptions.web.VerifiablePresentation
      },
      done: false
    };
  }
}

export async function createIfSupported({interaction, event} = {}) {
  const data = event?.credentialRequestOptions?.web?.VerifiablePresentation ??
    (event?.credential?.dataType === 'VerifiablePresentation' &&
      event.credential.data);
  if(!data) {
    // neither VP nor VPR directly provided; so CHAPI direct is not supported
    return null;
  }

  // ensure VP is valid or else CHAPI direct is not supported
  if(event.type === 'credentialstore') {
    try {
      validate({type: 'VerifiablePresentation', doc: data});
    } catch(e) {
      console.warn(
        'Could not parse Verifiable Presentation for ' +
        'CHAPI direct exchange processing:', e);
      return null;
    }
  }

  // FIXME: also validate VPR in the same manner

  return new ChapiDirectExchange({interaction, event});
}

/*!
 * Copyright (c) 2018-2026 Digital Bazaar, Inc.
 */
import * as vc from '@digitalbazaar/vc';
import {
  createConfidenceMethod, importConfidenceMethod
} from './confidenceMethods.js';
import {deriveMdocMdlCredential, isDeviceResponse} from './mdoc.js';
import {
  getDIDAuthenticationOptions, normalizeQueryByExample
} from './exchanges/util.js';
import {config} from '@bedrock/web';
import {createDiscloseCryptosuite as createBbsDiscloseCryptosuite} from
  '@digitalbazaar/bbs-2023-cryptosuite';
import {createDiscloseCryptosuite as createEcdsaSdDiscloseCryptosuite} from
  '@digitalbazaar/ecdsa-sd-2023-cryptosuite';
import {DataIntegrityProof} from '@digitalbazaar/data-integrity';
import {documentLoader} from './documentLoader.js';
import {ensureLocalCredentials} from './ageCredentialHelpers.js';
import {getCredentialProvider} from './credentialProviders.js';
import jsonpointer from 'json-pointer';
import {profileManager} from './state.js';
import {query as queryProcessor} from '@digitalbazaar/oid4-client';
import {supportedSuites} from './cryptosuites.js';

const DATA_INTEGRITY_CONTEXT_V1 = 'https://w3id.org/security/data-integrity/v1';
const VC_CONTEXT_V1 = 'https://www.w3.org/2018/credentials/v1';

// key by `signer.type` or `signer.algorithm`
// `signer.algorithm` can be a signing algorithm or an ECC curve
const SUPPORTED_CRYPTOSUITES = new Map([
  [
    'Ed25519VerificationKey2020', new Set(
      ['eddsa-rdfc-2022', 'Ed25519Signature2020'])
  ], [
    'EdDSA', new Set(['eddsa-rdfc-2022', 'Ed25519Signature2020'])
  ], [
    'Ed25519', new Set(['eddsa-rdfc-2022', 'Ed25519Signature2020'])
  ], [
    'P-256', new Set(['ecdsa-rdfc-2019'])
  ], [
    'P-384', new Set(['ecdsa-rdfc-2019'])
  ]
]);

const SUPPORTED_ENVELOPE_MEDIA_TYPES = new Set([
  'application/mdoc',
  // deprecated
  'application/mdl'
]);

const SUPPORTED_QUERY_TYPES = new Set(['DIDAuthentication', 'QueryByExample']);

const TEXT_ENCODER = new TextEncoder();

export async function createSignOptions({
  profileId,
  authnOption,
  verifiablePresentationRequest
}) {
  // build parameters required to create sign options...
  const params = {};

  console.log('Creating sign options for authentication option id+type', {
    id: authnOption.value.id,
    type: authnOption.value.type
  });

  // use existing `signer`, if appropriate
  if(authnOption.type === 'Profile') {
    const {
      invocationSigner: profileSigner
    } = await profileManager.getProfileSigner({profileId});
    params.signer = profileSigner;
    params.controller = profileId;
  } else if(authnOption.type === 'ConfidenceMethod' &&
    authnOption.value.id !== null) {
    const {id, signer} = await importConfidenceMethod({
      confidenceMethod: authnOption.value
    });
    params.signer = signer;
    params.controller = id;
  }

  // get `acceptedCryptosuites` from VPR
  const {acceptedCryptosuites} = await getAcceptedCryptosuites({
    verifiablePresentationRequest,
    // FIXME: for backwards compatibility only, remove `signer` param in future
    signer: params.signer
  });

  // pick a compatible cryptosuite
  const signerSupported = SUPPORTED_CRYPTOSUITES.get(params.signer?.type) ??
    SUPPORTED_CRYPTOSUITES.get(params.signer?.algorithm);
  for(const {cryptosuite} of acceptedCryptosuites) {
    // skip any cryptosuites not supported by `signer`
    if(signerSupported && !signerSupported.has(cryptosuite)) {
      continue;
    }
    const createSuite = supportedSuites.get(cryptosuite);
    if(createSuite) {
      params.createSuite = createSuite;
      params.cryptosuite = cryptosuite;
      break;
    }
  }
  if(!params.cryptosuite) {
    const accepted = acceptedCryptosuites.map(ac => ac?.cryptosuite);
    const names = [...accepted].join(', ');
    const error = new Error(
      'No supported cryptosuite matches one of the accepted cryptosuites ' +
      `(${names}).`);
    error.name = 'NotSupportedError';
    throw error;
  }

  // create a new confidence method, if requested, using chosen cryptosuite
  if(authnOption.type === 'ConfidenceMethod' && authnOption.value.id === null) {
    // FIXME: additional params include on-device, portable key, or WebKMS key
    const algorithm = params.cryptosuite.startsWith('ecdsa') ?
      'P-256' : 'Ed25519';
    params.newConfidenceMethod = await createConfidenceMethod({
      didMethod: 'key', algorithm
    });
    params.signer = params.newConfidenceMethod.signer;
    params.controller = params.newConfidenceMethod.id;
    console.log('Created new confidence method', {
      id: params.newConfidenceMethod.id, algorithm
    });
  }

  // return sign options
  const {signer, controller, cryptosuite, newConfidenceMethod} = params;
  return {
    profileId,
    signer,
    controller,
    cryptosuite,
    suite: params.createSuite({signer}),
    newConfidenceMethod
  };
}

export async function getCompatibleAuthnOptions({
  verifiablePresentationRequest, profileId, confidenceMethods
} = {}) {
  const {acceptedCryptosuites} = await getAcceptedCryptosuites({
    verifiablePresentationRequest,
    // for backwards compatibility, allow `acceptedCryptosuites` to be
    // generated from `profileId` and `confidenceMethods`
    profileId, confidenceMethods
  });

  // generate viable authn options...
  const authnOptions = [];

  // add any viable profile authn option
  if(profileId) {
    const {
      invocationSigner: signer
    } = await profileManager.getProfileSigner({profileId});
    const compatible = getCompatibleSignerCryptosuites({
      acceptedCryptosuites, signer
    });
    if(compatible.size > 0) {
      authnOptions.push({
        type: 'Profile',
        value: {id: profileId}
      });
    }
  }

  // add any viable confidence method authn options
  if(confidenceMethods) {
    const accepted = new Set(acceptedCryptosuites.map(ac => ac?.cryptosuite));
    for(const confidenceMethod of confidenceMethods) {
      const supported = SUPPORTED_CRYPTOSUITES.get(confidenceMethod.jwk?.crv);
      if(supported.intersection(accepted).size > 0) {
        authnOptions.push({
          type: 'ConfidenceMethod',
          value: confidenceMethod
        });
      }
    }
  }

  // if any accepted cryptosuite is compatible with a supported suite, add
  // an authn option to create a new confidence method
  for(const {cryptosuite} of acceptedCryptosuites) {
    if(supportedSuites.has(cryptosuite)) {
      authnOptions.push({
        type: 'ConfidenceMethod',
        value: {id: null, type: 'DecentralizedIdentifierDocument'}
      });
      break;
    }
  }

  return {authnOptions};
}

export async function getAcceptedCryptosuites({
  verifiablePresentationRequest,
  // for backwards compatibility, allow `acceptedCryptosuites` to be generated
  // from `signer`, `profileId`, and `confidenceMethods`
  signer, profileId, confidenceMethods
} = {}) {
  // FIXME: process all possible DIDAuthentication queries, not just one
  // get acceptable options from DIDAuthentication query
  const didAuthnOptions = getDIDAuthenticationOptions({
    vpr: verifiablePresentationRequest
  });
  console.log('DIDAuthentication options', didAuthnOptions);

  // FIXME: if `acceptedCryptosuites` is empty, return empty set, but only in
  // a major revision as backwards compatibility in this library (erroneously)
  // requires setting default `acceptedCryptosuites`
  let {acceptedCryptosuites} = didAuthnOptions;
  if(!(acceptedCryptosuites?.length > 0)) {
    // add all possible supported suites based on `signer`, `profileId`,
    // and `confidenceMethods`
    const supported = new Set();
    if(signer) {
      const toAdd = SUPPORTED_CRYPTOSUITES.get(signer?.type) ??
        SUPPORTED_CRYPTOSUITES.get(signer?.algorithm);
      toAdd.forEach(c => supported.add(c));
    }
    if(profileId) {
      const {
        invocationSigner: profileSigner
      } = await profileManager.getProfileSigner({profileId});
      const toAdd = SUPPORTED_CRYPTOSUITES.get(profileSigner?.type) ??
        SUPPORTED_CRYPTOSUITES.get(profileSigner?.algorithm);
      toAdd.forEach(c => supported.add(c));
    }
    if(confidenceMethods) {
      for(const confidenceMethod of confidenceMethods) {
        const toAdd = SUPPORTED_CRYPTOSUITES.get(confidenceMethod.jwk?.crv);
        toAdd.forEach(c => supported.add(c));
      }
    }
    if(supported.size === 0) {
      // default to `P-256` signatures for widest interop
      const toAdd = SUPPORTED_CRYPTOSUITES.get('P-256');
      toAdd.forEach(c => supported.add(c));
    }
    // return all supported suites as acceptable
    acceptedCryptosuites = [...supported].map(cryptosuite => ({cryptosuite}));
  }

  return {acceptedCryptosuites};
}

export function getCompatibleSignerCryptosuites({
  acceptedCryptosuites, signer
} = {}) {
  const supported = SUPPORTED_CRYPTOSUITES.get(signer.type) ??
    SUPPORTED_CRYPTOSUITES.get(signer.algorithm);
  const accepted = new Set(acceptedCryptosuites.map(ac => ac?.cryptosuite));
  return accepted.intersection(supported);
}

export async function match({
  requestOrigin, verifiablePresentationRequest, credentialStore
} = {}) {
  console.log('VPR to match against', verifiablePresentationRequest);
  if(!(verifiablePresentationRequest?.query && credentialStore)) {
    // nothing to match against
    return {flat: [], and: []};
  }

  // ensures local credentials are made present on the device
  await ensureLocalCredentials({credentialStore});

  // get query from VPR and normalize to an array
  const {query} = verifiablePresentationRequest;
  const queries = Array.isArray(query) ? query.slice() : [query];

  console.log('Queries parsed from VPR', queries);

  // get queries by group
  const {maxQueries} = config.wallet.exchanges.limits;
  const groups = new Map();
  const unsupportedGroupIds = new Set();
  for(const query of queries) {
    if(!SUPPORTED_QUERY_TYPES.has(query?.type)) {
      // mark groups with other queries as unsupported and skip
      unsupportedGroupIds.add(query.group);
      continue;
    }
    // skip previously marked unsupported group
    if(unsupportedGroupIds.has(query.group)) {
      continue;
    }

    // get/create group
    let group = groups.get(query.group);
    if(!group) {
      groups.set(query.group, group = []);
    }

    // only `QueryByExample` requires special processing, other types pass
    // through
    if(query.type !== 'QueryByExample') {
      group.push(query);
      continue;
    }

    // filter and normalize all `QueryByExample` queries; if any uses
    // deprecated array for `credentialQuery`, create a new `QueryByExample`
    // by cloning
    if(Array.isArray(query.credentialQuery)) {
      const {credentialQuery, ...rest} = query;
      for(const each of credentialQuery) {
        group.push(normalizeQueryByExample({
          query: {
            ...rest,
            credentialQuery: each
          }
        }));
      }
    } else {
      group.push(normalizeQueryByExample({query}));
    }
  }

  // cap groups by query limits
  const hasGroups = groups.size > 0;
  let totalQueries = 0;
  for(const [groupId, group] of groups) {
    if((group.length + totalQueries) > maxQueries) {
      groups.delete(groupId);
    } else {
      totalQueries += group.length;
    }
  }
  if(hasGroups && groups.size === 0) {
    const error = new Error(
      'Every query group in the verifiable presentation request exceeds ' +
      `the maximum number of queries ("${maxQueries}").`);
    error.name = 'NotSupportedError';
    throw error;
  }

  // each `group` is an OR condition against other groups; satisfying a single
  // group will satisify the VPR; each query within a group is an `AND`
  // condition -- they must all be satisfied to satisfy the group
  const groupResults = new Map();
  for(const [groupId, group] of groups.entries()) {
    const and = [];
    const promises = [];
    for(const query of group) {
      const matches = [];

      // presently, only `QueryByExample` matches VCs; this skips trying to
      // match VCs against `DIDAuthentication` queries, whilst not erroneously
      // skipping groups that include `DIDAuthentication`
      if(query.type !== 'QueryByExample') {
        // return no matches
        and.push({id: globalThis.crypto.randomUUID(), query, matches});
        continue;
      }

      console.log('Adding query for processing', query);

      // add results in order and await population later
      and.push({id: globalThis.crypto.randomUUID(), query, matches});

      // populate `QueryByExample` matches
      promises.push(_matchQueryByExample({
        requestOrigin, verifiablePresentationRequest,
        query, credentialStore, matches
      }));
    }

    // await all match population promises
    // FIXME: use a p-fun library to properly handle concurrency and retries
    await Promise.all(promises);

    // produce flat results for convenience
    const allMatches = [];
    for(const {matches} of and) {
      // each entry in `matches` has `{id, credentialQuery, matches}`
      for(const match of matches) {
        allMatches.push(...match.matches);
      }
    }
    const result = {
      flat: _removeDuplicates({matches: allMatches}),
      and
    };
    console.log('Match result', result, 'group', groupId);

    groupResults.set(groupId, result);
  }

  // FIXME: for backwards compatibility, a single group match result is
  // returned along with the group results; the single group chosen is either
  // the default (`undefined`) group or the first group processed
  const defaultGroupResult = groupResults.get(undefined) ??
    groupResults.values().next().value ?? {flat: [], and: []};
  return {
    ...defaultGroupResult,
    groupResults
  };
}

/**
 * Finds the credential providers that can supply credentials for queries that
 * matched nothing. Providers are registered with `addCredentialProvider()`,
 * keyed by credential type.
 *
 * @param {object} options - The options to use.
 * @param {object} options.matchResult - The result of `match()`.
 *
 * @returns {Array<object>} An array of `{query, type, provider}`, one for each
 *  `QueryByExample` query that matched nothing and whose example type has a
 *  provider.
 */
export function findCredentialProviders({matchResult} = {}) {
  const results = [];
  for(const {query, matches} of matchResult?.and ?? []) {
    if(query.type !== 'QueryByExample' ||
      matches.some(result => result.matches.length > 0)) {
      continue;
    }
    const {type} = query.credentialQuery?.example ?? {};
    const types = Array.isArray(type) ? type : [type];
    for(const credentialType of types) {
      const provider = getCredentialProvider({credentialType});
      if(provider) {
        results.push({query, type: credentialType, provider});
        break;
      }
    }
  }
  return results;
}

/**
 * Removes proofs that must not or need not be shared from each credential in
 * a presentation. A proof is kept if it is on the proof allow list and, when
 * every `QueryByExample` query that matches its credential has
 * `acceptedCryptosuites`, if at least one of those queries accepts it. Proofs
 * on the allow list that a kept proof depends on, via `previousProof`, are
 * also kept.
 *
 * The `presentation` is updated in place to use pruned copies of its
 * credentials; the credentials themselves are not changed.
 *
 * @param {object} options - The options to use.
 * @param {object} options.presentation - The presentation to update.
 * @param {Array<object>} [options.proofAllowList] - Proof filters to allow in
 *   addition to `config.wallet.presentations.proofAllowList`.
 * @param {object} [options.verifiablePresentationRequest] - The VPR that the
 *   presentation is a response to; if not given, only the allow list is used.
 *
 * @throws {Error} Throws a `NotSupportedError` if a credential has proofs, but
 *   none that is both allowed and accepted by the verifier.
 */
export function pruneCredentialProofs({
  presentation, proofAllowList = [], verifiablePresentationRequest
} = {}) {
  // add configuration `proofAllowList` to `proofAllowList`
  const {presentations: {proofAllowList: configProofAllowList}} = config.wallet;
  proofAllowList = proofAllowList.concat(configProofAllowList);

  const credentials = presentation.verifiableCredential;
  if(!credentials) {
    // nothing to prune
    return;
  }

  const credentialQueries = _getCredentialQueries(
    {verifiablePresentationRequest});
  const vcs = Array.isArray(credentials) ? credentials : [credentials];
  const pruned = vcs
    .map(credential => _pruneCredentialProofs({
      credential, proofAllowList,
      acceptedCryptosuites: _getAcceptedCredentialCryptosuites(
        {credential, credentialQueries})
    }))
    .filter(credential => {
      // FIXME: improve code to ensure this hack to protect against leaking
      // enveloped VCs can be removed; other code should ensure that no
      // enveloped VC that cannot be shared should reach this
      const isEnveloped =
        (credential?.type === 'EnvelopedVerifiableCredential' ||
        credential?.type?.[0] === 'EnvelopedVerifiableCredential');
      if(!isEnveloped) {
        return true;
      }
      // filter out any unknown envelope media types for presentation; only
      // mdoc device responses are supported today
      return isDeviceResponse({credential});
    });

  if(Array.isArray(credentials)) {
    presentation.verifiableCredential = pruned;
  } else {
    presentation.verifiableCredential = pruned[0];
  }
}

export async function sign({
  challenge, domain, presentation, suite,
  // for backwards compatibility:
  profileId, acceptedCryptosuites, acceptedProofTypes
} = {}) {
  if(!suite) {
    // for backwards compatiblity only; a suite should always be passed that
    // was appropriate determined by `acceptedCryptosuites` and the available
    // signers
    suite = await _createFallbackSuite({
      profileId, acceptedCryptosuites, presentation, acceptedProofTypes
    });
  }
  return vc.signPresentation({
    presentation,
    documentLoader,
    domain,
    challenge,
    suite
  });
}

function _adjustPointers(pointers) {
  console.log('JSON pointers to adjust', pointers);

  // ensure `credentialSubject` is included in any reveal, presume that if
  // it isn't present that the entire credential subject was requested
  const hasCredentialSubject = pointers.some(
    pointer => pointers.includes('/credentialSubject/') ||
      pointer.endsWith('/credentialSubject'));
  if(!hasCredentialSubject) {
    pointers = pointers.slice();
    pointers.push('/credentialSubject');
  }

  pointers = _pruneShallowPointers(pointers);

  // make `type` pointers generic
  return pointers.map(pointer => {
    const index = pointer.indexOf('/type/');
    return index === -1 ? pointer : pointer.slice(0, index) + '/type';
  });
}

function _checkSignerCryptosuite({acceptedCryptosuites, signer}) {
  const compatible = getCompatibleSignerCryptosuites({
    acceptedCryptosuites, signer
  });
  if(compatible.size === 0) {
    const accepted = acceptedCryptosuites.map(ac => ac?.cryptosuite);
    const names = [...accepted].join(', ');
    throw new Error(
      'No supported cryptosuite matches one of the accepted cryptosuites ' +
      `(${names}).`);
  }
  return compatible;
}

async function _createFallbackSuite({
  profileId, acceptedCryptosuites, presentation,
  // backwards compatibility:
  acceptedProofTypes
}) {
  // normalize `acceptedProofTypes` into standard `acceptedCryptosuites` for
  // backwards-compatibility
  if(acceptedProofTypes && !acceptedCryptosuites) {
    acceptedCryptosuites = acceptedProofTypes.map(
      ({name}) => ({cryptosuite: name}));
  }

  // note this `_createDefaultSuite()` helper is for backwards compatibility
  // and generally should not be run; however, if it is run, it may select
  // a signer that is incompatible with the `acceptedCryptosuites`; the fix
  // for this is to make an appropriate signer and suite selection before
  // any conditional where this function is called as a last resort because
  // no suite has been chosen
  const {
    invocationSigner: signer
  } = await profileManager.getProfileSigner({profileId});

  // pick a suite from the accepted cryptosuites, initialized to a special
  // backwards compatibility case (or `undefined` if it does not apply)
  let createSuite = _handleLegacyDraftCryptosuites({presentation});
  if(!createSuite && Array.isArray(acceptedCryptosuites) &&
    acceptedCryptosuites.length > 0) {
    // check if the signer type maps to an accepted cryptosuite
    _checkSignerCryptosuite({acceptedCryptosuites, signer});
    for(const {cryptosuite} of acceptedCryptosuites) {
      createSuite = supportedSuites.get(cryptosuite);
      if(createSuite) {
        break;
      }
    }
  }
  // if no suite constructor chosen yet, use default
  if(!createSuite) {
    createSuite = supportedSuites.get(config.wallet.defaults.signatureSuite);
  }
  return createSuite({signer});
}

async function _deriveCredential({
  verifiableCredential, proof, pointers, presentationHeader
} = {}) {
  // detect / adjust issuer ID pointer
  let issuerPtr = pointers.indexOf('/issuer/id');
  if(issuerPtr === -1) {
    issuerPtr = pointers.indexOf('/issuer');
  } else if(typeof verifiableCredential.issuer === 'string') {
    pointers = pointers.slice();
    pointers[issuerPtr] = '/issuer';
  }

  // always include `issuer`
  if(issuerPtr === -1) {
    pointers = pointers.slice();
    pointers.push(verifiableCredential.issuer?.id ? '/issuer/id' : '/issuer');
  }

  // always include `issuanceDate` for VC 1.x credentials
  if(verifiableCredential['@context']?.[0] === VC_CONTEXT_V1 &&
    !pointers.includes('/issuanceDate')) {
    pointers = pointers.slice();
    pointers.push('/issuanceDate');
  }

  console.log('Deriving credential from:', {verifiableCredential, pointers});

  try {
    const {id: proofId, cryptosuite} = proof;
    let derivedCredential;
    if(proof.cryptosuite === 'bbs-2023') {
      // try to generate BBS derived VC
      derivedCredential = await vc.derive({
        verifiableCredential,
        suite: new DataIntegrityProof({
          cryptosuite: createBbsDiscloseCryptosuite({
            presentationHeader,
            selectivePointers: pointers
          })
        }),
        documentLoader
      });
      return {cryptosuite, derivedCredential};
    }
    if(cryptosuite === 'ecdsa-sd-2023') {
      // try to generate ECDSA-SD derived VC
      derivedCredential = await vc.derive({
        verifiableCredential,
        suite: new DataIntegrityProof({
          cryptosuite: createEcdsaSdDiscloseCryptosuite({
            proofId,
            selectivePointers: pointers
          })
        }),
        documentLoader
      });
      return {cryptosuite, derivedCredential};
    }
  } catch(error) {
    console.log('Error trying to derive credential: ', {error});
  }
}

async function _deriveCredentials({
  requestOrigin, verifiablePresentationRequest, vprQuery, matches
}) {
  const {credentialQuery} = vprQuery;
  const {acceptedCryptosuites, acceptedEnvelopes} = credentialQuery;
  if(acceptedCryptosuites.length === 0 &&
    acceptedEnvelopes.length === 0) {
    // verifier does not mention any accepted SD cryptosuites nor envelopes,
    // so nothing to do
    return;
  }

  // convert `vprQuery.credentialQuery.example` to JSON pointers, modulo
  // `@context` field (the `@context` field is assumed to already have been
  // matched during prior processing); any VCDM mandatory pointers will be
  // automatically added based on each `match` VC version (e.g., `/issuer`,
  // `/issuanceDate` for VC 1.x)
  const {example} = credentialQuery;
  const object = {...example};
  delete object['@context'];
  console.log('Generating JSON pointers from', object);
  const pointers = _adjustPointers(Object.keys(jsonpointer.dict(object)));
  console.log(
    'Parsed selective disclosure pointers from example:',
    {example, pointers});

  // FIXME: move `presentationHeader` construction inside `_deriveCredential`
  // use `domain` and `challenge` from `verifiablePresentationRequest`
  // in `presentationHeader`
  let presentationHeader;
  const {challenge, domain} = verifiablePresentationRequest;
  if(domain !== undefined && challenge !== undefined) {
    presentationHeader = TEXT_ENCODER.encode(
      JSON.stringify({challenge, domain}));
  }

  // add any derived VCs using data integrity...

  // for each match, if `content` has no understood SD proof, skip it,
  // otherwise generate a derived VC for each SD proof that is both understood
  // by the wallet and in `credentialQuery.acceptedCryptosuites`, pushing
  // `{cryptosuite: <cryptosuite>, derivedCredential}` to `match.derived`
  const acceptedCryptosuiteSet = new Set(acceptedCryptosuites.map(
    ac => ac?.cryptosuite));
  for(const match of matches) {
    const {record: {content: verifiableCredential}} = match;
    match.derived = [];
    if(!verifiableCredential.proof) {
      // no `proof` on VC, cannot generate derived VC
      continue;
    }
    const proofs = Array.isArray(verifiableCredential.proof) ?
      verifiableCredential.proof : [verifiableCredential.proof];
    const map = new Map();
    for(const proof of proofs) {
      if(!(proof.type === 'DataIntegrityProof' &&
        acceptedCryptosuiteSet.has(proof.cryptosuite))) {
        // unknown proof type or unacceptable `cryptosuite`
        continue;
      }
      const derived = await _deriveCredential({
        verifiableCredential, proof, pointers, presentationHeader
      });
      if(derived) {
        console.log('Derived credential', proof.cryptosuite, derived);
        map.set(proof.cryptosuite, derived);
      }
    }
    // order results based on accepted cryptosuite preference
    for(const acceptedCryptosuite of acceptedCryptosuiteSet) {
      const derived = map.get(acceptedCryptosuite);
      if(derived) {
        match.derived.push(derived);
      }
    }
  }

  // add any derived VCs using envelopes...
  // for each match, if credential has an envelope with a media type that is
  // both supported and in `credentialQuery.acceptedEnvelopes` create a
  // derived credential and push
  // `{envelope: <mediaType>, derivedCredential}` to `match.derived`
  // FIXME: improve matching for envelope elements with:
  // `{mediaType, meta: {docType}}`
  const acceptedEnvelopeSet = new Set(acceptedEnvelopes.map(
    ae => ae?.mediaType));
  for(const match of matches) {
    const {
      record: {content: verifiableCredential, meta}
    } = match;
    if(!match.derived) {
      match.derived = [];
    }

    // if no supported envelope, cannot generate derived VC
    const {envelope} = meta;
    if(!(SUPPORTED_ENVELOPE_MEDIA_TYPES.has(envelope?.mediaType) &&
       envelope?.credential && acceptedEnvelopeSet.has(envelope?.mediaType))) {
      continue;
    }

    const derived = await _deriveEnvelopedCredential({
      requestOrigin, verifiablePresentationRequest,
      verifiableCredential, envelope, meta, pointers
    });
    if(derived) {
      console.log('Derived enveloped credential', envelope, derived);
    }
    match.derived.push(derived);
  }

  // FIXME: setting a privacy rating within `match.derived` or alongside it
  // in some way would be useful; need to signal to UIs selective disclosure
  // (data minimization) and unlinkability likelihood -- also unlinkability for
  // verifiers vs. for regulators and similar for well-known VC types vs. via
  // proof types (cryptosuites)
}

async function _deriveEnvelopedCredential({
  requestOrigin, verifiablePresentationRequest,
  verifiableCredential, envelope, meta, pointers
} = {}) {
  // `mdoc` preferred; `mdl` deprecated
  if(envelope.mediaType === 'application/mdoc' ||
    envelope.mediaType === 'application/mdl') {
    return deriveMdocMdlCredential({
      requestOrigin, verifiablePresentationRequest,
      verifiableCredential, envelope, meta, pointers
    });
  }

  const error = new Error(
    'Could not derive credential; unsupported envelope media type ' +
    `"${envelope.mediaType}".`);
  error.name = 'NotSupportedError';
  throw error;
}

// gets the names of the cryptosuites the verifier accepts for `credential`,
// combined from every credential query it matches; returns `null` if there is
// no restriction, i.e., no query matches or a matching query has none
function _getAcceptedCredentialCryptosuites({credential, credentialQueries}) {
  const matching = credentialQueries.filter(credentialQuery =>
    queryProcessor.credentialMatches({
      credential,
      map: queryProcessor.queryByExample.toJsonPointerMap(credentialQuery)
    }));
  if(matching.length === 0 || matching.some(
    ({acceptedCryptosuites}) => acceptedCryptosuites.length === 0)) {
    return null;
  }
  return new Set(matching.flatMap(({acceptedCryptosuites}) =>
    acceptedCryptosuites.map(({cryptosuite}) => cryptosuite)));
}

// gets the proofs on `credential` that are allowed and, if the set
// `acceptedCryptosuites` is given, accepted by the verifier; also includes any
// allowed proofs that the accepted proofs depend on
function _getShareableProofs({
  credential, proofAllowList, acceptedCryptosuites
}) {
  const allowed = [].concat(credential.proof).filter(
    proof => _isProofAllowed({proof, proofAllowList}));
  if(!acceptedCryptosuites) {
    return allowed;
  }
  // proofs without a `cryptosuite`, such as `Ed25519Signature2020`, are
  // accepted by `type`
  const kept = allowed.filter(({cryptosuite, type}) =>
    acceptedCryptosuites.has(cryptosuite ?? type));
  return _includePreviousProofs({kept, allowed});
}

// gets every normalized `credentialQuery` from the `QueryByExample` queries
// in a VPR, including those in a deprecated `credentialQuery` array
function _getCredentialQueries({verifiablePresentationRequest}) {
  return [].concat(verifiablePresentationRequest?.query ?? [])
    .filter(query => query?.type === 'QueryByExample')
    .flatMap(query => [].concat(query.credentialQuery ?? [])
      .map(credentialQuery => normalizeQueryByExample({
        query: {...query, credentialQuery}
      }).credentialQuery));
}

async function _getLocalMatches({vprQuery, credentialStore}) {
  const results = [];
  const {credentialQuery} = vprQuery;
  const exampleType = Array.isArray(credentialQuery.example.type) ?
    credentialQuery.example.type.slice() : [credentialQuery.example.type];
  // FIXME: local matches currently only supports `OverAgeTokenCredential` and
  // if it is requested, it will be removed from the `vprQuery` as processed
  if(exampleType.includes('OverAgeTokenCredential')) {
    const matches = [];
    results.push({credentialQuery, matches});

    // FIXME: optimize away clone
    // query for *only* the over age token credential
    const clonedQuery = {
      ...vprQuery,
      credentialQuery: {
        ...credentialQuery,
        example: {...credentialQuery.example, type: 'OverAgeTokenCredential'}
      }
    };

    const {queries: [q]} = await credentialStore.local.convertVPRQuery(
      {vprQuery: clonedQuery});
    const {documents: records} = await credentialStore.local.find({
      // only return 1 over age token
      query: q, limit: 1
    });
    // adds only the first OverAgeTokenCredential to matches array
    if(records.length > 0) {
      matches.push({id: globalThis.crypto.randomUUID(), record: records[0]});
    }
  }

  // FIXME: generically get other local matches

  return results;
}

// gets matches for a VPR `query` of type `QueryByExample`
async function _getMatches({
  requestOrigin, verifiablePresentationRequest, vprQuery, credentialStore
}) {
  // get local matches (presently only checks for a single VC type and will
  // add a result entry if it was checked at all)
  const results = await _getLocalMatches({vprQuery, credentialStore});

  // only run remote storage check if the local one did not match
  if(results.length === 0) {
    // convert `vprQuery` into remote query language to get remote matches;
    // this always produces a single remote query for a single
    // `credentialQuery`
    const {
      queries: [query]
    } = await credentialStore.remote.convertVPRQuery({vprQuery});

    // run remote query
    const {documents: records} = await credentialStore.remote.find({query});
    // add results based on matching `credentialQuery`
    results.push({
      id: globalThis.crypto.randomUUID(),
      credentialQuery: vprQuery.credentialQuery,
      matches: records.map(record => ({record}))
    });
  }

  // post-process all results
  for(const result of results) {
    const {credentialQuery, matches} = result;
    const map = queryProcessor.queryByExample.toJsonPointerMap(credentialQuery);

    // filter matches from storage against full `queryByExample`
    result.matches = matches.filter(
      ({record: {content: credential}}) =>
        queryProcessor.credentialMatches({credential, map}));

    // create derived VCs for each match based on specific `credentialQuery`
    const updatedQuery = {...vprQuery, credentialQuery};
    await _deriveCredentials({
      requestOrigin, verifiablePresentationRequest,
      vprQuery: updatedQuery, matches: result.matches
    });

    // leave out any match that could not be presented to the verifier
    result.matches = result.matches.filter(
      match => _hasAcceptedProof({match, credentialQuery}));
  }

  return results;
}

function _handleLegacyDraftCryptosuites({presentation}) {
  // special backwards compatibility case: always use `Ed25519Signature2020`
  // if using a v1 presentation and `data-integrity/v1` context is present in
  // any VCs
  if(presentation['@context'].includes(VC_CONTEXT_V1) &&
    presentation.verifiableCredential) {
    const credentials = Array.isArray(presentation.verifiableCredential) ?
      presentation.verifiableCredential : [presentation.verifiableCredential];
    if(credentials.some(credential => credential['@context']?.includes(
      DATA_INTEGRITY_CONTEXT_V1))) {
      return supportedSuites.get('Ed25519Signature2020');
    }
  }
}

async function _matchQueryByExample({
  requestOrigin, verifiablePresentationRequest,
  query, credentialStore, matches
}) {
  matches.push(...await _getMatches({
    requestOrigin, verifiablePresentationRequest,
    vprQuery: query, credentialStore
  }));
}

// remove duplicate matches according to `record` ID -- provided that a match
// has no derived VCs
function _removeDuplicates({matches}) {
  const ids = new Set();
  return matches.filter(match => {
    // derived VCs are present, not a duplicate
    if(match.derived?.length > 0) {
      return true;
    }

    // use `match.record.meta.id` for comparison
    const {record: {meta: {id}}} = match;
    if(ids.has(id)) {
      // no derived VCs, is a duplicate
      return false;
    }
    ids.add(id);
    return true;
  });
}

// returns whether a match for `credentialQuery` can be presented: the query
// accepts any cryptosuite, an accepted credential was derived, the credential
// has no embedded proof (e.g., it is enveloped), or one of its proofs is both
// allowed and accepted
function _hasAcceptedProof({match, credentialQuery}) {
  const {acceptedCryptosuites} = credentialQuery;
  const {derived, record: {content: credential}} = match;
  if(acceptedCryptosuites.length === 0 || derived?.some(Boolean) ||
    !credential.proof) {
    return true;
  }
  const {presentations: {proofAllowList}} = config.wallet;
  return _getShareableProofs({
    credential, proofAllowList,
    acceptedCryptosuites: new Set(
      acceptedCryptosuites.map(({cryptosuite}) => cryptosuite))
  }).length > 0;
}

// returns the proofs in `kept` and any in `allowed` that they depend on via
// `previousProof`, in their original order
function _includePreviousProofs({kept, allowed}) {
  const included = new Set(kept);
  // any proof added to the set during iteration is also visited
  for(const {previousProof} of included) {
    const ids = [].concat(previousProof ?? []);
    for(const proof of allowed) {
      if(proof.id !== undefined && ids.includes(proof.id)) {
        included.add(proof);
      }
    }
  }
  return allowed.filter(proof => included.has(proof));
}

function _isProofAllowed({proof, proofAllowList}) {
  return proofAllowList.some(filter => {
    // non-`DataIntegrity` type proof
    if(filter.type && (filter.type === proof.type)) {
      return true;
    }
    // `DataIntegrity` w/cryptosuite type proof; either no `proofValuePrefix`
    // constraints or `proofValue` must start with `proofValuePrefix`
    return filter.cryptosuite && (filter.cryptosuite === proof.cryptosuite) &&
      (!filter.proofValuePrefix ||
        proof.proofValue?.startsWith(filter.proofValuePrefix));
  });
}

function _pruneCredentialProofs({
  credential, proofAllowList, acceptedCryptosuites
}) {
  if(!credential.proof) {
    // nothing to prune
    return credential;
  }

  const kept = _getShareableProofs(
    {credential, proofAllowList, acceptedCryptosuites});
  if(acceptedCryptosuites && kept.length === 0) {
    const accepted = [...acceptedCryptosuites].join('", "');
    const error = new Error(
      'A credential has no proof that can be shared and that uses a ' +
      `cryptosuite the verifier accepts ("${accepted}").`);
    error.name = 'NotSupportedError';
    throw error;
  }

  for(const proof of [].concat(credential.proof)) {
    if(!kept.includes(proof)) {
      console.warn(
        'Removing disallowed or unrequested proof prior to presentation',
        {credential, proof});
    }
  }

  // do not modify `credential`; the caller may present it again to another
  // verifier that accepts different proofs
  return {...credential, proof: kept};
}

// gets only the deepest pointers from the given list of pointers, for example,
// `['/a/b', '/a/b/c', '/a/b/c/d']` will be pruned to: `['/a/b/c/d']`
function _pruneShallowPointers(pointers) {
  const deep = [];
  for(const pointer of pointers) {
    let isDeep = true;
    for(const p of pointers) {
      if(pointer.length < p.length && p.startsWith(pointer)) {
        isDeep = false;
        break;
      }
    }
    if(isDeep) {
      deep.push(pointer);
    }
  }
  return deep;
}

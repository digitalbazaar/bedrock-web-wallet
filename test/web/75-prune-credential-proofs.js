/*!
 * Copyright (c) 2026 Digital Bazaar, Inc.
 */
import * as webWallet from '@bedrock/web-wallet';

const {exchanges, presentations} = webWallet;

const CONTEXT = ['https://www.w3.org/ns/credentials/v2'];

const ecdsaProof = {
  id: 'urn:uuid:ecdsa',
  type: 'DataIntegrityProof',
  cryptosuite: 'ecdsa-rdfc-2019',
  proofValue: 'z1'
};
const eddsaProof = {
  id: 'urn:uuid:eddsa',
  type: 'DataIntegrityProof',
  cryptosuite: 'eddsa-rdfc-2022',
  proofValue: 'z2'
};
const ed25519Proof = {
  id: 'urn:uuid:ed25519',
  type: 'Ed25519Signature2020',
  proofValue: 'z3'
};
const sdBaseProof = {
  id: 'urn:uuid:sd-base',
  type: 'DataIntegrityProof',
  cryptosuite: 'ecdsa-sd-2023',
  proofValue: 'u2V0AhA'
};
const sdDerivedProof = {
  id: 'urn:uuid:sd-derived',
  type: 'DataIntegrityProof',
  cryptosuite: 'ecdsa-sd-2023',
  proofValue: 'u2V0BhA'
};
const unknownProof = {
  id: 'urn:uuid:unknown',
  type: 'DataIntegrityProof',
  cryptosuite: 'unknown-2026',
  proofValue: 'z4'
};
const ALL_PROOFS = [
  ecdsaProof, eddsaProof, ed25519Proof, sdBaseProof, sdDerivedProof,
  unknownProof
];
// every proof in `ALL_PROOFS` that the default allow list permits
const ALLOWED_PROOFS = [ecdsaProof, eddsaProof, ed25519Proof, sdDerivedProof];

function createCredential({type = 'AlumniCredential', proof} = {}) {
  return {'@context': CONTEXT, type: ['VerifiableCredential', type], proof};
}

function createPresentation({verifiableCredential}) {
  return {
    '@context': CONTEXT, type: ['VerifiablePresentation'], verifiableCredential
  };
}

function createCredentialQuery({
  type = 'AlumniCredential', acceptedCryptosuites
} = {}) {
  return {example: {'@context': CONTEXT, type}, acceptedCryptosuites};
}

function queryByExample(options) {
  return {
    type: 'QueryByExample', credentialQuery: createCredentialQuery(options)
  };
}

// prunes a presentation of one credential; returns the remaining proofs
function prune({proof = ALL_PROOFS, query, ...options}) {
  const presentation = createPresentation({
    verifiableCredential: [createCredential({proof})]
  });
  presentations.pruneCredentialProofs({
    presentation, verifiablePresentationRequest: query && {query}, ...options
  });
  return presentation.verifiableCredential[0].proof;
}

describe('presentations.pruneCredentialProofs()', function() {
  describe('with only the allow list', function() {
    it('should keep allowed proofs when there is no request.', () => {
      prune({}).should.eql(ALLOWED_PROOFS);
    });
    it('should keep allowed proofs when the query accepts any cryptosuite.',
      () => {
        prune({query: queryByExample()}).should.eql(ALLOWED_PROOFS);
        prune({query: queryByExample({acceptedCryptosuites: []})})
          .should.eql(ALLOWED_PROOFS);
      });
    it('should keep allowed proofs when no query matches the credential.',
      () => {
        prune({
          query: queryByExample({
            type: 'BadgeCredential', acceptedCryptosuites: ['ecdsa-rdfc-2019']
          })
        }).should.eql(ALLOWED_PROOFS);
      });
    it('should not use cryptosuites from a "DIDAuthentication" query.', () => {
      prune({
        query: [queryByExample(), {
          type: 'DIDAuthentication',
          acceptedCryptosuites: [{cryptosuite: 'ecdsa-rdfc-2019'}]
        }]
      }).should.eql(ALLOWED_PROOFS);
    });
    it('should leave a credential with no proof as is.', () => {
      const presentation = createPresentation({
        verifiableCredential: {
          '@context': CONTEXT, type: ['VerifiableCredential']
        }
      });
      const expected = structuredClone(presentation);
      presentations.pruneCredentialProofs({
        presentation, verifiablePresentationRequest: {
          query: queryByExample({
            type: 'VerifiableCredential',
            acceptedCryptosuites: ['ecdsa-rdfc-2019']
          })
        }
      });
      presentation.should.eql(expected);
    });
  });

  describe('with accepted cryptosuites', function() {
    it('should keep only accepted proofs.', () => {
      prune({
        query: queryByExample({
          acceptedCryptosuites: [{cryptosuite: 'ecdsa-rdfc-2019'}]
        })
      }).should.eql([ecdsaProof]);
    });
    it('should accept cryptosuites expressed as strings.', () => {
      prune({
        query: queryByExample({acceptedCryptosuites: ['eddsa-rdfc-2022']})
      }).should.eql([eddsaProof]);
    });
    it('should match "Ed25519Signature2020" by proof type.', () => {
      prune({
        query: queryByExample({acceptedCryptosuites: ['Ed25519Signature2020']})
      }).should.eql([ed25519Proof]);
    });
    it('should keep only the derived proof for a selective disclosure ' +
      'cryptosuite.', () => {
      prune({
        query: queryByExample({acceptedCryptosuites: ['ecdsa-sd-2023']})
      }).should.eql([sdDerivedProof]);
    });
    it('should not keep an accepted proof that is not allowed.', () => {
      prune({
        query: queryByExample({
          acceptedCryptosuites: ['unknown-2026', 'ecdsa-rdfc-2019']
        })
      }).should.eql([ecdsaProof]);
    });
    it('should keep an accepted proof allowed by the caller.', () => {
      prune({
        query: queryByExample({acceptedCryptosuites: ['unknown-2026']}),
        proofAllowList: [{cryptosuite: 'unknown-2026'}]
      }).should.eql([unknownProof]);
    });
    it('should combine the cryptosuites of every matching query.', () => {
      prune({
        query: [
          queryByExample({acceptedCryptosuites: ['ecdsa-rdfc-2019']}),
          queryByExample({acceptedCryptosuites: ['eddsa-rdfc-2022']})
        ]
      }).should.eql([ecdsaProof, eddsaProof]);
    });
    it('should keep allowed proofs when one matching query accepts any ' +
      'cryptosuite.', () => {
      prune({
        query: [
          queryByExample({acceptedCryptosuites: ['ecdsa-rdfc-2019']}),
          queryByExample()
        ]
      }).should.eql(ALLOWED_PROOFS);
    });
    it('should use every entry of a deprecated "credentialQuery" array.',
      () => {
        prune({
          query: {
            type: 'QueryByExample',
            credentialQuery: [
              createCredentialQuery({type: 'BadgeCredential'}),
              createCredentialQuery({acceptedCryptosuites: ['ecdsa-rdfc-2019']})
            ]
          }
        }).should.eql([ecdsaProof]);
      });
    it('should prune each credential by the queries it matches.', () => {
      const presentation = createPresentation({
        verifiableCredential: [
          createCredential({proof: ALL_PROOFS}),
          createCredential({type: 'BadgeCredential', proof: ALL_PROOFS})
        ]
      });
      presentations.pruneCredentialProofs({
        presentation, verifiablePresentationRequest: {
          query: [
            queryByExample({acceptedCryptosuites: ['ecdsa-rdfc-2019']}),
            queryByExample({
              type: 'BadgeCredential',
              acceptedCryptosuites: ['eddsa-rdfc-2022']
            })
          ]
        }
      });
      presentation.verifiableCredential.map(({proof}) => proof)
        .should.eql([[ecdsaProof], [eddsaProof]]);
    });
    it('should keep allowed proofs that a kept proof depends on.', () => {
      const first = {...ed25519Proof, previousProof: unknownProof.id};
      const second = {...eddsaProof, previousProof: [first.id]};
      const last = {...ecdsaProof, previousProof: second.id};
      prune({
        proof: [unknownProof, first, second, last, sdDerivedProof],
        query: queryByExample({acceptedCryptosuites: ['ecdsa-rdfc-2019']})
      }).should.eql([first, second, last]);
    });
    it('should throw when no proof is both accepted and allowed.', () => {
      for(const cryptosuite of ['bbs-2023', 'unknown-2026']) {
        const presentation = createPresentation({
          verifiableCredential: [createCredential({proof: ALL_PROOFS})]
        });
        const expected = structuredClone(presentation);
        let err;
        try {
          presentations.pruneCredentialProofs({
            presentation, verifiablePresentationRequest: {
              query: queryByExample({acceptedCryptosuites: [cryptosuite]})
            }
          });
        } catch(e) {
          err = e;
        }
        should.exist(err);
        err.name.should.equal('NotSupportedError');
        err.message.should.contain(`"${cryptosuite}"`);
        presentation.should.eql(expected);
      }
    });
  });

  it('should not change the credentials passed by the caller.', () => {
    const credential = createCredential({proof: ALL_PROOFS});
    const expected = structuredClone(credential);
    const presentation = createPresentation({
      verifiableCredential: credential
    });
    presentations.pruneCredentialProofs({
      presentation, verifiablePresentationRequest: {
        query: queryByExample({acceptedCryptosuites: ['ecdsa-rdfc-2019']})
      }
    });
    presentation.verifiableCredential.proof.should.eql([ecdsaProof]);
    credential.should.eql(expected);
  });
});

describe('exchange.next() proof pruning', function() {
  // `vcapi` posts to the mock exchange in `test.js`
  const protocolsByExchange = {
    chapi: undefined,
    vcapi: {vcapi: `${window.location.origin}/test/exchanges/z1`}
  };

  async function startExchange({protocol, acceptedCryptosuites}) {
    return exchanges.start({
      event: {
        type: 'credentialrequest',
        credentialRequestOrigin: window.location.origin,
        respondWith() {},
        credentialRequestOptions: {
          web: {
            VerifiablePresentation: {
              query: queryByExample({acceptedCryptosuites})
            },
            protocols: protocolsByExchange[protocol]
          }
        }
      }
    });
  }

  for(const protocol of Object.keys(protocolsByExchange)) {
    it(`should send only accepted proofs using "${protocol}".`, async () => {
      const exchange = await startExchange({
        protocol, acceptedCryptosuites: ['ecdsa-rdfc-2019']
      });
      exchange.protocol.should.equal(protocol);
      await exchange.next();
      const verifiablePresentation = createPresentation({
        verifiableCredential: [createCredential({proof: ALL_PROOFS})]
      });
      await exchange.next({verifiablePresentation});
      verifiablePresentation.verifiableCredential[0].proof
        .should.eql([ecdsaProof]);
    });
    it(`should not send a credential with no accepted proof using ` +
      `"${protocol}".`, async () => {
      const exchange = await startExchange({
        protocol, acceptedCryptosuites: ['bbs-2023']
      });
      await exchange.next();
      let err;
      try {
        await exchange.next({
          verifiablePresentation: createPresentation({
            verifiableCredential: [createCredential({proof: ALL_PROOFS})]
          })
        });
      } catch(e) {
        err = e;
      }
      should.exist(err);
      err.name.should.equal('NotSupportedError');
      exchange.done.should.equal(false);
    });
  }
});

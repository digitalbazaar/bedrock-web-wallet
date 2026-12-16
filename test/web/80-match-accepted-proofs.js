/*!
 * Copyright (c) 2026 Digital Bazaar, Inc.
 */
import * as webWallet from '@bedrock/web-wallet';
import {mockSdCredential} from './mock-data.js';

const {
  addCredentialProvider, presentations, removeCredentialProvider
} = webWallet;

const CONTEXT = ['https://www.w3.org/ns/credentials/v2'];
const TYPE = 'AlumniCredential';

function createCredential({id, cryptosuites}) {
  const credential = {
    '@context': CONTEXT, id, type: ['VerifiableCredential', TYPE]
  };
  if(cryptosuites) {
    credential.proof = cryptosuites.map(cryptosuite => ({
      type: 'DataIntegrityProof', cryptosuite, proofValue: 'z1'
    }));
  }
  return credential;
}

const ecdsa = createCredential({
  id: 'urn:uuid:ecdsa', cryptosuites: ['ecdsa-rdfc-2019']
});
const eddsa = createCredential({
  id: 'urn:uuid:eddsa', cryptosuites: ['eddsa-rdfc-2022']
});
const both = createCredential({
  id: 'urn:uuid:both', cryptosuites: ['eddsa-rdfc-2022', 'ecdsa-rdfc-2019']
});
const notAllowed = createCredential({
  id: 'urn:uuid:not-allowed', cryptosuites: ['unknown-2026']
});
const noProof = createCredential({id: 'urn:uuid:no-proof'});

function queryByExample({acceptedCryptosuites, example, group} = {}) {
  return {
    type: 'QueryByExample',
    group,
    credentialQuery: {
      example: {'@context': CONTEXT, type: TYPE, ...example},
      acceptedCryptosuites
    }
  };
}

// matches `query` against a store that holds only `credentials`
function match({credentials, query}) {
  const documents = credentials.map((content, i) => ({
    meta: {id: `urn:uuid:record-${i}`}, content
  }));
  return presentations.match({
    verifiablePresentationRequest: {query},
    credentialStore: {
      local: {
        async find() {
          return {documents: []};
        }
      },
      remote: {
        async convertVPRQuery({vprQuery}) {
          return {queries: [vprQuery.credentialQuery.example.type]};
        },
        async find({query: type}) {
          return {documents: documents.filter(
            ({content}) => content.type.includes(type))};
        }
      }
    }
  });
}

function matchedIds({flat}) {
  return flat.map(({record}) => record.content.id);
}

// what the share screen would present if every match were selected
function getPresentation({flat}) {
  return {
    '@context': CONTEXT,
    type: ['VerifiablePresentation'],
    verifiableCredential: flat.map(({derived, record}) =>
      derived?.[0]?.derivedCredential ?? record.content)
  };
}

describe('presentations.match() with `acceptedCryptosuites`', function() {
  it('should leave out credentials with no accepted proof.', async () => {
    const result = await match({
      credentials: [ecdsa, eddsa, both, notAllowed],
      query: queryByExample({acceptedCryptosuites: ['ecdsa-rdfc-2019']})
    });
    matchedIds(result).should.eql([ecdsa.id, both.id]);
    result.and[0].matches[0].matches.length.should.equal(2);
  });

  it('should leave out credentials whose accepted proof is not allowed.',
    async () => {
      const result = await match({
        credentials: [notAllowed],
        query: queryByExample({acceptedCryptosuites: ['unknown-2026']})
      });
      matchedIds(result).should.eql([]);
    });

  it('should return every match when any cryptosuite is accepted.',
    async () => {
      const credentials = [ecdsa, eddsa, both, notAllowed, noProof];
      for(const acceptedCryptosuites of [undefined, []]) {
        const result = await match({
          credentials, query: queryByExample({acceptedCryptosuites})
        });
        matchedIds(result).should.eql(credentials.map(({id}) => id));
      }
    });

  it('should return credentials that have no proof.', async () => {
    const result = await match({
      credentials: [noProof],
      query: queryByExample({acceptedCryptosuites: ['ecdsa-rdfc-2019']})
    });
    matchedIds(result).should.eql([noProof.id]);
  });

  it('should return a credential that an accepted proof can be derived for.',
    async () => {
      const query = queryByExample({
        acceptedCryptosuites: ['ecdsa-sd-2023'],
        example: {credentialSubject: {name: ''}}
      });
      const result = await match({credentials: [mockSdCredential], query});
      result.flat.length.should.equal(1);
      const presentation = getPresentation(result);
      presentations.pruneCredentialProofs({
        presentation, verifiablePresentationRequest: {query}
      });
      const [credential] = presentation.verifiableCredential;
      credential.credentialSubject.should.eql({name: 'Example'});
      credential.proof.length.should.equal(1);
      credential.proof[0].proofValue.startsWith('u2V0Bh').should.equal(true);
    });

  it('should leave out a credential with only a base proof when no derived ' +
    'proof is accepted.', async () => {
    const result = await match({
      credentials: [mockSdCredential],
      query: queryByExample({acceptedCryptosuites: ['ecdsa-rdfc-2019']})
    });
    result.flat.should.eql([]);
  });

  it('should return a credential once if only one of two queries accepts ' +
    'its proof.', async () => {
    const result = await match({
      credentials: [eddsa],
      query: [
        queryByExample({acceptedCryptosuites: ['ecdsa-rdfc-2019']}),
        queryByExample({acceptedCryptosuites: ['eddsa-rdfc-2022']})
      ]
    });
    matchedIds(result).should.eql([eddsa.id]);
    result.and.map(({matches: [{matches}]}) => matches.length)
      .should.eql([0, 1]);
  });

  it('should check each group by its own queries.', async () => {
    const {groupResults} = await match({
      credentials: [ecdsa, eddsa],
      query: [
        queryByExample({acceptedCryptosuites: ['ecdsa-rdfc-2019'], group: 'a'}),
        queryByExample({acceptedCryptosuites: ['eddsa-rdfc-2022'], group: 'b'})
      ]
    });
    matchedIds(groupResults.get('a')).should.eql([ecdsa.id]);
    matchedIds(groupResults.get('b')).should.eql([eddsa.id]);
  });

  it('should return only credentials that can be presented together.',
    async () => {
      const query = [
        queryByExample({acceptedCryptosuites: ['ecdsa-rdfc-2019']}),
        queryByExample({acceptedCryptosuites: ['ecdsa-sd-2023']})
      ];
      const result = await match({
        credentials: [ecdsa, eddsa, both, notAllowed, mockSdCredential], query
      });
      const presentation = getPresentation(result);
      presentations.pruneCredentialProofs({
        presentation, verifiablePresentationRequest: {query}
      });
      presentation.verifiableCredential
        .map(({proof}) => proof.map(({cryptosuite}) => cryptosuite))
        .should.have.deep.members(
          [['ecdsa-rdfc-2019'], ['ecdsa-rdfc-2019'], ['ecdsa-sd-2023']]);
    });

  it('should find a provider when no match has an accepted proof.',
    async () => {
      const provider = {label: 'Get it', async getInteractionUrl() {}};
      addCredentialProvider({credentialType: TYPE, provider});
      try {
        const matchResult = await match({
          credentials: [eddsa],
          query: queryByExample({acceptedCryptosuites: ['ecdsa-rdfc-2019']})
        });
        const found = presentations.findCredentialProviders({matchResult});
        found.map(({type}) => type).should.eql([TYPE]);
      } finally {
        removeCredentialProvider({credentialType: TYPE});
      }
    });
});

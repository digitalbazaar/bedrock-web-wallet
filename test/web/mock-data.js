/*!
 * Copyright (c) 2023-2026 Digital Bazaar, Inc.
 */
export const mockCredential = {
  '@context': [
    'https://www.w3.org/2018/credentials/v1',
    {
      ex: 'https://example.org/examples#',
      schema: 'http://schema.org/',
      rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
      BachelorDegree: 'ex:BachelorDegree',
      UniversityDegreeCredential: 'ex:UniversityDegreeCredential',
      degree: 'ex:degree',
      name: {
        '@id': 'schema:name',
        '@type': 'rdf:HTML'
      }
    },
    'https://w3id.org/security/suites/ed25519-2020/v1'
  ],
  id: 'http://example.gov/credentials/3732',
  type: [
    'VerifiableCredential',
    'UniversityDegreeCredential'
  ],
  issuer: 'did:key:z6MkmHipNuE35C6ona8Hkgpq3mpn4C3rX5kp1SjwcZ7HCWnH',
  issuanceDate: '2020-03-11T23:09:06.803Z',
  credentialSubject: {
    id: 'did:example:ebfeb1f712ebc6f1c276e12ec21',
    degree: {
      type: 'BachelorDegree',
      name: 'Bachelor of Science and Arts'
    }
  },
  proof: {
    type: 'Ed25519Signature2020',
    created: '2021-05-11T18:44:41Z',
    // eslint-disable-next-line @stylistic/max-len
    verificationMethod: 'did:key:z6MkmHipNuE35C6ona8Hkgpq3mpn4C3rX5kp1SjwcZ7HCWnH#z6MkmHipNuE35C6ona8Hkgpq3mpn4C3rX5kp1SjwcZ7HCWnH',
    proofPurpose: 'assertionMethod',
    // eslint-disable-next-line @stylistic/max-len
    proofValue: 'zqvrFELnqNYWBEsqkHPhqxXuQaNf3dpsQ3s6dLgkS1jAtAwXfwxf2TirW4kyPAUHNU3TXbS7JT38aF4jtnXGwiBT'
  }
};

// signed with a throwaway key; has only an `ecdsa-sd-2023` base proof, which
// must not be shared, but that proofs can be derived from
export const mockSdCredential = {

  '@context': [
    'https://www.w3.org/ns/credentials/v2',
    {
      '@vocab': 'https://example.com/vocab#'
    }
  ],
  type: [
    'VerifiableCredential',
    'AlumniCredential'
  ],
  issuer: 'did:key:zDnaegukHcSn2wxp7e7BmXzxQ8fmZ5j19e8X9BNjfAewL1sab',
  credentialSubject: {
    name: 'Example',
    degree: 'Example'
  },

  proof: {
    type: 'DataIntegrityProof',
    created: '2026-12-15T00:00:00Z',
    // eslint-disable-next-line @stylistic/max-len
    verificationMethod: 'did:key:zDnaegukHcSn2wxp7e7BmXzxQ8fmZ5j19e8X9BNjfAewL1sab#zDnaegukHcSn2wxp7e7BmXzxQ8fmZ5j19e8X9BNjfAewL1sab',
    cryptosuite: 'ecdsa-sd-2023',
    proofPurpose: 'assertionMethod',
    // eslint-disable-next-line @stylistic/max-len
    proofValue: 'u2V0AhVhATrqHXEH-E2R4iC356PENv5bGQ_FCZ2uBCy65orjBY9NCq-jewgE0ZLfSn4F7DIYAD7Zk3s2CJYK05dFdm1zpHVgjgCQC5VTEeFC-idUfOD_3eNFL-xlaGyu12EqoxKEmVS6gHRRYILjIM0uYmH_hl0yG1KhJXIsly9Jy-o28f6cTxIzumcftg1hAvRililbayGmDvRMUxU6Yy3VmpqbKVyJpXwwX24eD1vfoQ3NUNeOC9YfkaWCUKC3S6VqEcLH14y_APBm520RG_FhAURALcS3HIXLoz_G2rnI8KH4XwEzL6VjcLgGNOPjJLLQuejHEWgdVtHPDaYAU837IAolvD5bmkCxQBrgcG9Q0tVhASYDiIrDaxklDPlbpwm2ZymFIoH6AXNaknUo8b1V_gIw7mNDwv1hh8p2HdE-BIHKAFf9Ozbs7FJnc7RxATUeXiYFnL2lzc3Vlcg'
  }
};

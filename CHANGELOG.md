# bedrock-web-wallet ChangeLog

## 15.13.0 - 2026-12-dd

### Added
- Add a `verifiablePresentationRequest` option to
  `presentations.pruneCredentialProofs()`. When every `QueryByExample` query
  that matches a credential has `acceptedCryptosuites`, only proofs that use
  one of those cryptosuites, and any allowed proofs they depend on via
  `previousProof`, are kept. The proof allow list still applies.

### Changed
- Remove proofs that the verifier does not accept from credentials presented
  in an exchange. If a credential has no proof that is both accepted by the
  verifier and on the proof allow list, `exchange.next()` throws a
  `NotSupportedError` before anything is sent. OID4VP requests are not
  affected, because the VPRs created from them have no `acceptedCryptosuites`
  in their `QueryByExample` queries.
- Leave credentials that have no such proof out of the results of
  `presentations.match()`, unless an accepted credential can be derived from
  them or they have no embedded proof. `findCredentialProviders()` now finds a
  provider when every match was left out.

### Fixed
- Do not modify the credentials in a presentation when pruning proofs, so
  they can be presented again to another verifier.

## 15.12.0 - 2026-12-11

### Added
- Add an `exchangeUrl` option to `exchanges.createClientInteraction()` that
  takes an OID4VCI (`openid-credential-offer:`) or OID4VP (`openid4vp:`) URL,
  e.g., one scanned from a QR code.
- Accept an interaction URL wrapped in an `interaction:` or `web+interaction:`
  scheme, e.g., `interaction:https://app.example/interactions/z1?iuv=1`, in
  `exchanges.createClientInteraction()` and `exchanges.isInteractionUrl()`.
- Add `origin` to exchanges: the origin of the party the wallet is exchanging
  with, to show the user. It is the interaction's origin when the interaction
  has one. For an OID4VCI or OID4VP URL received without CHAPI, the protocol
  sets it: OID4VCI uses the offer's `credential_issuer`, not the host of
  `credential_offer_uri`. OID4VP uses the URL in a `redirect_uri` client ID,
  not the host of `request_uri`, and requires `response_uri` to be on the
  same origin; other client ID prefixes get no origin.
  `exchanges.start()` throws a `DataError` if no origin can be established.

## 15.11.3 - 2026-12-07

### Fixed
- Use `globalThis.crypto.randomUUID()` for the default presentation
  `challenge` in the `chapiDirect`, `vcapi`, `oid4vci`, and `oid4vp`
  exchanges, so a presentation can be signed when the VPR has no `challenge`.

## 15.11.2 - 2026-11-20

### Changed
- Update dependencies.

## 15.11.1 - 2026-11-09

### Fixed
- Return the first group's `flat` and `and` results from
  `presentations.match()` when every query in a VPR has a `group`.
- Apply the `maxQueries` limit to the total number of queries across groups.
- Throw a `NotSupportedError` from `presentations.match()` when every query
  group exceeds the `maxQueries` limit.
- Return empty `flat` and `and` results from `presentations.match()` when no
  query type in a VPR is supported.

## 15.11.0 - 2026-10-29

### Added
- Allow `exchanges.createClientInteraction()` to take an `interactionUrl`
  instead of a CHAPI event, for an interaction URL that was not received
  through CHAPI (e.g., from a QR code or another exchange).
- Allow `exchanges.start()` to also be called with only an `interaction`,
  without a CHAPI event.
- Add `addCredentialProvider()`, `removeCredentialProvider()` and
  `presentations.findCredentialProviders()` so apps can register where to
  obtain credentials that a VPR query does not match.
- Add `exchanges.isInteractionUrl({url})` to tell whether a `redirectUrl`
  continues the interaction at a new exchange.

## 15.10.1 - 2026-08-31

### Fixed
- Use `application/mdoc` media type for mdoc mDL envelope expression.

## 15.10.0 - 2026-08-06

### Added
- Add mdoc mDL enveloped credential derivation (mdoc device response as an
  `EnvelopedVerifiableCredential`).

## 15.9.0 - 2026-08-03

### Added
- Add support for storing enveloped verifiable credentials by transforming
  supported envelope media types to verifiable credentials. Every new envelope
  media type requires a new software update to support it.
- Export `envelopes.transformEnvelopedCredential()` to enable transformation
  of supported enveloped verifiable credentials; this must be called prior
  to trying to add credentials to storage or, alternatively, the
  `transformEnvelopedCredentials` flag must be set when calling `add()` on
  credential storage.
- Support storing mdoc mDLs.

## 15.8.0 - 2026-08-02

### Added
- Enable `records` to be passed to `CredentialStore.add()` so that custom
  `meta` for each `credential` in a record can be passed.
- Allow creation of new confidence methods for VP signing.
- Add `getCompatibleAuthnOptions()` for obtaining a list of authentication
  options that are compatible between a given VPR, a profile ID, and a
  list of confidence methods.

## 15.7.3 - 2026-07-19

### Fixed
- Use `credentialMatches()` from `@digitalbazaar/oid4-client` library to
  implement more generalized credential matching.

## 15.7.2 - 2026-07-09

### Fixed
- Improve openbadge achievement query filter matching.

## 15.7.1 - 2026-07-09

### Fixed
- Construct the local credential store from its own `local.options` config
  instead of `remote.options`. The local store previously inherited the remote
  store's construction options, leaving `local.options` unused.
- Fix `createCapabilities()` `urn:edv:documents` branch, which was fully broken.
  It called the removed `profileManager.getMeters()` method (renamed to
  `getProfileMeters()`, with a changed return shape), throwing
  `TypeError: profileManager.getMeters is not a function`. It also passed the
  `invocationTarget` object to `delegateCapability()` where a string URI is
  required. Both are now fixed and covered by an end-to-end test.
- Improve openbadge `achievementType` query support.

## 15.7.0 - 2026-06-17

### Added
- Add additional helpful debug logging to exchange query processing.

## 15.6.0 - 2026-06-12

### Added
- Add exchanges `createClientInteraction()` API and enable `start()` to be
  called with a previously created `interaction` instance.

## 15.5.0 - 2026-06-10

### Changed
- Use `@digitalbazaar/oid4-client@5.13.1` to improve OIDVCI support.

## 15.4.0 - 2026-06-04

### Changed
- Update dependencies:
  - `@digitalbazaar/di-sd-primitives@3.3.0`
  - `@digitalbazaar/ed25519-verification-key-2020@4.2.0`
  - `@digitalbazaar/eddsa-rdfc-2022-cryptosuite@1.3.0`
  - `@digitalbazaar/edv-client@16.3.0`
  - `@digitalbazaar/http-client@4.3.0`
  - `@digitalbazaar/oid4-client@5.13.0`
  - `@digitalbazaar/vc@7.3.0`
  - `@digitalbazaar/vpqr@6`
  - `ajv@8.20.0`
  - `jsonld-signatures@11.6.0`
  - `p-all@5.0.1`
  - `p-map@7.0.4`.
- Update dev dependencies.
- **NOTE**: Update supported platforms.
  - Test on Node.js >=22.
  - Update `engines.node` to `>=22`.

## 15.3.0 - 2026-05-06

### Added
- Process interaction URLs provided over CHAPI.

## 15.2.2 - 2026-02-13

### Fixed
- Ensure `redirectUrl` is returned for completed vcapi exchanges when present.

## 15.2.1 - 2026-02-04

### Fixed
- Ensure `acceptedCryptosuites` are used when present.

## 15.2.0 - 2026-02-02

### Added
- Add support for string values in `acceptedCryptosuites` in VPR queries.

## 15.1.0 - 2026-01-26

### Added
- Add bundled `nfcRenderer` module with W3C `TemplateRenderMethod` and
  legacy `NfcRenderingTemplate2024` support.

## 15.0.0 - 2026-01-22

### Changed
- **BREAKING**: Update dependencies:
  - `@bedrock/web-profile-manager@22.1.0` (major version update).
  - `@digitalbazaar/lru-memoize@4`
  - `@digitalbazaar/oid4-client@5`.
- **BREAKING**: `cryptoSuites` export has been renamed to `cryptosuites` to
  matching naming convention.

### Fixed
- Removed debug log.

## 14.6.3 - 2024-10-31

### Fixed
- Ensure data integrity contexts are loaded from local static copies.

## 14.6.2 - 2024-10-28

### Fixed
- Filter VPR query matches by JSON-LD context, if one was provided
  in the query by example `example`.

## 14.6.1 - 2024-10-02

### Fixed
- Ensure VC 2.0 context is used when returning 2.0 VCs from OID4VCI.

## 14.6.0 - 2024-10-01

### Changed
- Use `@digitalbazaar/oid4-client@4.1` to get latest updates.

## 14.5.0 - 2024-09-30

### Changed
- Ensure VCDM mandatory fields of `issuer` and `issuanceDate` (for VC 1.x)
  are always included in selective-disclosure derived VCs.

## 14.4.0 - 2024-09-20

### Changed
- Use `@digitalbazaar/oid4-client@4` to get latest updates including
  support for processing `allOf` JSON schema usage in OID4VP authorization
  requests.

## 14.3.0 - 2024-09-18

### Added
- Add support for NFC render method transmission.

## 14.2.0 - 2024-09-16

### Changed
- Update dependencies.

### Fixed
- Use non-obsolete bbs-2023 cryptosuite.

## 14.1.1 - 2024-09-15

### Fixed
- Fix return value from `presentations.match()`, ensuring its
  shape is consistent whether there are matches or not.

## 14.1.0 - 2024-08-23

### Changed
- Use `@digitalbazaar/oid4-client@3.7.0`.
- Use `getCredentialOffer()` to obtain OID4VCI credential offer.

## 14.0.0 - 2024-08-06

### Changed
- **BREAKING**: Update peer dependencies.
  - `@bedrock/web@3.1.0`.
  - `@bedrock/web-account@6.1.0`.
  - `@bedrock/web-pouch-edv@8.1.0`.
  - `@bedrock/web-profile-manager@21` (major version update).
- **BREAKING**: Update dependencies.
  - `@digitalbazaar/security-document-loader@3`.
    - Adds VC 2.0 support.
  - `@digitalbazaar/vc@7`.
    - Adds VC 2.0 support.
  - `@digitalbazaar/vpqr@4.1.0`
    - Updates `cborld` compression codecs.
- Update minor, test, dev, and other dependencies.

## 13.6.0 - 2024-08-05

### Added
- Allow use of VC 2.0 verifiable presentations in exchanges.

## 13.5.0 - 2024-07-11

### Added
- Add ability to perform OID4VP when a presentation is required during
  OID4VCI.

### Fixed
- Fix context imports.

## 13.4.1 - 2024-01-19

### Changed
- Fix initial cryptosuite preference to be based on query's
  `acceptedCryptosuite` order.

## 13.4.0 - 2024-01-19

### Changed
- Prefer using `bbs` over `ecdsa-sd` for unlinkability advantages.

## 13.3.0 - 2024-01-17

### Added
- Add feature to generate `bbs-sd-2023` derived proofs.

## 13.2.0 - 2023-12-14

### Added
- Add `presentations.match()` API for matching a VPR against
  a credential store.
- Enable derivation of SD credentials using `ecdsa-sd-2023` when
  a VPR `QueryByExample` `credentialQuery` indicates it is an
  accepted cryptosuite and a match VC has an `ecdsa-sd-2023` proof.

## 13.1.0 - 2023-12-06

### Added
- Add support for signing presentation using `eddsa-rdfc-2022`.

## 13.0.0 - 2023-11-12

### Added
- **BREAKING**: A configurable proof allow list will now be used
  to prune presentations during VC exchange to ensure that only
  proofs on the allow list will be permitted in VCs in the
  presentation. This feature helps prevent users from sharing
  proof meta data that they haven't consented to sharing, such
  as meta data that helps them perform selective disclosure.

## 12.1.0 - 2023-10-25

### Added
- Add basic OID4VP support. There are many differences in OID4VP
  implementations in the ecosystem today and OID4VP is still in
  draft form. This implementation supports a profile of draft 20
  that uses LDP / Data Integrity secured VCs through the use of
  features from `@digitalbazaar/oid4-client@3.1` for converting
  a subset of VPRs to authorization requests and vice versa.
  This OID4VP implementation should be considered experimental
  as the ecosystem matures and changes are made.

## 12.0.1 - 2023-10-18

### Fixed
- Revert peer deps:
  - `@bedrock/web@4.0` to v3.0.
  - `@bedrock/web-vc-store@9.0` to v8.0.1.

## 12.0.0 - 2023-10-16

### Changed
- **BREAKING**: Drop support for Node.js < 18.
- Update deps:
  - Use `@digitalbazaar/edv-client@16.0`. Drops support for Node.js < 18 and
    uses `@digitalbazaar/http-client@4` and `canonicalize@2`.
  - Use `@digitalbazaar/http-client@4`. Requires Node.js 18+.
  - Use `@digitalbazaar/vc@6.0.2`. Removes ODRL and VC examples contexts and
    fixes bug with option overrides for verifying presentations.
  - Use `did-veres-one@16`. Updated dependencies use the newer default safe
    mode of jsonld.
- Update peer deps:
  - Use `@bedrock/web@4.0`. Drops support for Node.js < 18.
  - Use `@bedrock/web-account@6.0`. Drops support for Node.js < 18 and uses
    `@digitalbazaar/http-client@4`.
  - Use `@bedrock/web-pouch-edv@8.0`. Drops support for Node.js < 18 and uses
    `@digitalbazaar/edv-client@16.0`
  - Use `@bedrock/web-profile-manager@20.0`. Drops support for Node.js < 18 and
    uses deps that requires Node.js 18+.
  - Use `@bedrock/web-session@6.0`. Drops support for Node.js < 18 and uses
    `@digitalbazaar/http-client@4.0`.
  - Use `@bedrock/web-vc-store@9.0.0`. Use `exports` instead of `module` and
    Requires Web Crypto API exists for testing. Drops support for Node.js < 18.

## 11.4.1 - 2023-08-31

### Fixed
- Do not cache VPR from CHAPI event if it is empty.
- Allow empty verifiable presentation in exchange; treat as `null`.

## 11.4.0 - 2023-08-09

### Changed
- Use `@digitalbazaar/oid4-client@3`.

## 11.3.3 - 2023-08-08

### Fixed
- Fix parsing of `protocols` in CHAPI store events.

## 11.3.2 - 2023-08-08

### Fixed
- Use `console.warn` instead of `console.error` on VP that cannot be
  parsed for CHAPI direct exchange processing.

## 11.3.1 - 2023-08-03

### Fixed
- Block list fake VC API demo exchange URLs.

## 11.3.0 - 2023-08-03

### Added
- Add `exchanges` export with `start()` function for starting an exchange
  based off of a CHAPI event. The returned `exchange` instance has an API
  that allows the next step of the exchange to be executed by calling `next()`,
  which returns a WHATWG streams-like result of `{value, done: true|false}`.
  The returned value is expected to be either `null` (only when `done` is
  `true`) or an object including one or both of `verifiablePresentation` or
  `verifiablePresentationRequest` indicating data to store and / or data
  that is requested (respectfully). Once the exchange is complete, the
  boolean `done` is set to `true`. The exchange can be closed via `close()`
  without error or with an error (by passing `{error}`) and must be
  closed after `done` is `true`. It can be canceled prematurely by calling
  `cancel()`.
- Add support for OID4VCI and VCAPI exchanges.

## 11.2.2 - 2023-06-08

### Fixed
- Add a `cryptoSuites.supported` alias for `cryptosuites.supportedSuites`. The
  exported value was renamed in the minor 11.2.0 release without backwards API
  compatibility support.

## 11.2.1 - 2023-05-05

### Fixed
- Enable key type `Ed25519VerificationKey2020` to be used with ed25519
  cryptosuites (`Ed25519Signature2018`, `Ed25519Signature2020`, or
  `eddsa-2022`).

## 11.2.0 - 2023-05-05

### Added
- Throw an error if the profile used in `presentations.sign()` (by passing
  `profileId`) cannot sign using one of the passed `acceptedProofTypes`.
  Practically speaking, only the `Ed25519Signature2020` proof type is supported
  at this time.
- Add tests for `presentations.sign()`.

### Fixed
- Fix conditionals to check if `acceptedProofTypes` is a non-empty array in
  `presentations.sign()`.

## 11.1.0 - 2023-04-20

### Added
- Add `eddsa-2022` to supported signature suites.

## 11.0.1 - 2023-02-09

### Fixed
- Merge the contents of `profileContent` to the `profile` returned from
  `createProfile()` in `lib/helpers.js`.

## 11.0.0 - 2023-01-24

### Changed
- **BREAKING**: Update peer deps:
  - `@bedrock/web-account@5`.
  - This requires an indirect dependency of `@bedrock/account@9` that
    changes include database layout and record format changes that are
    incompatible with previous releases.

## 10.0.1 - 2022-12-17

### Fixed
- Do not throw for expired age verification credentials during reissuance
  request; allow the reissue endpoint to decide how to handle them.

## 10.0.0 - 2022-11-13

### Changed
- **BREAKING**: Update signature / vc libraries to get better safe mode
  protections by default.

## 9.1.0 - 2022-11-07

### Changed
- Remove unnecessary proof type checks on received VCs.

## 9.0.1 - 2022-09-22

### Fixed
- Use `startsWith` for DID method checks.

## 9.0.0 - 2022-08-19

### Changed
- **BREAKING**: Use `exports` instead of `module`.
- Update dependencies.
- Lint module.

## 8.2.0 - 2022-08-11

### Added
- Add support for credentials without an `id` property.

### Changed
- Use `@bedrock/web-vc-store@7.4` to get storage features for VCs without
  `id` property.

## 8.1.1 - 2022-06-03

### Fixed
- Changed default store option to add bundle contents first *as a bug fix*.

## 8.1.0 - 2022-06-03

### Added
- Add `options` section to `credentialStore[<store name>]`. These options
  will be passed to the store when it is constructed and should be set
  before initializing the wallet.

### Changed
- Update `@bedrock/web-vc-store` to v7.3 to get additional features.

## 8.0.0 - 2022-05-30

### Changed
- **BREAKING**: Update peer deps:
  - Use `@bedrock/web-pouch-edv@6`.
- **BREAKING**: This version uses the new `indexeddb` adapter for better
  performance and concurrency with the pouch EDV implementation. Old
  pouch EDV storage will be made obsolete and not migrated or deleted;
  new storage will be created.

## 7.3.0 - 2022-05-29

### Changed
- Allow `profileId` to be optionally specified when starting an inbox
  VC exchange; otherwise fallback to the default behavior of using
  the first profile on the authenticated account.
- Perform more steps in parallel when performing an inbox VC exchange to
  improve performance.

## 7.2.1 - 2022-05-26

### Fixed
- Ensure profile cache is updated after changing profile content on
  initial profile creation.

## 7.2.0 - 2022-05-17

### Changed
- Use profile cache, if available, when processing inbox. Update
  `@bedrock/web-profile-manager@17.1` peer dep to get profile cache feature.

## 7.1.0 - 2022-05-12

### Changed
- Optimistically fetch VCs during reissuance to reduce waiting on network
  in common cases.

## 7.0.0 - 2022-05-05

### Changed
- **BREAKING**: Use `@digitalbazaar/edv-client@14` with new blind attribute
  version. This version must be paired against
  `@bedrock/web-profile-manager@17` and
  `@bedrock/web-pouch-edv@5` which are incompatible with
  previous versions without performing a migration of all EDV documents from
  blind attribute version 1 to version 2.

## 6.1.2 - 2022-05-03

### Fixed
- Fix parsing of local EDV ID.

## 6.1.1 - 2022-05-03

### Fixed
- Do not wait for non-critical deletion of VCs post reissue.

## 6.1.0 - 2022-04-22

### Added
- Add wallet inbox utilities.

## 6.0.1 - 2022-04-19

### Fixed
- Ensure remote container VC is deleted when no photo credential is present.

## 6.0.0 - 2022-04-18

### Changed
- **BREAKING**: Updated peer dependencies:
  - `@bedrock/web-profile-manager@16`.
- **BREAKING**: This version of the library only works with a server that
  supports backend profile provisioning and access management initialization.
  A server that previously did not support this can be updated to support it
  by installing `@bedrock/profile@17` and `@bedrock/profile-http@16`. This
  upgrade should not change the database structure but will result in removing
  any old profiles that are determined to be broken / unusable, enabling
  users to move beyond any bugs generated by the old corrupted state.
- **BREAKING**: Profile options must be passed separately from profile content
  in `createProfile`.

### Removed
- Remove unused `config.wallet.defaults.edvs.users` config variable.

## 5.0.0 - 2022-04-10

### Changed
- **BREAKING**: Rename package to `@bedrock/web-wallet`.
- **BREAKING**: Convert to module (ESM).

## 4.3.2 - 2022-04-07

### Fixed
- Delete remote age VC if personal photo is missing during reissue.

## 4.3.1 - 2022-04-06

### Fixed
- Handle corrupted or invalidated age VCs during reissue process.

## 4.3.0 - 2022-03-27

### Changed
- Update peer deps:
  - `bedrock-web-profile-manager@14`.

## 4.2.0 - 2022-03-18

### Changed
- Remove unused config vars.

## 4.1.0 - 2022-03-10

### Changed
- Improve age VC refresh code. If a local bundled age VC does
  not match the remote copy, remove it and refresh the remote
  copy.

## 4.0.0 - 2022-03-10

### Changed
- **BREAKING**: Use `@digitalbazaar/age-verification-context@2`.

## 3.0.2 - 2022-03-09

### Fixed
- Ensure VC AV bundle is deleted if container VC ID was not given
  as reissue param.

## 3.0.1 - 2022-03-09

### Fixed
- Ensure `id` is set when passed to credential storage `delete`.

## 3.0.0 - 2022-03-01

### Changed
- **BREAKING**: Use `@digitalbazaar/webkms-client@10` and
  `@digitalbazaar/edv-client@13`.
- **BREAKING**: Require `bedrock-web-profile-manager@13` and
  `bedrock-web-pouch-edv@3` as a peer dependencies.

## 2.1.0 - 2022-02-23

### Added
- Add `inbox` EDV on profile creation.

## 2.0.0 - 2022-02-23

### Changed
- **BREAKING**: Use `bedrock-web-profile-manager@12`,
  `@digitalbazaar/edv-client@12`, and `bedrock-web-pouch-edv@2`. These new
  versions compute encrypted indexes for EDVs differently (more privacy
  preserving) and are therefore incompatible with previous versions.

## 1.2.1 - 2022-02-23

### Fixed
- Fix cache key for profile EDVs (add `referenceIdPrefix` to namespace).

## 1.2.0 - 2022-02-21

### Changed
- Use `@digitalbazaar/age-verification-context` v1.0. This new package
  offers the same feature and API as the old dependency.

## 1.1.0 - 2022-02-21

### Changed
- Remove `_getReferenceId()` from `lib/config.js`.
- Move `onboardLink` to config.

### Added
- Add missing dependencies.

## 1.0.3 - 2022-02-16

### Fixed
- Ensure photo VC is rebundled during age VC reissuance.

## 1.0.2 - 2022-02-16

### Fixed
- Fix typo in `reissue` query.

## 1.0.1 - 2022-02-15

### Fixed
- Fix local credential query bugs.
- Fix bundle filtering bugs.

## 1.0.0 - 2020-02-10

- See git history for changes.

/*!
 * Copyright (c) 2026 Digital Bazaar, Inc.
 */
import * as webWallet from '@bedrock/web-wallet';

const {exchanges} = webWallet;

// served by the mock routes in `test.js`
const interactionUrl = id =>
  `${window.location.origin}/test/interactions/${id}?iuv=1`;
const issuer = `${window.location.origin}/test/oid4vci`;
const offer = {
  credential_issuer: issuer,
  credential_configuration_ids: ['ExampleCredential'],
  grants: {
    'urn:ietf:params:oauth:grant-type:pre-authorized_code': {
      'pre-authorized_code': 'z1'
    }
  }
};
const offerByValueUrl = 'openid-credential-offer://?credential_offer=' +
  encodeURIComponent(JSON.stringify(offer));
const offerByReferenceUrl = offerUri =>
  'openid-credential-offer://?credential_offer_uri=' +
  encodeURIComponent(offerUri);
const responseUri = `${window.location.origin}/test/oid4vp/response`;
// the same test server, reached through a different origin
const otherOrigin = (() => {
  const url = new URL(window.location.origin);
  url.hostname = '127.0.0.1';
  return url.origin;
})();
const presentationDefinition = {
  id: 'z1',
  input_descriptors: [{
    id: 'z1',
    constraints: {
      fields: [{
        path: ['$.type'],
        filter: {type: 'array', contains: {const: 'ExampleCredential'}}
      }]
    }
  }]
};
// an OID4VP request by reference; `variant` is handled by the mock route
const authorizationRequestUrl = ({
  variant, requestOrigin = window.location.origin
} = {}) => {
  const clientId = variant === 'draft' ?
    responseUri : `redirect_uri:${responseUri}`;
  const requestUri = `${requestOrigin}/test/oid4vp/request` +
    (variant ? `?variant=${variant}` : '');
  return 'openid4vp://?client_id=' + encodeURIComponent(clientId) +
    '&request_uri=' + encodeURIComponent(requestUri);
};
// an unsigned OID4VP request by value
const authorizationRequestByValueUrl = 'openid4vp://?' + new URLSearchParams({
  client_id: `redirect_uri:${responseUri}`,
  response_type: 'vp_token',
  response_mode: 'direct_post',
  response_uri: responseUri,
  nonce: 'z1',
  presentation_definition: JSON.stringify(presentationDefinition)
});

describe('exchanges.createClientInteraction()', function() {
  it('should create an interaction from an interaction URL.', async () => {
    const interaction = await exchanges.createClientInteraction({
      interactionUrl: interactionUrl('z1')
    });
    interaction.origin.should.equal(window.location.origin);
    const protocols = await interaction.getProtocols();
    protocols.vcapi.should.equal(
      `${window.location.origin}/test/exchanges/z1`);
  });
  it('should create an interaction from an "interaction:" URL.', async () => {
    const interaction = await exchanges.createClientInteraction({
      interactionUrl: `interaction:${interactionUrl('z1')}`
    });
    interaction.origin.should.equal(window.location.origin);
    const protocols = await interaction.getProtocols();
    protocols.vcapi.should.equal(
      `${window.location.origin}/test/exchanges/z1`);
  });
  it('should create an interaction from a "web+interaction:" URL.',
    async () => {
      const interaction = await exchanges.createClientInteraction({
        interactionUrl: `web+interaction:${interactionUrl('z1')}`
      });
      interaction.origin.should.equal(window.location.origin);
      const protocols = await interaction.getProtocols();
      protocols.vcapi.should.equal(
        `${window.location.origin}/test/exchanges/z1`);
    });
  it('should fail on an "interaction:" URL that wraps a non-"https:" URL.',
    async () => {
      let err;
      try {
        await exchanges.createClientInteraction({
          interactionUrl: 'interaction:http://localhost/test/interactions/z1' +
            '?iuv=1'
        });
      } catch(e) {
        err = e;
      }
      should.exist(err);
      err.name.should.equal('NotSupportedError');
    });
  it('should fail when the URL has no "iuv=1".', async () => {
    let err;
    try {
      await exchanges.createClientInteraction({
        interactionUrl: `${window.location.origin}/test/interactions/z1`
      });
    } catch(e) {
      err = e;
    }
    should.exist(err);
    err.name.should.equal('NotSupportedError');
  });
  it('should fail when the URL is not "https:".', async () => {
    let err;
    try {
      await exchanges.createClientInteraction({
        interactionUrl: 'http://localhost/test/interactions/z1?iuv=1'
      });
    } catch(e) {
      err = e;
    }
    should.exist(err);
    err.name.should.equal('NotSupportedError');
  });
  it('should fail when the protocols cannot be fetched.', async () => {
    let err;
    try {
      await exchanges.createClientInteraction({
        interactionUrl: `${window.location.origin}/test/not-found?iuv=1`
      });
    } catch(e) {
      err = e;
    }
    should.exist(err);
    err.name.should.equal('DataError');
  });
  it('should fail with both an event and an interaction URL.', async () => {
    let err;
    try {
      await exchanges.createClientInteraction({
        event: {}, interactionUrl: interactionUrl('z1')
      });
    } catch(e) {
      err = e;
    }
    should.exist(err);
    err.name.should.equal('TypeError');
  });
  it('should fail without an event or an interaction URL.', async () => {
    let err;
    try {
      await exchanges.createClientInteraction();
    } catch(e) {
      err = e;
    }
    should.exist(err);
    err.name.should.equal('TypeError');
  });
  it('should create an interaction from an OID4VCI URL.', async () => {
    const interaction = await exchanges.createClientInteraction({
      exchangeUrl: offerByValueUrl
    });
    should.equal(interaction.origin, null);
    const protocols = await interaction.getProtocols();
    protocols.should.eql({OID4VCI: offerByValueUrl});
  });
  it('should create an interaction from an OID4VP URL.', async () => {
    const url = authorizationRequestUrl();
    const interaction = await exchanges.createClientInteraction({
      exchangeUrl: url
    });
    should.equal(interaction.origin, null);
    const protocols = await interaction.getProtocols();
    protocols.should.eql({OID4VP: url});
  });
  it('should fail on an exchange URL with another scheme.', async () => {
    let err;
    try {
      await exchanges.createClientInteraction({
        exchangeUrl: interactionUrl('z1')
      });
    } catch(e) {
      err = e;
    }
    should.exist(err);
    err.name.should.equal('NotSupportedError');
    err.message.should.include('Unsupported exchange URL');
  });
  it('should fail on an OID4 URL as an interaction URL.', async () => {
    let err;
    try {
      await exchanges.createClientInteraction({
        interactionUrl: offerByValueUrl
      });
    } catch(e) {
      err = e;
    }
    should.exist(err);
    err.name.should.equal('NotSupportedError');
    err.message.should.include('Unsupported interaction URL');
  });
  it('should fail with both an interaction URL and an exchange URL.',
    async () => {
      let err;
      try {
        await exchanges.createClientInteraction({
          interactionUrl: interactionUrl('z1'),
          exchangeUrl: offerByValueUrl
        });
      } catch(e) {
        err = e;
      }
      should.exist(err);
      err.name.should.equal('TypeError');
    });
});

describe('exchanges.start()', function() {
  it('should fail without an event or an interaction.', async () => {
    let err;
    try {
      await exchanges.start();
    } catch(e) {
      err = e;
    }
    should.exist(err);
    err.name.should.equal('TypeError');
  });
  it('should start a VC-API exchange without a CHAPI event.', async () => {
    const interaction = await exchanges.createClientInteraction({
      interactionUrl: interactionUrl('z2')
    });
    const exchange = await exchanges.start({interaction});
    exchange.protocol.should.equal('vcapi');
    // the mock exchange answers with a VPR
    const {value, done} = await exchange.next();
    done.should.equal(false);
    value.verifiablePresentationRequest.challenge.should.equal('z2');
  });
  it('should fail when no protocol is supported.', async () => {
    const interaction = await exchanges.createClientInteraction({
      interactionUrl: interactionUrl('unsupported')
    });
    let err;
    try {
      await exchanges.start({interaction});
    } catch(e) {
      err = e;
    }
    should.exist(err);
    err.message.should.equal(
      'The interaction is not compatible with this wallet.');
  });
});

describe('exchange.origin', function() {
  it('should be the interaction URL origin for VC-API.', async () => {
    const interaction = await exchanges.createClientInteraction({
      interactionUrl: interactionUrl('z4')
    });
    const exchange = await exchanges.start({interaction});
    exchange.origin.should.equal(window.location.origin);
  });
  it('should be the issuer origin for an OID4VCI offer by value.',
    async () => {
      const interaction = await exchanges.createClientInteraction({
        exchangeUrl: offerByValueUrl
      });
      const exchange = await exchanges.start({interaction});
      exchange.protocol.should.equal('OID4VCI');
      exchange.origin.should.equal(new URL(issuer).origin);
    });
  it('should be the issuer origin, not the offer host, for an OID4VCI ' +
    'offer by reference.', async () => {
    // the same test server, reached through a different origin
    const offerHost = new URL(window.location.origin);
    offerHost.hostname = '127.0.0.1';
    const offerUri = `${offerHost.origin}/test/oid4vci/offer`;
    offerHost.origin.should.not.equal(new URL(issuer).origin);
    const interaction = await exchanges.createClientInteraction({
      exchangeUrl: offerByReferenceUrl(offerUri)
    });
    const exchange = await exchanges.start({interaction});
    exchange.protocol.should.equal('OID4VCI');
    exchange.origin.should.equal(new URL(issuer).origin);
  });
  it('should be the CHAPI request origin for an OID4VCI offer received ' +
    'through CHAPI.', async () => {
    const credentialRequestOrigin = 'https://chapi.example';
    const protocols = {OID4VCI: offerByValueUrl};
    const event = {
      type: 'credentialrequest',
      credentialRequestOrigin,
      credentialRequestOptions: {web: {protocols}},
      respondWith() {}
    };
    const exchange = await exchanges.start({event});
    exchange.protocol.should.equal('OID4VCI');
    exchange.origin.should.equal(credentialRequestOrigin);
  });
  it('should be the client ID origin, not the request host, for an OID4VP ' +
    'request by reference.', async () => {
    const interaction = await exchanges.createClientInteraction({
      exchangeUrl: authorizationRequestUrl({requestOrigin: otherOrigin})
    });
    const exchange = await exchanges.start({interaction});
    exchange.protocol.should.equal('OID4VP');
    otherOrigin.should.not.equal(window.location.origin);
    exchange.origin.should.equal(window.location.origin);
  });
  it('should be the client ID origin for an OID4VP request by value.',
    async () => {
      const interaction = await exchanges.createClientInteraction({
        exchangeUrl: authorizationRequestByValueUrl
      });
      const exchange = await exchanges.start({interaction});
      exchange.protocol.should.equal('OID4VP');
      exchange.origin.should.equal(window.location.origin);
    });
  it('should be the client ID origin for an OID4VP request with a ' +
    '"client_id_scheme".', async () => {
    const interaction = await exchanges.createClientInteraction({
      exchangeUrl: authorizationRequestUrl({
        variant: 'draft', requestOrigin: otherOrigin
      })
    });
    const exchange = await exchanges.start({interaction});
    exchange.protocol.should.equal('OID4VP');
    exchange.origin.should.equal(window.location.origin);
  });
  it('should refuse an OID4VP request whose "response_uri" is on another ' +
    'origin.', async () => {
    const interaction = await exchanges.createClientInteraction({
      exchangeUrl: authorizationRequestUrl({
        variant: 'other-origin-response'
      })
    });
    let err;
    try {
      await exchanges.start({interaction});
    } catch(e) {
      err = e;
    }
    should.exist(err);
    err.name.should.equal('DataError');
  });
  it('should refuse an OID4VP request without "response_uri".', async () => {
    const interaction = await exchanges.createClientInteraction({
      exchangeUrl: authorizationRequestUrl({variant: 'no-response-uri'})
    });
    let err;
    try {
      await exchanges.start({interaction});
    } catch(e) {
      err = e;
    }
    should.exist(err);
    err.name.should.equal('DataError');
  });
});

describe('exchanges.isInteractionUrl()', function() {
  it('should accept an "https:" URL with "iuv=1".', async () => {
    exchanges.isInteractionUrl({url: interactionUrl('z3')}).should.equal(true);
  });
  it('should accept an "interaction:" URL.', async () => {
    exchanges.isInteractionUrl({
      url: `interaction:${interactionUrl('z3')}`
    }).should.equal(true);
  });
  it('should accept a "web+interaction:" URL.', async () => {
    exchanges.isInteractionUrl({
      url: `web+interaction:${interactionUrl('z3')}`
    }).should.equal(true);
  });
  it('should reject a URL without "iuv=1".', async () => {
    exchanges.isInteractionUrl({
      url: `${window.location.origin}/test/interactions/z3`
    }).should.equal(false);
  });
  it('should reject a URL that is not "https:".', async () => {
    exchanges.isInteractionUrl({
      url: 'http://localhost/test/interactions/z3?iuv=1'
    }).should.equal(false);
  });
  it('should reject a value that is not a URL.', async () => {
    exchanges.isInteractionUrl({url: 'not a URL'}).should.equal(false);
  });
});

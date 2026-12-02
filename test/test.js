/*!
 * Copyright (c) 2022-2026 Digital Bazaar, Inc.
 */
import * as bedrock from '@bedrock/core';
import {handlers} from '@bedrock/meter-http';
import {passport} from '@bedrock/passport';
import '@bedrock/edv-storage';
import '@bedrock/https-agent';
import '@bedrock/express';
import '@bedrock/profile';
import '@bedrock/profile-http';
import '@bedrock/session-http';
import '@bedrock/kms';
import '@bedrock/kms-http';
import '@bedrock/ssm-mongodb';
import '@bedrock/mongodb';
import '@bedrock/meter';
import '@bedrock/meter-usage-reporter';
import '@bedrock/server';
import '@bedrock/did-io';

// mock product IDs and reverse lookup for webkms/edv/etc service products
const productIdMap = new Map();

const products = [{
  // Use product ID found in bedrock-profile-http:
  // https://github.com/digitalbazaar/bedrock-profile-http/blob/ded73027d0ae6db929a543057ec60ad0a58c5da9/lib/http.js#L60
  id: 'urn:uuid:80a82316-e8c2-11eb-9570-10bf48838a41',
  name: 'Example KMS',
  service: {
    // default dev `id` configured in `bedrock-kms-http`
    id: 'did:key:z6MkwZ7AXrDpuVi5duY2qvVSx1tBkGmVnmRjDvvwzoVnAzC4',
    type: 'webkms'
  }
}, {
  // Use default `veres-vault` dev `id` and `serviceId`
  id: 'urn:uuid:dbd15f08-ff67-11eb-893b-10bf48838a41',
  name: 'Example EDV',
  service: {
    // default dev `id` configured in `bedrock-edv-storage`
    id: 'did:key:z6MkhNyDoLpNcPv5grXoJSJVJjvApd46JU5nPL6cwi88caYW',
    type: 'edv'
  }
}];

for(const product of products) {
  productIdMap.set(product.id, product);
  productIdMap.set(product.name, product);
}

bedrock.events.on('bedrock.init', async () => {
  /* Handlers need to be added before `bedrock.start` is called. These are
  no-op handlers to enable meter usage without restriction */
  handlers.setCreateHandler({
    handler({meter} = {}) {
      // use configured meter usage reporter as service ID for tests
      const product = productIdMap.get(meter.product.id);
      if(!product) {
        console.log(`Incorrect test setup. Product not found.`, {meter});
        process.exit(1);
      }
      meter.serviceId = product.service.id;
      return {meter};
    }
  });
  handlers.setUpdateHandler({handler: ({meter} = {}) => ({meter})});
  handlers.setRemoveHandler({handler: ({meter} = {}) => ({meter})});
  handlers.setUseHandler({handler: ({meter} = {}) => ({meter})});
});

// mock interaction and VC-API exchange endpoints for the `exchanges` tests
bedrock.events.on('bedrock-express.configure.routes', app => {
  const {baseUri, host} = bedrock.config.server;
  app.get('/test/interactions/:id', (req, res) => {
    const {id} = req.params;
    // offers no protocol this wallet supports
    if(id === 'unsupported') {
      return res.json({protocols: {}});
    }
    res.json({protocols: {vcapi: `${baseUri}/test/exchanges/${id}`}});
  });
  app.post('/test/exchanges/:id', (req, res) => {
    res.json({
      verifiablePresentationRequest: {
        query: {type: 'DIDAuthentication'},
        challenge: req.params.id,
        domain: host
      }
    });
  });

  // mock OID4VCI issuer: metadata, token endpoint, and an offer by reference
  const issuer = `${baseUri}/test/oid4vci`;
  const issuerMetadata = {
    issuer,
    credential_issuer: issuer,
    token_endpoint: `${issuer}/token`,
    credential_endpoint: `${issuer}/credential`,
    credential_configurations_supported: {}
  };
  app.get('/test/oid4vci/.well-known/openid-credential-issuer', (req, res) =>
    res.json(issuerMetadata));
  app.get('/.well-known/oauth-authorization-server/test/oid4vci', (req, res) =>
    res.json(issuerMetadata));
  app.post('/test/oid4vci/token', (req, res) => res.json({
    access_token: 'z1', token_type: 'bearer', expires_in: 300
  }));
  app.get('/test/oid4vci/offer', (req, res) => {
    // the offer may be fetched from another origin than the issuer's
    res.set('Access-Control-Allow-Origin', '*');
    res.json({
      credential_issuer: issuer,
      credential_configuration_ids: ['ExampleCredential'],
      grants: {
        'urn:ietf:params:oauth:grant-type:pre-authorized_code': {
          'pre-authorized_code': 'z1'
        }
      }
    });
  });

  // mock OID4VP verifier: an unsigned authorization request by reference;
  // `?variant=` selects a client ID form or a bad `response_uri`
  app.get('/test/oid4vp/request', (req, res) => {
    // the request may be fetched from another origin than the verifier's
    res.set('Access-Control-Allow-Origin', '*');
    const {variant} = req.query;
    const responseUri = `${baseUri}/test/oid4vp/response`;
    const otherOriginUri = new URL(responseUri);
    otherOriginUri.hostname = '127.0.0.1';
    const encode = value => Buffer.from(JSON.stringify(value))
      .toString('base64url');
    const header = encode({alg: 'none', typ: 'oauth-authz-req+jwt'});
    const payload = encode({
      // earlier drafts pass `client_id_scheme` instead of a prefix
      ...(variant === 'draft' ? {
        client_id: responseUri, client_id_scheme: 'redirect_uri'
      } : {
        client_id: `redirect_uri:${responseUri}`
      }),
      response_type: 'vp_token',
      response_mode: 'direct_post',
      ...(variant === 'no-response-uri' ? {} : {
        response_uri: variant === 'other-origin-response' ?
          otherOriginUri.href : responseUri
      }),
      nonce: 'z1',
      presentation_definition: {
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
      }
    });
    res.type('application/oauth-authz-req+jwt').send(`${header}.${payload}.`);
  });
});

passport.authenticate = (strategyName, options, callback) => {
  // eslint-disable-next-line no-unused-vars
  return async function(req, res, next) {
    req._sessionManager = passport._sm;
    req.isAuthenticated = req.isAuthenticated || (() => !!req.user);
    req.login = (user, callback) => {
      req._sessionManager.logIn(req, user, function(err) {
        if(err) {
          req.user = null;
          return callback(err);
        }
        callback();
      });
    };
    const user = {
      account: {id: 'urn:uuid:ffaf5d84-7dc2-4f7b-9825-cc8d2e5a5d06'}
    };
    callback(null, user);
  };
};

import '@bedrock/test';
import '@bedrock/karma';

bedrock.start();

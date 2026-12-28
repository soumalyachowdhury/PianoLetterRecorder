import test from 'node:test';import assert from 'node:assert/strict';
import {generateKeyPair,exportJWK,SignJWT,createLocalJWKSet} from 'jose';
import {verifyAccessToken} from '../src/auth.js';
test('Access tokens require a trusted signature, issuer, audience and unexpired required claims',async()=>{
 const {privateKey,publicKey}=await generateKeyPair('RS256');const jwk=await exportJWK(publicKey);jwk.kid='test';
 const keys=createLocalJWKSet({keys:[jwk]}),env={ACCESS_TEAM_DOMAIN:'https://fixture.cloudflareaccess.com',ACCESS_AUD:'a'.repeat(64)};
 async function token(issuer=env.ACCESS_TEAM_DOMAIN,aud=env.ACCESS_AUD,expiry='2m'){return new SignJWT({email:'owner@example.com'}).setProtectedHeader({alg:'RS256',kid:'test'}).setSubject('fixture').setIssuedAt().setIssuer(issuer).setAudience(aud).setExpirationTime(expiry).sign(privateKey);}
 assert.equal((await verifyAccessToken(await token(),env,keys)).email,'owner@example.com');
 await assert.rejects(verifyAccessToken(await token('https://other.cloudflareaccess.com'),env,keys));
 await assert.rejects(verifyAccessToken(await token(env.ACCESS_TEAM_DOMAIN,'b'.repeat(64)),env,keys));
 await assert.rejects(verifyAccessToken(await token(env.ACCESS_TEAM_DOMAIN,env.ACCESS_AUD,'-5m'),env,keys));
 await assert.rejects(verifyAccessToken('forged',env,keys));
});

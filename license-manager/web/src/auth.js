import {createRemoteJWKSet,jwtVerify} from 'jose';
let cachedDomain,cachedKeys;
export async function verifyAccessToken(token,env,keys){
 const domain=String(env.ACCESS_TEAM_DOMAIN||'').replace(/\/$/,'');
 if(!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(domain)||!/^[a-f0-9]{64}$/.test(env.ACCESS_AUD||'')||typeof token!=='string'||token.length>20000)throw Error('Access configuration or token missing');
 if(!keys){if(cachedDomain!==domain){cachedDomain=domain;cachedKeys=createRemoteJWKSet(new URL(domain+'/cdn-cgi/access/certs'),{timeoutDuration:5000,cooldownDuration:30000});}keys=cachedKeys;}
 const {payload}=await jwtVerify(token,keys,{issuer:domain,audience:env.ACCESS_AUD,algorithms:['RS256'],requiredClaims:['exp','iat','sub','email'],clockTolerance:30});
 return payload;
}
export async function ownerIdentity(request,env,ctx){
 if(!env.OWNER_EMAIL)return null;
 try{
  const identity=ctx.access?.getIdentity?await ctx.access.getIdentity():await verifyAccessToken(request.headers.get('Cf-Access-Jwt-Assertion'),env);
  return typeof identity?.email==='string'&&identity.email.toLowerCase()===env.OWNER_EMAIL.toLowerCase()?identity:null;
 }catch{return null;}
}

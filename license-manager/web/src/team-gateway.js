const COOKIE='__Host-pn_team';
export async function serviceCall(env,path,data,ip){
 if(!env.ADMIN_TOKEN||!env.LICENSE_SERVICE)return Response.json({error:'Service is not configured'}, {status:503});
 return env.LICENSE_SERVICE.fetch(new Request('https://license.internal'+path,{method:'POST',headers:{Authorization:'Bearer '+env.ADMIN_TOKEN,'Content-Type':'application/json',...(ip?{'CF-Connecting-IP':ip}:{})},body:JSON.stringify(data)}));
}
const cookie=request=>(request.headers.get('Cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)||'';
export async function teamIdentity(request,env){const session=cookie(request);if(!session)return null;const r=await serviceCall(env,'/admin/team/session',{session});if(!r.ok)return null;return (await r.json()).identity||null;}
export async function teamPublic(request,env){
 if(env.TEAM_LOGIN_ENABLED!=='true')return null;
 const url=new URL(request.url),path=url.pathname;
 if(['/login/','/invite/'].includes(path)&&request.method==='GET')return env.ASSETS.fetch(new Request(new URL(path==='/login/'?'/team-login.html':'/team-invite.html',url),request));
 if(['/team-auth.js','/team-auth.css'].includes(path)&&request.method==='GET')return env.ASSETS.fetch(request);
 if(!path.startsWith('/team-auth/'))return null;
 if(request.method!=='POST'||request.headers.get('Origin')!==url.origin||request.headers.get('X-PN-Request')!=='owner-ui'||!request.headers.get('Content-Type')?.startsWith('application/json'))return Response.json({error:'Same-origin JSON request required'},{status:403});
 const names={'/team-auth/login':'login','/team-auth/invite-info':'invite-info','/team-auth/accept':'accept','/team-auth/logout':'logout'},action=names[path];if(!action)return Response.json({error:'Not found'},{status:404});
 const raw=await request.text();if(new TextEncoder().encode(raw).length>4096)return Response.json({error:'Request too large'},{status:413});let data;try{data=JSON.parse(raw);if(!data||typeof data!=='object'||Array.isArray(data))throw Error();}catch{return Response.json({error:'JSON object required'},{status:400});}
 if(action==='logout')data={session:cookie(request)};
 const r=await serviceCall(env,'/admin/team/'+action,data,request.headers.get('CF-Connecting-IP')),result=await r.json(),headers={'Content-Type':'application/json'};
 if(action==='login'&&r.ok&&result.session){headers['Set-Cookie']=COOKIE+'='+result.session+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=28800';delete result.session;result.signed_in=true;}
 if(action==='logout')headers['Set-Cookie']=COOKIE+'=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0';
 return new Response(JSON.stringify(result),{status:r.status,headers});
}

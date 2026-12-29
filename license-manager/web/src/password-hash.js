import {scryptAsync} from '@noble/hashes/scrypt.js';
import {timingSafeEqual} from 'node:crypto';
export function passwordEqual(a,b){const bytes=s=>Uint8Array.from(s.match(/../g),x=>parseInt(x,16));return typeof a==='string'&&typeof b==='string'&&a.length===64&&b.length===64&&timingSafeEqual(bytes(a),bytes(b));}
// OWASP scrypt profile: 32 MiB, N=2^15, r=8, p=3. Runs in the Durable Object.
export async function passwordHash(password,salt){
 const bytes=Uint8Array.from(salt.match(/../g),x=>parseInt(x,16));
 return Array.from(await scryptAsync(password,bytes,{N:32768,r:8,p:3,dkLen:32,maxmem:64*1024*1024}),b=>b.toString(16).padStart(2,'0')).join('');
}

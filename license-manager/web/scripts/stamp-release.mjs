import {writeFileSync} from 'node:fs';
const revision=process.env.GITHUB_SHA||'development';
if(!/^(?:[a-f0-9]{40}|development)$/.test(revision))throw Error('Invalid release revision');
writeFileSync(new URL('../src/release.generated.js',import.meta.url),'export const ADMIN_RELEASE='+JSON.stringify(revision)+';\n');

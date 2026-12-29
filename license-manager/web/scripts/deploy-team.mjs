import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
// One-time setup or recovery for the stable team address. The team Worker
// forwards to the main application; routine releases never need to republish it.
// Its ADMIN_TOKEN is provisioned once as a Cloudflare secret, never in this source.
if(process.argv.includes('--publish')){
 const cli=fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js',import.meta.url)),config=fileURLToPath(new URL('../wrangler.team.jsonc',import.meta.url));
 const result=spawnSync(process.execPath,[cli,'deploy','--config',config],{stdio:'inherit',env:process.env});if(result.status!==0)process.exit(result.status||1);
}

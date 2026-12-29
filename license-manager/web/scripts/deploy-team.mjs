import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
// Explicit team-portal publisher. The current CI token does not cover this Worker.
// Its ADMIN_TOKEN is provisioned once as a Cloudflare secret, never in this source.
{
 const cli=fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js',import.meta.url)),config=fileURLToPath(new URL('../wrangler.team.jsonc',import.meta.url));
 const result=spawnSync(process.execPath,[cli,'deploy','--config',config],{stdio:'inherit',env:process.env});if(result.status!==0)process.exit(result.status||1);
}

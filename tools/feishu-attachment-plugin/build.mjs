import {copyFile,mkdir,stat} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import * as esbuild from 'esbuild';

const root=dirname(fileURLToPath(import.meta.url));
const distDir=join(root,'dist');

await mkdir(distDir,{recursive:true});

await esbuild.build({
 entryPoints:[join(root,'src','app.mjs')],
 bundle:true,
 format:'esm',
 platform:'browser',
 target:['es2022'],
 outfile:join(distDir,'app.bundle.js'),
 sourcemap:false,
 minify:false,
 legalComments:'eof'
});

await copyFile(join(root,'index.html'),join(distDir,'index.html'));
await copyFile(join(root,'styles.css'),join(distDir,'styles.css'));

const files=['index.html','styles.css','app.bundle.js'];
const sizes={};
for(const f of files){
 const s=await stat(resolve(distDir,f));
 if(!s.size)throw Error(`empty-build-output:${f}`);
 sizes[f]=s.size;
}
console.log(JSON.stringify({built:true,distDir:'tools/feishu-attachment-plugin/dist',sizes}));

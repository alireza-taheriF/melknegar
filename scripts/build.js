// Place the entire module graph under one content-derived URL. Relative imports
// stay in that release even when an older service worker controls the page.
import { createHash } from 'node:crypto';
import { cpSync, readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const hash = createHash('sha256');
for(const file of readdirSync('public',{recursive:true}).sort()){
  const path=join('public',file);
  if(statSync(path).isFile())hash.update(file).update(readFileSync(path));
}
const version=hash.digest('hex').slice(0,16);
const prefix='/assets/'+version;
cpSync('public','dist',{recursive:true});
for(const dir of ['js','css'])cpSync('public/'+dir,'dist'+prefix+'/'+dir,{recursive:true});
for(const file of ['index.html','sw.js']){
  const content=readFileSync('public/'+file,'utf8')
    .replace(/(['"])\/(js|css)\//g,'$1'+prefix+'/$2/')
    .replace(/pn-v\d+/, 'pn-'+version);
  writeFileSync('dist/'+file,content);
}
console.log(prefix);

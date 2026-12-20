import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';

test('release uses one version for all entry points and caches the whole module graph',()=>{
  const prefix=execFileSync(process.execPath,['scripts/build.js']).toString().trim();
  assert.match(prefix,/^\/assets\/[a-f0-9]{16}$/);
  const html=readFileSync('dist/index.html','utf8');
  const sw=readFileSync('dist/sw.js','utf8');
  const shell=vm.runInNewContext(sw+'\nSHELL',{self:{addEventListener(){}}});
  for(const path of shell)assert.ok(existsSync('dist'+path),path);
  for(const [,path] of html.matchAll(/(?:src|href)="([^"]+\.(?:css|js))"/g)){
    assert.ok(path.startsWith(prefix+'/'),path);
    assert.ok(shell.includes(path),path);
  }
  for(const path of shell.filter(p=>p.endsWith('.js'))){
    const src=readFileSync('dist'+path,'utf8');
    for(const [,module] of src.matchAll(/(?:from |import\()['"]([^'"]+\.js)['"]/g)){
      const imported=new URL(module,'https://localhost'+path).pathname;
      assert.ok(shell.includes(imported),imported);
    }
  }
  assert.match(html,/href="\/icons\/towers-64.png"/);
  for(const icon of JSON.parse(readFileSync('dist/manifest.webmanifest')).icons){
    const bytes=readFileSync('dist'+icon.src);
    assert.equal(bytes.readUInt32BE(16)+'x'+bytes.readUInt32BE(20),icon.sizes);
  }
});

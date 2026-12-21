import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
test('offline export preserves ciphertext and refuses overwrite',async()=>{
 const path=await mkdtemp(tmpdir()+'/pn-backup-');
 process.env.MASTER_KEY=randomBytes(32).toString('base64');
 const {opaqueName,encryptJson}=await import('../lib/crypto.js');
 for(const k of ['sys:users','sys:platform','tenant:test','rfq:example']){
   await writeFile(path+'/'+opaqueName(k)+'.json',encryptJson({tenants:{test:{}},name:'hidden-demo-name'},k));
 }
 const run=()=>execFileSync(process.execPath,['scripts/export-postgres.js',path+'/stage.sql'],{env:{LOCAL_DATA_DIR:path,MASTER_KEY:process.env.MASTER_KEY},stdio:'pipe'});
 run();
 const sql=await readFile(path+'/stage.sql','utf8');
 assert.equal(sql.split('INSERT INTO').length,5);
 assert.ok(!sql.includes('hidden-demo-name'));
 assert.throws(run);
});

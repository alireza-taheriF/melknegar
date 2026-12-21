// Run offline during a write freeze. No database or live configuration writes.
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {config} from '../lib/config.js';
import {decryptJson,opaqueName} from '../lib/crypto.js';
import {createHash} from 'node:crypto';

const output=process.argv[2];
if(!output||config.redisUrl)throw Error('Provide a new SQL output path. Redis requires a separate snapshot.');
async function inventory(){
  const files=new Map();
  if(config.blobToken){
    const {list}=await import('@vercel/blob');
    let cursor;
    do{
      const page=await list({cursor,token:config.blobToken});
      for(const b of page.blobs)files.set(b.pathname,[b.size,b.uploadedAt]);
      cursor=page.hasMore?page.cursor:null;
    }while(cursor);
  }else if(config.localDataDir){
    for(const f of await readdir(config.localDataDir))files.set(f,null);
  }else throw Error('Missing private Blob or local data directory');
  return JSON.stringify([...files].filter(([f])=>/^[a-f0-9]{40}\.json$/.test(f)).sort());
}
async function read(file){
  if(!config.blobToken)return readFile(config.localDataDir+'/'+file,'utf8');
  const {get}=await import('@vercel/blob');
  const res=await get(file,{access:'private',token:config.blobToken,useCache:false});
  if(res?.statusCode!==200||!res.stream)throw Error('Incomplete read');
  return new Response(res.stream).text();
}
const manifest=await inventory(),docs=new Map();
for(const [file] of JSON.parse(manifest)){
  const raw=await read(file);
  const {v,ct,iv,tag}=JSON.parse(raw);
  if(v!==1||![ct,iv,tag].every(x=>typeof x==='string'&&/^[a-zA-Z0-9+/]+=*$/.test(x)))throw Error('Invalid encrypted document');
  docs.set(file.slice(0,-5),Buffer.from(raw).toString('base64'));
}
function verify(key){
  const encoded=docs.get(opaqueName(key));
  if(!encoded)throw Error('Missing required document');
  return decryptJson(Buffer.from(encoded,'base64').toString(),key);
}
verify('sys:users');
const platform=verify('sys:platform');
for(const key of Object.keys(platform.tenants))if(docs.has(opaqueName('tenant:'+key)))verify('tenant:'+key);
if(manifest!==await inventory())throw Error('Inventory changed during backup');
const sql=[
 'BEGIN;',
 'CREATE TABLE pelak_documents (name text PRIMARY KEY, envelope text NOT NULL, revision bigint NOT NULL DEFAULT 1);',
 ...Array.from(docs,([k,v])=>"INSERT INTO pelak_documents(name,envelope) VALUES ('"+k+"',convert_from(decode('"+v+"','base64'),'UTF8'));"),
 'DO $$ BEGIN IF (SELECT count(*) FROM pelak_documents) <> '+docs.size+" THEN RAISE EXCEPTION 'count mismatch'; END IF; END $$;",
 'COMMIT;',''
].join('\n');
await writeFile(output,sql,{flag:'wx',mode:0o600});
console.log(docs.size,'encrypted documents, SHA-256',createHash('sha256').update(sql).digest('hex'));

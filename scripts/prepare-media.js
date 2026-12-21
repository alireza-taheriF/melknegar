import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const hash='ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb';
const valid=bytes=>bytes&&createHash('sha256').update(bytes).digest('hex')===hash;
await mkdir('models',{recursive:true});
if(!valid(await readFile('models/fa.bin').catch(()=>null))){
  const url='https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin';
  let bytes;
  try{
    execFileSync('curl',['-fsSL','--retry','2','--max-time','120',url,'-o','models/fa.bin']);
    bytes=await readFile('models/fa.bin');
  }catch{
    const r=await fetch(url,{signal:AbortSignal.timeout(120000)});
    if(!r.ok)throw Error('Whisper download '+r.status);
    bytes=Buffer.from(await r.arrayBuffer());
  }
  if(!valid(bytes))throw Error('Unexpected Whisper model');
  await writeFile('models/fa.bin',bytes);
}
for(const path of ['/usr/lib64/libgomp.so.1','/usr/lib/x86_64-linux-gnu/libgomp.so.1']){
  try{await copyFile(path,'models/libgomp.so.1');break}catch(e){if(e.code!=='ENOENT')throw e}
}
import {brotliCompressSync,constants} from 'node:zlib';
const bin=await readFile('node_modules/@ffmpeg-installer/linux-x64/ffmpeg');
await writeFile('models/decoder.br',brotliCompressSync(bin,{params:{[constants.BROTLI_PARAM_QUALITY]:5}}));

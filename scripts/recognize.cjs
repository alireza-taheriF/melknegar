// Isolate native decoding and OCR from the web process. The decoder may buffer seekable MP4 input in temporary storage.
async function recognize(data){
  if(process.argv[2]==='image'){
    const {createWorker}=require('tesseract.js');

    const worker=await createWorker('fas',1,{langPath:require('@tesseract.js-data/fas').langPath,cacheMethod:'none'});
    try{
      await worker.setParameters({tessedit_pageseg_mode:'11'});
      return (await worker.recognize(data)).data.text;
    }finally{await worker.terminate()}
  }
  const {spawnSync}=require('node:child_process');
  const fs=require('node:fs');
  const bin='/tmp/pn-ffmpeg-4.1';
  if(!fs.existsSync(bin)){
    const tmp=bin+'-'+process.pid;
    fs.writeFileSync(tmp,require('node:zlib').brotliDecompressSync(fs.readFileSync('models/decoder.br')),{mode:0o700});
    fs.renameSync(tmp,bin);
  }
  const mp4=data.toString('ascii',4,8)==='ftyp';
  const {status,stdout}=spawnSync(bin,['-nostdin','-v','error','-threads','1','-protocol_whitelist',mp4?'cache,pipe':'pipe',
    '-format_whitelist','ogg,matroska,webm,mov,mp3,wav,aac,flac',...(mp4?['-read_ahead_limit','-1','-i','cache:pipe:0']:['-i','pipe:0']),'-vn','-t','61','-ac','1','-ar','16000','-f','s16le','pipe:1'],
    {input:data,maxBuffer:2100000,timeout:7000});
  if(status!==0||stdout.length<8000)throw Error('decode');
  if(stdout.length>60*32000)throw Error('duration');
  let peak=0;
  for(let i=0;i<stdout.length;i+=2)peak=Math.max(peak,Math.abs(stdout.readInt16LE(i)));
  if(peak<100)throw Error('silence');
  const {WhisperContext}=require('@fugood/node-whisper-linux-x64');
  const ctx=await new WhisperContext({filePath:'models/fa.bin',useGpu:false});
  try{
    const transcription=ctx.transcribeData(stdout,{language:'fa',maxThreads:2,audioCtx:'auto',temperature:0,temperatureInc:0,
      beamSize:2,bestOf:2,suppressNst:true,maxTokens:170});
    return (await transcription.promise).result;
  }finally{await ctx.release()}
}
(async()=>{
  const parts=[];
  for await(const part of process.stdin)parts.push(part);
  process.stdout.write(JSON.stringify({text:await recognize(Buffer.concat(parts))}));
})().catch(e=>{process.exitCode=e.message==='duration'?2:1});

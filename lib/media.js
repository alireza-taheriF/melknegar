import {execFile} from 'node:child_process';
import {resolve} from 'node:path';
import {bad,tooMany} from './http.js';
import {normText} from './util.js';

let running=0;
export async function recognize(data,kind){
  if(!['voice','image'].includes(kind)||!data?.length||data.length>8*1024*1024)throw bad('فایل معتبر نیست');
  if(running>=2)throw tooMany();
  running++;
  try{
    return await new Promise((ok,fail)=>{
      const job=execFile(process.execPath,['scripts/recognize.cjs',kind],{
        timeout:48000,killSignal:'SIGKILL',maxBuffer:1024*1024,
        env:{LD_LIBRARY_PATH:resolve('models')+':'+(process.env.LD_LIBRARY_PATH||''),OMP_NUM_THREADS:'2',HOME:'/tmp'}
      },(err,out)=>{
        if(err?.code===2)return fail(bad('پیام صوتی حداکثر ۶۰ ثانیه باشد'));
        if(!err){
          try{
            const text=normText(JSON.parse(out).text,6000);
            if(text)return ok(text);
          }catch{}
        }
        console.warn('media recognition',kind,err?.code||'empty');
        fail(bad(kind==='image'?'متن تشخیص داده نشد. عکس روشن از متن چاپی بفرستید.':'صدا خوانده نشد. پیام کوتاه‌تر و واضح‌تر بفرستید.'));
      });
      job.stdin.on('error',()=>{});
      job.stdin.end(data);
    });
  }finally{running--}
}

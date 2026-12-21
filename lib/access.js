import {bad,forbidden,notFound} from './http.js';
import {mutateUsers} from './data.js';
import {hashPassword,randomToken} from './crypto.js';

import {checkSeat} from './subscriptions.js';
export const profiles = { agency:'مدیر آژانس', consultant:'مشاور مستقل', builder:'سازنده' };
export const profileName = u => profiles[u.profile] || (u.role==='agent'?'مشاور':'مدیر دفتر');

export function revokeSessions(x) {
  x.sv = (x.sv || 1) + 1;
  delete x.devices;
  delete x.magic;
  delete x.linkToken;
}

export function changeAccess(x,action,actor) {
  if(!['approve','reject','block','enable'].includes(action)) throw bad();
  if(x.pending !== true && ['approve','reject'].includes(action)) throw bad('این درخواست قبلاً بررسی شده است');
  if(x.pending && !['approve','reject'].includes(action)) throw bad('ابتدا درخواست را بررسی کنید');
  if(action==='enable' && x.tenantDisabled) throw bad('ابتدا دفتر را فعال کنید');
  x.pending=false;
  x.active=action==='approve'||action==='enable';
  if(x.active && x.tenantDisabled)throw bad('دفتر غیرفعال است');
  x.blockedByPlatform=!x.active;
  x.decision={by:actor,action,at:Date.now()};
  revokeSessions(x);
}

export function linkedChief(d,chatId) {
  const x=d.users[d.byChat['telegram:'+chatId]];
  return x?.staff==='superadmin' && x.active && !x.mustChange && x.tg?.chatId===chatId ? x : null;
}

export async function reviewFromTelegram(chatId,id,revision,action){
  const password=action==='reset'?randomToken(12):null;
  const hash=password?await hashPassword(password):null;
  return mutateUsers(d=>{
    const actor=linkedChief(d,chatId);
    if(!actor)throw forbidden();
    const x=d.users[id];
    if(!x?.id||x.id!==id||x.staff) throw notFound();
    if((x.sv||1)!==revision) throw bad('این دکمه قدیمی است. دوباره /users را بزنید.');
    if(password){
      if(!x.active||x.pending)throw forbidden();
      x.pass=hash;
      x.mustChange=true;
      x.tempUntil=Date.now()+15*60000;
      delete x.lockUntil;
      revokeSessions(x);
    }else {if(action==='enable')checkSeat(d,x);changeAccess(x,action,actor.id);}
    return {user:x,password};
  });
}

const crypto=require('crypto'), fs=require('fs'), vm=require('vm');
function chain(obj){return new Proxy(obj,{get(t,k){if(k in t)return t[k];return (..._)=>chain(t)}})}
class Sheet{constructor(n){this.name=n;this.data=[]}
  getLastRow(){return this.data.length} getLastColumn(){return Math.max(0,...this.data.map(r=>r.length))}
  getMaxRows(){return Math.max(1000,this.data.length)} getMaxColumns(){return Math.max(26,this.getLastColumn())}
  ensure(r,c){while(this.data.length<r)this.data.push([]);for(const row of this.data)while(row.length<c)row.push('')}
  getRange(r,c,nr=1,nc=1){const sh=this;return chain({
    getValues(){sh.ensure(r+nr-1,c+nc-1);return sh.data.slice(r-1,r-1+nr).map(x=>x.slice(c-1,c-1+nc))},
    getDisplayValues(){return this.getValues().map(x=>x.map(String))},
    getValue(){return this.getValues()[0][0]},
    setValues(v){sh.ensure(r+v.length-1,c+v[0].length-1);v.forEach((row,i)=>row.forEach((x,j)=>sh.data[r-1+i][c-1+j]=x));return this},
    setValue(x){return this.setValues([[x]])}})}
  getDataRange(){const w=this.getLastColumn()||1;return this.getRange(1,1,Math.max(1,this.data.length),w)}
  appendRow(r){this.data.push(r.slice());return this} deleteRow(n){this.data.splice(n-1,1)} deleteRows(n,k){this.data.splice(n-1,k)}
  insertColumnsAfter(){} setFrozenRows(){} getName(){return this.name} getSheetId(){return 1}}
const sheets={};
const ss=chain({getSheetByName:n=>sheets[n]||null,insertSheet:n=>(sheets[n]=new Sheet(n)),getId:()=>'SS',getSheets:()=>Object.values(sheets)});
const props={}, cache={}, mails=[], drive={};
let dId=0;
function mkFile(name,buf){const id='F'+(++dId);const f={id,name,buf,trashed:false};drive[id]=f;return chain({getId:()=>id,isTrashed:()=>f.trashed,setTrashed:t=>{f.trashed=t},setSharing:()=>{},
  getBlob:()=>({getBytes:()=>[...f.buf].map(x=>x>127?x-256:x),getDataAsString:()=>f.buf.toString('utf8')}),setContent:c=>{f.buf=Buffer.from(String(c))}})}
function fileRef(id){const f=drive[id];return chain({getId:()=>id,isTrashed:()=>f.trashed,setTrashed:t=>{f.trashed=t},setSharing:()=>{},
  getBlob:()=>({getBytes:()=>[...f.buf].map(x=>x>127?x-256:x),getDataAsString:()=>f.buf.toString('utf8')}),setContent:c=>{f.buf=Buffer.from(String(c))}})}
const byName=n=>{const l=Object.values(drive).filter(f=>f.name===n&&!f.folder);let i=0;return {hasNext:()=>i<l.length,next:()=>{const f=l[i++];return Object.assign(fileRef(f.id),{getLastUpdated:()=>new Date(f.upd||1000)})}}};
function mkFolderRef(id){return chain({getFiles:()=>{const l=Object.values(drive).filter(f=>/^Backup Fiber Tools /.test(f.name));let i=0;return {hasNext:()=>i<l.length,next:()=>{const f=l[i++];return chain({getId:()=>f.id,getName:()=>f.name,isTrashed:()=>f.trashed,getDateCreated:()=>new Date(),getUrl:()=>'https://drive/'+f.id})}}},getFilesByName:byName,getId:()=>id,isTrashed:()=>false,createFile:(b,c,m)=>typeof b==='string'?mkFile(b,Buffer.from(String(c||''))):mkFile('blob',Buffer.from(Uint8Array.from(b.getBytes().map(x=>x&255))))})}
function mkFolder(name){const id='D'+(++dId);drive[id]={id,name,folder:true};return chain({getFiles:()=>mkFolderRef(id).getFiles(),getFilesByName:byName,getId:()=>id,isTrashed:()=>false,
  createFile:(b,c,m)=>typeof b==='string'?mkFile(b,Buffer.from(String(c||''))):mkFile('blob',Buffer.from(Uint8Array.from(b.getBytes().map(x=>x&255))))})}
const ctx={
  SpreadsheetApp:chain({getActiveSpreadsheet:()=>ss,openById:()=>ss}),
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]??null,setProperty:(k,v)=>{props[k]=String(v)},deleteProperty:k=>{delete props[k]},getProperties:()=>({...props}),setProperties:o=>Object.assign(props,o)})},
  CacheService:{getScriptCache:()=>({get:k=>cache[k]??null,put:(k,v)=>{cache[k]=String(v)},remove:k=>{delete cache[k]},getAll:ks=>Object.fromEntries(ks.filter(k=>k in cache).map(k=>[k,cache[k]])),putAll:o=>Object.assign(cache,o)})},
  LockService:{getScriptLock:()=>({tryLock:()=>{ctx.__lock=true;return true},hasLock:()=>!!ctx.__lock,releaseLock:()=>{ctx.__lock=false},waitLock:()=>{}})},
  MailApp:{sendEmail:o=>mails.push(o),getRemainingDailyQuota:()=>100},
  Utilities:{formatDate:(d,tz,f)=>{const p=x=>String(x).padStart(2,'0');
    const o=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:tz||'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).formatToParts(d).map(x=>[x.type,x.value]));
    if(o.hour==='24')o.hour='00';
    if(!f||f==='dd/MM/yyyy HH:mm') return `${o.day}/${o.month}/${o.year} ${o.hour}:${o.minute}`;
    return f.replace(/yyyy|MM|dd|HH|H|mm|ss/g,t=>({yyyy:o.year,MM:o.month,dd:o.day,HH:o.hour,H:String(Number(o.hour)),mm:o.minute,ss:o.second})[t]);},
    computeHmacSha256Signature:(v,k)=>[...crypto.createHmac('sha256',Buffer.from(typeof k==='string'?k:Uint8Array.from(k.map(x=>x&255)))).update(Buffer.from(typeof v==='string'?v:Uint8Array.from(v.map(x=>x&255)))).digest()].map(x=>x>127?x-256:x),
    newBlob:s=>{const buf=Array.isArray(s)?Buffer.from(Uint8Array.from(s.map(x=>x&255))):Buffer.from(String(s));return {getBytes:()=>[...buf].map(x=>x>127?x-256:x),getDataAsString:()=>buf.toString('utf8')}},
    base64Encode:b=>Buffer.from(Uint8Array.from((Array.isArray(b)?b:[...Buffer.from(b)]).map(x=>x&255))).toString('base64'),
    base64EncodeWebSafe:b=>Buffer.from(Uint8Array.from((Array.isArray(b)?b:[...Buffer.from(b)]).map(x=>x&255))).toString('base64').replace(/\+/g,'-').replace(/\//g,'_'),
    base64Decode:s=>[...Buffer.from(s,'base64')].map(x=>x>127?x-256:x), base64DecodeWebSafe:s=>[...Buffer.from(s.replace(/-/g,'+').replace(/_/g,'/'),'base64')].map(x=>x>127?x-256:x),
    getUuid:()=>crypto.randomUUID(), sleep:()=>{}, newBlob2:0, Charset:{UTF_8:'utf8'}, DigestAlgorithm:{SHA_256:'sha256',MD5:'md5'}, computeDigest:(alg,s)=>[...crypto.createHash(alg).update(String(s)).digest()].map(x=>x>127?x-256:x)},
  ContentService:{createTextOutput:t=>({setMimeType(){return this},getContent:()=>t,t}),MimeType:{JSON:'json'}},
  UrlFetchApp:{fetch:()=>({getResponseCode:()=>201,getContentText:()=>''})},
  DriveApp:chain({createFolder:n=>mkFolder(n),getFolderById:id=>{if(!drive[id])throw new Error('no');return mkFolderRef(id)},
    getFileById:id=>{const f=drive[id];if(!f||f.folder)throw new Error('no');return fileRef(id)},Access:{},Permission:{}}), Session:chain({getScriptTimeZone:()=>'Europe/Rome',getEffectiveUser:()=>chain({getEmail:()=>'owner@x.it'})}),
  ScriptApp:chain({}), Logger:{log:()=>{}}, console, Date, JSON, Math, Object, Array, String, Number, BigInt, RegExp, Error, Promise, Map, Set
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(require('path').join(__dirname,'..','apps-script','Code.gs'),'utf8')+'\n;globalThis.__T={hashPwd_,readUsers_,usersSheet_,logSheet_,countFullDownload_,authUser_,makeToken_,listUsers_,devWarn_,ribSheet_,logSheet_,kvGet_,kvSet_,kvAll_,chatBad_,chatWords_,chatMask_,chatPurge_,purgeUser_,pushSheet_,msgSheet_,kvSet_};',ctx);
module.exports={ctx,sheets,props,cache,mails,drive,call:b=>JSON.parse(ctx.doPost({postData:{contents:JSON.stringify(b)}}).getContent())};

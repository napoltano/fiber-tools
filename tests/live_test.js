const m=require('./gs_mock.js'), T=m.ctx.__T;
let fails=0; const check=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' -> '+JSON.stringify(x).slice(0,400)));if(!c)fails++};
const sh=T.usersSheet_(), salt='abcdefgh12', hash=T.hashPwd_('password1',salt), now='10/12/2026 10:00';
[['owner@x.it','OWNER','attivo','proprietario'],['mario@x.it','MARIO','attivo','tecnico'],['gino@x.it','GINO','attivo','tecnico']].forEach(([e,n,s,r])=>sh.appendRow([e,n,s,r,hash,salt,'','',now,now,'X','D','','']));
const tok=e=>m.call({action:'login',email:e,password:'password1'}).token;
const tM=tok('mario@x.it'), tG=tok('gino@x.it');
const A={did:'devA1234',dsig:'sigaaaa1'}, B={did:'devB5678',dsig:'sigbbbb2'};
// 1. esame pulito: stesso dispositivo sincronizza, nessun problema
let r=m.call({action:'quizLive',token:tM,fase:'start',sid:'s1',...A}); check('inizio esame', r.status==='success'&&!r.other, r);
m.call({action:'me',token:tM,device:'Android',...A});
r=m.call({action:'quizLive',token:tM,fase:'ping',sid:'s1',...A}); check('stesso dispositivo: nessun problema', !r.other, r);
r=m.call({action:'quizSave',token:tM,track:'enel',pct:100,exam:true,n:10,durata:60000,sid:'s1'}); check('esame pulito promosso', r.quiz.enel.ok && !r.annullato, r);
// 2. durante l'esame si apre l'app su un altro dispositivo
m.call({action:'quizLive',token:tM,fase:'start',sid:'s2',...A});
r=m.call({action:'me',token:tM,device:'iPhone',...B}); check('l’altro dispositivo viene avvisato', r.esameAltrove===true, r);
r=m.call({action:'quizLive',token:tM,fase:'ping',sid:'s2',...A}); check('il telefono dell’esame lo scopre al ping', /altro dispositivo/.test(r.other), r);
r=m.call({action:'quizSave',token:tM,track:'fibercop',pct:100,exam:true,n:10,durata:60000,sid:'s2'}); check('il server annulla anche se il telefono dice 100%', r.annullato && !r.quiz.fibercop.ok && r.quiz.fibercop.best===0, r);
check('segnalato in classifica', (r.quiz._flag||[]).some(f=>/altro dispositivo/.test(f.motivo)), r.quiz._flag);
// 3. due esami insieme su due dispositivi
m.call({action:'quizLive',token:tM,fase:'start',sid:'s3',...A});
r=m.call({action:'quizLive',token:tM,fase:'start',sid:'s4',...B}); check('secondo esame su altro dispositivo: annullato', /due dispositivi/.test(r.other), r);
r=m.call({action:'quizLive',token:tM,fase:'ping',sid:'s3',...A}); check('anche il primo lo scopre', /due dispositivi/.test(r.other), r);
r=m.call({action:'quizSave',token:tM,track:'openfiber',pct:100,exam:true,n:10,durata:60000,sid:'s3'}); check('primo annullato al salvataggio', r.annullato, r);
// 4. un altro utente non interferisce; un esercizio (non esame) non viene toccato
m.call({action:'quizLive',token:tG,fase:'start',sid:'g1',...A});
m.call({action:'me',token:tM,device:'iPhone',...B});
r=m.call({action:'quizLive',token:tG,fase:'ping',sid:'g1',...A}); check('account diversi: nessun problema', !r.other, r);
// 5. dopo la fine dell'esame aprire l'altro dispositivo va bene
m.call({action:'quizLive',token:tG,fase:'end',sid:'g1',...A});
r=m.call({action:'me',token:tG,device:'iPhone',...B}); check('esame finito: nessun avviso', !r.esameAltrove, r);
console.log('FALLITI:', fails||'nessuno');

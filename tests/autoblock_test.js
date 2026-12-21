const m=require('./gs_mock.js'), T=m.ctx.__T;
let fails=0; const check=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' -> '+JSON.stringify(x).slice(0,400)));if(!c)fails++};
const sh=T.usersSheet_(), salt='abcdefgh12', hash=T.hashPwd_('password1',salt);
const now='10/12/2026 10:00';
[['owner@x.it','OWNER','attivo','proprietario'],['admin@x.it','ADMIN','attivo','admin'],['tec@x.it','TECNICO UNO','attivo','tecnico'],['tec2@x.it','TECNICO DUE','attivo','tecnico']]
 .forEach(([e,n,s,r])=>sh.appendRow([e,n,s,r,hash,salt,'','',now,now,'X','DITTA','','']));
const tok=e=>m.call({action:'login',email:e,password:'password1'}).token;
const tOwner=tok('owner@x.it'), tAdmin=tok('admin@x.it'), tTec=tok('tec@x.it'), tTec2=tok('tec2@x.it');
check('login', tOwner&&tAdmin&&tTec&&tTec2);
const clearSeen=()=>{for(const k of Object.keys(m.cache)) if(k.startsWith('seen_')) delete m.cache[k]};
// 1) troppi dispositivi
let r; for(let i=1;i<=4;i++){clearSeen(); r=m.call({action:'me',token:tTec,device:'Android · Chrome',did:'dev'+i});}
check('4 dispositivi: bloccato', r.status==='error'&&r.code==='blocked', r);
check('messaggio con motivo', /bloccato automaticamente.*troppi dispositivi/i.test(r.message), r.message);
const u=T.readUsers_().rows.find(x=>x.row[0]==='tec@x.it');
check('stato bloccato sul foglio', u.row[2]==='bloccato');
check('email inviata', m.mails.length===1 && m.mails[0].to==='tec@x.it' && /sospeso/.test(m.mails[0].subject) && /4 dispositivi/.test(m.mails[0].body) && m.mails[0].replyTo==='marigliano.lavoro@gmail.com', m.mails);
const log=m.sheets['Storico']||Object.values(m.sheets).find(s=>s.data.some(r=>r[1]==='Uso anomalo'));
check('registro: uso anomalo', log && log.data.some(r=>r[1]==='Uso anomalo'&&/Bloccato automaticamente/.test(r[5])));
r=m.call({action:'me',token:tTec}); check('richiesta dopo il blocco respinta', r.code==='blocked'&&/troppi dispositivi/.test(r.message));
r=m.call({action:'login',email:'tec@x.it',password:'password1'}); check('login dopo il blocco respinto', r.status==='error', r);
// 2) amministratore mai bloccato
for(let i=1;i<=8;i++){clearSeen(); r=m.call({action:'me',token:tAdmin,did:'adm'+i});}
check('admin non bloccato', r.status==='success', r);
// 3) elenco utenti con motivo
r=m.call({action:'users',token:tOwner}); const lu=r.users.find(x=>x.email==='tec@x.it');
check('elenco: motivo blocco automatico', lu.bloccoAuto==='accesso da troppi dispositivi diversi', lu);
// 4) riattivazione + periodo di grazia
r=m.call({action:'manageUser',token:tOwner,email:'tec@x.it',op:'riattiva'}); check('riattivato', r.status==='success'&&r.user.stato==='attivo', r);
const tTecB=tok('tec@x.it');
for(let i=10;i<=18;i++){clearSeen(); r=m.call({action:'me',token:tTecB,did:'dev'+i});}
check('dopo la riattivazione: non ribloccato per 30 giorni', r.status==='success', r);
check('nessuna seconda email', m.mails.length===1);
m.ctx.__T.kvSet_('ab_ok_tec@x.it',String(Date.now()-31*864e5));
clearSeen(); r=m.call({action:'me',token:tTecB,did:'devX'});
check('dopo 30 giorni il blocco torna attivo', r.code==='blocked', r);
// 5) troppe richieste
let n=0; for(let i=0;i<605;i++){ r=m.call({action:'me',token:tTec2}); n++; if(r.status!=='success') break; }
check('richieste a raffica: bloccato a 600', r.code==='blocked' && n===600 && /troppe richieste/.test(r.message), [n,r]);
check('email per richieste', m.mails.length===3 && /600 richieste/.test(m.mails[2].body));
// 6) download completi
sh.appendRow(['tec3@x.it','TECNICO TRE','attivo','tecnico',hash,salt,'','',now,now,'X','DITTA','','']);
const a3=T.authUser_(tok('tec3@x.it'),1); for(let i=0;i<4;i++) T.countFullDownload_(a3);
check('4 archivi completi: bloccato', T.readUsers_().rows.find(x=>x.row[0]==='tec3@x.it').row[2]==='bloccato');
// 7) blocco manuale: messaggio generico
m.call({action:'manageUser',token:tOwner,email:'tec2@x.it',op:'riattiva'}); m.call({action:'manageUser',token:tOwner,email:'tec2@x.it',op:'blocca'});
r=m.call({action:'login',email:'tec2@x.it',password:'password1'}); check('blocco manuale: messaggio normale', !/automaticamente/.test(r.message||''), r);
console.log('email esempio:\n', m.mails[0].body);
console.log('FALLITI:', fails||'nessuno');
// soglie: 3 dispositivi ancora consentiti, 3 archivi consentiti
sh.appendRow(['tec5@x.it','TECNICO CINQUE','attivo','tecnico',hash,salt,'','',now,now,'X','DITTA','','']);
const t5=tok('tec5@x.it'); for(let i=1;i<=3;i++){clearSeen(); r=m.call({action:'me',token:t5,did:'z'+i});}
check('3 dispositivi: ancora attivo', r.status==='success', r);
const a5=T.authUser_(t5,1); for(let i=0;i<3;i++) T.countFullDownload_(a5);
check('3 archivi completi: ancora attivo', T.readUsers_().rows.find(x=>x.row[0]==='tec5@x.it').row[2]==='attivo');
// admin con 599+ richieste mai bloccato
for(let i=0;i<650;i++) r=m.call({action:'me',token:tAdmin});
check('admin con 650 richieste: attivo', r.status==='success', r);
console.log('FALLITI fine:', fails||'nessuno');

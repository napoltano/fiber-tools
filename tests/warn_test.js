const m=require('./gs_mock.js'), T=m.ctx.__T;
let fails=0; const check=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' -> '+JSON.stringify(x).slice(0,400)));if(!c)fails++};
const sh=T.usersSheet_(), salt='abcdefgh12', hash=T.hashPwd_('password1',salt), now='10/12/2026 10:00';
[['owner@x.it','OWNER','attivo','proprietario'],['admin@x.it','ADMIN','attivo','admin'],['tec@x.it','TEC','attivo','tecnico'],['tec2@x.it','TEC DUE','attivo','tecnico']]
 .forEach(([e,n,s,r])=>sh.appendRow([e,n,s,r,hash,salt,'','',now,now,'X','DITTA','','']));
const tok=e=>m.call({action:'login',email:e,password:'password1'}).token;
const tT=tok('tec@x.it'), tA=tok('admin@x.it'), tO=tok('owner@x.it'), t2=tok('tec2@x.it');
const clearSeen=()=>{for(const k of Object.keys(m.cache)) if(k.startsWith('seen_')) delete m.cache[k]};
const me=(t,d)=>{clearSeen(); return m.call({action:'me',token:t,did:d});};
let r=me(tT,'a1'); me(tT,'a2'); check('2 dispositivi: nessun avviso', !r.avviso);
r=me(tT,'a3'); check('3 dispositivi: avviso', r.avviso&&r.avviso.n===3&&r.avviso.max===4, r);
r=m.call({action:'me',token:tT}); check('prima della lettura resta', !!r.avviso);
r=m.call({action:'devAck',token:tT}); check('devAck ok', r.status==='success', r);
r=me(tT,'a2'); check('dopo la lettura non ricompare', r.status==='success'&&!r.avviso, r);
// spiegazione
r=m.call({action:'devNote',token:tT,testo:'corto'}); check('spiegazione corta respinta', r.status==='error');
r=m.call({action:'devNote',token:tT,testo:'Uso il telefono di lavoro, quello personale e il tablet del furgone.'});
check('spiegazione inviata', r.status==='success', r);
const mail=m.mails[m.mails.length-1];
check('email al titolare con replyTo', mail&&mail.to==='marigliano.lavoro@gmail.com'&&mail.replyTo==='tec@x.it'&&/spiegazione sui dispositivi/.test(mail.subject)&&/tablet del furgone/.test(mail.body)&&/Dispositivi illimitati/.test(mail.body), mail);
r=m.call({action:'devNote',token:tT,testo:'Seconda spiegazione abbastanza lunga da passare.'}); check('seconda spiegazione entro 12 ore respinta', r.status==='error');
// elenco utenti
r=m.call({action:'users',token:tO}); let lu=r.users.find(x=>x.email==='tec@x.it');
check('elenco: conteggio, avvisato, nota', lu.disp30===3&&lu.avvisato&&lu.notaDisp&&/furgone/.test(lu.notaDisp.testo)&&!lu.illimitati, lu);
// esenzione
r=m.call({action:'manageUser',token:tO,email:'tec@x.it',op:'esenta'}); check('esenta ok', r.status==='success', r);
r=m.call({action:'users',token:tO}); lu=r.users.find(x=>x.email==='tec@x.it'); check('elenco: illimitati', lu.illimitati&&lu.esente, lu);
for(let i=4;i<=9;i++) r=me(tT,'a'+i);
check('esente: 9 dispositivi e ancora attivo', r.status==='success', r);
r=m.call({action:'users',token:tO}); lu=r.users.find(x=>x.email==='tec@x.it'); check('conteggio continua anche da esente: 9', lu.disp30===9, lu.disp30);
m.call({action:'manageUser',token:tO,email:'tec@x.it',op:'togliEsenzione'});
r=me(tT,'a10'); check('tolta esenzione: nuovo dispositivo -> blocco', r.code==='blocked', r);
// admin illimitati ma contati
for(let i=1;i<=15;i++) r=me(tA,'x'+i);
check('admin: 15 dispositivi, attivo, nessun avviso', r.status==='success'&&!r.avviso, r);
r=m.call({action:'users',token:tO}); const la=r.users.find(x=>x.email==='admin@x.it');
check('admin contato: 15 e illimitati', la.disp30===15&&la.illimitati, la);
check('tutti gli utenti hanno il conteggio', r.users.every(u=>typeof u.disp30==='number'));
// ripresa avviso: sceso sotto soglia, risale
me(t2,'b1'); me(t2,'b2'); r=me(t2,'b3'); m.call({action:'devAck',token:t2});
const u2=T.readUsers_().rows.find(x=>x.row[0]==='tec2@x.it'); const di=u2.row.findIndex(v=>String(v).startsWith('[["b'));
check('avviso letto registrato', !!m.ctx.__T.kvGet_('dw_tec2@x.it'));
const low=u2.row.slice(); low[di]=JSON.stringify([['b3','17/12/2026']]); T.devWarn_(low);
check('sceso sotto soglia: avviso azzerato', !m.ctx.__T.kvGet_('dw_tec2@x.it'));
check('risalito a 3: nuovo avviso', !!T.devWarn_(u2.row));
console.log('FALLITI:', fails||'nessuno');

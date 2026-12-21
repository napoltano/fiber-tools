const m=require('./gs_mock.js'), T=m.ctx.__T;
let fails=0; const check=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' -> '+JSON.stringify(x).slice(0,400)));if(!c)fails++};
const sh=T.usersSheet_(), salt='abcdefgh12', hash=T.hashPwd_('password1',salt), now='10/12/2026 10:00';
[['owner@x.it','OWNER','attivo','proprietario'],['tec@x.it','TECNICO UNO','attivo','tecnico'],['tec2@x.it','TECNICO DUE','attivo','tecnico']]
 .forEach(([e,n,s,r])=>sh.appendRow([e,n,s,r,hash,salt,'','',now,now,'X','DITTA SRL','','']));
const tok=e=>m.call({action:'login',email:e,password:'password1'}).token;
const tOwner=tok('owner@x.it'), tTec=tok('tec@x.it');
const clearSeen=()=>{for(const k of Object.keys(m.cache)) if(k.startsWith('seen_')) delete m.cache[k]};
let r=m.call({action:'appeal',token:tTec,testo:'non sono bloccato ma provo lo stesso a scrivere'}); check('account attivo: richiesta rifiutata', r.status==='error'&&/non è bloccato/.test(r.message), r);
for(let i=1;i<=4;i++){clearSeen(); r=m.call({action:'me',token:tTec,did:'d'+i});}
check('bloccato in automatico', r.code==='blocked');
r=m.call({action:'login',email:'tec@x.it',password:'password1'}); check('login: messaggio con motivo', r.code==='blocked'&&/automaticamente/.test(r.message), r);
r=m.call({action:'appeal',token:tTec,testo:'corto'}); check('testo troppo corto', r.status==='error'&&/20 caratteri/.test(r.message), r);
const mails0=m.mails.length;
r=m.call({action:'appeal',token:tTec,testo:'Ho cambiato telefono e reinstallato l’app due volte, uso l’account solo io.'});
check('richiesta con token inviata', r.status==='success', r);
const mail=m.mails[m.mails.length-1];
check('email al titolare', m.mails.length===mails0+1 && mail.to==='marigliano.lavoro@gmail.com' && mail.replyTo==='tec@x.it' && /richiesta di sblocco: TECNICO UNO \(DITTA SRL\)/.test(mail.subject), mail);
check('email con motivo, spiegazione e dati', /4 dispositivi/.test(mail.body) && /cambiato telefono/.test(mail.body) && /Dispositivi negli ultimi 30 giorni: 4/.test(mail.body) && /#utenti/.test(mail.body), mail.body);
r=m.call({action:'appeal',token:tTec,testo:'Seconda richiesta subito dopo la prima, dovrebbe essere respinta'}); check('seconda richiesta entro 12 ore respinta', r.status==='error'&&/già inviato/.test(r.message), r);
r=m.call({action:'users',token:tOwner}); const u=r.users.find(x=>x.email==='tec@x.it');
check('gestione utenti mostra la richiesta', u.sblocco && /cambiato telefono/.test(u.sblocco.testo), u);
const log=Object.values(m.sheets).find(s=>s.data.some(r=>r[1]==='Richiesta di sblocco'));
check('registro e notifica: richiesta di sblocco', !!log);
// richiesta con email e password (utente uscito)
sh.appendRow(['tec3@x.it','TECNICO TRE','bloccato','tecnico',hash,salt,'','',now,now,'X','','','']);
r=m.call({action:'appeal',email:'tec3@x.it',password:'sbagliata',testo:'Spiegazione lunga abbastanza per passare il controllo'}); check('password sbagliata respinta', r.status==='error', r);
r=m.call({action:'appeal',email:'tec3@x.it',password:'password1',testo:'Spiegazione lunga abbastanza per passare il controllo'}); check('richiesta con email e password', r.status==='success', r);
check('blocco manuale: motivo indicato', /Bloccato a mano/.test(m.mails[m.mails.length-1].body));
// riattivazione cancella la richiesta
m.call({action:'manageUser',token:tOwner,email:'tec@x.it',op:'riattiva'});
r=m.call({action:'users',token:tOwner}); check('dopo la riattivazione la richiesta sparisce', !r.users.find(x=>x.email==='tec@x.it').sblocco);
console.log(mail.body); console.log('FALLITI:', fails||'nessuno');
require('fs').writeFileSync('/tmp/appeal_mail.html', mail.htmlBody);

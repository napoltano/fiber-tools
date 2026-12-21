const m=require('./gs_mock.js'), T=m.ctx.__T;
let fails=0; const check=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' -> '+JSON.stringify(x).slice(0,400)));if(!c)fails++};
const sh=T.usersSheet_(), salt='abcdefgh12', hash=T.hashPwd_('password1',salt), now='10/12/2026 10:00';
[['owner@x.it','OWNER','attivo','proprietario'],['adm@x.it','ADMIN','attivo','admin'],['mario@x.it','MARIO ROSSI','attivo','tecnico'],['gino@x.it','GINO BIANCHI','attivo','tecnico']].forEach(([e,n,s,r])=>sh.appendRow([e,n,s,r,hash,salt,'','',now,now,'X','D','','']));
const tok=e=>m.call({action:'login',email:e,password:'password1'}).token;
const tO=tok('owner@x.it'), tA=tok('adm@x.it'), tM=tok('mario@x.it'), tG=tok('gino@x.it');
// dati di Mario sparsi ovunque
m.call({action:'quizSave',token:tM,track:'fibercop',pct:95,xp:500});
m.call({action:'geo',token:tM,city:'Napoli',region:'Campania',cc:'IT'});
T.ribSheet_().appendRow(['NA_01','SP_1','10/12/2026','MARIO ROSSI']);
T.ribSheet_().appendRow(['NA_02','SP_1','10/12/2026','GINO BIANCHI']);
const L=T.logSheet_(); L.appendRow(['x','Salvataggio','NA_01','SP_1','MARIO ROSSI','']); L.appendRow(['x','Salvataggio','NA_02','SP_1','GINO BIANCHI','']); L.appendRow(['x','Account approvato','ACCOUNT','mario@x.it','OWNER','']);
const before=T.logSheet_().getDataRange().getValues().length;
let r=m.call({action:'manageUser',token:tA,email:'mario@x.it',op:'eliminaTutto'}); check('un amministratore non può', r.status==='error', r);
r=m.call({action:'manageUser',token:tO,email:'mario@x.it',op:'eliminaTutto'}); check('il titolare elimina completamente', r.status==='success'&&r.deleted, r);
check('account sparito', !m.call({action:'users',token:tO}).users.some(u=>u.email==='mario@x.it'));
check('impostazioni tolte', !m.props['quiz_mario@x.it']&&!m.props['geo_mario@x.it']);
const logs=T.logSheet_().getDataRange().getValues();
const txt=JSON.stringify(logs);
check('registro: nessuna traccia di nome o email', !txt.includes('MARIO ROSSI')&&!txt.includes('mario@x.it'), logs.slice(-5));
check('registro: Gino resta', txt.includes('GINO BIANCHI'));
check('registro: annotata l’eliminazione senza dati', logs.some(x=>x[1]==='Utente eliminato completamente'));
const rib=JSON.stringify(T.ribSheet_().getDataRange().getValues());
check('ribattiture: nome sostituito, Gino intatto', !rib.includes('MARIO ROSSI')&&rib.includes('Utente eliminato')&&rib.includes('GINO BIANCHI'));
check('non può più entrare', m.call({action:'login',email:'mario@x.it',password:'password1'}).status==='error');
// omonimo
sh.appendRow(['m2@x.it','GINO BIANCHI','attivo','tecnico',hash,salt,'','',now,now,'X','D','','']);
r=m.call({action:'manageUser',token:tO,email:'m2@x.it',op:'eliminaTutto'}); check('omonimo: segnalato e i dati dell’altro Gino restano', r.omonimo===true&&JSON.stringify(T.ribSheet_().getDataRange().getValues()).includes('GINO BIANCHI'), r);
console.log('FALLITI:', fails||'nessuno');

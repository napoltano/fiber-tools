const m=require('./gs_mock.js'), T=m.ctx.__T;
let fails=0; const check=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' -> '+JSON.stringify(x).slice(0,400)));if(!c)fails++};
const sh=T.usersSheet_(), salt='abcdefgh12', hash=T.hashPwd_('password1',salt), now='10/12/2026 10:00';
[['owner@x.it','OWNER','attivo','proprietario','D1'],['tec@x.it','MARIO ROSSI','attivo','tecnico','D1'],['tec2@x.it','GINO BIANCHI','attivo','tecnico','D2']]
 .forEach(([e,n,s,r,so])=>sh.appendRow([e,n,s,r,hash,salt,'','',now,now,'X',so,'','']));
const tok=e=>m.call({action:'login',email:e,password:'password1'}).token;
const tO=tok('owner@x.it'), tT=tok('tec@x.it'), t2=tok('tec2@x.it');
// classifica
m.call({action:'quizSave',token:tT,track:'fibercop',pct:60,punti:100,exam:false,xp:250,grado:'Apprendista'});
let r=m.call({action:'quizSave',token:tT,track:'fibercop',pct:95,punti:400,xp:900,grado:'Giuntista'});
check('esame registrato con punti totali', r.quiz.fibercop.ok&&r.quiz._xp===900, r.quiz);
m.call({action:'quizSave',token:t2,track:'tecnica',pct:92,punti:300,xp:400,grado:'Aiuto giuntista'});
r=m.call({action:'quizSave',token:tT,track:'fibercop',pct:50,punti:10,exam:false,xp:300}); check('i punti non scendono', r.quiz._xp===900&&r.quiz.fibercop.best===95);
r=m.call({action:'quizBoard',token:tT}); check('tecnico non vede la classifica', r.status==='error');
r=m.call({action:'quizBoard',token:tO}); check('classifica ordinata per punti', r.status==='success'&&r.board.length===2&&r.board[0].nome==='MARIO ROSSI'&&r.board[1].tracks.tecnica.ok&&r.board[0].societa==='D1', r);
// località
r=m.call({action:'geo',token:tT,city:'Napoli',region:'Campania',country:'Italia',cc:'it',lat:40.8522,lng:14.2681,ip:'1.2.3.4'});
check('località salvata', r.status==='success');
const g=JSON.parse(m.ctx.__T.kvGet_('geo_tec@x.it')); check('niente IP, coordinate arrotondate', !JSON.stringify(g).includes('1.2.3.4')&&g.lat===40.85&&g.cc==='IT', g);
m.call({action:'geo',token:t2,city:'Milano',region:'Lombardia',cc:'IT',lat:45.46,lng:9.19});
r=m.call({action:'geoStats',token:tT}); check('tecnico non vede le località', r.status==='error');
r=m.call({action:'geoStats',token:tO}); check('admin vede le località', r.users.length===2&&r.users.some(u=>u.citta==='Napoli'&&u.regione==='Campania'), r);
r=m.call({action:'users',token:tO}); check('località nella scheda utente', r.users.find(u=>u.email==='tec@x.it').geo.citta==='Napoli');
r=m.call({action:'geo',token:t2,off:true}); check('opposizione: località cancellata', !m.ctx.__T.kvGet_('geo_tec2@x.it')&&m.ctx.__T.kvGet_('geo_off_tec2@x.it'));
r=m.call({action:'geo',token:t2,city:'Milano',region:'Lombardia',cc:'IT'}); check('dopo l’opposizione non si salva (altro telefono)', r.off===true&&!m.ctx.__T.kvGet_('geo_tec2@x.it'));
r=m.call({action:'geo',token:t2,on:true,city:'Milano',region:'Lombardia',cc:'IT'}); check('riattivata', !!m.ctx.__T.kvGet_('geo_tec2@x.it'));
// i miei dati
T.ribSheet_().appendRow(['NA_01','SP_1','10/12/2026','MARIO ROSSI']);
T.ribSheet_().appendRow(['NA_02','SP_1','10/12/2026','GINO BIANCHI']);
r=m.call({action:'myData',token:tT}); const d=r.dati;
check('i miei dati: account, formazione, località', d.account.email==='tec@x.it'&&d.formazione._xp===900&&d.localita.citta==='Napoli', d);
check('solo le mie ribattiture', d.ribattiture.length===1&&d.ribattiture[0].pfs==='NA_01', d.ribattiture);
check('nessun hash password nel file', !JSON.stringify(d).includes(hash)&&!JSON.stringify(d).includes(salt));
// cancellazione
r=m.call({action:'deleteMe',token:tO,conferma:'ELIMINA'}); check('il proprietario non può cancellarsi', r.status==='error');
r=m.call({action:'deleteMe',token:tT,conferma:'no'}); check('serve scrivere ELIMINA', r.status==='error');
r=m.call({action:'deleteMe',token:tT,conferma:'elimina'}); check('account cancellato', r.status==='success', r);
check('dati personali tolti', !m.ctx.__T.kvGet_('quiz_tec@x.it')&&!m.ctx.__T.kvGet_('geo_tec@x.it'));
r=m.call({action:'login',email:'tec@x.it',password:'password1'}); check('non si entra più', r.status==='error');
// guide
r=m.call({action:'guideSave',token:t2,guide:{title:'Prova',steps:['a']}}); check('tecnico non crea guide', r.status==='error');
r=m.call({action:'guideSave',token:tO,guide:{title:'Modem FiberCop ZTE',op:'FiberCop',intro:'x',fields:[['IP','192.168.1.1'],['Pagina','http://192.168.1.1/']],steps:['Uno','Due',''],secret:true,secretNote:'riservate'}});
check('guida creata', r.status==='success'&&/^g_/.test(r.guide.id)&&r.guide.steps.length===2&&r.guide.fields[1][2]===1, r);
const gid=r.guide.id;
m.call({action:'guideSecretSet',token:tO,key:gid,user:'u1',pass:'p1'});
r=m.call({action:'guidesList',token:t2}); check('tecnico vede la guida', r.guides.length===1&&!r.canEdit);
r=m.call({action:'guideSave',token:tO,guide:{id:gid,title:'Modem FiberCop ZTE F6',steps:['Uno']}}); r=m.call({action:'guidesList',token:t2});
check('guida modificata (stessa id)', r.guides.length===1&&r.guides[0].title==='Modem FiberCop ZTE F6');
r=m.call({action:'guideDelete',token:tO,id:gid}); r=m.call({action:'guidesList',token:t2});
check('guida tolta con le sue credenziali', r.guides.length===0&&!JSON.parse(m.props['guide_sec']||'{}')[gid]);
console.log('FALLITI:', fails||'nessuno');

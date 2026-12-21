const m=require('./gs_mock.js'), T=m.ctx.__T;
let fails=0; const check=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' -> '+JSON.stringify(x).slice(0,300)));if(!c)fails++};
const sh=T.usersSheet_(), salt='abcdefgh12', hash=T.hashPwd_('password1',salt), now='10/12/2026 10:00';
[['owner@x.it','OWNER','attivo','proprietario'],['adm@x.it','ADM','attivo','admin'],['tec@x.it','TEC','attivo','tecnico'],['old@x.it','OLD','attivo','tecnico']].forEach(([e,n,s,r])=>sh.appendRow([e,n,s,r,hash,salt,'','',now,now,'X','D','','']));
const tok=e=>m.call({action:'login',email:e,password:'password1'}).token;
// dati "vecchi" ancora nelle Proprietà, come sul server di oggi
m.props['quiz_old@x.it']=JSON.stringify({enel:{ok:true,best:95,data:'01/12/2026'}});
m.props['geo_old@x.it']=JSON.stringify({citta:'Napoli',cc:'IT',data:'01/12/2026'});
m.props['AUTH_SECRET']=m.props['AUTH_SECRET']||'x';
const tO=tok('owner@x.it'), tA=tok('adm@x.it'), tT=tok('tec@x.it');
let h=m.call({action:'health',token:tA}); check('stato server per amministratori', h.status==='success'&&h.props.userKeys>=2&&h.props.limitKb===500, h);
check('stato server vietato ai tecnici', m.call({action:'health',token:tT}).status==='error');
let b=m.call({action:'quizBoard',token:tA}); check('classifica legge anche i dati non ancora spostati', b.board.some(u=>u.email==='old@x.it'||u.nome==='OLD'), b.board);
check('spostamento vietato agli amministratori (solo titolare)', m.call({action:'kvMigrate',token:tA}).status==='error');
let r=m.call({action:'kvMigrate',token:tO}); check('titolare sposta i dati nel foglio', r.status==='success'&&r.spostati===2, r);
check('nelle Proprietà non restano dati utente', !Object.keys(m.props).some(k=>/^(quiz_|geo_)/.test(k)), Object.keys(m.props));
check('i dati si leggono dal foglio', JSON.parse(T.kvGet_('quiz_old@x.it')).enel.best===95);
b=m.call({action:'quizBoard',token:tA}); check('classifica ancora giusta dopo lo spostamento', b.board.some(u=>u.nome==='OLD'));
// nuovi salvataggi vanno nel foglio
m.call({action:'quizSave',token:tT,track:'enel',pct:100,exam:true,n:10,durata:60000});
check('nuovo risultato nel foglio, non nelle Proprietà', !m.props['quiz_tec@x.it'] && JSON.parse(T.kvGet_('quiz_tec@x.it')).enel.ok);
check('quizMine legge dal foglio', m.call({action:'quizMine',token:tT}).ok.enel===100);
// eliminazione completa toglie anche dal foglio
m.call({action:'manageUser',token:tO,email:'old@x.it',op:'eliminaTutto'});
check('eliminazione completa toglie i dati dal foglio', T.kvGet_('quiz_old@x.it')===null && !('quiz_old@x.it' in T.kvAll_()));
// errori dell'app
for(let i=0;i<3;i++) m.call({action:'clientErr',msg:'TypeError: x is undefined',where:'index.html:100:5',ver:'v95',screen:'academyScreen',did:'dev1',device:'Android'});
m.call({action:'clientErr',token:tT,msg:'Altro errore',where:'index.html:200:1',ver:'v95',screen:'calculatorScreen',did:'dev2'});
h=m.call({action:'health',token:tA});
check('errori registrati e raggruppati', h.errors.list.length===2 && h.errors.week===4 && h.errors.list.find(e=>e.msg.startsWith('TypeError')).volte===3, h.errors);
check('errore con utente collegato', h.errors.list.find(e=>e.msg==='Altro errore').utente==='tec@x.it');
for(let i=0;i<40;i++) m.call({action:'clientErr',msg:'spam '+i,where:'w',ver:'v',did:'dev9'});
h=m.call({action:'health',token:tA}); check('niente valanghe: massimo 30 per dispositivo', h.errors.list.filter(e=>e.msg.startsWith('spam')).length<=25 && h.errors.week<=4+30, h.errors.week);
m.call({action:'manageUser',token:tO,email:'tec@x.it',op:'eliminaTutto'});
h=m.call({action:'health',token:tA}); check('utente eliminato: email tolta dal registro errori', !h.errors.list.some(e=>e.utente==='tec@x.it'), h.errors.list.map(e=>e.utente));
console.log('FALLITI:', fails||'nessuno');

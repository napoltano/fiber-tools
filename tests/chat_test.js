const m=require('./gs_mock.js'), T=m.ctx.__T;
let fails=0; const check=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' -> '+JSON.stringify(x).slice(0,400)));if(!c)fails++};
const sh=T.usersSheet_(), salt='abcdefgh12', hash=T.hashPwd_('password1',salt), now='10/12/2026 10:00';
[['owner@x.it','MARIO ROSSI','attivo','proprietario'],['tec@x.it','LUCA BIANCHI','attivo','tecnico'],['t2@x.it','ANNA VERDI','attivo','tecnico'],['t3@x.it','PAOLO NERI','attivo','tecnico'],['t4@x.it','SARA GIALLI','attivo','tecnico'],['att@x.it','IN ATTESA','in attesa','tecnico']]
  .forEach(([e,n,s,r])=>sh.appendRow([e,n,s,r,hash,salt,'','',now,now,'X','DITTA','','']));
const tok=e=>m.call({action:'login',email:e,password:'password1'}).token;
const tO=tok('owner@x.it'), tT=tok('tec@x.it'), t2=tok('t2@x.it'), t3=tok('t3@x.it'), t4=tok('t4@x.it');
const clr=()=>Object.keys(m.cache).filter(k=>/^chat_(last|n|bad)_/.test(k)).forEach(k=>delete m.cache[k]);
const send=(t,testo,extra={})=>{clr();return m.call(Object.assign({action:'chatSend',token:t,testo},extra))};
// filtro
const bad=['che cazzo fai','sei uno stronzo','C4ZZ0','c.a.z.z.o','c a z z o','caaaazzzzo','porco dio','dio  cane','vaffanculo','merdaaa','STRONZATA','fuck this','sh1t','pizda','pidh','mierda','gilipollas','testa di cazzo','idiota','coglione','sticazzi','pezzo di merda'];
bad.forEach(t=>check('bloccato: '+t, T.chatBad_(t).length>0, T.chatWords_(t)));
const good=['La curva del cavo è stretta','Il finocchio al mercato','Ho scopato il pavimento','In futuro va rifatto','Abito a Troia (FG)','Il collega Negri','Cavo negro en el armario','La cazzuola del muratore','La fibra 12 del tubo 3','PFS NA-1234 splitter 1:8','Il calcolo è giusto','Passa il binoculo','Ho sentito una cazzotto? no, un botto','ONT con -24.5 dBm','Mi serve aiuto con il SICO'];
good.forEach(t=>check('lasciato passare: '+t, T.chatBad_(t).length===0, T.chatBad_(t)));
// dati coperti
let mk=T.chatMask_('chiamami al 333 123 4567 o scrivi a mario.rossi@gmail.com, password: Abc123! e codice portone 4521');
check('telefono, email, password e codice coperti', !/333|gmail|Abc123|4521/.test(mk.text)&&mk.hidden.length===4, mk);
mk=T.chatMask_('Seriale ICCID 8939104520001234567 e ONT ALCLB1234567'); check('un ICCID lungo non è scambiato per un telefono', mk.text.includes('8939104520001234567'), mk);
mk=T.chatMask_('fisso 081 5551234'); check('anche il fisso', !mk.text.includes('5551234'), mk);
// accesso
let r=m.call({action:'chatPoll'}); check('senza account niente messaggi', r.status==='error', r);
r=m.call({action:'chatPoll',token:tok('att@x.it')}); check('account in attesa: niente', r.status==='error');
r=m.call({action:'chatPoll',token:tT}); check('approvato: elenco vuoto e regole da accettare', r.status==='success'&&r.msgs.length===0&&r.ok===false, r);
r=send(tT,'ciao'); check('senza regole accettate non scrive', r.status==='error'&&r.code==='rules', r);
r=send(tT,'Ciao a tutti, qualcuno ha il SICO?',{accept:true}); check('accetta le regole e scrive', r.status==='success', r);
const id1=r.id;
r=m.call({action:'chatPoll',token:t2}); check('gli altri lo vedono, senza email', r.msgs.length===1&&r.msgs[0].nome==='Luca Bianchi'&&!JSON.stringify(r).includes('tec@x.it'), r);
const rev=r.rev;
r=m.call({action:'chatPoll',rev}); check('nessuna novità: risposta veloce anche senza account', r.unchanged===true, r);
r=send(t2,'Sì, numero ordine FW…',{accept:true,re:id1}); check('risposta a un messaggio', r.status==='success');
r=m.call({action:'chatPoll',token:tT,rev}); check('dopo un messaggio la revisione cambia', !r.unchanged&&r.msgs[1].re===id1, r);
r=send(tT,'il mio numero è 3331234567'); check('il numero viene coperto prima di salvare', r.status==='success'&&r.hidden.includes('telefono')&&!JSON.stringify(m.sheets.Chat.data).includes('3331234567'), r);
// parolacce e silenzio automatico
r=send(t3,'che cazzo dici',{accept:true}); check('parolaccia: il messaggio non parte', r.status==='error'&&r.code==='bad'&&r.left===2, r);
check('…e non è salvato', !JSON.stringify(m.sheets.Chat.data).includes('cazzo'));
m.call(Object.assign({action:'chatSend',token:t3,testo:'stronzo'}));
r=m.call({action:'chatSend',token:t3,testo:'vaffanculo'}); check('alla terza volta silenziato 1 ora', r.status==='error'&&r.code==='muted'&&r.until>Date.now(), r);
r=send(t3,'scusate'); check('silenziato non può scrivere', r.code==='muted', r);
// raffica
clr(); m.call({action:'chatSend',token:t4,testo:'uno',accept:true}); r=m.call({action:'chatSend',token:t4,testo:'due'}); check('due messaggi in 3 secondi: il secondo aspetta', r.code==='busy', r);
// reazioni
r=m.call({action:'chatReact',token:t2,id:id1}); check('👍', r.up===1&&r.iUp, r);
r=m.call({action:'chatReact',token:t2,id:id1}); check('👍 tolto', r.up===0, r);
// segnalazioni
r=m.call({action:'chatReport',token:tT,id:id1,motivo:'spam'}); check('non si segnala il proprio', r.status==='error');
r=m.call({action:'chatReport',token:t2,id:id1,motivo:'offensivo'}); check('segnalazione', r.status==='success'&&!r.hidden);
r=m.call({action:'chatReport',token:t2,id:id1,motivo:'offensivo'}); check('una sola per persona', r.already===true);
m.call({action:'chatReport',token:t3,id:id1,motivo:'spam'});
r=m.call({action:'chatReport',token:t4,id:id1,motivo:'altro'}); check('alla terza persona il messaggio si nasconde', r.hidden===true, r);
r=m.call({action:'chatPoll',token:t2}); check('gli altri non lo vedono più', !r.msgs.some(x=>x.id===id1));
r=m.call({action:'chatPoll',token:tT}); check('l’autore lo vede ancora (nascosto)', r.msgs.some(x=>x.id===id1&&x.st==='nascosto'));
r=m.call({action:'chatPoll',token:tO}); const am=r.msgs.find(x=>x.id===id1);
check('l’amministratore lo vede con i motivi e senza chi ha segnalato', r.admin&&am&&am.seg.length===3&&!JSON.stringify(am).includes('@')&&r.pending>=1, r);
r=m.call({action:'chatMod',token:tT,id:id1,op:'restore'}); check('un tecnico non può moderare', r.status==='error');
r=m.call({action:'chatMod',token:tO,id:id1,op:'restore'}); check('l’amministratore lo rimette', r.status==='success');
r=m.call({action:'chatPoll',token:t2}); check('di nuovo visibile', r.msgs.some(x=>x.id===id1&&!x.st));
r=m.call({action:'chatMod',token:tO,id:id1,op:'delete'}); r=m.call({action:'chatPoll',token:t2}); check('eliminato: testo sparito', r.msgs.find(x=>x.id===id1).txt===''&&r.msgs.find(x=>x.id===id1).st==='eliminato');
check('nel foglio il testo eliminato non resta', !JSON.stringify(m.sheets.Chat.data).includes('qualcuno ha il SICO'));
const id2=m.call({action:'chatPoll',token:t2}).msgs.find(x=>x.nome==='Anna Verdi').id;
r=m.call({action:'chatMod',token:tO,id:id2,op:'mute',hours:24}); r=send(t2,'ciao'); check('silenziato 24 ore dall’amministratore', r.code==='muted', r);
r=m.call({action:'chatMod',token:tO,id:id2,op:'mute',hours:0}); r=send(t2,'grazie'); check('riammesso', r.status==='success', r);
r=m.call({action:'chatMod',token:tO,id:id2,op:'mute',hours:-1}); r=send(t2,'x'); check('escluso dalla chat', r.code==='muted'&&/escluso/.test(r.message), r);
r=m.call({action:'chatDelete',token:t2,id:id1}); check('non si cancella il messaggio di un altro', r.status==='error');
// i miei dati e cancellazione
r=m.call({action:'myData',token:tT}); check('I miei dati: messaggi della chat inclusi', Array.isArray(r.dati.chat)&&r.dati.chat.length>=1, r.dati&&r.dati.chat);
T.purgeUser_('tec@x.it','LUCA BIANCHI'); check('account cancellato: i suoi messaggi spariscono', !JSON.stringify(m.sheets.Chat.data).includes('tec@x.it')&&!JSON.stringify(m.sheets.Chat.data).includes('LUCA'));
// cancellazione dopo 90 giorni
m.sheets.Chat.data.splice(1,0,['old1',String(Date.now()-25*36e5),'x','a@x.it','A','D','vecchio','','[]','','[]','']);
r=m.call({action:'chatPoll',token:tO}); check('più vecchi di 24 ore: non si vedono più', !r.msgs.some(x=>x.txt==='vecchio'));
m.props.CHAT_PURGE='0'; m.call({action:'data',token:t4}); check('…e all’apertura dell’app spariscono dal foglio', !JSON.stringify(m.sheets.Chat.data).includes('vecchio'));
m.sheets.Chat.data.splice(1,0,['old2',String(Date.now()-25*36e5),'x','a@x.it','A','D','vecchio2','','[]','','[]','']);
m.call({action:'data',token:t4}); check('non più di una pulizia ogni 30 minuti', JSON.stringify(m.sheets.Chat.data).includes('vecchio2'));
m.props.CHAT_PURGE='0'; T.chatPurge_(); check('pulizia successiva', !JSON.stringify(m.sheets.Chat.data).includes('vecchio2'));
r=m.call({action:'data',token:tO}); check('all’apertura l’app riceve l’ora dell’ultimo messaggio', r.chatLast>0, r.chatLast);
const mk2=T.chatMask_('chiamami al 333 123 4567 o +39 333 1234567'); check('lo spazio prima resta e anche +39 è coperto', mk2.text==='chiamami al [numero nascosto] o [numero nascosto]', mk2.text);
console.log('FALLITI:', fails||'nessuno');

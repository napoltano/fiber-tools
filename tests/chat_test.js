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

// ---- v39: menzioni, notifiche, foto, avviso fissato, parole vietate
const PUSH=[]; m.ctx.notify_=(emails,titolo,testo,link)=>{PUSH.push({emails,titolo,testo,link});return emails.length};
clr(); let s1=m.call({action:'chatSend',token:t4,testo:'Domanda per @Paolo Neri: com’è il SICO?',accept:true});
check('menzione: notifica solo a Paolo', s1.status==='success'&&s1.notified===1&&PUSH.length===1&&PUSH[0].emails.join()==='t3@x.it', PUSH);
check('…con il titolo giusto e il link alla chat', PUSH[0].titolo==='Sara Gialli ti ha nominato in chat'&&PUSH[0].link==='#chat', PUSH[0]);
m.call({action:'chatMod',token:tO,id:id2,op:'mute',hours:0});
clr(); let s2=m.call({action:'chatSend',token:t2,testo:'Ciao Sara',re:s1.id});
check('risposta: notifica a chi aveva scritto', s2.status==='success'&&s2.notified===1&&PUSH[1].emails.join()==='t4@x.it'&&PUSH[1].titolo==='Anna Verdi ti ha risposto in chat', [s2,PUSH[1]]);
clr(); let s3=m.call({action:'chatSend',token:t2,testo:'nessuna menzione qui, solo un @ a caso'}); check('nessuna notifica a tutti', s3.notified===0&&PUSH.length===2, s3);
clr(); m.call({action:'chatSend',token:t2,testo:'@Anna Verdi parlo da sola'}); check('non si notifica se stessi', PUSH.length===2);
// foto
const JPG='data:image/jpeg;base64,'+Buffer.from('fintafoto').toString('base64');
clr(); let f1=m.call({action:'chatSend',token:t4,testo:'',foto:JPG}); check('si manda una foto anche senza testo', f1.status==='success', f1);
r=m.call({action:'chatPoll',token:t2}); const fm=r.msgs.find(x=>x.id===f1.id); check('il messaggio ha la foto, senza indirizzo del file', fm&&fm.foto===1&&!JSON.stringify(fm).includes('F'+'1'), fm);
r=m.call({action:'chatPhoto',token:t2,id:f1.id}); check('un collega approvato vede la foto', r.status==='success'&&r.data===JPG, r);
r=m.call({action:'chatPhoto',id:f1.id}); check('senza account niente foto', r.status==='error');
clr(); r=m.call({action:'chatSend',token:t4,testo:'x',foto:'data:image/png;base64,AAAA'}); check('solo JPEG', r.status==='error');
clr(); r=m.call({action:'chatSend',token:t4,testo:'x',foto:'data:image/jpeg;base64,'+'A'.repeat(600000)}); check('foto troppo grande respinta', r.status==='error');
const fid=m.sheets.Chat.data.find(x=>x[0]===f1.id)[12];
m.call({action:'chatDelete',token:t4,id:f1.id}); check('messaggio eliminato: la foto va nel cestino', m.drive[fid].trashed===true);
// avviso fissato
r=m.call({action:'chatMod',token:tO,id:s1.id,op:'pin',hours:13}); check('avviso: oltre 12 ore non si può', r.status==='error'&&/12 ore/.test(r.message), r);
r=m.call({action:'chatMod',token:tT,id:s1.id,op:'pin',hours:4}); check('un tecnico non fissa avvisi', r.status==='error');
r=m.call({action:'chatMod',token:tO,id:s1.id,op:'pin',hours:12}); r=m.call({action:'chatPoll',token:t2});
check('avviso in alto per 12 ore', r.pin&&/SICO/.test(r.pin.txt)&&Math.abs(r.pin.until-Date.now()-12*36e5)<6e4&&!r.pin.email, r.pin);
m.props.CHAT_PIN=JSON.stringify(Object.assign(JSON.parse(m.props.CHAT_PIN),{until:Date.now()-1})); r=m.call({action:'chatPoll',token:t2}); check('scadute le ore l’avviso sparisce', !r.pin);
m.call({action:'chatMod',token:tO,id:s1.id,op:'pin',hours:1}); m.call({action:'chatMod',token:tO,op:'unpin'}); r=m.call({action:'chatPoll',token:t2}); check('l’amministratore lo toglie', !r.pin);
// parole vietate dall'app
clr(); r=m.call({action:'chatSend',token:t2,testo:'sei un babbeo'}); check('prima passa', r.status==='success', r);
r=m.call({action:'chatWords',token:tT,words:['babbeo']}); check('un tecnico non cambia le parole', r.status==='error');
r=m.call({action:'chatWords',token:tO,words:['Babbeo','  ','x']}); check('l’amministratore aggiunge una parola', r.status==='success'&&r.words.length===1&&r.words[0]==='babbeo', r);
clr(); r=m.call({action:'chatSend',token:t2,testo:'sei un b4bb3o'}); check('ora non passa (anche scritta con i numeri)', r.status==='error'&&r.code==='bad', r);
clr(); r=m.call({action:'chatSend',token:t2,testo:'babbeone tutti'}); check('…e le parole che iniziano così', r.status==='error'&&r.code==='bad', r);
r=m.call({action:'chatPoll',token:tO}); check('l’amministratore vede l’elenco', Array.isArray(r.words)&&r.words.includes('babbeo'));
r=m.call({action:'chatPoll',token:t2}); check('i tecnici no', r.words===undefined);

// ---- v40: messaggi privati
const t5=(()=>{ sh.appendRow(['t5@x.it','GINO ROSA','attivo','tecnico',hash,salt,'','',now,now,'X','DITTA','','']); return tok('t5@x.it'); })();
Object.keys(m.props).filter(k=>/^chat_mute_/.test(k)).forEach(k=>delete m.props[k]);
T.kvAll_ && Object.keys(T.kvAll_()||{}).filter(k=>/^chat_mute_/.test(k)).forEach(k=>m.call({action:'chatMod',token:tO,id:'x',op:'unpin'}));
['t2@x.it','t3@x.it','t4@x.it'].forEach(e=>T.kvSet_('chat_mute_'+e,'0'));
r=m.call({action:'chatPoll',token:t4}); const uhAnna=r.msgs.find(x=>x.nome==='Anna Verdi').uh, uhMe4=r.me;
check('ogni persona ha un codice anonimo, senza email', /^[0-9a-f]{16}$/.test(uhAnna)&&!JSON.stringify(r).includes('@x.it'), uhAnna);
clr(); r=m.call({action:'chatSend',token:t4,to:uhAnna,testo:'Ciao Anna, ti scrivo in privato'}); const dm1=r.id;
check('Sara scrive in privato ad Anna', r.status==='success', r);
check('…e Anna riceve una notifica che porta alla conversazione', PUSH.slice(-1)[0].emails.join()==='t2@x.it'&&PUSH.slice(-1)[0].titolo==='Sara Gialli ti ha scritto in privato'&&PUSH.slice(-1)[0].link==='#chatdm='+uhMe4, PUSH.slice(-1)[0]);
r=m.call({action:'chatPoll',token:t2}); const cv=r.dms.find(c=>c.uh===uhMe4);
check('Anna vede la conversazione con Sara', cv&&cv.nome==='Sara Gialli'&&cv.msgs.length===1&&/privato/.test(cv.msgs[0].txt), r.dms);
check('il privato non finisce nella chat di gruppo', !r.msgs.some(x=>x.id===dm1));
r=m.call({action:'chatPoll',token:t3}); check('un terzo non lo vede', !JSON.stringify(r).includes('ti scrivo in privato'));
r=m.call({action:'chatPoll',token:tO}); check('l’amministratore non lo vede (non segnalato)', !JSON.stringify(r).includes('ti scrivo in privato'));
r=m.call({action:'chatPhoto',token:t3,id:dm1}); check('un terzo non può chiedere nemmeno le foto', r.status==='error');
r=m.call({action:'chatReact',token:t3,id:dm1}); check('…né mettere 👍', r.status==='error');
r=m.call({action:'chatMod',token:tO,id:dm1,op:'delete'}); check('l’amministratore non può toccare un privato non segnalato', r.status==='error');
clr(); r=m.call({action:'chatSend',token:t2,to:uhMe4,testo:'Ciao Sara!',re:dm1}); check('Anna risponde citando', r.status==='success', r);
r=m.call({action:'chatPoll',token:t4}); check('Sara vede la risposta', r.dms.find(c=>c.uh===uhAnna).msgs.some(x=>x.txt==='Ciao Sara!'&&x.re===dm1));
r=m.call({action:'data',token:t4}); check('all’apertura dell’app: c’è un privato nuovo', r.chatDm>0, r.chatDm);
// solo a chi ha scritto in chat
r=m.call({action:'chatPoll',token:t5}); const uhGino=r.me;
clr(); r=m.call({action:'chatSend',token:t4,to:uhGino,testo:'ciao'}); check('non si scrive a chi non ha scritto in chat', r.status==='error', r);
clr(); r=m.call({action:'chatSend',token:t4,to:'0123456789abcdef',testo:'ciao'}); check('codice inventato: respinto', r.status==='error');
clr(); r=m.call({action:'chatSend',token:t4,to:uhAnna,testo:'sei una stronza'}); check('anche in privato le parolacce non partono', r.code==='bad', r);
clr(); r=m.call({action:'chatSend',token:t4,to:uhAnna,testo:'il mio è 3331234567'}); check('anche in privato i numeri vengono coperti', r.hidden&&r.hidden.includes('telefono'));
// blocco
r=m.call({action:'chatBlock',token:t2,uh:uhMe4}); check('Anna blocca Sara', r.status==='success'&&r.blocked.includes(uhMe4));
clr(); r=m.call({action:'chatSend',token:t4,to:uhAnna,testo:'ci sei?'}); check('Sara non può più scriverle', r.status==='error'&&/non riceve/.test(r.message), r);
r=m.call({action:'chatPoll',token:t2}); check('…e i vecchi messaggi di Sara non si vedono', !(r.dms.find(c=>c.uh===uhMe4)||{msgs:[]}).msgs.some(x=>!x.mine));
r=m.call({action:'chatBlock',token:t2,uh:uhMe4,on:false}); check('sblocca', !r.blocked.includes(uhMe4));
// segnalazione di un privato
r=m.call({action:'chatReport',token:t2,id:dm1,motivo:'offensivo'}); check('Anna segnala: nascosto subito', r.hidden===true, r);
r=m.call({action:'chatPoll',token:t2}); check('Anna non lo vede più', !(r.dms.find(c=>c.uh===uhMe4)||{msgs:[]}).msgs.some(x=>x.id===dm1));
r=m.call({action:'chatPoll',token:tO}); const rep=(r.dmRep||[]).find(x=>x.id===dm1);
check('l’amministratore vede solo quel privato, con i due nomi', rep&&rep.nome==='Sara Gialli'&&rep.toNome==='Anna Verdi'&&!JSON.stringify(r.dmRep).includes('Ciao Sara!')&&r.pending>=1, r.dmRep);
r=m.call({action:'chatMod',token:tO,id:dm1,op:'delete'}); check('…e può eliminarlo', r.status==='success');
r=m.call({action:'chatPoll',token:tO}); check('dopo la decisione non lo vede più', !(r.dmRep||[]).some(x=>x.id===dm1));
// cancellazione account
T.purgeUser_('t2@x.it','ANNA VERDI'); check('account cancellato: spariscono anche i privati ricevuti', !JSON.stringify(m.sheets.Chat.data).includes('t2@x.it'));

// ---- v41
['t3@x.it','t4@x.it'].forEach(e=>T.kvSet_('chat_mute_'+e,'0'));
clr(); const q1=m.call({action:'chatSend',token:t4,testo:'Come si entra nel SICO?'}).id;
clr(); const a1=m.call({action:'chatSend',token:t3,testo:'Numero ordine FW',re:q1}).id;
clr(); const a2=m.call({action:'chatSend',token:t5,testo:'boh',accept:true}).id;
r=m.call({action:'chatSolve',token:t3,id:q1,ans:a1}); check('risolto: solo chi ha chiesto', r.status==='error');
r=m.call({action:'chatSolve',token:t4,id:q1,ans:a2}); check('risolto: solo una risposta a quella domanda', r.status==='error');
r=m.call({action:'chatSolve',token:t4,id:q1,ans:a1}); check('Sara segna la risposta giusta', r.status==='success'&&r.solved===a1, r);
r=m.call({action:'chatPoll',token:t5}); check('tutti vedono la domanda risolta', r.msgs.find(x=>x.id===q1).solved===a1);
r=m.call({action:'chatSolve',token:tO,id:q1,ans:''}); check('un amministratore può togliere il risolto', r.status==='success'&&!m.call({action:'chatPoll',token:t5}).msgs.find(x=>x.id===q1).solved);
// vocale
const AUD='data:audio/webm;codecs=opus;base64,'+Buffer.from('vocefinta').toString('base64');
clr(); r=m.call({action:'chatSend',token:t5,audio:AUD}); check('messaggio vocale', r.status==='success', r); const v1=r.id;
r=m.call({action:'chatPoll',token:t3}); check('…segnato come vocale', r.msgs.find(x=>x.id===v1).audio===1);
r=m.call({action:'chatPhoto',token:t3,id:v1,kind:'audio'}); check('…e si ascolta', r.status==='success'&&r.data.startsWith('data:audio/webm'), r);
clr(); r=m.call({action:'chatSend',token:t5,audio:'data:audio/webm;base64,'+'A'.repeat(800000)}); check('vocale troppo lungo respinto', r.status==='error');
clr(); r=m.call({action:'chatSend',token:t5,audio:'data:text/html;base64,AAAA'}); check('solo audio', r.status==='error');
// posizione e scheda
clr(); r=m.call({action:'chatSend',token:t5,pos:'40.85,14.26'}); check('la posizione non si manda nel gruppo', r.status==='error'&&/privato/.test(r.message), r);
const uh3=m.call({action:'chatPoll',token:t5}).msgs.find(x=>x.nome==='Paolo Neri').uh;
clr(); r=m.call({action:'chatSend',token:t5,to:uh3,pos:'40.851234,14.268'}); check('«Sono qui» in privato', r.status==='success', r);
r=m.call({action:'chatPoll',token:t3}); const pc=r.dms.find(c=>c.nome==='Gino Rosa'); check('il collega vede la posizione', pc&&pc.msgs.some(x=>x.pos==='40.85123,14.26800'), pc);
clr(); r=m.call({action:'chatSend',token:t5,to:uh3,pos:'999,14'}); check('posizione inventata respinta', r.status==='error');
clr(); r=m.call({action:'chatSend',token:t5,testo:'',card:{t:'pfs',v:'NA_01-PFS',l:'PFS NA_01'}}); check('scheda PFS', r.status==='success', r);
r=m.call({action:'chatPoll',token:t3}); check('…la vedono tutti', r.msgs.some(x=>x.card&&x.card.t==='pfs'&&x.card.v==='NA_01-PFS'));
clr(); r=m.call({action:'chatSend',token:t5,testo:'x',card:{t:'js',v:'<script>'}}); check('scheda non valida respinta', r.status==='error');
// limite conversazioni nuove
const extra=[]; for(let i=0;i<11;i++){ sh.appendRow([`n${i}@x.it`,`NUOVO ${i}`,'attivo','tecnico',hash,salt,'','',now,now,'X','D','','']); const tk=tok(`n${i}@x.it`); clr(); m.call({action:'chatSend',token:tk,testo:'ciao a tutti',accept:true}); extra.push(m.call({action:'chatPoll',token:tk}).me); }
let okN=0, last=null; for(const uh of extra){ clr(); last=m.call({action:'chatSend',token:t5,to:uh,testo:'offerta!'}); if(last.status==='success') okN++; }
check('al massimo 10 conversazioni private nuove al giorno (quella con Paolo conta già)', okN===9&&last.code==='busy', [okN,last]);
clr(); r=m.call({action:'chatSend',token:t5,to:uh3,testo:'con te ho già parlato'}); check('le conversazioni già iniziate non contano', r.status==='success', r);
// non disturbare
PUSH.length=0;
r=m.call({action:'chatPrefs',token:t3,prefs:{from:0,to:0,group:false,muted:[]}}); check('preferenze salvate', r.status==='success'&&r.prefs.group===false);
clr(); m.call({action:'chatSend',token:t4,testo:'Grazie',re:a1}); check('notifiche della chat di gruppo spente: nessuna notifica', PUSH.length===0, PUSH);
const uh5=m.call({action:'chatPoll',token:t5}).me;
r=m.call({action:'chatPrefs',token:t3,prefs:{group:true,muted:[uh5]}});
clr(); m.call({action:'chatSend',token:t5,to:uh3,testo:'ehi'}); check('conversazione silenziata: nessuna notifica', PUSH.length===0, PUSH);
const hNow=Number(new Intl.DateTimeFormat('it-IT',{hour:'numeric',hour12:false,timeZone:'Europe/Rome'}).format(new Date()));
r=m.call({action:'chatPrefs',token:t3,prefs:{from:hNow,to:(hNow+1)%24,group:true,muted:[]}});
clr(); m.call({action:'chatSend',token:t5,to:uh3,testo:'ehi2'}); check('nell’orario «non disturbare»: nessuna notifica', PUSH.length===0, PUSH);
r=m.call({action:'chatPrefs',token:t3,prefs:{from:null,to:null,group:true,muted:[]}});
clr(); m.call({action:'chatSend',token:t5,to:uh3,testo:'ehi3'}); check('tolto: la notifica arriva', PUSH.length===1, PUSH);
// risposte rapide e riepilogo
r=m.call({action:'chatPoll',token:t3}); check('risposte rapide di base', r.quick&&r.quick.includes('Arrivo'));
r=m.call({action:'chatQuick',token:t3,quick:['x']}); check('un tecnico non le cambia', r.status==='error');
r=m.call({action:'chatQuick',token:tO,quick:['Arrivo tra 10 minuti','sei uno stronzo','  ','Ho finito']}); check('l’amministratore le cambia (le parolacce no)', r.quick.join('|')==='Arrivo tra 10 minuti|Ho finito', r);
m.call({action:'chatReact',token:t5,id:a1});
r=m.call({action:'chatStats',token:tO}); check('riepilogo per l’amministratore', r.status==='success'&&Object.values(r.days)[0].messaggi>0&&r.top.some(x=>x.nome==='Paolo Neri')&&r.now.people>0, r);
r=m.call({action:'chatStats',token:t3}); check('…non per i tecnici', r.status==='error');

// ---- v42: accesso leggero e filtro errori
m.call({action:'chatPoll',token:t3}); const kU=Object.keys(m.cache).find(k=>k==='ua_t3@x.it'); check('dopo la prima domanda i dati dell’utente restano in memoria', !!kU);
const usersRead=()=>0;
T.kvSet_('x','y');
const urow=m.sheets[Object.keys(m.sheets).find(n=>m.sheets[n].data[0]&&m.sheets[n].data[0][0]==='EMAIL')].data.find(r=>r[0]==='t3@x.it'); urow[2]='bloccato';
delete m.cache['ua_t3@x.it']; r=m.call({action:'chatPoll',token:t3}); check('un utente bloccato non entra (memoria scaduta)', r.status==='error', r);
urow[2]='attivo';
r=m.call({action:'clientErr',msg:"Invalid call to runtime.sendMessage(). Tab not found.",where:'homeScreen',ver:'v'}); check('errore di un’estensione: ignorato', r.skipped===true, r);
r=m.call({action:'clientErr',msg:"ReferenceError: Can't find variable: _AutofillCallbackHandler",where:'homeScreen',ver:'v'}); check('errore dell’autocompilazione: ignorato', r.skipped===true, r);
r=m.call({action:'clientErr',msg:"TypeError: x is undefined",where:'chatScreen',ver:'v'}); check('errore vero dell’app: registrato', r.status==='success'&&!r.skipped, r);

r=m.call({action:'backupCheck',token:t3}); check('prova del backup: solo amministratori', r.status==='error');
r=m.call({action:'backupCheck',token:tO}); check('senza copie lo dice chiaro', r.status==='error'&&/Backup adesso/.test(r.message), r);
console.log('FALLITI:', fails||'nessuno');

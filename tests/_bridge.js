// Server finto: lo script vero (Code.gs) sopra il simulatore di Google, raggiungibile in HTTP per le prove dell'app.
const m=require('./gs_mock.js'), T=m.ctx.__T, http=require('http');
const sh=T.usersSheet_(), salt='abcdefgh12', hash=T.hashPwd_('password1',salt), now='10/12/2026 10:00';
(process.env.USERS||'owner@x.it:MARIO ROSSI:proprietario,tec@x.it:LUCA BIANCHI:tecnico,t2@x.it:ANNA VERDI:tecnico,t3@x.it:PAOLO NERI:tecnico,t4@x.it:SARA GIALLI:tecnico').split(',')
  .forEach(x=>{const [e,n,r]=x.split(':');sh.appendRow([e,n,'attivo',r,hash,salt,'','',now,now,'X','DITTA '+n.split(' ')[1],'',''])});
http.createServer((q,s)=>{let d='';q.on('data',c=>d+=c);q.on('end',()=>{
  if(q.url==='/reset-limits'){Object.keys(m.cache).filter(k=>/^chat_(last|n)_/.test(k)).forEach(k=>delete m.cache[k]);s.end('ok');return}
  let out; try{out=m.ctx.doPost({postData:{contents:d}}).getContent()}catch(e){out=JSON.stringify({status:'error',message:String(e)})}
  s.writeHead(200,{'Content-Type':'application/json'});s.end(out)})}).listen(Number(process.env.PORT||8799),()=>console.log('pronto'));

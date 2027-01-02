/**
 * Fiber Tools – Script Google Sheets v8
 * -------------------------------------
 * Archivio condiviso della squadra: ribattiture ottici, posizioni PFS, foto, storico e ACCOUNT.
 *
 * Vedere i dati (ribattiture, posizioni PFS, storico) richiede un account approvato.
 * Per salvare serve un account approvato; per eliminare un amministratore.
 *  POST  { action: "register", email, nome, societa, password } -> richiesta di accesso (il 1° account è il proprietario)
 *        { action: "data", token }                          -> tutto l'archivio (ribattiture + posizioni)
 *        { action: "history", token, pfs, splitter }        -> storico di uno splitter / PFS
 *        { action: "setProfile", token, societa }           -> società per cui lavora l'utente
 *        { action: "stats", token }                         -> statistiche per tecnico / società / giorno (admin)
 *        { action: "backupInfo", token }                    -> stato del backup automatico (admin)
 *        { action: "backupNow", token }                     -> copia del foglio in Drive adesso (admin)
 * Backup settimanale: eseguire una volta "attivaBackupSettimanale" dall'editor (chiede l'autorizzazione).
 *        { action: "login", email, password }               -> { token, user }
 *        { action: "me", token }                            -> dati aggiornati dell'account (+ richieste in attesa per gli admin)
 *        { action: "changePassword", token, old, password }
 *        { action: "users", token }                         -> elenco utenti (admin)
 *        { action: "manageUser", token, email, op, ruolo?, societa? } -> approva | rifiuta | blocca | riattiva | elimina | ruolo | societa (admin)
 *  Tutte le azioni di scrittura qui sotto richiedono anche "token".
 *
 *  GET   -> solo la versione dello script: i dati si leggono con POST "data" (serve il token).
 *  POST  { action: "save",      pfs, splitter, timestamp, tecnico, ottici[], note?, photo?, fotoId? }
 *        { action: "delete",    pfs, splitter, adminKey }
 *        { action: "savePos",   pfs, anello, lat, lng, note, tecnico, timestamp, photo?, fotoId? }
 *        { action: "deletePos", pfs, adminKey }
 *        { action: "savePosBatch", items: [{ pfs, anello, lat, lng, note, tecnico, timestamp }] }  (importazione)
 *
 * Fogli (creati in automatico):
 *   Ribattiture   : PFS | SPLITTER | DATA | TECNICO | O1 PERMUTA | O1 ID | ... | O16 ID | FOTO | NOTE
 *   PFS_Posizioni : ANELLO | PFS | LAT | LNG | NOTE | TECNICO | DATA | FOTO | MAPPA
 *   Storico       : DATA | AZIONE | PFS | SPLITTER | TECNICO | DETTAGLIO
 *   Utenti        : EMAIL | NOME | STATO | RUOLO | ... | ULTIMO_ACCESSO | ... | SOCIETA | DISPOSITIVO (le password sono salvate solo come impronta con sale)
 *                   STATO: in attesa | attivo | bloccato | rifiutato — RUOLO: tecnico | admin | proprietario
 *                   Il proprietario può sempre correggere STATO e RUOLO anche a mano in questo foglio.
 *
 * Protezione (facoltativa ma consigliata), in Impostazioni progetto → Proprietà script:
 *   TEAM_KEY  = codice squadra: senza, nessuno può leggere o scrivere
 *   ADMIN_KEY = password admin: senza, nessuno può eliminare
 * Le foto finiscono nella cartella Drive "Fiber Tools Foto" (creata in automatico).
 */

const SCRIPT_VERSION = 42;
const N_OTTICI = 16;
const SH_RIB = 'Ribattiture', SH_POS = 'PFS_Posizioni', SH_CEN = 'Centrali', SH_FIX = 'Correzioni', SH_LOG = 'Storico';
const RIB_FOTO_COL = 4 + N_OTTICI * 2 + 1;   // colonna 37
const RIB_NOTE_COL = RIB_FOTO_COL + 1;        // colonna 38 (dalla v9)

const norm_ = v => String(v == null ? '' : v).trim().toUpperCase();
const json_ = obj => ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
const props_ = () => PropertiesService.getScriptProperties();

/* ------------------------------------------------------------------ fogli */
function sheet_(name, header) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold').setBackground('#e0f2fe');
    sh.setFrozenRows(1);
    // tutto come testo: "05" resta "05", un ID non diventa una data
    sh.getRange(1, 1, sh.getMaxRows(), header.length).setNumberFormat('@');
  }
  return sh;
}

function ribSheet_() {
  const header = ['PFS', 'SPLITTER', 'DATA', 'TECNICO'];
  for (let i = 1; i <= N_OTTICI; i++) header.push('O' + i + ' PERMUTA', 'O' + i + ' ID');
  header.push('FOTO', 'NOTE');
  const sh = sheet_(SH_RIB, header);
  // foglio creato dalla v2: aggiunge l'intestazione FOTO se manca
  if (!sh.getRange(1, RIB_FOTO_COL).getValue()) sh.getRange(1, RIB_FOTO_COL).setValue('FOTO').setFontWeight('bold').setBackground('#e0f2fe');
  // dalla v9: colonna NOTE (indirizzi, fibre tolte o staccate…)
  if (sh.getMaxColumns() < RIB_NOTE_COL) sh.insertColumnsAfter(sh.getMaxColumns(), RIB_NOTE_COL - sh.getMaxColumns());
  if (!sh.getRange(1, RIB_NOTE_COL).getValue()) {
    sh.getRange(1, RIB_NOTE_COL).setValue('NOTE').setFontWeight('bold').setBackground('#e0f2fe');
    sh.getRange(1, RIB_NOTE_COL, sh.getMaxRows(), 1).setNumberFormat('@').setWrap(true);
  }
  return sh;
}
const POS_HEADER = ['ANELLO', 'PFS', 'LAT', 'LNG', 'NOTE', 'TECNICO', 'DATA', 'FOTO', 'MAPPA', 'REV', 'VERIFICATA'];
const POS_REV_COL = 10;   // revisione della riga: serve ai telefoni per scaricare solo i PFS cambiati
const POS_VER_COL = 11;   // "20/11/2026 · MARIO ROSSI": posizione controllata sul campo con il GPS
const posSheet_ = () => sheet_(SH_POS, POS_HEADER);
/** Le centrali FiberCop stanno in un foglio a parte (archivio diviso per tipo). */
const cenSheet_ = () => sheet_(SH_CEN, POS_HEADER);
const isCenCode_ = (pfs, anello) => norm_(anello) === 'CEN' || /^CEN /.test(norm_(pfs));
const posSheetFor_ = (pfs, anello) => isCenCode_(pfs, anello) ? cenSheet_() : posSheet_();
const allPosSheets_ = () => [posSheet_(), cenSheet_()];
/** Trova un codice in tutto l'archivio: { sh, row, vals } oppure null. */
function findPosRow_(pfs) {
  pfs = norm_(pfs);
  const order = isCenCode_(pfs, '') ? [cenSheet_(), posSheet_()] : [posSheet_(), cenSheet_()];
  for (const sh of order) {
    const r = posIndex_(sh).idx[pfs];
    if (r) return { sh: sh, row: r, vals: sh.getRange(r, 1, 1, POS_VER_COL).getValues()[0] };
  }
  return null;
}
/** Indice codice PFS → riga del foglio, leggendo solo la colonna B (veloce anche con 100.000 righe). */
function posIndex_(sh) {
  const last = sh.getLastRow(), idx = {};
  if (last < 2) return { idx: idx, last: last };
  const col = sh.getRange(2, 2, last - 1, 1).getValues();
  for (let i = 0; i < col.length; i++) { const k = norm_(col[i][0]); if (k && idx[k] === undefined) idx[k] = i + 2; }
  return { idx: idx, last: last };
}
function ensureRevHeader_(sh) {
  if (sh.getLastColumn() < POS_REV_COL || String(sh.getRange(1, POS_REV_COL).getValue()) !== 'REV') sh.getRange(1, POS_REV_COL).setValue('REV');
  if (sh.getLastColumn() < POS_VER_COL || String(sh.getRange(1, POS_VER_COL).getValue()) !== 'VERIFICATA') sh.getRange(1, POS_VER_COL).setValue('VERIFICATA');
}
/** La prossima revisione per le posizioni (uguale per tutte le righe scritte in questa richiesta). */
function nextPosRev_() { const p = props_(); return Math.max(Date.now(), Number(p.getProperty('REV_POS') || 0) + 1); }
function posRow_(anello, pfs, lat, lng, note, tecnico, ts, fotoId, rev) {
  return [anello, pfs, lat.toFixed(6), lng.toFixed(6), String(note || ''), norm_(tecnico), String(ts || nowIt_()), fotoId || '',
    'https://www.google.com/maps/search/?api=1&query=' + lat.toFixed(6) + ',' + lng.toFixed(6), String(rev)];
}
/** Registra le eliminazioni (per la sincronizzazione leggera): ultime 3000. */
function logPosDeleted_(pfs, rev) {
  const p = props_();
  let list = []; try { list = JSON.parse(p.getProperty('POS_DEL') || '[]'); } catch (e) {}
  list.push([pfs, rev]);
  if (list.length > 800) { const cut = list.splice(0, list.length - 800); p.setProperty('POS_DEL_MIN', String(cut[cut.length - 1][1])); }
  p.setProperty('POS_DEL', JSON.stringify(list));
}
const logSheet_ = () => sheet_(SH_LOG, ['DATA', 'AZIONE', 'PFS', 'SPLITTER', 'TECNICO', 'DETTAGLIO']);

/**
 * Scrive righe SEMPRE come testo. Con le impostazioni italiane Fogli Google trasforma da solo
 * "40.855762" in un orario e "01E11" in un numero (1,00E+11): succede nelle righe oltre la 1000,
 * che non hanno il formato testo impostato alla creazione del foglio.
 */
function writeRows_(sh, row, values) {
  if (!values.length) return;
  const w = Math.max.apply(null, values.map(r => r.length));
  const tz = Session.getScriptTimeZone() || 'Europe/Rome';
  const data = values.map(r => {
    const o = r.map(v => v === null || v === undefined ? '' :
      Object.prototype.toString.call(v) === '[object Date]' ? Utilities.formatDate(v, tz, 'dd/MM/yyyy HH:mm') : String(v));
    while (o.length < w) o.push('');
    return o;
  });
  const rg = sh.getRange(row, 1, data.length, w);
  rg.setNumberFormat('@');
  rg.setValues(data);
}
/** Come appendRow, ma come testo. */
const appendText_ = (sh, row) => writeRows_(sh, sh.getLastRow() + 1, [row]);

function findRow_(values, match) {
  for (let r = 1; r < values.length; r++) if (match(values[r])) return r + 1;   // riga del foglio (1-based)
  return -1;
}

/** "dd/MM/yyyy HH:mm" → numero confrontabile (yyyyMMddHHmm); 0 se non leggibile. */
function itKey_(v) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(String(v || '').trim());
  if (!m) return 0;
  const pad = x => ('0' + (x || '0')).slice(-2);
  return Number(m[3] + pad(m[2]) + pad(m[1]) + pad(m[4]) + pad(m[5]));
}

function nowIt_() {
  return Utilities.formatDate(new Date(), 'Europe/Rome', 'dd/MM/yyyy HH:mm');
}

function log_(azione, pfs, splitter, tecnico, dettaglio) {
  appendText_(logSheet_(), [nowIt_(), azione, pfs, splitter || '', norm_(tecnico), String(dettaglio || '').slice(0, 1500)]);
  // notifiche sul telefono degli amministratori per le cose da decidere
  const P = PUSH_ADMIN_ACTIONS[azione];
  if (P) try { notifyAdmins_(P[0], azione === 'Correzione proposta' ? pfs + ' · ' + norm_(tecnico) : norm_(tecnico) + (dettaglio ? ' · ' + String(dettaglio).slice(0, 90) : ''), P[1]); } catch (e) {}
}

/* ------------------------------------------------------------------ sicurezza */
function teamOk_(key) {
  const k = props_().getProperty('TEAM_KEY');
  return !k || String(key || '') === k;
}

/* ------------------------------------------------------------------ account */
const SH_USERS = 'Utenti';
const U = { EMAIL: 0, NOME: 1, STATO: 2, RUOLO: 3, HASH: 4, SALT: 5, NEW_HASH: 6, NEW_SALT: 7, REG: 8, LAST: 9, BY: 10, SOC: 11, DEV: 12, DIDS: 13 };
const USER_COLS = 14;
const ROLE_LEVEL = { tecnico: 1, admin: 2, proprietario: 3 };
const TOKEN_DAYS = 180;
const USER_HEADER = ['EMAIL', 'NOME', 'STATO', 'RUOLO', 'HASH', 'SALT', 'NUOVA_PASSWORD_HASH', 'NUOVA_PASSWORD_SALT', 'REGISTRATO', 'ULTIMO_ACCESSO', 'APPROVATO_DA', 'SOCIETA', 'DISPOSITIVO', 'ID_DISPOSITIVI'];
function usersSheet_() {
  const sh = sheet_(SH_USERS, USER_HEADER);
  // fogli creati con versioni precedenti: aggiunge le intestazioni delle colonne nuove
  [[U.SOC, 'SOCIETA'], [U.DEV, 'DISPOSITIVO'], [U.DIDS, 'ID_DISPOSITIVI']].forEach(([c, name]) => {
    if (String(sh.getRange(1, c + 1).getValue()) !== name) {
      sh.getRange(1, c + 1).setValue(name).setFontWeight('bold').setBackground('#e0f2fe');
      sh.getRange(1, c + 1, sh.getMaxRows(), 1).setNumberFormat('@');
    }
  });
  return sh;
}
const normSoc_ = v => String(v == null ? '' : v).trim().replace(/\s+/g, ' ').toUpperCase();
/* Società scritte in modi diversi (COGEPA, CO.GE.PA SPA…) diventano un nome solo. */
const SOC_LEGAL_RE = /(^|[\s.,])(S\.?\s?R\.?\s?L\.?\s?S?|S\.?\s?P\.?\s?A|S\.?\s?N\.?\s?C|S\.?\s?A\.?\s?S|S\.?\s?O\.?\s?A)\.?(?=$|[\s.,])/g;
const SOC_ALIAS = { CIRCETITALIA: 'CIRCET', TECNOTELSYSTEM: 'TECNOTEL', BTT: 'BTTFIBER', OPENFIBERNETWORKSOLUTIONS: 'OFNS', FIBERTEACH: 'FIBERTECH', FEDFIBERDRIVE: 'FIBERDRIVE',
  LIBEROPROFESSIONISTA: 'ALTRO', ALTROLIBEROPROFESSIONISTA: 'ALTRO', AUTONOMO: 'ALTRO', PRIVATO: 'ALTRO', LIBERO: 'ALTRO' };
const SOC_DISPLAY = { ALTRO: 'ALTRO / LIBERO PROFESSIONISTA', OFNS: 'OFNS', TECNOTEL: 'TECNOTEL SYSTEM', BTTFIBER: 'BTT FIBER', OPENFIBER: 'OPEN FIBER', DOCOTEL: 'DO.CO.TEL',
  IRC: 'I.R.C.', FIBERDRIVE: 'FIBERDRIVE', FIBERTECH: 'FIBERTECH', COGEPA: 'COGEPA', CIRCET: 'CIRCET', SITE: 'SITE', SIETEL: 'SIETEL', MEDIASISTEM: 'MEDIASISTEM', PERFORDES: 'PERFORDES' };
function socClean_(v) {
  let s = normSoc_(v).replace(/_/g, ' ').replace(SOC_LEGAL_RE, '$1').replace(/\s+/g, ' ').replace(/[\s.,-]+$/, '').trim();
  if (/^[A-Z0-9]{4,}SRLS?$/.test(s)) s = s.replace(/SRLS?$/, '');
  return s;
}
function socKey_(v) { const k = socClean_(v).replace(/&/g, 'E').replace(/[^A-Z0-9]/g, ''); return SOC_ALIAS[k] || k; }
/** Società presenti: chiave -> { name, n (account attivi) }. Il nome è quello scritto più spesso. */
function companyIndex_(users) {
  const idx = {};
  users.rows.forEach(u => {
    const k = socKey_(u.row[U.SOC]); if (!k) return;
    const c = idx[k] = idx[k] || { n: 0, v: {} };
    const cl = socClean_(u.row[U.SOC]); c.v[cl] = (c.v[cl] || 0) + 1;
    if (stato_(u.row) === 'attivo') c.n++;
  });
  Object.keys(idx).forEach(k => { const v = idx[k].v; idx[k].name = SOC_DISPLAY[k] || Object.keys(v).sort((a, b) => v[b] - v[a] || a.length - b.length)[0]; });
  return idx;
}
function socCanon_(v, idx) { const k = socKey_(v); if (!k) return normSoc_(v); return idx[k] ? idx[k].name : (SOC_DISPLAY[k] || socClean_(v)); }
const SOC_KNOWN_MIN = 2;   // una società è "conosciuta" con almeno 2 account attivi
const socKnown_ = (v, idx) => { const k = socKey_(v); return !!k && k !== 'ALTRO' && !!idx[k] && idx[k].n >= SOC_KNOWN_MIN; };
/** Elenco pubblico delle società conosciute (per la scelta in registrazione). */
function companies_() {
  const c = CacheService.getScriptCache(), v = c.get('societa');
  if (v) return JSON.parse(v);
  const idx = companyIndex_(readUsers_());
  const out = { status: 'success', societa: Object.keys(idx).filter(k => k !== 'ALTRO' && idx[k].n >= SOC_KNOWN_MIN).map(k => idx[k].name).sort() };
  c.put('societa', JSON.stringify(out), 600);
  return out;
}
/** Da eseguire dall'editor: riscrive le società degli account con il nome uniforme. */
function pulisciSocieta() {
  const users = readUsers_(), idx = companyIndex_(users);
  let n = 0;
  const col = users.sh.getRange(2, U.SOC + 1, users.sh.getLastRow() - 1, 1).getValues();
  users.rows.forEach(u => {
    const old = String(u.row[U.SOC] || ''), nu = socCanon_(old, idx);
    if (nu && nu !== old) { col[u.rowNum - 2][0] = nu; n++; }
  });
  users.sh.getRange(2, U.SOC + 1, col.length, 1).setNumberFormat('@').setValues(col);
  CacheService.getScriptCache().remove('societa');
  log_('Società uniformate', 'ACCOUNT', '', 'SCRIPT', n + ' account aggiornati, ' + Object.keys(idx).length + ' società');
  Logger.log(n + ' account aggiornati. Società: ' + Object.keys(idx).map(k => idx[k].name + ' (' + idx[k].n + ')').sort().join(', '));
}
const normEmail_ = v => String(v == null ? '' : v).trim().toLowerCase();
const err_ = (code, message, extra) => Object.assign({ status: 'error', code: code, message: message }, extra || {});

function secret_() {
  const p = props_();
  let s = p.getProperty('AUTH_SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('AUTH_SECRET', s); }
  return s;
}
const b64_ = bytes => Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
function unb64_(str) { let s = String(str || ''); while (s.length % 4) s += '='; return Utilities.newBlob(Utilities.base64DecodeWebSafe(s)).getDataAsString(); }
const newSalt_ = () => Utilities.getUuid().replace(/-/g, '');

/** Impronta della password: HMAC-SHA256 ripetuto, con sale personale. */
function hashPwd_(pwd, salt) {
  const key = Utilities.newBlob('fibertools:' + salt).getBytes();
  let h = Utilities.computeHmacSha256Signature(Utilities.newBlob(String(pwd)).getBytes(), key);
  for (let i = 0; i < 400; i++) h = Utilities.computeHmacSha256Signature(h, key);
  return b64_(h);
}

function readUsers_() {
  const sh = usersSheet_();
  const values = sh.getDataRange().getValues();
  const rows = [];
  for (let r = 1; r < values.length; r++) {
    const row = values[r].slice(0, USER_COLS);
    while (row.length < USER_COLS) row.push('');
    if (normEmail_(row[U.EMAIL])) rows.push({ rowNum: r + 1, row: row });
  }
  return { sh: sh, rows: rows };
}
/** Numero di account attivi (contatore pubblico in home): solo il totale, nessun dato personale. Tenuto in cache 5 minuti. */
function activeUsersCount_() {
  const c = CacheService.getScriptCache(), v = c.get('n_utenti');
  if (v) return Number(v);
  const n = readUsers_().rows.filter(u => stato_(u.row) === 'attivo').length;
  c.put('n_utenti', String(n), 300);
  return n;
}
const findUser_ = (users, email) => users.rows.find(u => normEmail_(u.row[U.EMAIL]) === email) || null;
const writeUser_ = (users, u) => writeRows_(users.sh, u.rowNum, [u.row.slice(0, USER_COLS)]);
const stato_ = row => String(row[U.STATO] || '').trim().toLowerCase();
const ruolo_ = row => { const r = String(row[U.RUOLO] || '').trim().toLowerCase(); return ROLE_LEVEL[r] ? r : 'tecnico'; };
const publicUser_ = (row, kv) => ({ email: normEmail_(row[U.EMAIL]), nome: String(row[U.NOME] || ''), societa: String(row[U.SOC] || ''), stato: stato_(row), ruolo: ruolo_(row), popRis: popRisOk_(row, kv) });

function makeToken_(row) {
  const exp = Date.now() + TOKEN_DAYS * 86400000;
  const payload = normEmail_(row[U.EMAIL]) + '|' + exp + '|' + String(row[U.SALT]).slice(0, 8);
  const sig = b64_(Utilities.computeHmacSha256Signature(payload, secret_()));
  return b64_(Utilities.newBlob(payload).getBytes()) + '.' + sig;
}

/** Verifica il token e restituisce l'utente, oppure un errore. Lo stato e il ruolo vengono riletti ogni volta dal foglio. */
function authUser_(token, minLevel) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return { error: err_('login', 'Accedi con il tuo account per continuare') };
  let payload;
  try { payload = unb64_(parts[0]); } catch (e) { return { error: err_('login', 'Sessione non valida: accedi di nuovo') }; }
  if (b64_(Utilities.computeHmacSha256Signature(payload, secret_())) !== parts[1]) return { error: err_('login', 'Sessione non valida: accedi di nuovo') };
  const [email, exp, saltPart] = payload.split('|');
  if (!(Number(exp) > Date.now())) return { error: err_('login', 'Sessione scaduta: accedi di nuovo') };
  const users = readUsers_();
  const u = findUser_(users, email);
  if (!u || String(u.row[U.SALT]).slice(0, 8) !== saltPart) return { error: err_('login', 'Sessione non valida: accedi di nuovo') };
  const st = stato_(u.row);
  if (st === 'in attesa') return { error: err_('pending', 'Il tuo account è in attesa di approvazione') };
  if (st !== 'attivo') return { error: err_('blocked', blockedMsg_(email)) };
  if (ROLE_LEVEL[ruolo_(u.row)] < (minLevel || 1)) return { error: err_('forbidden', 'Operazione riservata agli amministratori') };
  if (countRequest_(u, users)) return { error: err_('blocked', blockedMsg_(email)) };
  return { user: u, users: users };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function register_(b) {
  const email = normEmail_(b.email), nome = String(b.nome || '').trim().replace(/\s+/g, ' ').toUpperCase(), pwd = String(b.password || '');
  let societa = normSoc_(b.societa);
  if (!EMAIL_RE.test(email)) return err_('input', 'Email non valida');
  if (nome.length < 2 || nome.length > 60) return err_('input', 'Inserisci nome e cognome');
  if (societa.length < 2 || societa.length > 60) return err_('input', 'Indica la società per cui lavori');
  if (pwd.length < 8) return err_('input', 'La password deve avere almeno 8 caratteri');
  const users = readUsers_();
  societa = socCanon_(societa, companyIndex_(users));
  const salt = newSalt_(), hash = hashPwd_(pwd, salt), now = nowIt_();
  const ex = findUser_(users, email);
  if (!users.rows.length) {
    // il primo account registrato è il proprietario dell'app
    const row = [email, nome, 'attivo', 'proprietario', hash, salt, '', '', now, now, 'PRIMO ACCOUNT', societa];
    appendText_(users.sh, row);
    log_('Account creato', 'ACCOUNT', email, nome, 'Proprietario dell’app');
    return { status: 'success', stato: 'attivo', token: makeToken_(row), user: publicUser_(row) };
  }
  if (ex) {
    const st = stato_(ex.row);
    if (st === 'bloccato') return err_('blocked', blockedMsg_(email));
    if (st === 'attivo') {
      // password dimenticata: la nuova password si attiva dopo l'approvazione, quella vecchia resta valida
      ex.row[U.NEW_HASH] = hash; ex.row[U.NEW_SALT] = salt;
      if (!ex.row[U.SOC]) ex.row[U.SOC] = societa;
      writeUser_(users, ex);
      log_('Richiesta nuova password', 'ACCOUNT', email, ex.row[U.NOME], '');
      return { status: 'success', stato: 'password in attesa' };
    }
    if (st === 'da verificare') {
      // registrazione ripetuta prima di aver inserito il codice: aggiorna i dati e manda un codice nuovo
      ex.row[U.NOME] = nome; ex.row[U.SOC] = societa; ex.row[U.HASH] = hash; ex.row[U.SALT] = salt; ex.row[U.REG] = now;
      writeUser_(users, ex);
      const sent = sendVerifyCode_(email, nome, true);
      if (sent.ok) return { status: 'success', stato: 'da verificare', email: email };
      ex.row[U.STATO] = 'in attesa'; writeUser_(users, ex);
      log_('Richiesta di accesso', 'ACCOUNT', email, nome, societa + ' · email non inviata, serve l’approvazione');
      return { status: 'success', stato: 'in attesa' };
    }
    ex.row[U.NOME] = nome; ex.row[U.SOC] = societa; ex.row[U.STATO] = 'in attesa'; ex.row[U.HASH] = hash; ex.row[U.SALT] = salt; ex.row[U.REG] = now;
    writeUser_(users, ex);
    log_('Richiesta di accesso', 'ACCOUNT', email, nome, 'Ripresentata');
    return { status: 'success', stato: 'in attesa' };
  }
  // nuovo iscritto: verifica dell'email con un codice; se l'email non parte, resta l'approvazione manuale di prima
  const sent = sendVerifyCode_(email, nome, true);
  appendText_(users.sh, [email, nome, sent.ok ? 'da verificare' : 'in attesa', 'tecnico', hash, salt, '', '', now, '', '', societa]);
  log_(sent.ok ? 'Registrazione: email da verificare' : 'Richiesta di accesso', 'ACCOUNT', email, nome, societa + (sent.ok ? '' : ' · email non inviata, serve l’approvazione'));
  return sent.ok ? { status: 'success', stato: 'da verificare', email: email } : { status: 'success', stato: 'in attesa' };
}

/* ------------------------------------------------------------------ verifica email dei nuovi iscritti */
const VERIFY_TTL = 15 * 60, VERIFY_MAX_TRIES = 5;
const codeHash_ = (email, code) => b64_(Utilities.computeHmacSha256Signature(Utilities.newBlob(email + ':' + code).getBytes(), Utilities.newBlob(secret_()).getBytes()));
function newCode_() { const hex = Utilities.getUuid().replace(/-/g, ''); return String(parseInt(hex.slice(0, 12), 16) % 1000000).padStart(6, '0'); }
/* Trattamento dei dati: riportato in fondo alle email agli utenti */
const PRIVACY_URL = 'https://napoltano.github.io/fiber-tools/privacy.html';
const PRIVACY_TEXT = 'I tuoi dati sono al sicuro: email, nome e dati dell’account non vengono venduti né ceduti a terzi e la password è salvata cifrata (nessuno può leggerla, nemmeno chi gestisce l’app). Li usiamo solo per far funzionare Fiber Tools.';
const PRIVACY_HTML = '<div style="margin-top:18px;padding:12px 14px;border-radius:10px;background:#f0fdf4;border:1px solid #bbf7d0;color:#14532d;font-size:13px;line-height:1.5">'
  + '<b>🔒 I tuoi dati sono al sicuro.</b> Email, nome e dati dell’account non vengono venduti né ceduti a terzi e la password è salvata cifrata: nessuno può leggerla, nemmeno chi gestisce l’app. '
  + '<a href="' + PRIVACY_URL + '" style="color:#15803d;font-weight:bold">Leggi l’informativa completa</a></div>';

/** Manda il codice di verifica (al massimo uno al minuto per indirizzo, salvo force). */
function sendVerifyCode_(email, nome, force) {
  const cache = CacheService.getScriptCache(), rl = 'vsent_' + email;
  if (!force && cache.get(rl)) return { ok: false, wait: true };
  const code = newCode_();
  try {
    MailApp.sendEmail({
      to: email, name: 'Fiber Tools', subject: 'Fiber Tools – il tuo codice di verifica: ' + code,
      body: 'Ciao ' + (nome || '') + ',\n\nil tuo codice per attivare l’account Fiber Tools è: ' + code + '\n\nInseriscilo nell’app entro 15 minuti. Se non ti sei registrato tu, ignora questa email.\n\n' + PRIVACY_TEXT + '\nInformativa completa: ' + PRIVACY_URL,
      htmlBody: '<div style="font-family:Arial,sans-serif;font-size:15px;color:#0f172a">Ciao ' + String(nome || '').replace(/[<>&]/g, '') + ',<br><br>il tuo codice per attivare l’account <b>Fiber Tools</b> è:<div style="font-size:30px;font-weight:bold;letter-spacing:6px;margin:16px 0;color:#1d4ed8">' + code + '</div>Inseriscilo nell’app entro 15 minuti.<br><br><span style="color:#64748b;font-size:13px">Se non ti sei registrato tu, ignora questa email.</span>' + PRIVACY_HTML + '</div>'
    });
  } catch (e) {
    log_('Email di verifica non inviata', 'ACCOUNT', email, nome, String(e).slice(0, 200));
    return { ok: false, error: String(e) };
  }
  cache.put('vcode_' + email, JSON.stringify({ h: codeHash_(email, code), t: 0 }), VERIFY_TTL);
  cache.put(rl, '1', 60);
  return { ok: true };
}
function verifyEmail_(b) {
  const email = normEmail_(b.email), code = String(b.code || '').replace(/\D/g, '');
  const users = readUsers_(), u = findUser_(users, email);
  if (!u) return err_('code', 'Codice non valido');
  const st = stato_(u.row);
  if (st === 'attivo') return err_('done', 'Email già verificata: accedi con email e password');
  if (st !== 'da verificare') return err_('blocked', 'Questo account non può essere attivato con il codice');
  const cache = CacheService.getScriptCache(), ck = 'vcode_' + email;
  let v = null; try { v = JSON.parse(cache.get(ck) || 'null'); } catch (e) {}
  if (!v) return err_('expired', 'Codice scaduto: chiedine uno nuovo');
  if (v.t >= VERIFY_MAX_TRIES) return err_('locked', 'Troppi tentativi sbagliati: chiedi un codice nuovo');
  if (code.length !== 6 || codeHash_(email, code) !== v.h) {
    v.t++; cache.put(ck, JSON.stringify(v), VERIFY_TTL);
    return err_('code', v.t >= VERIFY_MAX_TRIES ? 'Codice errato. Troppi tentativi: chiedi un codice nuovo' : 'Codice errato: controlla l’email e riprova');
  }
  cache.remove(ck);
  const now = nowIt_();
  if (!socKnown_(u.row[U.SOC], companyIndex_(users))) {
    // società nuova o "altro": l'email è verificata ma l'accesso ai dati lo decide un amministratore
    u.row[U.STATO] = 'in attesa'; u.row[U.BY] = ''; u.row[U.DEV] = cleanDev_(b.device) || '';
    writeUser_(users, u);
    log_('Richiesta di accesso', 'ACCOUNT', email, u.row[U.NOME], String(u.row[U.SOC] || '') + ' · email verificata, società da approvare');
    return { status: 'success', stato: 'in attesa', message: 'Email verificata. La tua società non è ancora tra quelle conosciute: un amministratore approverà l’accesso a breve.' };
  }
  u.row[U.STATO] = 'attivo'; u.row[U.BY] = 'EMAIL VERIFICATA'; u.row[U.LAST] = now; u.row[U.DEV] = cleanDev_(b.device) || '';
  writeUser_(users, u);
  cache.remove('n_utenti');
  log_('Email verificata', 'ACCOUNT', email, u.row[U.NOME], 'Accesso attivato automaticamente');
  return { status: 'success', token: makeToken_(u.row), user: publicUser_(u.row) };
}
function resendCode_(b) {
  const email = normEmail_(b.email);
  const users = readUsers_(), u = findUser_(users, email);
  if (!u || stato_(u.row) !== 'da verificare') return { status: 'success' };   // non rivela se l'email esiste
  const r = sendVerifyCode_(email, u.row[U.NOME], false);
  if (r.wait) return err_('wait', 'Hai appena ricevuto un codice: aspetta un minuto prima di chiederne un altro');
  if (!r.ok) return err_('mail', 'Non è stato possibile inviare l’email: riprova più tardi');
  return { status: 'success' };
}
/** Da eseguire una volta dall'editor: autorizza lo script a inviare le email con i codici. */
function autorizzaEmail() {
  Logger.log('Email rimanenti oggi: ' + MailApp.getRemainingDailyQuota());
}

function login_(b) {
  const email = normEmail_(b.email), pwd = String(b.password || '');
  const cache = CacheService.getScriptCache(), ck = 'fail_' + email;
  const fails = Number(cache.get(ck) || 0);
  if (fails >= 8) return err_('locked', 'Troppi tentativi sbagliati: riprova tra 15 minuti');
  const users = readUsers_();
  const u = findUser_(users, email);
  if (!u || hashPwd_(pwd, u.row[U.SALT]) !== String(u.row[U.HASH])) {
    cache.put(ck, String(fails + 1), 900);
    return err_('credentials', 'Email o password errate');
  }
  cache.remove(ck);
  const st = stato_(u.row);
  if (st === 'in attesa') return err_('pending', 'Il tuo account è in attesa di approvazione da parte di un amministratore');
  if (st === 'da verificare') {
    const r = sendVerifyCode_(email, u.row[U.NOME], false);
    return { status: 'error', code: 'verify', email: email, sent: !!r.ok, message: 'Conferma la tua email: inserisci il codice che ti abbiamo mandato' };
  }
  if (st === 'bloccato') return err_('blocked', blockedMsg_(email));
  if (st !== 'attivo') return err_('rejected', 'Il tuo account non è attivo: contatta il responsabile');
  u.row[U.LAST] = nowIt_(); u.row[U.DEV] = cleanDev_(b.device) || u.row[U.DEV] || ''; writeUser_(users, u);
  return { status: 'success', token: makeToken_(u.row), user: publicUser_(u.row) };
}

const pendingCount_ = users => users.rows.filter(u => stato_(u.row) === 'in attesa' || (stato_(u.row) === 'attivo' && u.row[U.NEW_HASH])).length;

/* ------------------------------------------------------------------ ultimo accesso */
const cleanDev_ = v => String(v || '').replace(/[^\w ·.,()\/-]/g, '').trim().slice(0, 60);
/** Data "dd/MM/yyyy HH:mm" (o Date) -> millisecondi; 0 se vuota. */
function itMs_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return v.getTime();
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(String(v || ''));
  return m ? new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)).getTime() : 0;
}
/** Aggiorna ultimo accesso e dispositivo; scrive sul foglio al massimo ogni 10 minuti per utente. */
const DEV_ALERT = 2, DL_ALERT = 2;   // avvisi agli amministratori: 3 dispositivi, 3 archivi completi in poche ore (il blocco scatta al successivo)

/* ------------------------------------------------------------------ blocco automatico per uso anomalo
   Soglie ben oltre l'uso normale; mai per amministratori e proprietario; dopo una riattivazione
   manuale l'account è escluso dal blocco automatico per 30 giorni. */
const DEV_BLOCK = 4;        // dispositivi diversi negli ultimi 30 giorni (credenziali condivise)
const DL_BLOCK = 4;         // archivi completi delle posizioni scaricati in 6 ore (copia massiva)
const RATE_BLOCK = 600;     // richieste in 10 minuti (programma automatico)
const AB_GRACE_DAYS = 30;
const CONTACT_EMAIL = 'marigliano.lavoro@gmail.com';
const TERMS_URL = 'https://napoltano.github.io/fiber-tools/terms.html';
const AB_REASONS = {
  dev: { short: 'accesso da troppi dispositivi diversi',
    long: n => 'Il tuo account è stato usato da ' + n + ' dispositivi diversi negli ultimi 30 giorni. Di solito succede quando le credenziali vengono date ad altre persone, cosa che i Termini d’uso non consentono: l’account è personale.' },
  dl: { short: 'troppi scaricamenti completi dell’archivio',
    long: n => 'L’archivio completo delle posizioni è stato scaricato ' + n + ' volte in poche ore. È il comportamento tipico di una copia massiva dei dati, che i Termini d’uso non consentono.' },
  rate: { short: 'troppe richieste in pochi minuti',
    long: n => 'Dal tuo account sono arrivate ' + n + ' richieste in 10 minuti, molte più di quelle di un uso normale dell’app. Può indicare un programma automatico che legge i dati.' }
};
function blockedMsg_(email) {
  const why = kvGet_('ab_why_' + normEmail_(email));
  return why ? 'Account bloccato automaticamente da Fiber Tools per uso anomalo (' + why + '). Ti abbiamo inviato un’email con i dettagli: puoi chiedere lo sblocco da qui o rispondendo all’email.'
    : 'Il tuo account non è attivo: contatta il responsabile';
}
/** Conta le richieste di un tecnico; true se ha appena superato la soglia ed è stato bloccato. */
function countRequest_(u, users) {
  try {
    if (ROLE_LEVEL[ruolo_(u.row)] >= 2) return false;
    const email = normEmail_(u.row[U.EMAIL]), cache = CacheService.getScriptCache();
    const k = 'rq_' + email + '_' + Math.floor(Date.now() / 600000);
    const n = Number(cache.get(k) || 0) + 1;
    cache.put(k, String(n), 900);
    return n >= RATE_BLOCK && autoBlock_(email, 'rate', n);
  } catch (e) { return false; }
}
/** Blocca l'account, avvisa gli amministratori e manda all'utente l'email con il motivo. */
function autoBlock_(email, kind, n) {
  email = normEmail_(email);
  const lock = LockService.getScriptLock(), had = lock.hasLock();
  if (!had && !lock.tryLock(15000)) return false;
  try {
    const p = props_(), users = readUsers_(), u = findUser_(users, email);
    if (!u || stato_(u.row) !== 'attivo') return false;
    const nome = String(u.row[U.NOME] || email), r = AB_REASONS[kind], why = r.long(n);
    if (ROLE_LEVEL[ruolo_(u.row)] >= 2) {   // amministratori: solo avviso
      log_('Uso anomalo', 'ACCOUNT', email, nome, why + ' (account amministratore: non bloccato)');
      return false;
    }
    const ok = Number(kvGet_('ab_ok_' + email) || 0);
    if (ok && Date.now() - ok < AB_GRACE_DAYS * 864e5) {
      const cache = CacheService.getScriptCache();
      if (!cache.get('alert_ab_' + email)) { cache.put('alert_ab_' + email, '1', 21600); log_('Uso anomalo', 'ACCOUNT', email, nome, why + ' (riattivato da poco: non bloccato)'); }
      return false;
    }
    u.row[U.STATO] = 'bloccato';
    writeUser_(users, u);
    kvSet_('ab_why_' + email, r.short);
    kvSet_('ab_long_' + email, why);
    kvDel_('appeal_' + email);
    log_('Uso anomalo', 'ACCOUNT', email, nome, 'Bloccato automaticamente: ' + why);
    sendBlockMail_(email, nome, why);
    return true;
  } catch (e) {
    return false;
  } finally { if (!had) lock.releaseLock(); }
}
function sendBlockMail_(email, nome, why) {
  const when = nowIt_(), esc = x => String(x || '').replace(/[<>&]/g, '');
  try {
    MailApp.sendEmail({
      to: email, name: 'Fiber Tools', replyTo: CONTACT_EMAIL,
      subject: 'Fiber Tools – account sospeso per uso anomalo',
      body: 'Ciao ' + nome + ',\n\nil tuo account Fiber Tools (' + email + ') è stato sospeso automaticamente il ' + when + '.\n\n'
        + 'Motivo: ' + why + '\n\n'
        + 'Cosa significa: finché un amministratore non riattiva l’account non puoi vedere né salvare i dati condivisi. Quello che hai inserito resta al sicuro.\n\n'
        + 'Se è un errore (per esempio hai cambiato telefono o reinstallato l’app più volte), rispondi a questa email spiegando cosa è successo: verifichiamo e riattiviamo l’account.\n\n'
        + 'Termini d’uso: ' + TERMS_URL + '\n\n' + PRIVACY_TEXT + '\nInformativa completa: ' + PRIVACY_URL + '\n\n— Fiber Tools',
      htmlBody: '<div style="font-family:Arial,sans-serif;font-size:15px;color:#0f172a;line-height:1.5">Ciao ' + esc(nome) + ',<br><br>'
        + 'il tuo account <b>Fiber Tools</b> (' + esc(email) + ') è stato <b>sospeso automaticamente</b> il ' + esc(when) + '.'
        + '<div style="margin:16px 0;padding:12px 14px;border-radius:10px;background:#fef2f2;border:1px solid #fecaca;color:#7f1d1d"><b>Motivo</b><br>' + esc(why) + '</div>'
        + '<b>Cosa significa</b><br>Finché un amministratore non riattiva l’account non puoi vedere né salvare i dati condivisi. Quello che hai inserito resta al sicuro.<br><br>'
        + '<b>È un errore?</b><br>Per esempio hai cambiato telefono o reinstallato l’app più volte: <b>rispondi a questa email</b> spiegando cosa è successo. Verifichiamo e riattiviamo l’account.<br><br>'
        + '<span style="color:#64748b;font-size:13px">Il blocco è previsto dai <a href="' + TERMS_URL + '" style="color:#1d4ed8">Termini d’uso</a> (punto 6) per proteggere i dati di tutti.</span>'
        + PRIVACY_HTML + '<br><span style="color:#64748b;font-size:13px">— Fiber Tools</span></div>'
    });
  } catch (e) { log_('Email di blocco non inviata', 'ACCOUNT', email, nome, String(e).slice(0, 200)); }
}

/* ------------------------------------------------------------------ richiesta di sblocco
   Chi è bloccato scrive perché va riattivato: arriva un'email al titolare (risposta diretta all'utente)
   e una notifica agli amministratori; la richiesta si vede anche in Gestione utenti. */
const APPEAL_WAIT_H = 12;
function appeal_(b) {
  let u = null;
  const users = readUsers_();
  if (b.token) {
    const parts = String(b.token).split('.');
    if (parts.length === 2) {
      try {
        const payload = unb64_(parts[0]);
        if (b64_(Utilities.computeHmacSha256Signature(payload, secret_())) === parts[1]) {
          const [em, , saltPart] = payload.split('|');
          const x = findUser_(users, em);
          if (x && String(x.row[U.SALT]).slice(0, 8) === saltPart) u = x;
        }
      } catch (e) {}
    }
  }
  if (!u && b.email) {
    const em = normEmail_(b.email), cache = CacheService.getScriptCache(), ck = 'fail_' + em, fails = Number(cache.get(ck) || 0);
    if (fails >= 8) return err_('input', 'Troppi tentativi sbagliati: riprova tra 15 minuti');
    const x = findUser_(users, em);
    if (x && hashPwd_(String(b.password || ''), x.row[U.SALT]) === String(x.row[U.HASH])) u = x;
    else cache.put(ck, String(fails + 1), 900);
  }
  if (!u) return err_('input', 'Email o password non corrette');
  const email = normEmail_(u.row[U.EMAIL]), nome = String(u.row[U.NOME] || email);
  if (stato_(u.row) !== 'bloccato') return err_('input', 'Il tuo account non è bloccato: prova ad accedere di nuovo');
  const testo = String(b.testo || '').replace(/\s+\n/g, '\n').trim().slice(0, 1500);
  if (testo.length < 20) return err_('input', 'Spiega in qualche riga cosa è successo (almeno 20 caratteri)');
  const p = props_();
  let prev = null; try { prev = JSON.parse(kvGet_('appeal_' + email) || 'null'); } catch (e) {}
  if (prev && Date.now() - prev.ms < APPEAL_WAIT_H * 3600e3) return err_('input', 'Hai già inviato una richiesta: ti risponderemo via email. Puoi inviarne un’altra tra qualche ora.');
  const why = kvGet_('ab_long_' + email) || (kvGet_('ab_why_' + email) ? 'Blocco automatico: ' + kvGet_('ab_why_' + email) : 'Bloccato a mano da un amministratore');
  let dids = []; try { dids = JSON.parse(u.row[U.DIDS] || '[]'); } catch (e) {}
  const nDev = dids.filter(x => (Date.now() - itMs_(x[1])) < 30 * 864e5).length;
  const when = nowIt_(), esc = x => String(x || '').replace(/[<>&]/g, '');
  const info = [['Nome', nome], ['Email', email], ['Società', u.row[U.SOC] || '—'], ['Ruolo', ruolo_(u.row)], ['Registrato', u.row[U.REG] || '—'],
    ['Ultimo accesso', u.row[U.LAST] || '—'], ['Ultimo dispositivo', u.row[U.DEV] || '—'], ['Dispositivi negli ultimi 30 giorni', String(nDev)]];
  const APP_USERS = 'https://napoltano.github.io/fiber-tools/#utenti';
  try {
    MailApp.sendEmail({
      to: CONTACT_EMAIL, name: 'Fiber Tools', replyTo: email,
      subject: 'Fiber Tools – richiesta di sblocco: ' + nome + (u.row[U.SOC] ? ' (' + u.row[U.SOC] + ')' : ''),
      body: nome + ' chiede di riattivare il suo account Fiber Tools.\n\nMOTIVO DEL BLOCCO\n' + why + '\n\nLA SUA SPIEGAZIONE\n' + testo + '\n\nDATI DELL’ACCOUNT\n'
        + info.map(x => x[0] + ': ' + x[1]).join('\n') + '\n\nPer sbloccarlo: Fiber Tools → Il mio account → Gestione utenti → Riattiva\n' + APP_USERS
        + '\nPer rispondergli, rispondi a questa email.\n\nRichiesta inviata il ' + when + '.',
      htmlBody: '<div style="font-family:Arial,sans-serif;font-size:15px;color:#0f172a;line-height:1.5"><b>' + esc(nome) + '</b> chiede di riattivare il suo account Fiber Tools.'
        + '<div style="margin:14px 0;padding:12px 14px;border-radius:10px;background:#fef2f2;border:1px solid #fecaca;color:#7f1d1d"><b>Motivo del blocco</b><br>' + esc(why) + '</div>'
        + '<div style="margin:14px 0;padding:12px 14px;border-radius:10px;background:#eff6ff;border:1px solid #bfdbfe;color:#1e3a8a"><b>La sua spiegazione</b><br>' + esc(testo).replace(/\n/g, '<br>') + '</div>'
        + '<table style="border-collapse:collapse;font-size:14px">' + info.map(x => '<tr><td style="padding:3px 12px 3px 0;color:#64748b">' + esc(x[0]) + '</td><td style="padding:3px 0"><b>' + esc(x[1]) + '</b></td></tr>').join('') + '</table>'
        + '<p style="margin:18px 0 8px"><a href="' + APP_USERS + '" style="display:inline-block;background:#16a34a;color:#fff;text-decoration:none;font-weight:bold;padding:11px 18px;border-radius:10px">Apri Gestione utenti per riattivarlo</a></p>'
        + '<span style="color:#64748b;font-size:13px">Per rispondergli basta rispondere a questa email. Richiesta inviata il ' + esc(when) + '.</span></div>'
    });
  } catch (e) {
    log_('Email di richiesta sblocco non inviata', 'ACCOUNT', email, nome, String(e).slice(0, 200));
    return err_('input', 'Invio non riuscito: riprova più tardi o scrivi a ' + CONTACT_EMAIL);
  }
  kvSet_('appeal_' + email, JSON.stringify({ ms: Date.now(), data: when, testo: testo.slice(0, 600) }));
  log_('Richiesta di sblocco', 'ACCOUNT', email, nome, testo.slice(0, 300));
  return { status: 'success' };
}
/** Dispositivi fisici usati negli ultimi 30 giorni. Lo stesso telefono può avere più codici (un altro browser,
    l'app sulla Home dell'iPhone, dati cancellati): i codici con la stessa impronta del telefono contano una volta sola. */
function recentDevices_(dids) {
  const g = {};
  dids.forEach(x => {
    const ms = itMs_(x[1]); if (!(Date.now() - ms < 30 * 864e5)) return;
    const k = x[2] || x[0];
    if (!g[k] || g[k] < ms) g[k] = ms;
  });
  return Object.keys(g).map(k => ({ key: k, last: g[k] }));
}
function touch_(a, device, did, sig) {
  try {
    const dev = cleanDev_(device), row = a.user.row, email = normEmail_(row[U.EMAIL]);
    did = String(did || '').replace(/[^\w-]/g, '').slice(0, 24);
    sig = /^[a-z0-9]{6,16}$/.test(String(sig || '')) ? String(sig) : '';
    let dids = []; try { dids = JSON.parse(row[U.DIDS] || '[]'); } catch (e) {}
    const prev = dids.find(x => x[0] === did);
    const newDid = did && !prev;
    const sigNew = !!(sig && prev && prev[2] !== sig);
    // telefono nuovo solo se né il codice né l'impronta erano già noti
    const newDevice = newDid && !(sig && dids.some(x => x[2] === sig));
    const cache = CacheService.getScriptCache(), ck = 'seen_' + email;
    if (cache.get(ck) && (!dev || dev === String(row[U.DEV] || '')) && !newDid && !sigNew) return;
    const today = nowIt_().slice(0, 10);
    if (did) { dids = dids.filter(x => x[0] !== did); dids.push(sig ? [did, today, sig] : (prev && prev[2] ? [did, today, prev[2]] : [did, today])); dids = dids.slice(-40); row[U.DIDS] = JSON.stringify(dids); }
    row[U.LAST] = nowIt_(); if (dev) row[U.DEV] = dev;
    writeUser_(a.users, a.user);
    cache.put(ck, '1', 600);
    // dispositivi usati negli ultimi 30 giorni
    const recent = recentDevices_(dids).length;
    const newDid_ = newDevice;
    if (newDid_ && recent >= DEV_BLOCK && !kvGet_('ab_free_' + email)) return autoBlock_(email, 'dev', recent);
    else if (newDid_ && recent > DEV_ALERT && !cache.get('alert_dev_' + email)) {
      cache.put('alert_dev_' + email, '1', 21600);
      log_('Uso anomalo', 'ACCOUNT', email, row[U.NOME], 'Account usato da ' + recent + ' dispositivi diversi in 30 giorni');
    }
  } catch (e) { /* l'ultimo accesso non deve mai bloccare l'app */ }
}
/** Conta gli archivi completi scaricati: un account che li scarica di continuo potrebbe copiare i dati. */
function countFullDownload_(a) {
  try {
    const row = a.user.row, email = normEmail_(row[U.EMAIL]), cache = CacheService.getScriptCache(), k = 'dl_' + email;
    const n = Number(cache.get(k) || 0) + 1;
    cache.put(k, String(n), 21600);
    if (n >= DL_BLOCK) autoBlock_(email, 'dl', n);
    else if (n > DL_ALERT && !cache.get('alert_dl_' + email)) {
      cache.put('alert_dl_' + email, '1', 21600);
      log_('Uso anomalo', 'ACCOUNT', email, row[U.NOME], 'Archivio completo delle posizioni scaricato ' + n + ' volte in poche ore');
    }
  } catch (e) {}
}

function me_(b) {
  const a = authUser_(b.token, 1);
  if (a.error) return a.error;
  if (touch_(a, b.device, b.did, b.dsig) === true) return err_('blocked', blockedMsg_(a.user.row[U.EMAIL]));
  const res = { status: 'success', user: publicUser_(a.user.row), version: SCRIPT_VERSION };
  if (quizSeen_(normEmail_(a.user.row[U.EMAIL]), b.did, b.dsig, b.device)) res.esameAltrove = true;
  if (ROLE_LEVEL[res.user.ruolo] >= 2) { res.pendingCount = pendingCount_(a.users); res.pendingFixes = pendingFixes_(); }
  const w = devWarn_(a.user.row);
  if (w) res.avviso = w;
  return res;
}
/** Dispositivi usati negli ultimi 30 giorni e in totale (ultimi 40 ricordati). */
function devCounts_(row) {
  let dids = []; try { dids = JSON.parse(row[U.DIDS] || '[]'); } catch (e) {}
  return { d30: recentDevices_(dids).length, tot: new Set(dids.map(x => x[2] || x[0])).size };
}
/** Il tecnico ha letto l'avviso sui dispositivi: non verrà più mostrato. */
function devAck_(b) {
  const a = authUser_(b.token, 1);
  if (a.error) return a.error;
  const email = normEmail_(a.user.row[U.EMAIL]), p = props_();
  if (!kvGet_('dw_' + email)) {
    kvSet_('dw_' + email, nowIt_());
    log_('Avviso dispositivi letto', 'ACCOUNT', email, a.user.row[U.NOME], devCounts_(a.user.row).d30 + ' dispositivi negli ultimi 30 giorni');
  }
  return { status: 'success' };
}
/** Spiegazione del tecnico sui dispositivi (prima del blocco): arriva via email al titolare. */
function devNote_(b) {
  const a = authUser_(b.token, 1);
  if (a.error) return a.error;
  const row = a.user.row, email = normEmail_(row[U.EMAIL]), nome = String(row[U.NOME] || email), p = props_();
  const testo = String(b.testo || '').replace(/\s+\n/g, '\n').trim().slice(0, 1500);
  if (testo.length < 20) return err_('input', 'Spiega in qualche riga perché usi più dispositivi (almeno 20 caratteri)');
  let prev = null; try { prev = JSON.parse(kvGet_('devnote_' + email) || 'null'); } catch (e) {}
  if (prev && Date.now() - prev.ms < APPEAL_WAIT_H * 3600e3) return err_('input', 'Hai già inviato una spiegazione: puoi inviarne un’altra tra qualche ora.');
  const c = devCounts_(row), when = nowIt_(), esc = x => String(x || '').replace(/[<>&]/g, '');
  const info = [['Nome', nome], ['Email', email], ['Società', row[U.SOC] || '—'], ['Ultimo dispositivo', row[U.DEV] || '—'],
    ['Dispositivi negli ultimi 30 giorni', String(c.d30)], ['Il blocco automatico scatta a', DEV_BLOCK + ' dispositivi']];
  const APP_USERS = 'https://napoltano.github.io/fiber-tools/#utenti';
  try {
    MailApp.sendEmail({
      to: CONTACT_EMAIL, name: 'Fiber Tools', replyTo: email,
      subject: 'Fiber Tools – spiegazione sui dispositivi: ' + nome + (row[U.SOC] ? ' (' + row[U.SOC] + ')' : ''),
      body: nome + ' ha ricevuto l’avviso per i troppi dispositivi e ti ha scritto una spiegazione.\n\nLA SUA SPIEGAZIONE\n' + testo + '\n\nDATI DELL’ACCOUNT\n'
        + info.map(x => x[0] + ': ' + x[1]).join('\n') + '\n\nSe lo ritieni giustificato: Fiber Tools → Gestione utenti → «Dispositivi illimitati», così non verrà bloccato.\n' + APP_USERS
        + '\nPer rispondergli, rispondi a questa email.\n\nInviata il ' + when + '.',
      htmlBody: '<div style="font-family:Arial,sans-serif;font-size:15px;color:#0f172a;line-height:1.5"><b>' + esc(nome) + '</b> ha ricevuto l’avviso per i troppi dispositivi e ti ha scritto una spiegazione.'
        + '<div style="margin:14px 0;padding:12px 14px;border-radius:10px;background:#eff6ff;border:1px solid #bfdbfe;color:#1e3a8a"><b>La sua spiegazione</b><br>' + esc(testo).replace(/\n/g, '<br>') + '</div>'
        + '<table style="border-collapse:collapse;font-size:14px">' + info.map(x => '<tr><td style="padding:3px 12px 3px 0;color:#64748b">' + esc(x[0]) + '</td><td style="padding:3px 0"><b>' + esc(x[1]) + '</b></td></tr>').join('') + '</table>'
        + '<p style="margin:18px 0 8px"><a href="' + APP_USERS + '" style="display:inline-block;background:#16a34a;color:#fff;text-decoration:none;font-weight:bold;padding:11px 18px;border-radius:10px">Apri Gestione utenti</a></p>'
        + '<span style="color:#64748b;font-size:13px">Se lo ritieni giustificato, premi «Dispositivi illimitati» sulla sua scheda: non verrà bloccato. Per rispondergli basta rispondere a questa email.</span></div>'
    });
  } catch (e) {
    log_('Email di spiegazione non inviata', 'ACCOUNT', email, nome, String(e).slice(0, 200));
    return err_('input', 'Invio non riuscito: riprova più tardi o scrivi a ' + CONTACT_EMAIL);
  }
  kvSet_('devnote_' + email, JSON.stringify({ ms: Date.now(), data: when, testo: testo.slice(0, 600) }));
  if (!kvGet_('dw_' + email)) kvSet_('dw_' + email, when);
  log_('Spiegazione dispositivi', 'ACCOUNT', email, nome, testo.slice(0, 300));
  return { status: 'success' };
}
/** Avviso preventivo: l'account è a un solo dispositivo nuovo dal blocco automatico (mai per amministratori). */
function devWarn_(row) {
  try {
    if (ROLE_LEVEL[ruolo_(row)] >= 2 || stato_(row) !== 'attivo') return null;
    const email = normEmail_(row[U.EMAIL]);
    const p = props_();
    if (kvGet_('ab_free_' + email)) return null;
    const ok = Number(kvGet_('ab_ok_' + email) || 0);
    if (ok && Date.now() - ok < AB_GRACE_DAYS * 864e5) return null;
    let dids = []; try { dids = JSON.parse(row[U.DIDS] || '[]'); } catch (e) {}
    const recent = recentDevices_(dids);
    if (recent.length < DEV_BLOCK - 1) {   // tornato sotto soglia: un nuovo superamento verrà avvisato di nuovo
      if (kvGet_('dw_' + email)) kvDel_('dw_' + email);
      return null;
    }
    if (kvGet_('dw_' + email)) return null;   // avviso già visto: si mostra una volta sola
    const oldest = recent.map(x => x.last).sort((x, y) => x - y)[0];
    const libero = Utilities.formatDate(new Date(oldest + 31 * 864e5), 'Europe/Rome', 'dd/MM/yyyy');
    return { tipo: 'dev', n: recent.length, max: DEV_BLOCK, libero: libero };
  } catch (e) { return null; }
}

function changePassword_(b) {
  const a = authUser_(b.token, 1);
  if (a.error) return a.error;
  const u = a.user;
  if (hashPwd_(String(b.old || ''), u.row[U.SALT]) !== String(u.row[U.HASH])) return err_('credentials', 'La password attuale non è corretta');
  if (String(b.password || '').length < 8) return err_('input', 'La nuova password deve avere almeno 8 caratteri');
  const salt = newSalt_();
  u.row[U.SALT] = salt; u.row[U.HASH] = hashPwd_(b.password, salt); u.row[U.NEW_HASH] = ''; u.row[U.NEW_SALT] = '';
  writeUser_(a.users, u);
  log_('Password cambiata', 'ACCOUNT', normEmail_(u.row[U.EMAIL]), u.row[U.NOME], '');
  return { status: 'success', token: makeToken_(u.row), user: publicUser_(u.row) };
}

function setProfile_(b) {
  const a = authUser_(b.token, 1);
  if (a.error) return a.error;
  const societa = socCanon_(b.societa, companyIndex_(a.users));
  if (societa.length < 2 || societa.length > 60) return err_('input', 'Indica la società per cui lavori');
  a.user.row[U.SOC] = societa; writeUser_(a.users, a.user);
  log_('Società indicata', 'ACCOUNT', normEmail_(a.user.row[U.EMAIL]), a.user.row[U.NOME], societa);
  return { status: 'success', user: publicUser_(a.user.row) };
}

function listUsers_(b) {
  const a = authUser_(b.token, 2);
  if (a.error) return a.error;
  const allP = kvAll_();
  return { status: 'success', users: a.users.rows.map(u => Object.assign(publicUser_(u.row, allP), {
    bloccoAuto: stato_(u.row) === 'bloccato' ? String(allP['ab_why_' + normEmail_(u.row[U.EMAIL])] || '') : '',
    sblocco: stato_(u.row) === 'bloccato' ? (() => { try { const x = JSON.parse(allP['appeal_' + normEmail_(u.row[U.EMAIL])] || 'null'); return x ? { data: x.data, testo: x.testo } : null; } catch (e) { return null; } })() : null,
    registrato: String(u.row[U.REG] || ''), ultimoAccesso: String(u.row[U.LAST] || ''), ultimoAccessoMs: itMs_(u.row[U.LAST]),
    dispositivo: String(u.row[U.DEV] || ''), approvatoDa: String(u.row[U.BY] || ''),
    nuovaPassword: !!u.row[U.NEW_HASH],
    disp30: devCounts_(u.row).d30, dispTot: devCounts_(u.row).tot,
    illimitati: ROLE_LEVEL[ruolo_(u.row)] >= 2 || !!allP['ab_free_' + normEmail_(u.row[U.EMAIL])],
    esente: !!allP['ab_free_' + normEmail_(u.row[U.EMAIL])],
    avvisato: String(allP['dw_' + normEmail_(u.row[U.EMAIL])] || ''),
    geo: (() => { try { const g = JSON.parse(allP['geo_' + normEmail_(u.row[U.EMAIL])] || 'null'); return g ? { citta: g.citta, regione: g.regione, cc: g.cc, data: g.data } : null; } catch (e) { return null; } })(),
    quiz: (() => { try { return JSON.parse(allP['quiz_' + normEmail_(u.row[U.EMAIL])] || 'null'); } catch (e) { return null; } })(),
    notaDisp: (() => { try { const x = JSON.parse(allP['devnote_' + normEmail_(u.row[U.EMAIL])] || 'null'); return x ? { data: x.data, testo: x.testo } : null; } catch (e) { return null; } })() })) };
}

function manageUser_(b) {
  const a = authUser_(b.token, 2);
  if (a.error) return a.error;
  const me = a.user, myRole = ruolo_(me.row), myEmail = normEmail_(me.row[U.EMAIL]);
  const target = findUser_(a.users, normEmail_(b.email));
  if (!target) return err_('input', 'Utente non trovato');
  const tEmail = normEmail_(target.row[U.EMAIL]), tRole = ruolo_(target.row);
  if (tEmail === myEmail) return err_('forbidden', 'Non puoi modificare il tuo stesso account da qui');
  if (tRole === 'proprietario') return err_('forbidden', 'Il proprietario non può essere modificato');
  if (myRole !== 'proprietario' && tRole === 'admin') return err_('forbidden', 'Solo il proprietario può gestire gli amministratori');
  const op = String(b.op || ''), who = String(me.row[U.NOME] || myEmail);
  let detail = '';
  if (op === 'approva') {
    if (stato_(target.row) === 'attivo' && target.row[U.NEW_HASH]) {
      target.row[U.HASH] = target.row[U.NEW_HASH]; target.row[U.SALT] = target.row[U.NEW_SALT]; detail = 'Nuova password approvata';
    } else { detail = 'Accesso approvato'; }
    target.row[U.NEW_HASH] = ''; target.row[U.NEW_SALT] = '';
    target.row[U.STATO] = 'attivo'; target.row[U.BY] = who;
  } else if (op === 'rifiuta') {
    if (stato_(target.row) === 'attivo' && target.row[U.NEW_HASH]) { target.row[U.NEW_HASH] = ''; target.row[U.NEW_SALT] = ''; detail = 'Nuova password rifiutata'; }
    else { target.row[U.STATO] = 'rifiutato'; detail = 'Richiesta rifiutata'; }
  } else if (op === 'blocca') {
    target.row[U.STATO] = 'bloccato'; detail = 'Account bloccato';
    kvDel_('ab_why_' + tEmail); kvDel_('ab_long_' + tEmail);
  } else if (op === 'riattiva') {
    const p = props_(), wasAuto = !!kvGet_('ab_why_' + tEmail);
    target.row[U.STATO] = 'attivo'; target.row[U.BY] = who; detail = wasAuto ? 'Account riattivato dopo il blocco automatico' : 'Account riattivato';
    kvDel_('ab_why_' + tEmail); kvDel_('ab_long_' + tEmail); kvDel_('appeal_' + tEmail); kvSet_('ab_ok_' + tEmail, String(Date.now()));
  } else if (op === 'azzeraDisp') {
    target.row[U.DIDS] = '[]'; writeUser_(a.users, target);
    kvDel_('dw_' + tEmail);
    log_('Dispositivi azzerati', 'ACCOUNT', tEmail, who, '');
    return { status: 'success', user: publicUser_(target.row) };
  } else if (op === 'esenta' || op === 'togliEsenzione') {
    const p = props_();
    if (op === 'esenta') { kvSet_('ab_free_' + tEmail, who + ' · ' + nowIt_()); detail = 'Dispositivi illimitati concessi'; }
    else { kvDel_('ab_free_' + tEmail); detail = 'Dispositivi illimitati tolti'; }
    log_(detail, 'ACCOUNT', tEmail, who, '');
    return { status: 'success', user: publicUser_(target.row) };
  } else if (op === 'popRisSi' || op === 'popRisNo') {
    if (myRole !== 'proprietario') return err_('forbidden', 'Solo il proprietario può decidere chi vede i POP riservati');
    if (op === 'popRisSi' && stato_(target.row) !== 'attivo') return err_('input', 'L’account non è attivo');
    if (op === 'popRisSi') { kvSet_('popris_' + tEmail, who + ' · ' + nowIt_()); detail = 'POP riservati: accesso concesso'; }
    else { kvDel_('popris_' + tEmail); detail = 'POP riservati: accesso tolto'; }
    log_(detail, 'ACCOUNT', tEmail, who, '');
    return { status: 'success', user: publicUser_(target.row) };
  } else if (op === 'ruolo') {
    const r = String(b.ruolo || '').toLowerCase();
    if (r !== 'tecnico' && r !== 'admin') return err_('input', 'Ruolo non valido');
    if (myRole !== 'proprietario') return err_('forbidden', 'Solo il proprietario può nominare gli amministratori');
    target.row[U.RUOLO] = r; detail = r === 'admin' ? 'Nominato amministratore' : 'Ruolo: tecnico';
  } else if (op === 'societa') {
    const soc = socCanon_(b.societa, companyIndex_(a.users));
    if (soc.length < 2 || soc.length > 60) return err_('input', 'Società non valida');
    target.row[U.SOC] = soc; detail = 'Società: ' + soc;
  } else if (op === 'eliminaTutto') {
    if (myRole !== 'proprietario') return err_('forbidden', 'Solo il titolare può eliminare completamente un utente.');
    const lock = LockService.getScriptLock(); lock.waitLock(30000);
    try {
      const nome = String(target.row[U.NOME] || '');
      // nome condiviso con un altro iscritto: si toglie solo ciò che porta la sua email, per non toccare l'omonimo
      const omonimo = a.users.rows.some(u => u !== target && norm_(u.row[U.NOME]) === norm_(nome));
      a.users.sh.deleteRow(target.rowNum);
      const r = purgeUser_(tEmail, omonimo ? '' : nome);
      log_('Utente eliminato completamente', 'ACCOUNT', '', who, 'Dati personali tolti da account, registri, notifiche e archivio');
      return { status: 'success', deleted: true, purged: r, omonimo };
    } finally { lock.releaseLock(); }
  } else if (op === 'elimina') {
    kvDel_('popris_' + tEmail);   // chi si iscrive di nuovo riparte senza permessi speciali
    a.users.sh.deleteRow(target.rowNum);
    log_('Account eliminato', 'ACCOUNT', tEmail, who, '');
    return { status: 'success', deleted: true };
  } else {
    return err_('input', 'Operazione sconosciuta');
  }
  writeUser_(a.users, target);
  log_(detail, 'ACCOUNT', tEmail, who, '');
  return { status: 'success', user: publicUser_(target.row) };
}

/** Toglie un utente da ogni registro: impostazioni, registro attività, notifiche, messaggi;
    nell'archivio di lavoro (ribattiture, posizioni, note, correzioni, documenti) il suo nome diventa «Utente eliminato». */
function purgeUser_(email, nome) {
  const ANON = 'Utente eliminato', n = norm_(nome), out = {};
  const isMe = v => !!(n && norm_(v) === n);
  const hasMe = v => { const t = String(v || ''); return !!((n && norm_(t).indexOf(n) >= 0) || (email && t.toLowerCase().indexOf(email) >= 0)); };
  const p = props_();
  KV_PREFIXES.forEach(k => kvDel_(k + email));
  try { const c = CacheService.getScriptCache(); c.removeAll(['seen_' + email, 'alert_dev_' + email, 'alert_dl_' + email, 'dl_' + email]); } catch (e) {}
  // righe da togliere del tutto: registro attività, notifiche, messaggi
  const dropRows = (sh, keep, key) => {
    const v = sh.getDataRange().getValues(); if (v.length < 2) return;
    const kept = [v[0]].concat(v.slice(1).filter(keep));
    out[key] = v.length - kept.length;
    if (!out[key]) return;
    sh.getRange(1, 1, kept.length, v[0].length).setValues(kept);
    sh.deleteRows(kept.length + 1, out[key]);   // righe in fondo ormai doppie: via
  };
  dropRows(logSheet_(), r => !(isMe(r[4]) || normEmail_(r[2]) === email || normEmail_(r[3]) === email || hasMe(r[5])), 'registro');
  dropRows(pushSheet_(), r => normEmail_(r[0]) !== email, 'notifiche');
  dropRows(msgSheet_(), r => normEmail_(r[0]) !== email, 'messaggi');
  { const csh = chatSheet_(), cv = csh.getDataRange().getValues(); cv.slice(1).forEach(r => { if (normEmail_(r[CH.EMAIL]) === email) { chatFotoTrash_(r[CH.FOTO]); chatFotoTrash_(r[CH.AUD]); } }); }
  { const pin = chatPin_(); if (pin && normEmail_(pin.email) === email) { chatFotoTrash_(pin.foto); chatPDel_('CHAT_PIN'); } }
  { const csh = chatSheet_(), cv = csh.getDataRange().getValues(); cv.slice(1).forEach(r => { if (normEmail_(r[CH.TO]) === email) { chatFotoTrash_(r[CH.FOTO]); chatFotoTrash_(r[CH.AUD]); } }); }
  dropRows(chatSheet_(), r => normEmail_(r[CH.EMAIL]) !== email && normEmail_(r[CH.TO]) !== email, 'chat');
  // celle da rendere anonime nell'archivio di lavoro
  const anonCols = (sh, fn, key) => {
    const v = sh.getDataRange().getValues(); let c = 0;
    for (let i = 1; i < v.length; i++) { const changes = fn(v[i]); (changes || []).forEach(([col, val]) => { sh.getRange(i + 1, col + 1).setValue(val); c++; }); }
    out[key] = (out[key] || 0) + c;
  };
  if (n) {
    anonCols(ribSheet_(), r => isMe(r[3]) ? [[3, ANON]] : null, 'ribattiture');
    allPosSheets_().forEach(sh => anonCols(sh, r => {
      const ch = []; if (isMe(r[5])) ch.push([5, ANON]);
      if (r[10] && norm_(r[10]).indexOf(n) >= 0) ch.push([10, String(r[10]).replace(new RegExp(String(nome).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ANON)]);
      return ch;
    }, 'posizioni'));
  }
  anonCols(chatSheet_(), r => {
    const rea = chatJson_(r[CH.REA], []), seg = chatJson_(r[CH.SEG], []), ch = [];
    if (rea.includes(email)) ch.push([CH.REA, JSON.stringify(rea.filter(e => e !== email))]);
    if (seg.some(x => x.e === email)) ch.push([CH.SEG, JSON.stringify(seg.map(x => x.e === email ? Object.assign({}, x, { e: '' }) : x))]);
    return ch;
  }, 'chat_reazioni');
  out.errori = errAnon_(email);
  anonCols(comSheet_(), r => (normEmail_(r[4]) === email || isMe(r[3])) ? [[3, ANON], [4, '']] : null, 'note');
  anonCols(sheet_(SH_FIX, FIX_HEADER), r => (normEmail_(r[8]) === email || isMe(r[7])) ? [[7, ANON], [8, '']] : null, 'correzioni');
  // autore di documenti e guide
  if (n) {
    try { const d = docIndex_(); let ch = 0; d.forEach(x => { if (isMe(x.autore)) { x.autore = ANON; ch++; } }); if (ch) docSaveIndex_(d); out.documenti = ch; } catch (e) {}
    try { const g = guidesRead_(); let ch = 0; g.forEach(x => { if (isMe(x.autore)) { x.autore = ANON; ch++; } }); if (ch) guidesFile_().setContent(JSON.stringify(g)); out.guide = ch; } catch (e) {}
  }
  try { CacheService.getScriptCache().remove('docs_index'); } catch (e) {}
  return out;
}

/* ------------------------------------------------------------------ dati per utente
   Prima stavano nelle Proprietà dello script, che hanno un limite fisso di 500 KB in tutto: con centinaia di iscritti
   (risultati della Formazione, località, avvisi, ricorsi…) prima o poi si riempiono e il server smette di salvare.
   Ora stanno nel foglio DATI_UTENTI, senza quel limite. Ciò che resta nelle Proprietà viene spostato al primo uso. */
const KV_PREFIXES = ['quiz_', 'geo_', 'geo_off_', 'ab_why_', 'ab_long_', 'ab_ok_', 'ab_free_', 'dw_', 'devnote_', 'appeal_', 'popris_', 'chat_ok_', 'chat_mute_', 'chat_block_', 'chat_dmlast_', 'chat_quiet_'];
const SH_KV = 'DATI_UTENTI', KV_HEADER = ['CHIAVE', 'VALORE', 'AGGIORNATO'];
let KV_ROWS = null;   // chiave -> riga del foglio, letta una volta per richiesta
function kvSheet_() { return sheet_(SH_KV, KV_HEADER); }
function kvRows_() {
  if (KV_ROWS) return KV_ROWS;
  const sh = kvSheet_(), last = sh.getLastRow(); KV_ROWS = {};
  if (last >= 2) sh.getRange(2, 1, last - 1, 1).getValues().forEach((r, i) => { if (r[0] !== '') KV_ROWS[String(r[0])] = i + 2; });
  return KV_ROWS;
}
function kvIsUser_(key) { return KV_PREFIXES.some(x => String(key).indexOf(x) === 0); }
function kvGet_(key) {
  key = String(key);
  const c = CacheService.getScriptCache(), hit = c.get('kv_' + key);
  if (hit !== null) return hit === '\u0000' ? null : hit;
  const row = kvRows_()[key];
  let v = row ? String(kvSheet_().getRange(row, 2).getValue()) : null;
  if (v === null) {   // ancora nelle Proprietà: lo sposto nel foglio
    const old = props_().getProperty(key);
    if (old !== null) { kvSet_(key, old); props_().deleteProperty(key); v = old; }
  }
  try { c.put('kv_' + key, v === null ? '\u0000' : v, 21600); } catch (e) {}
  return v;
}
function kvSet_(key, val) {
  key = String(key); val = String(val);
  const rows = kvRows_(), sh = kvSheet_(), when = nowIt_();
  if (rows[key]) sh.getRange(rows[key], 2, 1, 2).setValues([[val, when]]);
  else { sh.appendRow([key, val, when]); rows[key] = sh.getLastRow(); }
  try { CacheService.getScriptCache().put('kv_' + key, val, 21600); } catch (e) {}
  try { props_().deleteProperty(key); } catch (e) {}
}
function kvDel_(key) {
  key = String(key);
  const sh = kvSheet_(), last = sh.getLastRow();
  if (last >= 2 && kvRows_()[key]) {   // tutte le righe con quella chiave (anche eventuali doppioni)
    const col = sh.getRange(2, 1, last - 1, 1).getValues();
    for (let i = col.length - 1; i >= 0; i--) if (String(col[i][0]) === key) sh.deleteRow(i + 2);
    KV_ROWS = null;
  }
  try { props_().deleteProperty(key); } catch (e) {}
  try { CacheService.getScriptCache().put('kv_' + key, '\u0000', 21600); } catch (e) {}
}
/** Tutti i dati per utente (foglio + quelli non ancora spostati dalle Proprietà). */
function kvAll_() {
  const out = {}, all = props_().getProperties();
  Object.keys(all).forEach(k => { if (kvIsUser_(k)) out[k] = all[k]; });
  const sh = kvSheet_(), last = sh.getLastRow();
  if (last >= 2) sh.getRange(2, 1, last - 1, 2).getValues().forEach(r => { if (r[0] !== '') out[String(r[0])] = String(r[1]); });
  return out;
}
/** Sposta in una volta tutti i dati per utente dalle Proprietà al foglio (solo il titolare). */
function kvMigrate_(b) {
  const a = authUser_(b.token, 3);
  if (a.error) return a.error;
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const p = props_(), all = p.getProperties(), keys = Object.keys(all).filter(kvIsUser_);
    const rows = kvRows_(), sh = kvSheet_(), when = nowIt_(), add = [];
    keys.forEach(k => { if (rows[k]) sh.getRange(rows[k], 2, 1, 2).setValues([[all[k], when]]); else add.push([k, all[k], when]); });
    if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, 3).setValues(add);
    keys.forEach(k => p.deleteProperty(k));
    KV_ROWS = null;
    try { CacheService.getScriptCache().removeAll(keys.map(k => 'kv_' + k)); } catch (e) {}
    log_('Dati utenti spostati nel foglio', 'SISTEMA', '', String(a.user.row[U.NOME] || ''), keys.length + ' voci');
    return { status: 'success', spostati: keys.length };
  } finally { lock.releaseLock(); }
}

/* ------------------------------------------------------------------ errori dell'app
   I telefoni mandano gli errori che succedono nell'app (senza dati di lavoro), così si scoprono prima delle segnalazioni. */
const SH_ERR = 'ERRORI_APP', ERR_HEADER = ['DATA', 'VERSIONE', 'SCHERMATA', 'DISPOSITIVO', 'UTENTE', 'MESSAGGIO', 'DOVE', 'VOLTE'];
const CLIENT_ERR_IGNORE = /runtime\.sendMessage|_AutofillCallbackHandler|chrome-extension:|moz-extension:|safari-(web-)?extension:|webkit-masked-url|__gCrWeb|instantSearchSDKJSBridge|ResizeObserver loop|Extension context invalidated|Tab not found/i;
function clientErr_(b) {
  const c = CacheService.getScriptCache();
  const did = String(b.did || '').replace(/[^\w-]/g, '').slice(0, 24) || 'x';
  const nDev = Number(c.get('errn_' + did) || 0), nAll = Number(c.get('errn_all') || 0);
  if (nDev >= 30 || nAll >= 600) return { status: 'success', skipped: true };   // niente valanghe
  c.put('errn_' + did, String(nDev + 1), 21600); c.put('errn_all', String(nAll + 1), 21600);
  const clip = (v, n) => String(v || '').replace(/[\r\n\t]+/g, ' ').slice(0, n);
  const msg = clip(b.msg, 300), where = clip(b.where, 160), ver = clip(b.ver, 30);
  // errori che non vengono dall'app ma da estensioni o dal browser: non servono a trovare difetti
  if (CLIENT_ERR_IGNORE.test(msg + ' ' + where)) return { status: 'success', skipped: true };
  let user = '';
  if (b.token) { const a = authUser_(b.token, 1); if (!a.error) user = normEmail_(a.user.row[U.EMAIL]); }
  const key = 'errk_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, msg + '|' + where + '|' + ver)).slice(0, 16);
  const sh = sheet_(SH_ERR, ERR_HEADER), seen = c.get(key);
  if (seen) {   // stesso errore già visto oggi: conto solo quante volte
    const r = Number(seen); try { const cell = sh.getRange(r, 8); cell.setValue(Number(cell.getValue() || 1) + 1); } catch (e) {}
    return { status: 'success' };
  }
  sh.appendRow([nowIt_(), ver, clip(b.screen, 40), cleanDev_(b.device), user, msg, where, 1]);
  const last = sh.getLastRow();
  c.put(key, String(last), 21600);
  if (last > 3000) sh.deleteRows(2, last - 3000);
  return { status: 'success' };
}

/** Toglie l'email di un utente dal registro errori (quando cancella l'account o viene eliminato). */
function errAnon_(email) {
  const sh = sheet_(SH_ERR, ERR_HEADER), last = sh.getLastRow(); let n = 0;
  if (last < 2) return 0;
  const col = sh.getRange(2, 5, last - 1, 1).getValues();
  col.forEach((r, i) => { if (normEmail_(r[0]) === email) { col[i][0] = ''; n++; } });
  if (n) sh.getRange(2, 5, last - 1, 1).setValues(col);
  return n;
}

/* ------------------------------------------------------------------ stato del server (amministratori) */
function health_(b) {
  const a = authLite_(b.token, 2);
  if (a.error) return a.error;
  const all = props_().getProperties();
  let bytes = 0; const per = {};
  Object.keys(all).forEach(k => { const n = k.length + String(all[k]).length; bytes += n; const g = kvIsUser_(k) ? 'utenti' : k; per[g] = (per[g] || 0) + n; });
  const top = Object.keys(per).map(k => ({ k, kb: Math.round(per[k] / 102.4) / 10 })).sort((x, y) => y.kb - x.kb).slice(0, 6);
  const kvn = Math.max(0, kvSheet_().getLastRow() - 1);
  const sh = sheet_(SH_ERR, ERR_HEADER), last = sh.getLastRow();
  let errs = [];
  if (last >= 2) { const n = Math.min(200, last - 1); errs = sh.getRange(last - n + 1, 1, n, 8).getDisplayValues().reverse(); }
  const weekAgo = Date.now() - 7 * 864e5;
  const recent = errs.filter(r => itMs_(r[0]) >= weekAgo);
  return { status: 'success', version: SCRIPT_VERSION,
    props: { kb: Math.round(bytes / 102.4) / 10, limitKb: 500, userKeys: Object.keys(all).filter(kvIsUser_).length, top },
    kvRows: kvn,
    errors: { week: recent.reduce((t, r) => t + (Number(r[7]) || 1), 0), list: recent.slice(0, 25).map(r => ({ data: r[0], ver: r[1], schermata: r[2], dispositivo: r[3], utente: r[4], msg: r[5], dove: r[6], volte: Number(r[7]) || 1 })) } };
}

/* ------------------------------------------------------------------ foto */
function fotoFolder_() {
  const p = props_();
  const id = p.getProperty('FOTO_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* cartella eliminata: la ricrea */ } }
  const f = DriveApp.createFolder('Fiber Tools Foto');
  p.setProperty('FOTO_FOLDER_ID', f.getId());
  return f;
}

/** Salva un'immagine "data:image/jpeg;base64,..." su Drive e restituisce l'ID del file. */
function saveFoto_(dataUrl, name) {
  const m = /^data:(image\/[\w.+-]+);base64,(.+)$/.exec(String(dataUrl || ''));
  if (!m) return '';
  const blob = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], name + '.jpg');
  const file = fotoFolder_().createFile(blob);
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { /* dominio che non lo consente */ }
  return file.getId();
}
const fotoName_ = (...parts) => parts.map(p => norm_(p).replace(/[^\w-]+/g, '_')).join('__') + '__' + Utilities.formatDate(new Date(), 'Europe/Rome', 'yyyyMMdd_HHmmss');

/* ------------------------------------------------------------------ formazione: documenti */
const DOC_CATS = ['Procedure', 'Colori e standard', 'Schede tecniche', 'Sicurezza', 'Altro'];
const DOC_MAX_MB = 15, DOC_MAX_N = 60;
const DOC_MIME = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
/** Cartella privata dei documenti (non condivisa: si scaricano solo dall'app con un account approvato). */
function docFolder_() {
  const p = props_(), id = p.getProperty('DOC_FOLDER_ID');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { /* ricrea */ } }
  const f = DriveApp.createFolder('Fiber Tools Documenti');
  p.setProperty('DOC_FOLDER_ID', f.getId());
  return f;
}
/** Elenco dei documenti: un file JSON nella stessa cartella (le proprietà dello script hanno un limite di 9 KB). */
function docIndexFile_() {
  const p = props_(), id = p.getProperty('DOC_INDEX_ID');
  if (id) { try { const f = DriveApp.getFileById(id); if (!f.isTrashed()) return f; } catch (e) { /* ricrea */ } }
  const f = docFolder_().createFile('indice-documenti.json', '[]', 'application/json');
  p.setProperty('DOC_INDEX_ID', f.getId());
  return f;
}
function docIndex_() {
  const c = CacheService.getScriptCache(), hit = c.get('docs_index');
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  let l = []; try { l = JSON.parse(docIndexFile_().getBlob().getDataAsString() || '[]'); } catch (e) { l = []; }
  try { c.put('docs_index', JSON.stringify(l), 600); } catch (e) {}
  return l;
}
function docSaveIndex_(l) {
  docIndexFile_().setContent(JSON.stringify(l));
  try { CacheService.getScriptCache().put('docs_index', JSON.stringify(l), 600); } catch (e) {}
}
function docsList_(b) {
  const a = authUser_(b.token, 1);
  if (a.error) return a.error;
  return { status: 'success', docs: docIndex_(), cats: DOC_CATS, canEdit: ROLE_LEVEL[ruolo_(a.user.row)] >= 2 };
}
function docGet_(b) {
  const a = authUser_(b.token, 1);
  if (a.error) return a.error;
  const d = docIndex_().find(x => x.id === String(b.id || ''));
  if (!d) return err_('input', 'Documento non trovato: forse è stato tolto.');
  try {
    const blob = DriveApp.getFileById(d.id).getBlob();
    return { status: 'success', id: d.id, ver: d.ver, mime: d.mime, b64: Utilities.base64Encode(blob.getBytes()) };
  } catch (e) { return err_('input', 'Documento non disponibile.'); }
}
function docUpload_(b) {
  const a = authUser_(b.token, 2);
  if (a.error) return a.error;
  const mime = String(b.mime || ''), ext = DOC_MIME[mime];
  if (!ext) return err_('input', 'Puoi caricare solo PDF o immagini (JPG, PNG).');
  const titolo = String(b.titolo || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (titolo.length < 3) return err_('input', 'Scrivi un titolo per il documento.');
  const cat = DOC_CATS.includes(b.cat) ? b.cat : 'Altro';
  const note = String(b.note || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  let bytes;
  try { bytes = Utilities.base64Decode(String(b.b64 || '')); } catch (e) { return err_('input', 'File non leggibile.'); }
  if (!bytes.length) return err_('input', 'File vuoto.');
  if (bytes.length > DOC_MAX_MB * 1048576) return err_('input', 'Il file supera ' + DOC_MAX_MB + ' MB.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const idx = docIndex_();
    if (idx.length >= DOC_MAX_N) return err_('input', 'Hai raggiunto ' + DOC_MAX_N + ' documenti: togline qualcuno prima di aggiungerne altri.');
    const file = docFolder_().createFile(Utilities.newBlob(bytes, mime, titolo.replace(/[^\w .-]+/g, '_') + '.' + ext));
    const d = { id: file.getId(), titolo, cat, note, mime, size: bytes.length, data: nowIt_(), ver: Date.now(), autore: String(a.user.row[U.NOME] || '') };
    idx.push(d); docSaveIndex_(idx);
    log_('Documento aggiunto', 'FORMAZIONE', titolo, a.user.row[U.NOME], cat);
    return { status: 'success', doc: d };
  } finally { lock.releaseLock(); }
}
function docDelete_(b) {
  const a = authUser_(b.token, 2);
  if (a.error) return a.error;
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const idx = docIndex_(), d = idx.find(x => x.id === String(b.id || ''));
    if (!d) return { status: 'success' };
    try { DriveApp.getFileById(d.id).setTrashed(true); } catch (e) { /* già tolto */ }
    docSaveIndex_(idx.filter(x => x.id !== d.id));
    log_('Documento tolto', 'FORMAZIONE', d.titolo, a.user.row[U.NOME], d.cat);
    return { status: 'success' };
  } finally { lock.releaseLock(); }
}

/** Classifica della formazione (solo amministratori). */
function quizBoard_(b) {
  const a = authUser_(b.token, 2);
  if (a.error) return a.error;
  const allP = kvAll_(), out = [];
  a.users.rows.forEach(u => {
    const email = normEmail_(u.row[U.EMAIL]);
    let q = null; try { q = JSON.parse(allP['quiz_' + email] || 'null'); } catch (e) {}
    if (!q) return;
    const tracks = {};
    QUIZ_TRACKS.forEach(k => { if (q[k]) tracks[k] = { best: q[k].best || 0, ok: !!q[k].ok, data: q[k].data || '' }; });
    out.push({ nome: String(u.row[U.NOME] || email), email, societa: String(u.row[U.SOC] || ''), ruolo: ruolo_(u.row), cert: q._cert || null, flag: Array.isArray(q._flag) ? q._flag : [], xp: Number(q._xp) || 0, grado: q._grado || '', ultimo: q._ultimo || '', partite: Number(q._partite) || 0, tracks });
  });
  out.sort((x, y) => y.xp - x.xp || Object.values(y.tracks).filter(t => t.ok).length - Object.values(x.tracks).filter(t => t.ok).length);
  return { status: 'success', board: out, iscritti: a.users.rows.filter(u => stato_(u.row) === 'attivo').length };
}

/* ------------------------------------------------------------------ attestato finale e firma del titolare */
const CERT_TRACKS = ['fibercop', 'openfiber', 'enel', 'tecnica', 'mista'];
function sigFile_() {
  const p = props_(), id = p.getProperty('SIG_FILE_ID');
  if (id) { try { const f = DriveApp.getFileById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  return null;
}
function sigRead_() { const f = sigFile_(); if (!f) return null; try { return JSON.parse(f.getBlob().getDataAsString()); } catch (e) { return null; } }
/** Firma del titolare, disegnata nell'app: tratti con coordinate 0–1000. */
function sigSet_(b) {
  const a = authUser_(b.token, 2);
  if (a.error) return a.error;
  if (ruolo_(a.user.row) !== 'proprietario') return err_('forbidden', 'Solo il titolare può firmare gli attestati.');
  const strokes = (Array.isArray(b.strokes) ? b.strokes : []).slice(0, 60).map(st => (Array.isArray(st) ? st : []).slice(0, 400)
    .map(pt => [Math.max(0, Math.min(1000, Math.round(Number(pt[0]) || 0))), Math.max(0, Math.min(1000, Math.round(Number(pt[1]) || 0)))])).filter(st => st.length > 1);
  if (!strokes.length) return err_('input', 'Disegna la firma prima di salvarla.');
  const data = { strokes, nome: String(a.user.row[U.NOME] || ''), data: nowIt_() };
  const f = sigFile_();
  if (f) f.setContent(JSON.stringify(data));
  else props_().setProperty('SIG_FILE_ID', docFolder_().createFile('firma-attestati.json', JSON.stringify(data), 'application/json').getId());
  log_('Firma degli attestati aggiornata', 'FORMAZIONE', '', a.user.row[U.NOME], '');
  return { status: 'success' };
}
function sigGet_(b) {
  const a = authUser_(b.token, 2);
  if (a.error) return a.error;
  return { status: 'success', firma: sigRead_() };
}
/** Rilascia l'attestato finale solo se il server ha registrato tutti gli esami superati. */
/** Quali esami il server ha registrato come superati per questo account (serve all'app per i badge e l'attestato). */
function quizMine_(b) {
  const a = authUser_(b.token, 1);
  if (a.error) return a.error;
  let q = {}; try { q = JSON.parse(kvGet_('quiz_' + normEmail_(a.user.row[U.EMAIL])) || '{}'); } catch (e) {}
  const ok = {}; QUIZ_TRACKS.forEach(k => { if (q[k] && q[k].ok) ok[k] = q[k].best || 0; });
  return { status: 'success', ok, cert: !!q._cert };
}

function certIssue_(b) {
  const a = authUser_(b.token, 1);
  if (a.error) return a.error;
  const row = a.user.row, email = normEmail_(row[U.EMAIL]), p = props_();
  let q = {}; try { q = JSON.parse(kvGet_('quiz_' + email) || '{}'); } catch (e) {}
  const missing = CERT_TRACKS.filter(k => !(q[k] && q[k].ok));
  if (missing.length) return { status: 'error', code: 'incomplete', missing, message: 'Per l’attestato servono tutti gli esami superati con l’account aperto.' };
  const media = Math.round(CERT_TRACKS.reduce((t, k) => t + (q[k].best || 0), 0) / CERT_TRACKS.length);
  if (!q._cert) {
    q._cert = { codice: 'FT-' + Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase(), data: nowIt_().slice(0, 10) };
    kvSet_('quiz_' + email, JSON.stringify(q));
    log_('Attestato rilasciato', 'FORMAZIONE', q._cert.codice, row[U.NOME], media + '%');
  }
  const owner = a.users.rows.find(u => ruolo_(u.row) === 'proprietario');
  return { status: 'success', cert: { codice: q._cert.codice, data: q._cert.data, nome: String(row[U.NOME] || ''), societa: String(row[U.SOC] || ''), media, xp: Number(q._xp) || 0, grado: q._grado || '',
    esami: CERT_TRACKS.map(k => ({ k, best: q[k].best || 0, data: q[k].data || '' })) },
    firma: sigRead_(), titolare: owner ? String(owner.row[U.NOME] || '') : '' };
}

/* ------------------------------------------------------------------ località di connessione */
// L'indirizzo IP non arriva allo script e non viene mai salvato: il telefono chiede a un servizio esterno
// la località approssimativa (città/regione) e manda solo quella. L'utente può opporsi da «I miei dati».
function geo_(b) {
  const a = authUser_(b.token, 1);
  if (a.error) return a.error;
  const email = normEmail_(a.user.row[U.EMAIL]), p = props_();
  if (b.on) kvDel_('geo_off_' + email);
  if (b.off) kvSet_('geo_off_' + email, nowIt_());
  if (b.clear || b.off) { kvDel_('geo_' + email); return { status: 'success' }; }
  if (kvGet_('geo_off_' + email)) return { status: 'success', off: true };   // l'utente si è opposto da un altro telefono
  const t = x => String(x || '').replace(/[<>]/g, '').trim().slice(0, 60);
  const num = (x, lim) => { const n = Math.round(Number(x) * 100) / 100; return isFinite(n) && Math.abs(n) <= lim ? n : null; };
  const g = { citta: t(b.city), regione: t(b.region), paese: t(b.country), cc: t(b.cc).toUpperCase().slice(0, 2), lat: num(b.lat, 90), lng: num(b.lng, 180), data: nowIt_() };
  if (!g.citta && !g.regione && !g.cc) return err_('input', 'Località vuota');
  kvSet_('geo_' + email, JSON.stringify(g));
  return { status: 'success' };
}
function geoStats_(b) {
  const a = authUser_(b.token, 2);
  if (a.error) return a.error;
  const allP = kvAll_(), users = [];
  a.users.rows.forEach(u => {
    const email = normEmail_(u.row[U.EMAIL]);
    let g = null; try { g = JSON.parse(allP['geo_' + email] || 'null'); } catch (e) {}
    if (g) users.push({ nome: String(u.row[U.NOME] || email), email, societa: String(u.row[U.SOC] || ''), stato: stato_(u.row), citta: g.citta, regione: g.regione, cc: g.cc, lat: g.lat, lng: g.lng, data: g.data });
  });
  return { status: 'success', users, totale: a.users.rows.length };
}

/* ------------------------------------------------------------------ i miei dati (GDPR) */
/** Tutto quello che Fiber Tools conserva su chi lo chiede. */
function myData_(b) {
  const a = authUser_(b.token, 1);
  if (a.error) return a.error;
  const row = a.user.row, email = normEmail_(row[U.EMAIL]), nome = norm_(row[U.NOME]), p = props_();
  const prop = k => { const v = kvGet_(k + email); try { return JSON.parse(v || 'null'); } catch (e) { return v; } };
  let dids = []; try { dids = JSON.parse(row[U.DIDS] || '[]'); } catch (e) {}
  const pick = (sh, fn, max) => { const v = sh.getDataRange().getDisplayValues(); const out = []; for (let i = 1; i < v.length && out.length < max; i++) { const r = fn(v[i]); if (r) out.push(r); } return out; };
  const out = {
    generato: nowIt_(),
    account: { nome: row[U.NOME], email, societa: row[U.SOC] || '', ruolo: ruolo_(row), stato: stato_(row), registrato: row[U.REG] || '', ultimoAccesso: row[U.LAST] || '', ultimoDispositivo: row[U.DEV] || '' },
    dispositivi: dids.map(x => ({ id: String(x[0]).slice(0, 8) + '…', ultimoUso: x[1] })),
    formazione: prop('quiz_'),
    localita: prop('geo_'),
    richiestaSblocco: prop('appeal_'),
    spiegazioneDispositivi: prop('devnote_'),
    ribattiture: pick(ribSheet_(), r => norm_(r[3]) === nome ? { pfs: r[0], splitter: r[1], data: r[2] } : null, 3000),
    posizioni: [].concat(...allPosSheets_().map(sh => pick(sh, r => norm_(r[5]) === nome || String(r[10]).indexOf(nome) >= 0 ? { pfs: r[1], data: r[6], verificata: r[10] } : null, 3000))),
    note: pick(comSheet_(), r => normEmail_(r[4]) === email ? { data: r[1], pfs: r[2], testo: r[6] } : null, 2000),
    chat: pick(chatSheet_(), r => normEmail_(r[CH.EMAIL]) === email ? { data: r[CH.DATA], testo: r[CH.TXT], foto: r[CH.FOTO] ? 'sì' : 'no', vocale: r[CH.AUD] ? 'sì' : 'no', posizione: r[CH.POS] || '', privato: r[CH.TO] ? 'sì' : 'no', stato: r[CH.ST] || 'visibile' } : null, 5000),
    chatPreferenze: chatPrefs_(email),
    chatPrivatiRicevuti: pick(chatSheet_(), r => normEmail_(r[CH.TO]) === email ? { data: r[CH.DATA], da: chatName_(r[CH.NOME]), testo: r[CH.TXT], foto: r[CH.FOTO] ? 'sì' : 'no' } : null, 5000),
    chatRegoleAccettate: kvGet_('chat_ok_' + email) ? new Date(Number(kvGet_('chat_ok_' + email))).toISOString() : null,
    correzioni: pick(sheet_(SH_FIX, FIX_HEADER), r => normEmail_(r[8]) === email ? { data: r[1], pfs: r[2], nota: r[10], stato: r[11] } : null, 2000),
    attivita: pick(logSheet_(), r => norm_(r[4]) === nome || normEmail_(r[3]) === email || normEmail_(r[2]) === email ? { data: r[0], azione: r[1], dove: [r[2], r[3]].filter(Boolean).join(' · ') } : null, 3000)
  };
  log_('Dati personali scaricati', 'ACCOUNT', email, row[U.NOME], '');
  return { status: 'success', dati: out };
}
/** Cancellazione dell'account chiesta dall'utente (il proprietario non può cancellarsi). */
function deleteMe_(b) {
  const a = authUser_(b.token, 1);
  if (a.error) return a.error;
  const row = a.user.row, email = normEmail_(row[U.EMAIL]);
  if (ruolo_(row) === 'proprietario') return err_('input', 'Il proprietario non può cancellare il proprio account dall’app.');
  if (String(b.conferma || '').trim().toUpperCase() !== 'ELIMINA') return err_('input', 'Scrivi ELIMINA per confermare.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const u = readUsers_(), t = u.rows.find(x => normEmail_(x.row[U.EMAIL]) === email);
    if (t) u.sh.deleteRow(t.rowNum);
    const p = props_();
    KV_PREFIXES.forEach(k => kvDel_(k + email));
    errAnon_(email);
    log_('Account cancellato dall’utente', 'ACCOUNT', email, '', '');
  } finally { lock.releaseLock(); }
  return { status: 'success' };
}

/* ------------------------------------------------------------------ guide create dall'app */
function guidesFile_() {
  const p = props_(), id = p.getProperty('GUIDES_FILE_ID');
  if (id) { try { const f = DriveApp.getFileById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  const f = docFolder_().createFile('guide-installazione.json', '[]', 'application/json');
  p.setProperty('GUIDES_FILE_ID', f.getId());
  return f;
}
function guidesRead_() { try { return JSON.parse(guidesFile_().getBlob().getDataAsString() || '[]'); } catch (e) { return []; } }
function guidesList_(b) {
  const a = authUser_(b.token, 1);
  if (a.error) return a.error;
  return { status: 'success', guides: guidesRead_(), canEdit: ROLE_LEVEL[ruolo_(a.user.row)] >= 2 };
}
function guideSave_(b) {
  const a = authUser_(b.token, 2);
  if (a.error) return a.error;
  const t = (x, n) => String(x || '').replace(/[<>]/g, '').trim().slice(0, n);
  const g = b.guide || {};
  const title = t(g.title, 80); if (title.length < 3) return err_('input', 'Scrivi il titolo della guida.');
  const steps = (Array.isArray(g.steps) ? g.steps : []).map(x => t(x, 400)).filter(Boolean).slice(0, 40);
  if (!steps.length) return err_('input', 'Scrivi almeno un passo.');
  const fields = (Array.isArray(g.fields) ? g.fields : []).map(f => [t(f[0], 40), t(f[1], 120), /^https?:\/\//i.test(String(f[1] || '').trim()) ? 1 : 0]).filter(f => f[0] && f[1]).slice(0, 12);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const list = guidesRead_();
    const id = /^g_[a-z0-9]{6,20}$/.test(String(g.id || '')) ? g.id : 'g_' + Utilities.getUuid().replace(/-/g, '').slice(0, 10).toLowerCase();
    const prev = list.find(x => x.id === id);
    if (!prev && list.length >= 50) return err_('input', 'Hai già 50 guide: togline qualcuna.');
    const ng = { id, title, op: t(g.op, 40), intro: t(g.intro, 300), fields, steps, secret: !!g.secret, secretNote: t(g.secretNote, 200), c: /^#[0-9a-f]{6}$/i.test(g.c) ? g.c : '#0d9488', data: nowIt_(), autore: String(a.user.row[U.NOME] || '') };
    const next = prev ? list.map(x => x.id === id ? ng : x) : list.concat([ng]);
    guidesFile_().setContent(JSON.stringify(next));
    log_(prev ? 'Guida modificata' : 'Guida aggiunta', 'GUIDE', title, a.user.row[U.NOME], '');
    return { status: 'success', guide: ng };
  } finally { lock.releaseLock(); }
}
function guideDelete_(b) {
  const a = authUser_(b.token, 2);
  if (a.error) return a.error;
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const list = guidesRead_(), g = list.find(x => x.id === String(b.id || ''));
    if (!g) return { status: 'success' };
    guidesFile_().setContent(JSON.stringify(list.filter(x => x.id !== g.id)));
    const all = guideSecGet_(); if (all[g.id]) { delete all[g.id]; props_().setProperty('guide_sec', JSON.stringify(all)); }
    log_('Guida tolta', 'GUIDE', g.title, a.user.row[U.NOME], '');
    return { status: 'success' };
  } finally { lock.releaseLock(); }
}

/* ------------------------------------------------------------------ guide installazione: credenziali riservate */
// Le credenziali degli apparati NON stanno nel codice (il repository è pubblico): le inserisce un amministratore dall'app
// e si mandano solo agli account approvati.
function guideSecGet_() { try { return JSON.parse(props_().getProperty('guide_sec') || '{}'); } catch (e) { return {}; } }
function guideSecrets_(b) {
  const a = authUser_(b.token, 1);
  if (a.error) return a.error;
  const all = guideSecGet_(), out = {};
  Object.keys(all).forEach(k => { out[k] = { user: all[k].user, pass: all[k].pass, data: all[k].data }; });
  return { status: 'success', secrets: out, canEdit: ROLE_LEVEL[ruolo_(a.user.row)] >= 2 };
}
function guideSecretSet_(b) {
  const a = authUser_(b.token, 2);
  if (a.error) return a.error;
  const key = String(b.key || '');
  if (!/^[a-z0-9_]{3,40}$/.test(key)) return err_('input', 'Guida non valida');
  const user = String(b.user || '').trim().slice(0, 80), pass = String(b.pass || '').trim().slice(0, 80);
  const all = guideSecGet_();
  if (!user && !pass) delete all[key];
  else all[key] = { user, pass, data: nowIt_(), autore: String(a.user.row[U.NOME] || '') };
  props_().setProperty('guide_sec', JSON.stringify(all));
  log_('Credenziali guida aggiornate', 'GUIDE', key, a.user.row[U.NOME], user || pass ? 'aggiornate' : 'tolte');   // mai i valori nel registro
  return { status: 'success' };
}

/* ------------------------------------------------------------------ formazione: quiz colori */
const QUIZ_TRACKS = ['fibercop', 'openfiber', 'enel', 'mista', 'tecnica'];
/** Salva il miglior risultato dell'esame finale di un percorso (si vede in Gestione utenti). */
/* Esame in corso: lo stesso account non deve essere aperto su un altro dispositivo.
   Il telefono che fa l'esame lo segnala all'inizio e ogni 20 secondi; se nel frattempo arriva una richiesta
   dallo stesso account da un altro dispositivo, l'esame viene annullato (e il server lo annulla comunque al salvataggio). */
const QZ_LIVE_TTL = 75 * 1000;
function qzDevOk_(did, sig) {
  return { did: String(did || '').replace(/[^\w-]/g, '').slice(0, 24), sig: /^[a-z0-9]{6,16}$/.test(String(sig || '')) ? String(sig) : '' };
}
function qzOther_(live, d) {
  if (!live || !d.did) return false;
  return live.did !== d.did;
}
function qzGet_(email) { try { return JSON.parse(CacheService.getScriptCache().get('qzl_' + email) || 'null'); } catch (e) { return null; } }
function qzPut_(email, live) { try { CacheService.getScriptCache().put('qzl_' + email, JSON.stringify(live), 1800); } catch (e) {} }
/** Chiamata da ogni richiesta con il codice del dispositivo: se c'è un esame in corso altrove, lo segna. */
function quizSeen_(email, did, sig, devName) {
  const live = qzGet_(email), d = qzDevOk_(did, sig);
  if (!live || live.end || Date.now() - live.t > QZ_LIVE_TTL || !qzOther_(live, d)) return false;
  if (!live.other) { live.other = 'account aperto anche su un altro dispositivo' + (devName ? ' (' + cleanDev_(devName) + ')' : '') + ' durante l\'esame'; qzPut_(email, live); }
  return true;
}
function quizLive_(b) {
  const a = authUser_(b.token, 1);
  if (a.error) return a.error;
  const email = normEmail_(a.user.row[U.EMAIL]), d = qzDevOk_(b.did, b.dsig), sid = String(b.sid || '').replace(/[^\w-]/g, '').slice(0, 24);
  if (!sid) return err_('input', 'Sessione esame mancante');
  let live = qzGet_(email);
  const fresh = live && !live.end && Date.now() - live.t <= QZ_LIVE_TTL;
  if (b.fase === 'start') {
    // un esame era già in corso su un altro dispositivo: due dispositivi insieme, annullati entrambi
    const doppio = fresh && live.sid !== sid && qzOther_(live, d);
    const other = doppio ? 'esame aperto contemporaneamente su due dispositivi' : '';
    qzPut_(email, { sid, did: d.did, sig: d.sig, t: Date.now(), other, prev: doppio ? live.sid : '' });
    return { status: 'success', other };
  }
  if (!live || live.sid !== sid) {
    // il mio esame è stato sostituito da uno partito su un altro dispositivo
    if (live && live.prev === sid) return { status: 'success', other: live.other || 'esame aperto contemporaneamente su due dispositivi' };
    return { status: 'success', other: '' };
  }
  if (b.fase === 'end') { live.end = Date.now(); qzPut_(email, live); return { status: 'success', other: live.other || '' }; }
  live.t = Date.now(); qzPut_(email, live);
  return { status: 'success', other: live.other || '' };
}

function quizSave_(b) {
  const a = authUser_(b.token, 1);
  if (a.error) return a.error;
  const track = String(b.track || '');
  if (!QUIZ_TRACKS.includes(track)) return err_('input', 'Percorso non valido');
  let pct = Math.max(0, Math.min(100, Math.round(Number(b.pct) || 0)));
  const punti = Math.max(0, Math.min(5000, Math.round(Number(b.punti) || 0)));
  const email = normEmail_(a.user.row[U.EMAIL]), key = 'quiz_' + email, p = props_();
  let q = {}; try { q = JSON.parse(kvGet_(key) || '{}'); } catch (e) {}
  const prev = q[track] || {};
  const exam = b.exam !== false;
  // controlli contro chi bara: pagina lasciata durante l'esame, testo copiato, esame finito troppo in fretta
  const uscite = Math.max(0, Math.min(99, Math.round(Number(b.uscite) || 0))), copie = Math.max(0, Math.min(99, Math.round(Number(b.copie) || 0)));
  const nDom = Math.max(1, Math.min(50, Math.round(Number(b.n) || 10))), durata = Math.max(0, Number(b.durata) || 0);
  const motivi = [];
  // esame fatto mentre l'account era aperto su un altro dispositivo: annullato anche se il telefono non lo ha detto
  const live = qzGet_(email), sid = String(b.sid || '');
  let altroDisp = '';
  if (live && sid && (live.sid === sid || live.prev === sid) && live.other) altroDisp = live.other;
  if (b.motivo === 'dispositivi' && !altroDisp) altroDisp = 'account aperto anche su un altro dispositivo durante l\'esame';
  if (altroDisp) { b.annullato = true; pct = 0; }
  if (altroDisp && exam) motivi.push('esame annullato: ' + altroDisp);
  else if (b.annullato) motivi.push('esame annullato: pagina lasciata ' + uscite + ' volte');
  else if (uscite) motivi.push('pagina lasciata ' + uscite + (uscite === 1 ? ' volta' : ' volte'));
  if (copie) motivi.push('testo copiato ' + copie + (copie === 1 ? ' volta' : ' volte'));
  const troppoVeloce = exam && b.durata != null && durata < nDom * 1200;
  if (troppoVeloce) motivi.push('finito in ' + Math.round(durata / 1000) + ' s per ' + nDom + ' domande');
  if (motivi.length) {
    const f = Array.isArray(q._flag) ? q._flag : [];
    f.push({ track, data: nowIt_(), motivo: motivi.join(' · '), pct });
    q._flag = f.slice(-10);
    if (exam) log_('Formazione: comportamento sospetto', 'FORMAZIONE', track, a.user.row[U.NOME], motivi.join(' · '));
  }
  const passed = exam && pct >= 90 && !b.annullato && !troppoVeloce;
  if (sid && live && live.sid === sid) { live.end = Date.now(); qzPut_(email, live); }
  // riepilogo generale (punti totali e grado) per la classifica degli amministratori
  q._xp = Math.max(Number(q._xp) || 0, Math.max(0, Math.min(100000, Math.round(Number(b.xp) || 0))));
  q._grado = String(b.grado || q._grado || '').slice(0, 40);
  q._ultimo = nowIt_(); q._partite = (Number(q._partite) || 0) + 1;
  if (exam) q[track] = { best: Math.max(prev.best || 0, pct), punti: Math.max(prev.punti || 0, punti), ok: !!(prev.ok || passed), data: (passed && !prev.ok) ? nowIt_() : (prev.data || ''), prove: (prev.prove || 0) + 1 };
  kvSet_(key, JSON.stringify(q));
  if (passed && !prev.ok) log_('Formazione superata', 'FORMAZIONE', track, a.user.row[U.NOME], pct + '%');
  return { status: 'success', quiz: q, annullato: !!altroDisp, motivo: altroDisp };
}

/* ------------------------------------------------------------------ lettura */
/** Privacy: il nome di chi ha fatto la ribattitura lo vede solo il proprietario; gli altri vedono solo il proprio. */
function techFor_(viewer, name) {
  if (!viewer || viewer.owner) return String(name || '');
  return viewer.me && norm_(name) === viewer.me ? String(name || '') : '';
}
const viewerOf_ = a => ({ owner: ROLE_LEVEL[ruolo_(a.user.row)] >= 3, me: norm_(a.user.row[U.NOME]) });
function readRib_(viewer) {
  const values = ribSheet_().getDataRange().getValues();
  const data = {};
  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    const pfs = norm_(row[0]), spl = norm_(row[1]);
    if (!pfs || !spl) continue;
    const ottici = [];
    for (let i = 0; i < N_OTTICI; i++) ottici.push({ ottico: i + 1, pte: String(row[4 + i * 2] || ''), fibra: String(row[5 + i * 2] || '') });
    (data[pfs] = data[pfs] || {})[spl] = { updatedAt: String(row[2] || ''), tecnico: techFor_(viewer, row[3]), ottici: ottici, fotoId: String(row[RIB_FOTO_COL - 1] || ''), note: String(row[RIB_NOTE_COL - 1] || '') };
  }
  return data;
}

/** Il bollino “verificata” lo vedono tutti (con la data); chi l'ha verificata solo gli amministratori. */
const verFor_ = (admin, v) => { v = String(v || ''); return admin ? v : v.split(' · ')[0]; };
function readPos_(admin) {
  const out = {};
  allPosSheets_().forEach(sh => {
  const values = sh.getDataRange().getValues();
  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    const pfs = norm_(row[1]);
    const lat = Number(String(row[2]).replace(',', '.')), lng = Number(String(row[3]).replace(',', '.'));
    if (!pfs || !isFinite(lat) || !isFinite(lng)) continue;
    out[pfs] = { anello: norm_(row[0]), pfs: pfs, lat: lat, lng: lng, note: String(row[4] || ''), tecnico: String(row[5] || ''), updatedAt: String(row[6] || ''), fotoId: String(row[7] || ''), verificata: verFor_(admin, row[10]) };
  }
  });
  return out;
}

function history_(pfs, splitter, viewer) {
  const values = logSheet_().getDataRange().getValues();
  const out = [];
  for (let r = values.length - 1; r >= 1 && out.length < 50; r--) {
    const row = values[r];
    if (norm_(row[2]) === pfs && norm_(row[3]) === splitter) out.push({ data: String(row[0]), azione: String(row[1]), tecnico: techFor_(viewer, row[4]), dettaglio: String(row[5]) });
  }
  return out;
}

/* ------------------------------------------------------------------ notifiche agli amministratori */
const CONTENT_ACTIONS = ['Creata', 'Modificata', 'Eliminata', 'Posizione salvata', 'Posizione modificata', 'Posizione eliminata', 'Importazione posizioni', 'Correzione proposta', 'Posizione verificata', 'Verifica rimossa', 'Uso anomalo', 'Richiesta di accesso', 'Richiesta di sblocco', 'Spiegazione dispositivi', 'Nota aggiunta'];
/** Contenuti aggiunti o modificati dagli altri utenti dopo la riga «since» dello Storico (le più recenti per prime). */
function activity_(ad, since) {
  const sh = logSheet_(), last = sh.getLastRow();
  const me = norm_(ad.user.row[U.NOME]);
  const from = Math.max(2, since > 0 ? Math.max(since + 1, last - 1500) : last - 300);
  const out = { status: 'success', last: last, items: [], count: 0 };
  if (last < from) return out;
  const values = sh.getRange(from, 1, last - from + 1, 6).getValues();
  for (let i = values.length - 1; i >= 0; i--) {
    const row = values[i];
    if (CONTENT_ACTIONS.indexOf(String(row[1])) < 0 || norm_(row[4]) === me) continue;
    out.count++;
    if (out.items.length < (since > 0 ? 80 : 30)) out.items.push({ r: from + i, data: String(row[0]), azione: String(row[1]), pfs: String(row[2]), splitter: String(row[3]), tecnico: String(row[4]), dettaglio: String(row[5]).slice(0, 160) });
  }
  return out;
}

function doGet(e) {
  CHAT_P_ = null;
  const p = (e && e.parameter) || {};
  if (!teamOk_(p.key)) return json_({ status: 'error', code: 'auth', message: 'Codice squadra mancante o errato' });
  // i dati non sono più leggibili senza account: si chiedono con POST { action: "data", token }
  return json_({ status: 'error', code: 'login', version: SCRIPT_VERSION, utenti: activeUsersCount_(), message: 'Accedi con un account approvato per vedere PFS, posizioni e ribattiture' });
}

/* ------------------------------------------------------------------ scrittura */
function diffOttici_(oldRow, newRow) {
  const changes = [];
  for (let i = 0; i < N_OTTICI; i++) {
    const op = String(oldRow[4 + i * 2] || ''), np = String(newRow[4 + i * 2] || '');
    const oi = String(oldRow[5 + i * 2] || ''), ni = String(newRow[5 + i * 2] || '');
    if (op !== np) changes.push('O' + (i + 1) + ' permuta ' + (op || '—') + ' → ' + (np || '—'));
    if (oi !== ni) changes.push('O' + (i + 1) + ' ID ' + (oi || '—') + ' → ' + (ni || '—'));
  }
  return changes;
}

function saveRib_(b) {
  const pfs = norm_(b.pfs), splitter = norm_(b.splitter);
  if (!pfs || !splitter) return { status: 'error', message: 'PFS o splitter mancante' };
  const sh = ribSheet_();
  const values = sh.getDataRange().getValues();
  const rowNum = findRow_(values, row => norm_(row[0]) === pfs && norm_(row[1]) === splitter);
  const oldRow = rowNum > 0 ? values[rowNum - 1] : null;

  let fotoId = oldRow ? String(oldRow[RIB_FOTO_COL - 1] || '') : '';
  if (b.photo) fotoId = saveFoto_(b.photo, fotoName_(pfs, splitter)) || fotoId;
  else if (b.fotoId !== undefined) fotoId = String(b.fotoId || '');

  // il nome non arriva più a tutti i telefoni: se manca resta quello già salvato, altrimenti quello dell'account che salva
  const tec = norm_(b.tecnico) || (oldRow ? norm_(oldRow[3]) : '') || (b._me ? norm_(b._me[U.NOME]) : '');
  b.tecnico = tec;
  const row = [pfs, splitter, String(b.timestamp || nowIt_()), tec];
  const byNum = {};
  (b.ottici || []).forEach(o => { byNum[Number(o.ottico)] = o; });
  for (let i = 1; i <= N_OTTICI; i++) { const o = byNum[i] || {}; row.push(norm_(o.pte), norm_(o.fibra)); }
  row.push(fotoId);
  // le app precedenti alla v9 non mandano la nota: in quel caso resta quella già salvata
  const oldNote = oldRow ? String(oldRow[RIB_NOTE_COL - 1] || '') : '';
  const note = b.note === undefined ? oldNote : String(b.note || '').trim().slice(0, 2000);
  row.push(note);

  if (rowNum > 0) {
    // un invio più vecchio della versione sul foglio (es. un telefono che rimanda l'archivio scaricato prima) non la sovrascrive
    const tNew = itKey_(b.timestamp), tOld = itKey_(oldRow[2]);
    if (tNew && tOld && tNew < tOld) {
      log_('Invio ignorato', pfs, splitter, b.tecnico, 'Versione del ' + b.timestamp + ' più vecchia di quella sul foglio (' + oldRow[2] + ')');
      return { status: 'success', saved: false, stale: true, fotoId: String(oldRow[RIB_FOTO_COL - 1] || '') };
    }
    const oldFoto = String(oldRow[RIB_FOTO_COL - 1] || '');
    const ch = diffOttici_(oldRow, row);
    // reinvio identico: non riscrive la riga e non cambia il tecnico
    if (!ch.length && !b.photo && note === oldNote && fotoId === oldFoto) return { status: 'success', saved: true, unchanged: true, fotoId: fotoId };
    if (b.photo) ch.push('nuova foto');
    if (note !== oldNote) ch.push('note aggiornate');
    writeRows_(sh, rowNum, [row]);
    log_('Modificata', pfs, splitter, b.tecnico, ch.length ? ch.join('; ') : 'Nessuna modifica agli ottici');
  } else {
    appendText_(sh, row);
    let n = 0; for (let i = 0; i < N_OTTICI; i++) if (row[4 + i * 2] || row[5 + i * 2]) n++;
    log_('Creata', pfs, splitter, b.tecnico, n + ' ottici compilati' + (b.photo ? ', con foto' : ''));
  }
  return { status: 'success', saved: true, fotoId: fotoId };
}

function deleteRib_(b) {
  const pfs = norm_(b.pfs), splitter = norm_(b.splitter);
  const sh = ribSheet_();
  const rowNum = findRow_(sh.getDataRange().getValues(), row => norm_(row[0]) === pfs && norm_(row[1]) === splitter);
  if (rowNum > 0) { sh.deleteRow(rowNum); log_('Eliminata', pfs, splitter, b.tecnico, 'Ribattitura eliminata'); }
  return { status: 'success', deleted: rowNum > 0 };
}

function distM_(a, b) {
  const R = 6371000, t = x => x * Math.PI / 180;
  const h = Math.pow(Math.sin(t(b.lat - a.lat) / 2), 2) + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.pow(Math.sin(t(b.lng - a.lng) / 2), 2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

function savePos_(b) {
  const pfs = norm_(b.pfs);
  const lat = Number(b.lat), lng = Number(b.lng);
  if (!pfs || !isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return { status: 'error', message: 'PFS o coordinate non validi' };
  const anello = norm_(b.anello) || (/^([A-Z]+_\d+)/.exec(pfs) || [, pfs.split('/')[0]])[1];
  const sh = posSheetFor_(pfs, anello);
  ensureRevHeader_(sh);
  const ix = posIndex_(sh), rowNum = ix.idx[pfs] || -1;
  const oldRow = rowNum > 0 ? sh.getRange(rowNum, 1, 1, POS_REV_COL).getValues()[0] : null;

  let fotoId = oldRow ? String(oldRow[7] || '') : '';
  if (b.photo) fotoId = saveFoto_(b.photo, fotoName_(pfs, 'PFS')) || fotoId;
  else if (b.fotoId !== undefined) fotoId = String(b.fotoId || '');

  const row = posRow_(anello, pfs, lat, lng, b.note, b.tecnico, b.timestamp, fotoId, nextPosRev_());
  if (rowNum > 0) {
    const moved = distM_({ lat: Number(oldRow[2]), lng: Number(oldRow[3]) }, { lat: lat, lng: lng });
    const ch = [];
    if (moved >= 1) ch.push('spostato di ' + Math.round(moved) + ' m');
    if (String(oldRow[4] || '') !== row[4]) ch.push('note aggiornate');
    if (norm_(oldRow[0]) !== anello) ch.push('anello ' + norm_(oldRow[0]) + ' → ' + anello);
    if (b.photo) ch.push('nuova foto');
    writeRows_(sh, rowNum, [row]);
    log_('Posizione modificata', pfs, '', b.tecnico, ch.length ? ch.join('; ') : 'Nessuna modifica');
  } else {
    appendText_(sh, row);
    log_('Posizione salvata', pfs, '', b.tecnico, row[2] + ', ' + row[3] + (b.photo ? ', con foto' : ''));
  }
  return { status: 'success', saved: true, fotoId: fotoId };
}

/** Salvataggio di molte posizioni in una volta sola (importazione da Google My Maps). */
function savePosBatch_(b) {
  const items = Array.isArray(b.items) ? b.items : [];
  const skipExisting = b.onlyNew === true;   // importazione: i PFS già presenti non si toccano
  const rev = nextPosRev_();
  let added = 0, updated = 0, skipped = 0, existing = 0;
  const seen = {}, groups = { pos: [], cen: [] };
  items.forEach(it => {
    const pfs = norm_(it.pfs), lat = Number(it.lat), lng = Number(it.lng);
    if (!pfs || !isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || seen[pfs]) { skipped++; return; }
    seen[pfs] = true;
    const anello = norm_(it.anello) || (/^([A-Z]+_\d+)/.exec(pfs) || [, pfs.split('/')[0]])[1];
    groups[isCenCode_(pfs, anello) ? 'cen' : 'pos'].push({ it: it, pfs: pfs, lat: lat, lng: lng, anello: anello });
  });
  [['pos', posSheet_], ['cen', cenSheet_]].forEach(([g, getSh]) => {
    if (!groups[g].length) return;
    const sh = getSh();
    ensureRevHeader_(sh);
    const ix = posIndex_(sh), newRows = [];
    groups[g].forEach(x => {
      const r = ix.idx[x.pfs], it = x.it;
      if (r) {
        if (skipExisting) { existing++; return; }
        const old = sh.getRange(r, 1, 1, POS_REV_COL).getValues()[0];
        writeRows_(sh, r, [posRow_(x.anello, x.pfs, x.lat, x.lng, (it.note === undefined || it.note === '') ? old[4] : it.note, it.tecnico, it.timestamp, String(old[7] || ''), rev)]);
        updated++;
      } else {
        newRows.push(posRow_(x.anello, x.pfs, x.lat, x.lng, it.note, it.tecnico, it.timestamp, '', rev)); added++;
      }
    });
    if (newRows.length) writeRows_(sh, ix.last + 1, newRows);   // in coda, in un colpo solo
  });
  if (added || updated) log_('Importazione posizioni', 'IMPORTAZIONE', '', b.tecnico, added + ' nuove, ' + updated + ' aggiornate' + (existing ? ', ' + existing + ' già presenti' : '') + (skipped ? ', ' + skipped + ' scartate' : ''));
  return { status: 'success', added: added, updated: updated, existing: existing, skipped: skipped, unchanged: !(added || updated) };
}

function deletePos_(b) {
  const pfs = norm_(b.pfs);
  const f = findPosRow_(pfs);
  if (f) { f.sh.deleteRow(f.row); logPosDeleted_(pfs, nextPosRev_()); log_('Posizione eliminata', pfs, '', b.tecnico, ''); }
  return { status: 'success', deleted: !!f };
}


/* ==================================================================
   NOTIFICHE SUL TELEFONO (Web Push, anche ad app chiusa)
   Il telefono riceve solo un "segnale" (senza contenuto, niente da cifrare); il service worker
   chiede poi allo script i messaggi non letti dell'account (pushInbox).
   Firma VAPID ES256 (curva P-256) fatta qui con BigInt: le chiavi nascono e restano nelle proprietà dello script.
   ================================================================== */
const PUSH_ADMIN_ACTIONS = {
  'Richiesta di accesso': ['Nuova richiesta di accesso', '#utenti'],
  'Correzione proposta': ['Correzione da approvare', '#correzioni'],
  'Uso anomalo': ['Uso anomalo di un account', '#utenti'],
  'Richiesta di sblocco': ['Richiesta di sblocco di un account', '#utenti'],
  'Spiegazione dispositivi': ['Un tecnico ha spiegato i suoi dispositivi', '#utenti']
};
const SH_PUSH = 'Push', SH_MSG = 'Messaggi';
const pushSheet_ = () => sheet_(SH_PUSH, ['EMAIL', 'ENDPOINT', 'DISPOSITIVO', 'CREATO', 'ULTIMO_INVIO']);
const msgSheet_ = () => sheet_(SH_MSG, ['EMAIL', 'DATA', 'TITOLO', 'TESTO', 'LINK', 'LETTO']);
const B0_ = BigInt(0), B1_ = BigInt(1), B2_ = BigInt(2), B3_ = BigInt(3), B4_ = BigInt(4), B8_ = BigInt(8), B255_ = BigInt(255);
const EC = {
  p: BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff'),
  n: BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
  b: BigInt('0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b'),
  gx: BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'),
  gy: BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')
};
const ecMod_ = (a, m) => { const r = a % m; return r < B0_ ? r + m : r; };
function ecInv_(a, m) { let [x, y, u, v] = [ecMod_(a, m), m, B1_, B0_]; while (x !== B0_) { const q = y / x; [x, y] = [y - q * x, x]; [u, v] = [v - q * u, u]; } return ecMod_(v, m); }
// punti in coordinate di Jacobi [X, Y, Z]
function ecDbl_(P) {
  const p = EC.p, [X, Y, Z] = P; if (Y === B0_ || Z === B0_) return [B0_, B1_, B0_];
  const YY = Y * Y % p, S = B4_ * X * YY % p, ZZ = Z * Z % p, M = B3_ * (X - ZZ) * (X + ZZ) % p;
  const X3 = ecMod_(M * M - B2_ * S, p), Y3 = ecMod_(M * (S - X3) - B8_ * YY * YY, p), Z3 = B2_ * Y * Z % p;
  return [X3, Y3, Z3];
}
function ecAdd_(P, Q) {
  const p = EC.p; if (P[2] === B0_) return Q; if (Q[2] === B0_) return P;
  const Z1Z1 = P[2] * P[2] % p, Z2Z2 = Q[2] * Q[2] % p;
  const U1 = P[0] * Z2Z2 % p, U2 = Q[0] * Z1Z1 % p, S1 = P[1] * Q[2] % p * Z2Z2 % p, S2 = Q[1] * P[2] % p * Z1Z1 % p;
  if (U1 === U2) return S1 === S2 ? ecDbl_(P) : [B0_, B1_, B0_];
  const H = ecMod_(U2 - U1, p), R = ecMod_(S2 - S1, p), HH = H * H % p, HHH = H * HH % p, V = U1 * HH % p;
  const X3 = ecMod_(R * R - HHH - B2_ * V, p), Y3 = ecMod_(R * (V - X3) - S1 * HHH, p), Z3 = P[2] * Q[2] % p * H % p;
  return [X3, Y3, Z3];
}
function ecMul_(k) {
  let R = [B0_, B1_, B0_], Q = [EC.gx, EC.gy, B1_];
  while (k > B0_) { if (k & B1_) R = ecAdd_(R, Q); Q = ecDbl_(Q); k >>= B1_; }
  const zi = ecInv_(R[2], EC.p), zi2 = zi * zi % EC.p;
  return [R[0] * zi2 % EC.p, R[1] * zi2 % EC.p * zi % EC.p];
}
const bytesToBig_ = bytes => bytes.reduce((n, x) => (n << B8_) + BigInt(x & 255), B0_);
function bigToBytes_(n, len) { const out = new Array(len).fill(0); for (let i = len - 1; i >= 0; i--) { out[i] = Number(n & B255_); n >>= B8_; } return out; }
const signed_ = arr => arr.map(x => x > 127 ? x - 256 : x);   // Apps Script usa byte con segno
const b64url_ = bytes => Utilities.base64EncodeWebSafe(signed_(bytes)).replace(/=+$/, '');
/** Chiavi VAPID: create una volta sola e conservate nelle proprietà dello script. */
function vapidKeys_() {
  const p = props_();
  let d = p.getProperty('VAPID_D'), pub = p.getProperty('VAPID_PUB');
  if (d && pub) return { d: BigInt('0x' + d), pub: pub };
  let k = B0_;
  while (k <= B0_ || k >= EC.n) {
    const seed = Utilities.getUuid() + Utilities.getUuid() + Date.now() + Math.random();
    k = bytesToBig_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed)) % EC.n;
  }
  const P = ecMul_(k);
  pub = b64url_([4].concat(bigToBytes_(P[0], 32), bigToBytes_(P[1], 32)));
  p.setProperty('VAPID_D', k.toString(16)); p.setProperty('VAPID_PUB', pub);
  return { d: k, pub: pub };
}
/** Firma ES256 (nonce deterministico: HMAC della chiave privata sul messaggio). */
function es256_(msg, d) {
  const hash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, msg, Utilities.Charset.UTF_8);
  const z = bytesToBig_(hash), dBytes = signed_(bigToBytes_(d, 32));
  for (let ctr = 0; ctr < 16; ctr++) {
    const k = bytesToBig_(Utilities.computeHmacSignature(Utilities.MacAlgorithm.HMAC_SHA_256, hash.concat([ctr]), dBytes)) % EC.n;
    if (k === B0_) continue;
    const r = ecMul_(k)[0] % EC.n; if (r === B0_) continue;
    const sg = ecInv_(k, EC.n) * (z + r * d) % EC.n; if (sg === B0_) continue;
    return b64url_(bigToBytes_(r, 32).concat(bigToBytes_(sg, 32)));
  }
  throw new Error('firma non riuscita');
}
function vapidAuth_(endpoint) {
  const aud = /^(https:\/\/[^/]+)/.exec(endpoint)[1], c = CacheService.getScriptCache(), ck = 'vapid_' + aud.replace(/\W/g, '').slice(0, 200);
  const hit = c.get(ck); if (hit) return hit;
  const keys = vapidKeys_(), enc = o => Utilities.base64EncodeWebSafe(JSON.stringify(o), Utilities.Charset.UTF_8).replace(/=+$/, '');
  const unsigned = enc({ typ: 'JWT', alg: 'ES256' }) + '.' + enc({ aud: aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://napoltano.github.io/fiber-tools/' });
  const auth = 'vapid t=' + unsigned + '.' + es256_(unsigned, keys.d) + ', k=' + keys.pub;
  c.put(ck, auth, 6 * 3600);
  return auth;
}
/** Messaggio per uno o più account + segnale ai loro telefoni. */
function notify_(emails, titolo, testo, link) {
  emails = [...new Set(emails.map(normEmail_).filter(Boolean))];
  if (!emails.length) return 0;
  const psh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_PUSH);
  if (!psh || psh.getLastRow() < 2) return 0;
  const subs = psh.getRange(2, 1, psh.getLastRow() - 1, 5).getValues().map((r, i) => ({ email: normEmail_(r[0]), endpoint: String(r[1]), row: i + 2 })).filter(x => emails.includes(x.email) && /^https:\/\//.test(x.endpoint));
  if (!subs.length) return 0;
  const now = nowIt_(), withSub = [...new Set(subs.map(x => x.email))];
  const msh = msgSheet_();
  writeRows_(msh, msh.getLastRow() + 1, withSub.map(e => [e, now, String(titolo).slice(0, 80), String(testo || '').slice(0, 200), String(link || ''), '']));
  let res = [];
  try {
    res = UrlFetchApp.fetchAll(subs.map(x => ({ url: x.endpoint, method: 'post', muteHttpExceptions: true, payload: '', contentType: 'application/octet-stream',
      headers: { TTL: '86400', Urgency: 'high', Authorization: vapidAuth_(x.endpoint) } })));
  } catch (e) { Logger.log('push: ' + e); return 0; }
  // iscrizioni scadute (telefono disinstallato o permesso tolto): via dal foglio
  const dead = subs.filter((x, i) => res[i] && [404, 410].includes(res[i].getResponseCode())).map(x => x.row).sort((a, b) => b - a);
  dead.forEach(r => psh.deleteRow(r));
  return subs.length - dead.length;
}
function adminEmails_() { return readUsers_().rows.filter(u => stato_(u.row) === 'attivo' && ROLE_LEVEL[ruolo_(u.row)] >= 2).map(u => u.row[U.EMAIL]); }
const notifyAdmins_ = (titolo, testo, link) => notify_(adminEmails_(), titolo, testo, link);
function pushSubscribe_(b) {
  const me = b._me, email = normEmail_(me[U.EMAIL]), ep = String(b.endpoint || '');
  if (!/^https:\/\/[\w.-]+\//.test(ep) || ep.length > 1500) return err_('input', 'Iscrizione non valida');
  const sh = pushSheet_(), last = sh.getLastRow();
  const rows = last > 1 ? sh.getRange(2, 1, last - 1, 2).getValues() : [];
  const i = rows.findIndex(r => String(r[1]) === ep);
  const row = [email, ep, cleanDev_(b.device) || '', nowIt_(), ''];
  if (i >= 0) writeRows_(sh, i + 2, [row]); else appendText_(sh, row);
  return { status: 'success', unchanged: true };
}
function pushUnsubscribe_(b) {
  const ep = String(b.endpoint || ''), sh = pushSheet_(), last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 2, last - 1, 1).getValues().map((r, i) => String(r[0]) === ep ? i + 2 : 0).filter(Boolean).sort((a, b) => b - a).forEach(r => sh.deleteRow(r));
  return { status: 'success', unchanged: true };
}
function pushTest_(b) {
  const n = notify_([b._me[U.EMAIL]], 'Notifica di prova', 'Le notifiche di Fiber Tools funzionano su questo telefono 👍', '');
  return { status: 'success', unchanged: true, sent: n };
}
/** Messaggi non letti dell'account (li legge il service worker quando arriva il segnale). */
function pushInbox_(a) {
  const email = normEmail_(a.user.row[U.EMAIL]), sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_MSG);
  if (!sh || sh.getLastRow() < 2) return { status: 'success', messages: [] };
  const lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) return { status: 'success', messages: [] };
  try {
    const n = sh.getLastRow() - 1, vals = sh.getRange(2, 1, n, 6).getValues(), out = [];
    vals.forEach((r, i) => { if (normEmail_(r[0]) === email && !r[5]) { out.push({ data: String(r[1]), titolo: String(r[2]), testo: String(r[3]), link: String(r[4]) }); vals[i][5] = '1'; } });
    if (out.length) sh.getRange(2, 6, n, 1).setNumberFormat('@').setValues(vals.map(r => [String(r[5] || '')]));
    // pulizia: tengo al massimo 3000 messaggi
    if (n > 3000) sh.deleteRows(2, n - 3000);
    return { status: 'success', messages: out.slice(-5) };
  } finally { lock.releaseLock(); }
}

/* ==================================================================
   NOTE DEI COLLEGHI su un PFS (si accumulano, non si sovrascrivono)
   ================================================================== */
const SH_COM = 'Commenti';
const comSheet_ = () => sheet_(SH_COM, ['ID', 'DATA', 'PFS', 'TECNICO', 'EMAIL', 'SOCIETA', 'TESTO']);
function listComments_(a, pfs) {
  pfs = norm_(pfs);
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_COM), me = normEmail_(a.user.row[U.EMAIL]), admin = ROLE_LEVEL[ruolo_(a.user.row)] >= 2;
  if (!sh || sh.getLastRow() < 2) return { status: 'success', comments: [] };
  const out = sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues().filter(r => norm_(r[2]) === pfs)
    .map(r => ({ id: String(r[0]), data: String(r[1]), tecnico: String(r[3]), societa: String(r[5]), testo: String(r[6]), mine: normEmail_(r[4]) === me, canDelete: admin || normEmail_(r[4]) === me }));
  return { status: 'success', comments: out.slice(-100) };
}
function addComment_(b) {
  const me = b._me, pfs = norm_(b.pfs), testo = String(b.testo || '').replace(/\s+/g, ' ').trim().slice(0, 500);
  if (!pfs || testo.length < 2) return err_('input', 'Scrivi la nota');
  if (!findPosRow_(pfs)) return err_('input', 'Questo codice non è nell’archivio');
  const email = normEmail_(me[U.EMAIL]), nome = String(me[U.NOME] || email), sh = comSheet_();
  // chi ha già scritto su questo PFS riceve una notifica
  const prev = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues().filter(r => norm_(r[2]) === pfs).map(r => normEmail_(r[4])) : [];
  appendText_(sh, [Utilities.getUuid().slice(0, 8), nowIt_(), pfs, nome, email, String(me[U.SOC] || ''), testo]);
  log_('Nota aggiunta', pfs, '', nome, testo.slice(0, 120));
  try { notify_(prev.filter(e => e !== email), 'Nuova nota su ' + pfs, nome + ': ' + testo.slice(0, 120), '#pfs=' + encodeURIComponent(pfs)); } catch (e) {}
  return { status: 'success', unchanged: true };
}
function deleteComment_(b) {
  const me = b._me, sh = comSheet_(), last = sh.getLastRow(), id = String(b.id || '');
  if (last < 2) return err_('input', 'Nota non trovata');
  const rows = sh.getRange(2, 1, last - 1, 7).getValues(), i = rows.findIndex(r => String(r[0]) === id);
  if (i < 0) return err_('input', 'Nota non trovata');
  if (normEmail_(rows[i][4]) !== normEmail_(me[U.EMAIL]) && ROLE_LEVEL[ruolo_(me)] < 2) return err_('forbidden', 'Puoi eliminare solo le tue note');
  sh.deleteRow(i + 2);
  return { status: 'success', unchanged: true };
}

/* ------------------------------------------------------------------ chat di gruppo */
/*
 * Una sola chat per gli account approvati. Niente tempo reale: il telefono chiede "ci sono novità?" solo mentre la
 * chat è aperta; se la revisione non è cambiata la risposta è immediata e non tocca il foglio né conta come richiesta.
 * Parolacce e insulti: il messaggio non parte. Telefoni, email, password e codici vengono coperti prima di salvare.
 * 3 segnalazioni da persone diverse nascondono il messaggio finché un amministratore non decide.
 * I messaggi si cancellano da soli dopo 24 ore (CHAT_KEEP_MS): il foglio resta piccolo e veloce da leggere.
 */
const SH_CHAT = 'Chat', CHAT_HEADER = ['ID', 'MS', 'DATA', 'EMAIL', 'NOME', 'SOCIETA', 'TESTO', 'RISPOSTA_A', 'REAZIONI', 'STATO', 'SEGNALAZIONI', 'MODERATO_DA', 'FOTO', 'PRIVATO_A', 'RISOLTO', 'AUDIO', 'POSIZIONE', 'SCHEDA'];
const CH = { ID: 0, MS: 1, DATA: 2, EMAIL: 3, NOME: 4, SOC: 5, TXT: 6, RE: 7, REA: 8, ST: 9, SEG: 10, BY: 11, FOTO: 12, TO: 13, SOLVED: 14, AUD: 15, POS: 16, CARD: 17 };
const CHAT_AUDIO_MAX = 720000, CHAT_NEW_DM_DAY = 10;
const CHAT_QUICK_DEF = ['Arrivo', 'Ok, grazie!', 'Chiamami quando puoi', 'Fatto ✓', 'Ci guardo e ti dico'];
const CHAT_PIN_MAX_H = 12, CHAT_FOTO_MAX = 560000, CHAT_WORDS_MAX = 300;
const CHAT_KEEP_MS = 864e5, CHAT_MAX_LEN = 1000, CHAT_LIST = 150, CHAT_HIDE_AT = 3;
const CHAT_REASONS = ['offensivo', 'parolacce', 'spam', 'dati personali', 'altro'];
/* Velocità: nella stessa esecuzione le proprietà della chat si leggono una volta sola (una chiamata a Google invece di 6-8). */
let CHAT_P_ = null;
const chatP_ = () => CHAT_P_ || (CHAT_P_ = props_().getProperties());
const chatPGet_ = k => { const v = chatP_()[k]; return v === undefined ? null : v; };
function chatPSet_(k, v) { props_().setProperty(k, v); if (CHAT_P_) CHAT_P_[k] = v; }
function chatPDel_(k) { props_().deleteProperty(k); if (CHAT_P_) delete CHAT_P_[k]; }
/** Accesso leggero per le domande frequenti della chat: firma verificata sempre, dati dell'utente tenuti 60 secondi in memoria
 *  (così non si rilegge tutto l'elenco degli utenti ogni pochi secondi). Un blocco o un cambio di ruolo vale entro un minuto. */
function authLite_(token, minLevel) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return authUser_(token, minLevel);
  let payload; try { payload = unb64_(parts[0]); } catch (e) { return authUser_(token, minLevel); }
  if (b64_(Utilities.computeHmacSha256Signature(payload, secret_())) !== parts[1]) return authUser_(token, minLevel);
  const [email, exp, saltPart] = payload.split('|');
  if (!(Number(exp) > Date.now())) return authUser_(token, minLevel);
  const c = CacheService.getScriptCache(), k = 'ua_' + normEmail_(email);
  let row = null; try { row = JSON.parse(c.get(k) || 'null'); } catch (e) {}
  if (!row) {
    const a = authUser_(token, minLevel);
    if (a.user) { try { c.put(k, JSON.stringify(a.user.row), 60); } catch (e) {} }
    return a;
  }
  if (String(row[U.SALT]).slice(0, 8) !== saltPart || stato_(row) !== 'attivo' || ROLE_LEVEL[ruolo_(row)] < (minLevel || 1)) { c.remove(k); return authUser_(token, minLevel); }
  const u = { row, rowNum: 0 };
  if (countRequest_(u, null)) return { error: err_('blocked', blockedMsg_(email)) };
  return { user: u };
}
function chatSheet_() {
  const sh = sheet_(SH_CHAT, CHAT_HEADER);
  // foglio creato dalla v38: aggiunge l'intestazione FOTO
  if (sh.getLastColumn() < CHAT_HEADER.length || !sh.getRange(1, CH.CARD + 1).getValue()) sh.getRange(1, CH.FOTO + 1, 1, 6).setValues([CHAT_HEADER.slice(CH.FOTO)]);
  return sh;
}
/** Cartella privata delle foto della chat: non condivisa, le foto si vedono solo dall'app con un account approvato. */
function chatFolder_() {
  const p = props_(), id = p.getProperty('CHAT_FOLDER_ID');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  const f = DriveApp.createFolder('Fiber Tools Chat (foto, si cancellano dopo 24 ore)');
  p.setProperty('CHAT_FOLDER_ID', f.getId());
  return f;
}
function chatFotoTrash_(id) { if (!id) return; try { DriveApp.getFileById(String(id)).setTrashed(true); } catch (e) {} }
/** Parole vietate aggiunte dagli amministratori (già pulite come le parole dei messaggi). */
function chatCustomWords_() { try { return JSON.parse(chatPGet_('CHAT_WORDS') || '[]'); } catch (e) { return []; } }
function chatPin_() { try { const p = JSON.parse(chatPGet_('CHAT_PIN') || 'null'); return p && p.until > Date.now() ? p : null; } catch (e) { return null; } }

/* Parole vietate (dopo la pulizia: minuscole, senza accenti, 4→a 3→e 1→i 0→o 5→s 7→t, lettere ripetute ridotte a 2,
   lettere separate da punti o spazi riunite). EXACT = parola intera, PRE = inizio parola, IN = dentro la parola,
   PHRASE = dentro il testo tutto attaccato (bestemmie scritte in due parole). Elenco volutamente prudente: parole che
   hanno anche un significato normale non ci sono: sega, cesso, curva, finocchio, scopato, futuro, inculcare, Troia (il paese),
   Negri (il cognome), qira e rrota in albanese, negro e cono in spagnolo… Quello che sfugge lo fermano le segnalazioni. */
const CHAT_BAD = {
  EXACT: ['culo', 'culi', 'figa', 'fica', 'scemo', 'scema', 'scemi', 'sceme', 'mut', 'kar', 'qi', 'qiu', 'muie', 'puta', 'puto', 'putas', 'putos', 'ass', 'polla', 'verga', 'pizda', 'troie'],
  PRE: ['stronz', 'vaffancul', 'fancul', 'affancul', 'merd', 'puttan', 'zoccol', 'coglion', 'bastard', 'mignott', 'minchi', 'inculat', 'inculo', 'pompin', 'cornut', 'idiot', 'imbecill', 'cretin', 'deficient',
    'frocio', 'froci', 'ricchion', 'mongoloid', 'handicappat', 'cagat', 'cacat', 'mortacci', 'porcodio', 'diocan', 'porcamadonn', 'sfigat', 'fottut', 'fottit', 'fotter',
    'fuck', 'shit', 'bitch', 'asshole', 'cunt', 'motherf', 'wanker', 'nigg', 'fagg', 'retard', 'bullshit', 'dickhead',
    'pizd', 'futut', 'muist',
    'qifsh', 'pidh', 'byth', 'kurv',
    'joder', 'jodid', 'gilipoll', 'cabron', 'pendej', 'mierd', 'maricon', 'culero', 'hijoputa', 'hijodeputa', 'chinga'],
  IN: ['cazz', 'fuck', 'merda', 'stronz', 'puttan', 'vaffa'],
  IN_OK: ['cazzuol', 'cazzott'],
  PHRASE: ['porcodio', 'porcoddio', 'diocane', 'dioporco', 'diomaiale', 'diobestia', 'diostronzo', 'porcamadonna', 'madonnaputtana', 'madonnatroia', 'porcagiuda', 'diomerda', 'cristodio', 'diobastardo',
    'figliodiputtana', 'testadicazzo', 'pezzodimerda', 'vaiacagare', 'vaiafareinculo', 'hijodeputa', 'sonofabitch']
};
const CHAT_LEET = { '4': 'a', '@': 'a', '3': 'e', '€': 'e', '1': 'i', '!': 'i', '|': 'i', '0': 'o', '5': 's', '$': 's', '7': 't', '+': 't' };
/** Parole della frase pulite per il confronto con l'elenco. */
function chatWords_(text) {
  const base = String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ñ/g, 'n');
  const raw = base.split(/[\s,;:.?"'()\[\]{}\/\\_*~^<>=#-]+/).filter(Boolean);
  // il cambio numeri→lettere solo nelle parole che hanno anche lettere (un codice PFS non diventa una parola)
  let words = raw.map(w => /[a-z]/.test(w) ? w.replace(/[4@3€1!|05$7+]/g, c => CHAT_LEET[c]) : w).map(w => w.replace(/[^a-z0-9]/g, '').replace(/([a-z])\1{2,}/g, '$1$1')).filter(Boolean);
  // "c a z z o" e "c.a.z.z.o": lettere singole di fila riunite in una parola
  const out = []; let run = '';
  words.forEach(w => { if (w.length === 1 && /[a-z]/.test(w)) run += w; else { if (run) { out.push(run); run = ''; } out.push(w); } });
  if (run) out.push(run);
  return out;
}
/** Parole vietate trovate nel testo (vuoto = va bene). */
function chatBad_(text) {
  const words = chatWords_(text), found = [], one = x => x.replace(/([a-z])\1+/g, '$1');
  const hit = (w, f) => CHAT_BAD.EXACT.some(p => f(p) === w) || CHAT_BAD.PRE.some(p => w.indexOf(f(p)) === 0) || (CHAT_BAD.IN.some(p => w.indexOf(f(p)) >= 0) && !CHAT_BAD.IN_OK.some(p => w.indexOf(f(p)) >= 0));
  // lettere allungate apposta ("caaaazzzzo"): si confronta anche togliendo tutte le doppie, solo per quelle parole
  const stretched = new Set(String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/\s+/).filter(w => /([a-z])\1{2,}/.test(w)).length ? words : []);
  words.forEach(w => { if (hit(w, p => p) || (stretched.has(w) && hit(one(w), one))) found.push(w); });
  const extra = chatCustomWords_();
  if (extra.length) words.forEach(w => { if (extra.some(x => w.indexOf(x) === 0 || (x.length >= 5 && w.indexOf(x) >= 0) || (stretched.has(w) && one(w).indexOf(one(x)) === 0))) found.push(w); });
  const glued = words.join('').replace(/([a-z])\1+/g, '$1');
  extra.forEach(x => { if (x.length >= 6 && glued.indexOf(one(x)) >= 0) found.push(x); });
  CHAT_BAD.PHRASE.forEach(p => { if (glued.indexOf(p.replace(/([a-z])\1+/g, '$1')) >= 0) found.push(p); });
  return [...new Set(found)];
}
/** Copre i dati che in un gruppo grande non devono girare. Restituisce il testo e cosa è stato coperto. */
function chatMask_(text) {
  const hid = [];
  let t = String(text);
  t = t.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, () => { hid.push('email'); return '[email nascosta]'; });
  t = t.replace(/(^|[^\d])((?:(?:\+|00)39[\s.-]?)?(?:3\d{2}|0\d{1,3})(?:[\s.-]?\d){6,8})(?!\d)/g, (m, a) => { hid.push('telefono'); return a + '[numero nascosto]'; });
  t = t.replace(/\b(password|passw|pass|pwd|psw|pw|parola d[’']ordine|pin|credenziali)\b(\s*(?:è|e|:|=|-)?\s*)(\S+)/gi, (m, k, s) => { hid.push('password'); return k + s + '[nascosta]'; });
  t = t.replace(/\b(codice|cod\.?)\s+(portone|cancello|citofono|porta|ingresso|accesso)\b(\s*(?:è|e|:|=|-)?\s*)(\S+)/gi, (m, c, k, s) => { hid.push('codice'); return c + ' ' + k + s + '[nascosto]'; });
  return { text: t, hidden: [...new Set(hid)] };
}
const chatRev_ = () => Number(props_().getProperty('CHAT_REV') || 0);   // sempre fresco: serve al confronto delle novità
function chatBump_(newMsg) {
  const p = props_(), r = chatRev_() + 1;
  p.setProperty('CHAT_REV', String(r));
  if (newMsg) p.setProperty('CHAT_LAST', String(Date.now()));
  try { CacheService.getScriptCache().put('chat_rev', String(r), 21600); } catch (e) {}
  return r;
}
/** Revisione senza leggere le proprietà (cache): serve alla domanda veloce "ci sono novità?". */
function chatRevFast_() {
  try { const v = CacheService.getScriptCache().get('chat_rev'); if (v != null) return Number(v); } catch (e) {}
  const r = chatRev_();
  try { CacheService.getScriptCache().put('chat_rev', String(r), 21600); } catch (e) {}
  return r;
}
const chatMuteUntil_ = email => Number(kvGet_('chat_mute_' + email) || 0);
const chatJson_ = (v, d) => { try { return JSON.parse(v || '') || d; } catch (e) { return d; } };
const chatName_ = n => String(n || '').toLowerCase().replace(/(^|[\s'-])\S/g, c => c.toUpperCase());
function chatRows_() {
  const sh = chatSheet_(), last = sh.getLastRow();
  if (last < 2) return { sh, rows: [], first: 2 };
  const first = Math.max(2, last - CHAT_LIST * 2 + 1);   // margine per i messaggi eliminati o nascosti
  return { sh, rows: sh.getRange(first, 1, last - first + 1, CHAT_HEADER.length).getValues(), first };
}
function chatFind_(id) {
  const sh = chatSheet_(), last = sh.getLastRow();
  if (last < 2 || !id) return null;
  const ids = sh.getRange(2, 1, last - 1, 1).getValues();
  for (let i = ids.length - 1; i >= 0; i--) if (String(ids[i][0]) === String(id)) return { sh, rowNum: i + 2, row: sh.getRange(i + 2, 1, 1, CHAT_HEADER.length).getValues()[0] };
  return null;
}
/* ---- messaggi privati: stesse regole della chat (filtro, dati coperti, 24 ore), ma li leggono solo i due.
   Un amministratore vede un privato solo se viene segnalato. Nessuno vede l'email dell'altro: ogni persona ha un
   codice anonimo (uh) calcolato con un segreto del server. Si può scrivere solo a chi ha scritto nella chat. */
function chatUh_(email) {
  let salt = chatPGet_('CHAT_SALT');
  if (!salt) { salt = Utilities.getUuid(); chatPSet_('CHAT_SALT', salt); }
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + normEmail_(email)).slice(0, 8).map(x => ((x + 256) % 256).toString(16).padStart(2, '0')).join('');
}
const chatIsDm_ = r => !!String(r[CH.TO] || '');
const chatBlocks_ = email => chatJson_(kvGet_('chat_block_' + email), []);
/** Chi può vedere una riga: i due del privato; per la chat di gruppo tutti (i nascosti: autore e amministratori). */
function chatCanSee_(r, me, admin) {
  const st = String(r[CH.ST] || ''), author = normEmail_(r[CH.EMAIL]);
  if (chatIsDm_(r)) return author === me || normEmail_(r[CH.TO]) === me || (admin && chatJson_(r[CH.SEG], []).length > 0);
  return st !== 'nascosto' || admin || author === me;
}
function chatMsgOut_(r, me, admin, uhs) {
  const rea = chatJson_(r[CH.REA], []), seg = chatJson_(r[CH.SEG], []), st = String(r[CH.ST] || ''), author = normEmail_(r[CH.EMAIL]), mine = author === me;
  const uh = uhs[author] || (uhs[author] = chatUh_(author));
  const m = { id: String(r[CH.ID]), ms: Number(r[CH.MS]), nome: chatName_(r[CH.NOME]), soc: String(r[CH.SOC] || ''), txt: st === 'eliminato' ? '' : String(r[CH.TXT]), re: String(r[CH.RE] || ''), up: rea.length, iUp: rea.includes(me), mine, st, uh };
  if (st !== 'eliminato' && r[CH.FOTO]) m.foto = 1;
  if (st !== 'eliminato' && r[CH.AUD]) m.audio = 1;
  if (st !== 'eliminato' && r[CH.POS]) m.pos = String(r[CH.POS]);
  if (st !== 'eliminato' && r[CH.CARD]) m.card = chatJson_(r[CH.CARD], null);
  if (r[CH.SOLVED]) m.solved = String(r[CH.SOLVED]);
  if (seg.some(s => s.e === me)) m.iSeg = true;
  if (admin && seg.length) m.seg = seg.map(s => ({ m: s.m, ms: s.ms }));
  if (admin && String(r[CH.BY] || '')) m.by = String(r[CH.BY]);
  return m;
}
/* ---- statistiche per gli amministratori: contatori per giorno (ultimi 30) e 👍 ricevuti per persona */
function chatStat_(k, n) {
  try {
    const p = props_(), st = chatJson_(p.getProperty('CHAT_STATS'), { d: {}, up: {} }), day = Utilities.formatDate(new Date(), 'Europe/Rome', 'yyyy-MM-dd');
    st.d[day] = st.d[day] || {}; st.d[day][k] = (st.d[day][k] || 0) + (n || 1);
    Object.keys(st.d).sort().slice(0, -30).forEach(x => delete st.d[x]);
    p.setProperty('CHAT_STATS', JSON.stringify(st));
  } catch (e) {}
}
function chatStatUp_(nome, d) {
  try {
    const p = props_(), st = chatJson_(p.getProperty('CHAT_STATS'), { d: {}, up: {} }), m = Utilities.formatDate(new Date(), 'Europe/Rome', 'yyyy-MM');
    st.up = st.up || {}; st.up[m] = st.up[m] || {}; st.up[m][nome] = Math.max(0, (st.up[m][nome] || 0) + d);
    Object.keys(st.up).sort().slice(0, -2).forEach(x => delete st.up[x]);
    p.setProperty('CHAT_STATS', JSON.stringify(st));
  } catch (e) {}
}
function chatStats_(a) {
  const st = chatJson_(props_().getProperty('CHAT_STATS'), { d: {}, up: {} }), rows = chatRows_().rows.filter(r => r[CH.ID] && Number(r[CH.MS]) >= Date.now() - CHAT_KEEP_MS);
  const m = Utilities.formatDate(new Date(), 'Europe/Rome', 'yyyy-MM'), up = (st.up && st.up[m]) || {};
  const muted = kvAll_ ? Object.entries(kvAll_()).filter(([k, v]) => k.indexOf('chat_mute_') === 0 && Number(v) > Date.now()).length : 0;
  return { status: 'success', days: st.d || {}, top: Object.entries(up).sort((x, y) => y[1] - x[1]).slice(0, 5).map(([nome, n]) => ({ nome: chatName_(nome), n })),
    now: { msg: rows.filter(r => !chatIsDm_(r)).length, dm: rows.filter(chatIsDm_).length, people: new Set(rows.map(r => normEmail_(r[CH.EMAIL]))).size, muted } };
}
/* ---- non disturbare: orario senza notifiche e conversazioni silenziate (le notifiche le manda il server) */
const chatPrefs_ = email => chatJson_(kvGet_('chat_quiet_' + email), {});
function chatQuietNow_(email, kind, fromUh) {
  const p = chatPrefs_(email);
  if (kind === 'group' && p.group === false) return true;
  if (fromUh && Array.isArray(p.muted) && p.muted.includes(fromUh)) return true;
  if (p.from != null && p.to != null && p.from !== p.to) {
    const h = Number(Utilities.formatDate(new Date(), 'Europe/Rome', 'H'));
    if (p.from < p.to ? h >= p.from && h < p.to : h >= p.from || h < p.to) return true;
  }
  return false;
}
function chatPrefsSet_(b) {
  const email = normEmail_(b._me[U.EMAIL]), cur = chatPrefs_(email), v = b.prefs || {};
  const hr = x => (x === null || x === '' || x == null) ? null : Math.max(0, Math.min(23, Math.round(Number(x))));
  const out = { from: hr(v.from), to: hr(v.to), group: v.group !== false, muted: (Array.isArray(v.muted) ? v.muted : cur.muted || []).filter(x => /^[0-9a-f]{16}$/.test(String(x))).slice(0, 200) };
  if (out.from == null || out.to == null) { out.from = null; out.to = null; }
  kvSet_('chat_quiet_' + email, JSON.stringify(out));
  return { status: 'success', unchanged: true, prefs: out };
}
/* ---- risposte rapide: le decide un amministratore */
const chatQuick_ = () => { const l = chatJson_(chatPGet_('CHAT_QUICK'), null); return Array.isArray(l) && l.length ? l : CHAT_QUICK_DEF; };
function chatQuickSet_(b) {
  const l = (Array.isArray(b.quick) ? b.quick : []).map(x => String(x || '').replace(/\s+/g, ' ').trim().slice(0, 60)).filter(x => x && !chatBad_(x).length).slice(0, 12);
  chatPSet_('CHAT_QUICK', JSON.stringify(l));
  chatBump_(false);
  return { status: 'success', unchanged: true, quick: chatQuick_() };
}
/** «Risolto ✓»: chi ha fatto la domanda (o un amministratore) indica la risposta giusta, che deve rispondere a quella domanda. */
function chatSolve_(b) {
  const me = normEmail_(b._me[U.EMAIL]), admin = ROLE_LEVEL[ruolo_(b._me)] >= 2, q = chatFind_(b.id);
  if (!q || chatIsDm_(q.row) || String(q.row[CH.ST] || '')) return err_('input', 'Domanda non trovata');
  if (normEmail_(q.row[CH.EMAIL]) !== me && !admin) return err_('forbidden', 'Solo chi ha fatto la domanda può segnarla come risolta.');
  let ans = '';
  if (b.ans) {
    const a = chatFind_(b.ans);
    if (!a || String(a.row[CH.RE]) !== String(q.row[CH.ID]) || String(a.row[CH.ST] || '') || chatIsDm_(a.row)) return err_('input', 'Si può scegliere solo una risposta a questa domanda.');
    ans = String(a.row[CH.ID]);
  }
  q.sh.getRange(q.rowNum, CH.SOLVED + 1).setValue(ans);
  if (ans) chatStat_('risolte');
  chatBump_(false);
  return { status: 'success', unchanged: true, solved: ans };
}
/** Elenco per chi guarda: niente email; gli amministratori vedono anche i nascosti con le segnalazioni. */
function chatView_(a) {
  const me = normEmail_(a.user.row[U.EMAIL]), admin = ROLE_LEVEL[ruolo_(a.user.row)] >= 2;
  const lim = Date.now() - CHAT_KEEP_MS, rows = chatRows_().rows.filter(r => r[CH.ID] && Number(r[CH.MS]) >= lim), uhs = {};
  const list = rows.filter(r => !chatIsDm_(r) && chatCanSee_(r, me, admin)).slice(-CHAT_LIST).map(r => chatMsgOut_(r, me, admin, uhs));
  // conversazioni private: una per persona, con il suo codice anonimo
  const blocked = chatBlocks_(me), conv = {};
  rows.filter(r => chatIsDm_(r) && (normEmail_(r[CH.EMAIL]) === me || normEmail_(r[CH.TO]) === me)).forEach(r => {
    const other = normEmail_(r[CH.EMAIL]) === me ? normEmail_(r[CH.TO]) : normEmail_(r[CH.EMAIL]);
    const uh = uhs[other] || (uhs[other] = chatUh_(other));
    if (normEmail_(r[CH.EMAIL]) !== me && (blocked.includes(uh) || String(r[CH.ST]) === 'nascosto' && !admin)) return;
    const c = conv[uh] || (conv[uh] = { uh, nome: '', soc: '', msgs: [] });
    if (normEmail_(r[CH.EMAIL]) !== me) { c.nome = chatName_(r[CH.NOME]); c.soc = String(r[CH.SOC] || ''); }
    c.msgs.push(chatMsgOut_(r, me, false, uhs));
  });
  // nome dell'altro anche se ha scritto solo io: lo prendo dalla chat di gruppo o dagli utenti
  const names = {}; rows.forEach(r => { const e = normEmail_(r[CH.EMAIL]); names[uhs[e] || (uhs[e] = chatUh_(e))] = [chatName_(r[CH.NOME]), String(r[CH.SOC] || '')]; });
  Object.values(conv).forEach(c => { if (!c.nome && names[c.uh]) { c.nome = names[c.uh][0]; c.soc = names[c.uh][1]; } });
  const out = { status: 'success', rev: chatRevFast_(), msgs: list, dms: Object.values(conv), blocked, admin, ok: !!kvGet_('chat_ok_' + me), muted: chatMuteUntil_(me), me: chatUh_(me), quick: chatQuick_(), prefs: chatPrefs_(me) };
  const pin = chatPin_();
  if (pin) out.pin = { txt: pin.txt, nome: pin.nome, until: pin.until, id: pin.id, foto: pin.foto ? 1 : 0 };
  if (admin) {
    out.words = chatCustomWords_();
    out.pending = rows.filter(r => !chatIsDm_(r) && (String(r[CH.ST]) === 'nascosto' || (chatJson_(r[CH.SEG], []).length && !String(r[CH.ST])))).length;
    // privati segnalati: solo quelli, con i nomi dei due
    out.dmRep = rows.filter(r => chatIsDm_(r) && chatJson_(r[CH.SEG], []).length && String(r[CH.ST]) !== 'eliminato' && normEmail_(r[CH.EMAIL]) !== me).map(r => {
      const m = chatMsgOut_(r, me, true, uhs); m.toNome = (names[uhs[normEmail_(r[CH.TO])] || (uhs[normEmail_(r[CH.TO])] = chatUh_(r[CH.TO]))] || [''])[0]; m.dm = 1; return m;
    });
    out.pending += out.dmRep.filter(m => m.st !== 'eliminato' && !m.by).length;
  }
  return out;
}
/** Il destinatario di un privato: deve aver scritto in chat (gruppo o privato con me) nelle ultime 24 ore. */
function chatDmTarget_(uh, me) {
  const lim = Date.now() - CHAT_KEEP_MS, rows = chatRows_().rows, seen = {};
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i]; if (!r[CH.ID] || Number(r[CH.MS]) < lim) continue;
    const e = normEmail_(r[CH.EMAIL]); if (!e || seen[e]) continue; seen[e] = 1;
    if (chatIsDm_(r) && normEmail_(r[CH.TO]) !== me && e !== me) continue;
    if (chatUh_(e) === uh) return e;
  }
  return '';
}
function chatBlock_(b) {
  const me = normEmail_(b._me[U.EMAIL]), uh = String(b.uh || '').slice(0, 20);
  if (!/^[0-9a-f]{16}$/.test(uh)) return err_('input', 'Persona non valida');
  if (uh === chatUh_(me)) return err_('input', 'Non puoi bloccare te stesso.');
  let l = chatBlocks_(me).filter(x => x !== uh);
  if (b.on !== false) l.push(uh);
  kvSet_('chat_block_' + me, JSON.stringify(l.slice(-200)));
  chatBump_(false);
  return { status: 'success', unchanged: true, blocked: l };
}
/** Domanda leggera fatta ogni pochi secondi a chat aperta. */
function chatPoll_(b) {
  const rev = chatRevFast_();
  if (b.rev != null && b.rev !== '' && Number(b.rev) === rev) return { status: 'success', unchanged: true, rev };
  const a = authLite_(b.token, 1);
  if (a.error) return a.error;
  return chatView_(a);
}
/** Toglie dal foglio i messaggi più vecchi di 24 ore. Al massimo ogni 30 minuti; serve il blocco dello script. */
function chatPurge_() {
  const p = props_(), lastP = Number(p.getProperty('CHAT_PURGE') || 0);
  if (Date.now() - lastP < 18e5) return 0;
  p.setProperty('CHAT_PURGE', String(Date.now()));
  const sh = chatSheet_(), last = sh.getLastRow(); if (last < 2) return 0;
  const ms = sh.getRange(2, 2, last - 1, 1).getValues(), lim = Date.now() - CHAT_KEEP_MS;
  let n = 0; while (n < ms.length && Number(ms[n][0]) < lim) n++;
  if (n) {
    sh.getRange(2, CH.FOTO + 1, n, 4).getValues().forEach(r => { chatFotoTrash_(r[0]); chatFotoTrash_(r[3]); });
    sh.deleteRows(2, n); chatBump_(false);
  }
  return n;
}
/** Pulizia anche quando nessuno scrive: all'apertura dell'app, solo se il blocco è libero subito. */
function chatPurgeMaybe_() {
  if (Date.now() - Number(props_().getProperty('CHAT_PURGE') || 0) < 18e5) return;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(500)) return;
  try { chatPurge_(); } catch (e) {} finally { lock.releaseLock(); }
}
function chatSend_(b) {
  const me = b._me, email = normEmail_(me[U.EMAIL]), nome = String(me[U.NOME] || email);
  if (b.accept === true) kvSet_('chat_ok_' + email, String(Date.now()));
  else if (!kvGet_('chat_ok_' + email)) return err_('rules', 'Prima di scrivere leggi e accetta le regole della chat.');
  const mu = chatMuteUntil_(email);
  if (mu > Date.now()) return err_('muted', mu > 9e14 ? 'Un amministratore ti ha escluso dalla chat.' : 'Non puoi scrivere fino alle ' + Utilities.formatDate(new Date(mu), 'Europe/Rome', 'HH:mm') + (mu - Date.now() > 864e5 / 2 ? ' del ' + Utilities.formatDate(new Date(mu), 'Europe/Rome', 'dd/MM') : '') + '.', { until: mu });
  let testo = String(b.testo || '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  const fotoIn = String(b.foto || ''), audIn = String(b.audio || '');
  if (fotoIn && (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(fotoIn) || fotoIn.length > CHAT_FOTO_MAX)) return err_('input', 'Foto non valida o troppo grande.');
  if (audIn && (!/^data:audio\/(webm|ogg|mp4|aac|mpeg)(;codecs=[a-z0-9.,]+)?;base64,[A-Za-z0-9+/=]+$/.test(audIn) || audIn.length > CHAT_AUDIO_MAX)) return err_('input', 'Messaggio vocale non valido o troppo lungo (massimo 30 secondi).');
  let pos = '';
  if (b.pos) {
    const pm = /^(-?\d{1,2}(?:\.\d{1,6})?),(-?\d{1,3}(?:\.\d{1,6})?)$/.exec(String(b.pos));
    if (!pm || Math.abs(Number(pm[1])) > 90 || Math.abs(Number(pm[2])) > 180) return err_('input', 'Posizione non valida.');
    if (!b.to) return err_('input', 'La posizione si manda solo in privato.');
    pos = Number(pm[1]).toFixed(5) + ',' + Number(pm[2]).toFixed(5);
  }
  let card = '';
  if (b.card && typeof b.card === 'object') {
    const t = String(b.card.t || ''), v = String(b.card.v || '').slice(0, 60), l = String(b.card.l || '').slice(0, 80);
    if (!['pfs', 'guide'].includes(t) || !/^[\w .\-\/()À-ÿ]{1,60}$/.test(v)) return err_('input', 'Scheda non valida.');
    card = JSON.stringify({ t, v, l: chatMask_(l).text });
  }
  if (testo.length < 1 && !fotoIn && !audIn && !pos && !card) return err_('input', 'Scrivi il messaggio.');
  if (testo.length > CHAT_MAX_LEN) return err_('input', 'Messaggio troppo lungo: al massimo ' + CHAT_MAX_LEN + ' caratteri.');
  const cache = CacheService.getScriptCache();
  const bad = chatBad_(testo);
  if (bad.length) {
    const k = 'chat_bad_' + email, n = Number(cache.get(k) || 0) + 1;
    cache.put(k, String(n), 86400);
    if (n >= 3) {
      const until = Date.now() + 36e5;
      kvSet_('chat_mute_' + email, String(until)); cache.remove(k);
      log_('Chat: silenziato in automatico', 'CHAT', email, nome, '3 messaggi con parolacce: 1 ora');
      return err_('muted', 'Hai provato 3 volte a scrivere parolacce o insulti: puoi scrivere di nuovo tra un’ora.', { until });
    }
    return err_('bad', 'Il messaggio non è partito: contiene parolacce o insulti. Riscrivilo senza.', { left: 3 - n });
  }
  // anti-raffica: al massimo un messaggio ogni 3 secondi e 30 ogni 10 minuti
  const kf = 'chat_last_' + email, kw = 'chat_n_' + email + '_' + Math.floor(Date.now() / 6e5);
  if (Date.now() - Number(cache.get(kf) || 0) < 3000) return err_('busy', 'Aspetta un attimo prima del prossimo messaggio.');
  const nw = Number(cache.get(kw) || 0) + 1;
  if (nw > 30) return err_('busy', 'Hai scritto molti messaggi di fila: riprova tra qualche minuto.');
  if (fotoIn || audIn) {
    const kp = 'chat_foto_' + email + '_' + Math.floor(Date.now() / 36e5), np = Number(cache.get(kp) || 0) + 1;
    if (np > 10) return err_('busy', 'Hai mandato molte foto: riprova tra un po’.');
    cache.put(kp, String(np), 3700);
  }
  cache.put(kf, String(Date.now()), 60); cache.put(kw, String(nw), 900);
  const mk = chatMask_(testo);
  let to = '';
  if (b.to) {
    to = chatDmTarget_(String(b.to), email);
    if (!to || to === email) return err_('input', 'Puoi scrivere in privato solo a chi ha scritto in chat nelle ultime 24 ore.');
    if (chatBlocks_(to).includes(chatUh_(email))) return err_('input', 'Questa persona non riceve i tuoi messaggi privati.');
    const tu = findUser_(readUsers_(), to); if (!tu || stato_(tu.row) !== 'attivo') return err_('input', 'Questa persona non può ricevere messaggi.');
    // contro chi scrive a tutti: al massimo 10 conversazioni nuove in 24 ore (una conversazione in cui l'altro ha già scritto non conta)
    const lim = Date.now() - CHAT_KEEP_MS, rows = chatRows_().rows.filter(r => r[CH.ID] && Number(r[CH.MS]) >= lim && chatIsDm_(r));
    const talked = new Set(rows.filter(r => normEmail_(r[CH.EMAIL]) === email).map(r => normEmail_(r[CH.TO])));
    const answered = new Set(rows.filter(r => normEmail_(r[CH.TO]) === email).map(r => normEmail_(r[CH.EMAIL])));
    if (!talked.has(to) && !answered.has(to) && [...talked].filter(e => !answered.has(e)).length >= CHAT_NEW_DM_DAY) {
      log_('Chat: limite privati raggiunto', 'CHAT', email, nome, CHAT_NEW_DM_DAY + ' conversazioni nuove in 24 ore');
      return err_('busy', 'Hai già iniziato ' + CHAT_NEW_DM_DAY + ' conversazioni private nuove oggi: per altre aspetta domani o scrivi nella chat di gruppo.');
    }
  }
  let re = String(b.re || '').slice(0, 12);
  if (re) { const rf = chatFind_(re); if (!rf || (to ? !(chatIsDm_(rf.row) && [normEmail_(rf.row[CH.EMAIL]), normEmail_(rf.row[CH.TO])].sort().join() === [email, to].sort().join()) : chatIsDm_(rf.row))) re = ''; }
  const id = Utilities.getUuid().replace(/-/g, '').slice(0, 10), ms = Date.now();
  let fotoId = '';
  if (fotoIn) {
    const m = /^data:image\/jpeg;base64,(.+)$/.exec(fotoIn);
    fotoId = chatFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(m[1]), 'image/jpeg', 'chat_' + id + '.jpg')).getId();
  }
  let audId = '';
  if (audIn) {
    const am = /^data:(audio\/[a-z0-9]+)[^,]*;base64,(.+)$/.exec(audIn);
    audId = chatFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(am[2]), am[1], 'chat_' + id + '.' + am[1].split('/')[1])).getId();
  }
  appendText_(chatSheet_(), [id, String(ms), nowIt_(), email, nome, String(me[U.SOC] || ''), mk.text, re, '[]', '', '[]', '', fotoId, to, '', audId, pos, card]);
  chatStat_(to ? 'privati' : 'messaggi'); if (fotoId) chatStat_('foto'); if (audId) chatStat_('vocali');
  chatPurge_();
  chatBump_(!to);
  let notified = 0;
  if (to) {
    kvSet_('chat_dmlast_' + to, String(ms));
    const what = mk.text || (audId ? '🎤 Messaggio vocale' : pos ? '📍 Posizione' : card ? '📋 Scheda' : '📷 Foto');
    try { if (!chatQuietNow_(to, 'dm', chatUh_(email))) notified = notify_([to], chatName_(nome) + ' ti ha scritto in privato', ((fotoId && mk.text) ? '📷 ' : '') + String(what).slice(0, 140), '#chatdm=' + chatUh_(email)) || 0; } catch (e) {}
  } else { try { notified = chatNotify_(me, mk.text || (audId ? '🎤 Messaggio vocale' : card ? '📋 Scheda' : ''), re, !!fotoId); } catch (e) {} }
  return { status: 'success', unchanged: true, id, hidden: mk.hidden, testo: mk.text, notified };
}
/** Notifica solo chi riceve una risposta o viene nominato con @Nome Cognome (al massimo 10 persone). */
function chatNotify_(me, testo, re, foto) {
  const email = normEmail_(me[U.EMAIL]), nome = chatName_(me[U.NOME] || email), to = {};
  if (re) { const f = chatFind_(re); if (f) { const a = normEmail_(f.row[CH.EMAIL]); if (a && a !== email) to[a] = 'risposta'; } }
  if (String(testo).indexOf('@') >= 0) {
    const low = ' ' + String(testo).toLowerCase().replace(/\s+/g, ' ') + ' ';
    readUsers_().rows.forEach(u => {
      const n = String(u.row[U.NOME] || '').toLowerCase().replace(/\s+/g, ' ').trim(), e = normEmail_(u.row[U.EMAIL]);
      if (n.length >= 3 && e !== email && stato_(u.row) === 'attivo' && low.indexOf('@' + n) >= 0 && /[^a-zà-ÿ0-9]/.test(low.charAt(low.indexOf('@' + n) + n.length + 1) || ' ')) to[e] = to[e] || 'menzione';
    });
  }
  const list = Object.keys(to).filter(e => !chatQuietNow_(e, 'group')).slice(0, 10); if (!list.length) return 0;
  const body = (foto ? '📷 ' : '') + String(testo || (foto ? 'Foto' : '')).slice(0, 140);
  const rep = list.filter(e => to[e] === 'risposta'), men = list.filter(e => to[e] === 'menzione');
  let n = 0;
  if (rep.length) n += notify_(rep, nome + ' ti ha risposto in chat', body, '#chat') || 0;
  if (men.length) n += notify_(men, nome + ' ti ha nominato in chat', body, '#chat') || 0;
  return n;
}
/** Foto di un messaggio, solo per account approvati (l'amministratore e l'autore vedono anche quelle nascoste). */
function chatPhoto_(a, b) {
  const me = normEmail_(a.user.row[U.EMAIL]), admin = ROLE_LEVEL[ruolo_(a.user.row)] >= 2;
  let fid = '';
  if (b.pin) { const p = chatPin_(); fid = p && p.foto || ''; }
  else {
    const f = chatFind_(b.id); if (!f) return err_('input', 'Foto non trovata');
    const st = String(f.row[CH.ST] || '');
    if (st === 'eliminato' || Number(f.row[CH.MS]) < Date.now() - CHAT_KEEP_MS) return err_('input', 'Foto non più disponibile');
    if (!chatCanSee_(f.row, me, admin)) return err_('input', 'Foto non trovata');
    fid = String(f.row[b.kind === 'audio' ? CH.AUD : CH.FOTO] || '');
  }
  if (!fid) return err_('input', 'Foto non trovata');
  try { const bl = DriveApp.getFileById(fid).getBlob(); return { status: 'success', data: 'data:' + (b.kind === 'audio' ? ((bl.getContentType && bl.getContentType()) || 'audio/webm') : 'image/jpeg') + ';base64,' + Utilities.base64Encode(bl.getBytes()) }; }
  catch (e) { return err_('input', 'Foto non più disponibile'); }
}
/** Elenco delle parole vietate in più, deciso dagli amministratori. */
function chatWordsSet_(b) {
  const list = (Array.isArray(b.words) ? b.words : String(b.words || '').split(/[\n,;]+/)).map(w => chatWords_(w).join('')).filter(w => w.length >= 2 && w.length <= 30);
  const uniq = [...new Set(list)].slice(0, CHAT_WORDS_MAX);
  chatPSet_('CHAT_WORDS', JSON.stringify(uniq));
  log_('Chat: parole vietate aggiornate', 'CHAT', String(uniq.length), String(b._me[U.NOME] || ''), '');
  chatBump_(false);
  return { status: 'success', unchanged: true, words: uniq };
}
function chatReact_(b) {
  const me = normEmail_(b._me[U.EMAIL]), f = chatFind_(b.id);
  if (!f || String(f.row[CH.ST]) === 'eliminato' || !chatCanSee_(f.row, me, false)) return err_('input', 'Messaggio non trovato');
  const rea = chatJson_(f.row[CH.REA], []), i = rea.indexOf(me);
  if (i >= 0) rea.splice(i, 1); else rea.push(me);
  f.sh.getRange(f.rowNum, CH.REA + 1).setValue(JSON.stringify(rea));
  if (normEmail_(f.row[CH.EMAIL]) !== me && !chatIsDm_(f.row)) chatStatUp_(String(f.row[CH.NOME] || ''), i >= 0 ? -1 : 1);
  chatBump_(false);
  return { status: 'success', unchanged: true, up: rea.length, iUp: i < 0 };
}
function chatReport_(b) {
  const meRow = b._me, me = normEmail_(meRow[U.EMAIL]), f = chatFind_(b.id);
  if (!f || String(f.row[CH.ST]) === 'eliminato' || !chatCanSee_(f.row, me, false)) return err_('input', 'Messaggio non trovato');
  if (normEmail_(f.row[CH.EMAIL]) === me) return err_('input', 'Non puoi segnalare un tuo messaggio.');
  const dm = chatIsDm_(f.row);
  const motivo = CHAT_REASONS.includes(String(b.motivo)) ? String(b.motivo) : 'altro';
  const seg = chatJson_(f.row[CH.SEG], []);
  if (seg.some(s => s.e === me)) return { status: 'success', unchanged: true, already: true };
  seg.push({ e: me, m: motivo, ms: Date.now() });
  f.sh.getRange(f.rowNum, CH.SEG + 1).setValue(JSON.stringify(seg));
  let hidden = false;
  // privato: basta una segnalazione (l'altro è uno solo); lo nasconde a chi segnala e lo mostra agli amministratori
  if ((dm || seg.length >= CHAT_HIDE_AT) && !String(f.row[CH.ST])) { f.sh.getRange(f.rowNum, CH.ST + 1).setValue('nascosto'); hidden = true; }
  chatStat_('segnalazioni');
  log_(dm ? 'Chat: messaggio privato segnalato' : 'Chat: messaggio segnalato', 'CHAT', String(f.row[CH.ID]), String(meRow[U.NOME] || me), motivo + (hidden ? ' · nascosto in attesa di un amministratore' : ''));
  if (seg.length === 1 || hidden) {
    try {
      const admins = readUsers_().rows.filter(u => ROLE_LEVEL[ruolo_(u.row)] >= 2 && stato_(u.row) === 'attivo').map(u => u.row[U.EMAIL]);
      notify_(admins, dm ? 'Chat: messaggio privato segnalato' : hidden ? 'Chat: messaggio nascosto' : 'Chat: messaggio segnalato', dm ? 'Motivo: ' + motivo + '. Lo vedi solo perché è stato segnalato.' : hidden ? CHAT_HIDE_AT + ' segnalazioni: decidi tu se rimetterlo o eliminarlo.' : 'Motivo: ' + motivo, '#chat');
    } catch (e) {}
  }
  chatBump_(false);
  return { status: 'success', unchanged: true, hidden };
}
/** Il proprio messaggio lo può eliminare chiunque; quelli degli altri solo un amministratore (chatMod). */
function chatDelete_(b) {
  const me = normEmail_(b._me[U.EMAIL]), f = chatFind_(b.id);
  if (!f) return err_('input', 'Messaggio non trovato');
  if (normEmail_(f.row[CH.EMAIL]) !== me) return err_('forbidden', 'Puoi eliminare solo i tuoi messaggi');
  chatFotoTrash_(f.row[CH.FOTO]); f.sh.getRange(f.rowNum, CH.FOTO + 1).setValue('');
  chatFotoTrash_(f.row[CH.AUD]); f.sh.getRange(f.rowNum, CH.AUD + 1, 1, 3).setValues([['', '', '']]);
  chatUnpinIf_(f.row[CH.ID]);
  f.sh.getRange(f.rowNum, CH.TXT + 1, 1, 1).setValue('');
  f.sh.getRange(f.rowNum, CH.ST + 1).setValue('eliminato');
  chatBump_(false);
  return { status: 'success', unchanged: true };
}
function chatUnpinIf_(id) { const p = chatPin_(); if (p && String(p.id) === String(id)) chatPDel_('CHAT_PIN'); }
function chatMod_(b) {
  const meRow = b._me, by = String(meRow[U.NOME] || ''), op = String(b.op || '');
  if (op === 'unpin') { chatPDel_('CHAT_PIN'); log_('Chat: avviso tolto', 'CHAT', '', by, ''); chatBump_(false); return { status: 'success', unchanged: true }; }
  const f = chatFind_(b.id);
  if (!f) return err_('input', 'Messaggio non trovato');
  if (chatIsDm_(f.row) && !chatJson_(f.row[CH.SEG], []).length) return err_('forbidden', 'I messaggi privati si gestiscono solo se segnalati.');
  const author = normEmail_(f.row[CH.EMAIL]), aName = String(f.row[CH.NOME] || author);
  if (op === 'pin') {
    const h = Number(b.hours);
    if (!(h >= 1 && h <= CHAT_PIN_MAX_H)) return err_('input', 'Un avviso resta in alto al massimo ' + CHAT_PIN_MAX_H + ' ore.');
    if (String(f.row[CH.ST] || '') || chatIsDm_(f.row)) return err_('input', 'Questo messaggio non si può fissare.');
    const pin = { id: String(f.row[CH.ID]), txt: String(f.row[CH.TXT]), nome: chatName_(f.row[CH.NOME]), email: author, foto: String(f.row[CH.FOTO] || ''), until: Date.now() + Math.round(h * 36e5), by };
    if (pin.foto) { try { pin.foto = DriveApp.getFileById(pin.foto).makeCopy('chat_avviso_' + pin.id + '.jpg', chatFolder_()).getId(); } catch (e) { pin.foto = ''; } }
    const old = chatPin_(); if (old && old.foto) chatFotoTrash_(old.foto);
    chatPSet_('CHAT_PIN', JSON.stringify(pin));
    log_('Chat: avviso fissato', 'CHAT', String(f.row[CH.ID]), by, h + ' ore');
  } else if (op === 'delete') {
    chatFotoTrash_(f.row[CH.FOTO]); f.sh.getRange(f.rowNum, CH.FOTO + 1).setValue('');
    chatFotoTrash_(f.row[CH.AUD]); f.sh.getRange(f.rowNum, CH.AUD + 1, 1, 3).setValues([['', '', '']]);
    chatUnpinIf_(f.row[CH.ID]);
    f.sh.getRange(f.rowNum, CH.TXT + 1).setValue('');
    f.sh.getRange(f.rowNum, CH.ST + 1).setValue('eliminato');
    f.sh.getRange(f.rowNum, CH.BY + 1).setValue(by + ' · ' + nowIt_());
    log_('Chat: messaggio eliminato', 'CHAT', String(f.row[CH.ID]), by, 'scritto da ' + aName);
  } else if (op === 'restore' || op === 'dismiss') {
    f.sh.getRange(f.rowNum, CH.ST + 1).setValue('');
    f.sh.getRange(f.rowNum, CH.SEG + 1).setValue('[]');
    f.sh.getRange(f.rowNum, CH.BY + 1).setValue(by + ' · ' + nowIt_());
    log_(op === 'restore' ? 'Chat: messaggio rimesso' : 'Chat: segnalazioni ignorate', 'CHAT', String(f.row[CH.ID]), by, 'scritto da ' + aName);
  } else if (op === 'mute') {
    const h = Number(b.hours);
    if (![0, 1, 24, 168, -1].includes(h)) return err_('input', 'Durata non valida');
    const u = findUser_(readUsers_(), author);
    if (u && ROLE_LEVEL[ruolo_(u.row)] >= 2) return err_('forbidden', 'Non puoi silenziare un amministratore.');
    if (h === 0) kvDel_('chat_mute_' + author);
    else kvSet_('chat_mute_' + author, String(h < 0 ? 9e15 : Date.now() + h * 36e5));
    if (h !== 0) chatStat_('silenziati');
    log_(h === 0 ? 'Chat: utente riammesso' : h < 0 ? 'Chat: utente escluso' : 'Chat: utente silenziato', 'CHAT', aName, by, h > 0 ? h + ' ore' : '');
  } else return err_('input', 'Operazione non valida');
  chatBump_(false);
  return { status: 'success', unchanged: true };
}

/* ------------------------------------------------------------------ correzioni dal campo */
const FIX_HEADER = ['ID', 'DATA', 'PFS', 'LAT', 'LNG', 'PRECISIONE_M', 'DISTANZA_M', 'TECNICO', 'EMAIL', 'SOCIETA', 'NOTA', 'STATO', 'DECISO_DA', 'DECISO_IL', 'LAT_PRIMA', 'LNG_PRIMA'];
const F = { ID: 0, DATA: 1, PFS: 2, LAT: 3, LNG: 4, ACC: 5, DIST: 6, TEC: 7, EMAIL: 8, SOC: 9, NOTA: 10, STATO: 11, BY: 12, AT: 13, LAT0: 14, LNG0: 15 };

/** Le righe già verificate ricevono una nuova revisione: i telefoni le riscaricano senza il nome di chi ha verificato. */
function privacyVerMigrate_() {
  const rev = nextPosRev_(); let n = 0;
  allPosSheets_().forEach(sh => {
    const last = sh.getLastRow(); if (last < 2 || sh.getLastColumn() < POS_VER_COL) return;
    const vals = sh.getRange(2, POS_REV_COL, last - 1, 2).getValues();
    let touched = false;
    vals.forEach(r => { if (String(r[1] || '').indexOf(' · ') >= 0) { r[0] = String(rev); touched = true; n++; } });
    if (touched) sh.getRange(2, POS_REV_COL, last - 1, 1).setNumberFormat('@').setValues(vals.map(r => [String(r[0])]));
  });
  if (n) props_().setProperty('REV_POS', String(rev));
  return n;
}
const VERIFY_MAX_DIST = 50;   // metri: per confermare una posizione bisogna essere lì
/** “Verificato”: conferma che la posizione salvata è giusta, senza spostarla. I tecnici devono essere sul posto (GPS). */
function verifyPos_(b) {
  const me = b._me, pfs = norm_(b.pfs), admin = ROLE_LEVEL[ruolo_(me)] >= 2, nome = norm_(me[U.NOME] || me[U.EMAIL]);
  const f = findPosRow_(pfs); if (!f) return err_('input', 'Questo codice non è nell’archivio');
  const old = { lat: Number(String(f.vals[2]).replace(',', '.')), lng: Number(String(f.vals[3]).replace(',', '.')) };
  const lat = Number(b.lat), lng = Number(b.lng), acc = Math.round(Number(b.acc) || 0), gps = isFinite(lat) && isFinite(lng) && lat !== 0 && acc > 0;
  let dist = '';
  if (gps) dist = Math.round(distM_(old, { lat: lat, lng: lng }));
  if (!admin) {
    if (!gps) return err_('input', 'Serve il GPS: vai sul posto per verificare la posizione');
    if (acc > FIX_MAX_ACC) return err_('input', 'Il GPS non è abbastanza preciso (±' + acc + ' m): spostati all’aperto e riprova');
    if (dist > VERIFY_MAX_DIST + Math.min(acc, 30)) return Object.assign(err_('far', 'Sei a ' + dist + ' m dalla posizione salvata: avvicinati, oppure usa «Sono qui» per correggerla'), { dist: dist });
  }
  ensureRevHeader_(f.sh);
  const ts = nowIt_(), how = gps ? 'sul posto, a ' + dist + ' m, GPS ±' + acc + ' m' : 'da amministratore, senza GPS';
  f.sh.getRange(f.row, POS_REV_COL, 1, 2).setNumberFormat('@').setValues([[String(nextPosRev_()), ts.slice(0, 10) + ' · ' + nome + ' (' + how + ')']]);
  log_('Posizione verificata', pfs, '', nome, 'Confermata ' + how);
  return { status: 'success', verificata: ts.slice(0, 10), dist: dist };
}
/** Solo amministratori: toglie il bollino (es. verifica sbagliata). */
function unverifyPos_(b) {
  const pfs = norm_(b.pfs), f = findPosRow_(pfs); if (!f) return err_('input', 'Questo codice non è nell’archivio');
  ensureRevHeader_(f.sh);
  f.sh.getRange(f.row, POS_REV_COL, 1, 2).setNumberFormat('@').setValues([[String(nextPosRev_()), '']]);
  log_('Verifica rimossa', pfs, '', b.tecnico, '');
  return { status: 'success' };
}

const fixSheet_ = () => sheet_(SH_FIX, FIX_HEADER);
const FIX_MAX_ACC = 60, FIX_MAX_DAY = 60;
/** Sposta una posizione nel punto controllato sul campo e la segna come verificata. */
function applyFix_(f, lat, lng, who, ts) {
  const v = f.vals;
  ensureRevHeader_(f.sh);
  writeRows_(f.sh, f.row, [posRow_(norm_(v[0]), norm_(v[1]), lat, lng, v[4], who, ts, String(v[7] || ''), nextPosRev_()).concat([String(ts).slice(0, 10) + ' · ' + norm_(who)])]);
}
function proposeFix_(b) {
  const me = b._me, pfs = norm_(b.pfs), lat = Number(b.lat), lng = Number(b.lng), acc = Math.round(Number(b.acc) || 0);
  if (!pfs || !isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return err_('input', 'Posizione non valida');
  if (!(acc > 0) || acc > FIX_MAX_ACC) return err_('input', 'Il GPS non è abbastanza preciso (' + (acc || '?') + ' m): spostati all’aperto e riprova');
  const f = findPosRow_(pfs);
  if (!f) return err_('input', 'Questo codice non è nell’archivio');
  const email = normEmail_(me[U.EMAIL]), nome = String(me[U.NOME] || email), ts = nowIt_();
  const old = { lat: Number(String(f.vals[2]).replace(',', '.')), lng: Number(String(f.vals[3]).replace(',', '.')) };
  const dist = isFinite(old.lat) && isFinite(old.lng) ? Math.round(distM_(old, { lat: lat, lng: lng })) : '';
  const sh = fixSheet_(), last = sh.getLastRow();
  const rows = last > 1 ? sh.getRange(2, 1, last - 1, FIX_HEADER.length).getValues() : [];
  const today = ts.slice(0, 10);
  if (rows.filter(r => normEmail_(r[F.EMAIL]) === email && String(r[F.DATA]).slice(0, 10) === today).length >= FIX_MAX_DAY) return err_('limit', 'Hai già proposto molte correzioni oggi: riprova domani');
  const admin = ROLE_LEVEL[ruolo_(me)] >= 2;
  // una sola proposta in attesa per codice e persona: la nuova sostituisce la vecchia
  const prev = rows.findIndex(r => norm_(r[F.PFS]) === pfs && normEmail_(r[F.EMAIL]) === email && String(r[F.STATO]) === 'in attesa');
  const row = [Utilities.getUuid().slice(0, 8), ts, pfs, lat.toFixed(6), lng.toFixed(6), String(acc), String(dist), nome, email, String(me[U.SOC] || ''),
    String(b.nota || '').slice(0, 200), admin ? 'approvata' : 'in attesa', admin ? nome : '', admin ? ts : '', String(f.vals[2]), String(f.vals[3])];
  if (prev >= 0) writeRows_(sh, prev + 2, [row]); else appendText_(sh, row);
  if (admin) {
    applyFix_(f, lat, lng, nome, ts);
    log_('Posizione verificata', pfs, '', nome, 'GPS ±' + acc + ' m' + (dist !== '' ? ', spostata di ' + dist + ' m' : ''));
    return { status: 'success', applied: true, dist: dist };
  }
  log_('Correzione proposta', pfs, '', nome, (dist !== '' ? 'Spostamento di ' + dist + ' m' : 'Nuova posizione') + ' · GPS ±' + acc + ' m' + (b.nota ? ' · ' + String(b.nota).slice(0, 80) : ''));
  return { status: 'success', applied: false, unchanged: true, dist: dist };
}
function listFixes_() {
  const sh = fixSheet_(), last = sh.getLastRow();
  const rows = last > 1 ? sh.getRange(2, 1, last - 1, FIX_HEADER.length).getValues() : [];
  const out = [];
  for (let i = rows.length - 1; i >= 0 && out.length < 300; i--) {
    const r = rows[i];
    if (String(r[F.STATO]) !== 'in attesa') continue;
    out.push({ id: String(r[F.ID]), data: String(r[F.DATA]), pfs: String(r[F.PFS]), lat: Number(r[F.LAT]), lng: Number(r[F.LNG]), acc: Number(r[F.ACC]), dist: r[F.DIST] === '' ? null : Number(r[F.DIST]),
      tecnico: String(r[F.TEC]), societa: String(r[F.SOC]), nota: String(r[F.NOTA]), lat0: Number(r[F.LAT0]), lng0: Number(r[F.LNG0]) });
  }
  return { status: 'success', fixes: out };
}
const pendingFixes_ = () => { const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_FIX); if (!sh || sh.getLastRow() < 2) return 0; return sh.getRange(2, F.STATO + 1, sh.getLastRow() - 1, 1).getValues().filter(r => String(r[0]) === 'in attesa').length; };
function decideFix_(b) {
  const me = b._me, who = String(me[U.NOME] || ''), ok = b.ok === true, id = String(b.id || '');
  const sh = fixSheet_(), last = sh.getLastRow();
  const ids = last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues() : [];
  const i = ids.findIndex(r => String(r[0]) === id);
  if (i < 0) return err_('input', 'Correzione non trovata');
  const row = sh.getRange(i + 2, 1, 1, FIX_HEADER.length).getValues()[0];
  if (String(row[F.STATO]) !== 'in attesa') return err_('done', 'Questa correzione è già stata decisa da ' + (row[F.BY] || 'un altro amministratore'));
  const ts = nowIt_();
  if (ok) {
    const f = findPosRow_(row[F.PFS]);
    if (!f) return err_('input', 'Il codice non è più nell’archivio');
    applyFix_(f, Number(row[F.LAT]), Number(row[F.LNG]), String(row[F.TEC]), ts);
  }
  row[F.STATO] = ok ? 'approvata' : 'rifiutata'; row[F.BY] = who; row[F.AT] = ts;
  writeRows_(sh, i + 2, [row.map(String)]);
  log_(ok ? 'Correzione approvata' : 'Correzione rifiutata', norm_(row[F.PFS]), '', who, 'Proposta da ' + row[F.TEC] + (ok && row[F.DIST] !== '' ? ', spostata di ' + row[F.DIST] + ' m' : ''));
  try { notify_([row[F.EMAIL]], ok ? 'Correzione approvata ✓' : 'Correzione non approvata', norm_(row[F.PFS]) + (ok ? ': ora la posizione è verificata. Grazie!' : ': la posizione resta quella di prima.'), '#pfs=' + encodeURIComponent(norm_(row[F.PFS]))); } catch (e) {}
  return { status: 'success', applied: ok, unchanged: !ok };
}

/* ------------------------------------------------------------------ statistiche */
const STAT_CAT = { 'Creata': 'ribNew', 'Modificata': 'ribMod', 'Eliminata': 'ribDel', 'Posizione salvata': 'posNew', 'Posizione modificata': 'posMod', 'Posizione eliminata': 'posDel', 'Importazione posizioni': 'imp' };
function dayOf_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, 'Europe/Rome', 'yyyy-MM-dd');
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(v || ''));
  return m ? `${m[3]}-${('0' + m[2]).slice(-2)}-${('0' + m[1]).slice(-2)}` : '';
}
function stats_(users) {
  const agg = {};
  const log = logSheet_().getDataRange().getValues();
  for (let r = 1; r < log.length; r++) {
    const cat = STAT_CAT[String(log[r][1] || '')];
    if (!cat) continue;
    const day = dayOf_(log[r][0]); if (!day) continue;
    const k = day + '|' + norm_(log[r][4]) + '|' + cat;
    agg[k] = (agg[k] || 0) + 1;
  }
  const rows = Object.keys(agg).map(k => { const p = k.split('|'); return [p[0], p[1], p[2], agg[k]]; });
  const soc = {};
  users.rows.forEach(u => { const n = norm_(u.row[U.NOME]); if (n) soc[n] = String(u.row[U.SOC] || ''); });
  const ribBy = {}, posBy = {};
  const rib = ribSheet_().getDataRange().getValues();
  for (let r = 1; r < rib.length; r++) if (rib[r][0]) { const t = norm_(rib[r][3]) || '—'; ribBy[t] = (ribBy[t] || 0) + 1; }
  const tipi = { pfs: 0, pfp: 0, pop: 0, pd: 0, cen: 0, verificate: 0 };
  allPosSheets_().forEach(sh => {
    const pos = sh.getDataRange().getValues();
    for (let r = 1; r < pos.length; r++) if (pos[r][1]) {
      const t = norm_(pos[r][5]) || '—'; posBy[t] = (posBy[t] || 0) + 1;
      const an = norm_(pos[r][0]); tipi[an === 'CEN' ? 'cen' : an === 'POP' ? 'pop' : an === 'PD' ? 'pd' : an === 'PFP' ? 'pfp' : 'pfs']++;
      if (pos[r][10]) tipi.verificate++;
    }
  });
  // iscritti: per giorno e per società
  const perDay = {}, perSoc = {}, idx = companyIndex_(users);
  let attivi = 0, attesa = 0;
  users.rows.forEach(u => {
    const st = stato_(u.row), d = dayOf_(u.row[U.REG]);
    if (d) perDay[d] = (perDay[d] || 0) + 1;
    if (st === 'attivo') { attivi++; const k = socKey_(u.row[U.SOC]), n = (idx[k] && idx[k].name) || 'Senza società'; perSoc[n] = (perSoc[n] || 0) + 1; }
    if (st === 'in attesa' || st === 'da verificare') attesa++;
  });
  const cor = { attesa: 0, approvate: 0, rifiutate: 0 };
  const fsh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH_FIX);
  if (fsh && fsh.getLastRow() > 1) fsh.getRange(2, F.STATO + 1, fsh.getLastRow() - 1, 1).getValues().forEach(r => { const v = String(r[0]); if (v === 'in attesa') cor.attesa++; else if (v === 'approvata') cor.approvate++; else if (v === 'rifiutata') cor.rifiutate++; });
  return { status: 'success', rows: rows, societa: soc, archivio: { ribattiture: ribBy, posizioni: posBy, tipi: tipi },
    iscritti: { perDay: perDay, perSoc: perSoc, attivi: attivi, attesa: attesa, totale: users.rows.length }, correzioni: cor };
}

/* ------------------------------------------------------------------ backup in Drive */
const BACKUP_FOLDER = 'Fiber Tools Backup', BACKUP_KEEP = 8;
function backupFolder_() {
  const id = props_().getProperty('BACKUP_FOLDER_ID');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { /* cartella eliminata: la ricrea */ } }
  const f = DriveApp.createFolder(BACKUP_FOLDER);
  props_().setProperty('BACKUP_FOLDER_ID', f.getId());
  return f;
}
function backupNow_(who) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const folder = backupFolder_();
  const name = 'Backup Fiber Tools ' + Utilities.formatDate(new Date(), 'Europe/Rome', 'yyyy-MM-dd HH.mm');
  const copy = DriveApp.getFileById(ss.getId()).makeCopy(name, folder);
  // la chat non va nelle copie: i messaggi devono sparire davvero dopo 24 ore
  try { const cs = SpreadsheetApp.openById(copy.getId()), ch = cs.getSheetByName(SH_CHAT); if (ch && cs.getId() !== ss.getId()) cs.deleteSheet(ch); } catch (e) {}
  // tiene solo le ultime copie
  const files = [], it = folder.getFiles();
  while (it.hasNext()) { const f = it.next(); if (/^Backup Fiber Tools /.test(f.getName())) files.push(f); }
  files.sort((a, b) => b.getDateCreated() - a.getDateCreated());
  files.slice(BACKUP_KEEP).forEach(f => { try { f.setTrashed(true); } catch (e) {} });
  const info = { at: nowIt_(), name: name, url: copy.getUrl(), folderUrl: folder.getUrl(), who: String(who || ''), kept: Math.min(files.length, BACKUP_KEEP) };
  props_().setProperty('LAST_BACKUP', JSON.stringify(info));
  props_().deleteProperty('LAST_BACKUP_ERROR');
  log_('Backup', 'BACKUP', '', who, name);
  return info;
}
/** Eseguito ogni settimana dal trigger. */
function backupSettimanale() {
  try { backupNow_('AUTOMATICO'); }
  catch (e) { props_().setProperty('LAST_BACKUP_ERROR', nowIt_() + ' – ' + String(e)); throw e; }
}
/** Da eseguire UNA volta dall'editor: chiede l'autorizzazione e attiva il backup ogni domenica alle 3. */
function attivaBackupSettimanale() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'backupSettimanale').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('backupSettimanale').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(3).inTimezone('Europe/Rome').create();
  props_().setProperty('BACKUP_WEEKLY', 'domenica alle 3:00');
  const info = backupNow_('PRIMO BACKUP');
  Logger.log('Backup settimanale attivo. Primo backup: ' + info.name + ' – ' + info.folderUrl);
}
function backupInfo_() {
  let last = null, check = null; try { last = JSON.parse(props_().getProperty('LAST_BACKUP') || 'null'); check = JSON.parse(props_().getProperty('LAST_BACKUP_CHECK') || 'null'); } catch (e) {}
  return { status: 'success', weekly: props_().getProperty('BACKUP_WEEKLY') || '', last: last, check, error: props_().getProperty('LAST_BACKUP_ERROR') || '' };
}
/** Prova del backup: apre l'ultima copia in Drive (solo lettura, i dati veri non si toccano) e controlla che ci siano
 *  tutti i fogli con le righe. Non è un ripristino: dice se la copia è leggibile e completa, quindi usabile il giorno che serve. */
function backupCheck_(b) {
  const who = String(b._me[U.NOME] || ''), ss = SpreadsheetApp.getActiveSpreadsheet(), folder = backupFolder_();
  const files = [], it = folder.getFiles();
  while (it.hasNext()) { const f = it.next(); if (/^Backup Fiber Tools /.test(f.getName()) && !f.isTrashed()) files.push(f); }
  files.sort((x, y) => y.getDateCreated() - x.getDateCreated());
  if (!files.length) return err_('input', 'Non c’è ancora nessuna copia: fai prima «Backup adesso».');
  const f = files[0], t0 = Date.now();
  let copy; try { copy = SpreadsheetApp.openById(f.getId()); } catch (e) { return err_('input', 'La copia non si apre: ' + e); }
  const skip = [SH_CHAT];   // la chat non va nelle copie apposta
  const live = ss.getSheets().map(sh => ({ nome: sh.getName(), righe: Math.max(0, sh.getLastRow() - 1) })).filter(x => !skip.includes(x.nome));
  const inCopy = {}; copy.getSheets().forEach(sh => { inCopy[sh.getName()] = Math.max(0, sh.getLastRow() - 1); });
  const fogli = live.map(x => ({ nome: x.nome, ora: x.righe, copia: inCopy[x.nome] == null ? null : inCopy[x.nome] }));
  const mancanti = fogli.filter(x => x.copia === null).map(x => x.nome);
  const vuoti = fogli.filter(x => x.copia === 0 && x.ora > 20).map(x => x.nome);
  const res = { at: nowIt_(), who, file: f.getName(), url: f.getUrl(), creata: Utilities.formatDate(f.getDateCreated(), 'Europe/Rome', 'dd/MM/yyyy HH:mm'), ok: !mancanti.length && !vuoti.length, mancanti, vuoti, fogli, ms: Date.now() - t0 };
  props_().setProperty('LAST_BACKUP_CHECK', JSON.stringify({ at: res.at, who, file: res.file, ok: res.ok, mancanti, vuoti }));
  log_('Prova del backup', 'BACKUP', res.file, who, res.ok ? 'copia completa' : 'problemi: ' + mancanti.concat(vuoti).join(', '));
  return Object.assign({ status: 'success', unchanged: true }, res);
}

/* ------------------------------------------------------------------ POP riservati
   L'elenco sta in un file privato di Drive (cartella «Fiber Tools Documenti»), non nel foglio né nel codice dell'app. */
const POP_RIS_FILE = 'pop-riservati.json';
/** UNICO punto che decide chi vede i POP riservati: amministratori, proprietario e i tecnici autorizzati uno per uno dal proprietario. */
const popRisOk_ = (row, kv) => { const k = 'popris_' + normEmail_(row[U.EMAIL]); return stato_(row) === 'attivo' && (ROLE_LEVEL[ruolo_(row)] >= 2 || !!(kv ? kv[k] : kvGet_(k))); };
function popRisRead_(a, b) {
  if (!popRisOk_(a.user.row)) return err_('forbidden', 'Elenco riservato agli utenti autorizzati');
  const it = docFolder_().getFilesByName(POP_RIS_FILE);
  let f = null;
  while (it.hasNext()) { const x = it.next(); if (!x.isTrashed() && (!f || x.getLastUpdated() > f.getLastUpdated())) f = x; }   // il più recente, mai quelli nel cestino
  if (!f) return { status: 'success', ver: '', pop: null };
  const ver = f.getId() + '.' + f.getLastUpdated().getTime();
  if (b.ver && String(b.ver) === ver) return { status: 'success', ver: ver, unchanged: true };
  return { status: 'success', ver: ver, pop: JSON.parse(f.getBlob().getDataAsString('UTF-8')) };
}

/** Letture: servono un account approvato (qualsiasi ruolo). Non bloccano gli altri utenti. */
function readAction_(b) {
  if (b.action === 'companies') return companies_();
  if (b.action === 'pushKey') return { status: 'success', publicKey: vapidKeys_().pub };
  if (b.action === 'stats' || b.action === 'backupInfo' || b.action === 'backupNow' || b.action === 'activity' || b.action === 'fixes') {
    const ad = authUser_(b.token, 2);
    if (ad.error) return ad.error;
    if (b.action === 'fixes') return listFixes_();
    if (b.action === 'activity') return activity_(ad, Number(b.since) || 0);
    if (b.action === 'stats') return stats_(ad.users);
    if (b.action === 'backupInfo') return backupInfo_();
    try { return { status: 'success', info: backupNow_(String(ad.user.row[U.NOME] || '')) }; }
    catch (e) { return { status: 'error', code: 'drive', message: /permission|autorizz|authoriz/i.test(String(e)) ? 'Lo script non è ancora autorizzato a usare Google Drive: il proprietario deve eseguire "attivaBackupSettimanale" una volta.' : String(e) }; }
  }
  const a = authUser_(b.token, 1);
  if (a.error) return a.error;
  if (b.action === 'data') { touch_(a, b.device, b.did, b.dsig); quizSeen_(normEmail_(a.user.row[U.EMAIL]), b.did, b.dsig, b.device); }
  if (b.action === 'popRis') return popRisRead_(a, b);
  if (b.action === 'comments') return listComments_(a, b.pfs);
  if (b.action === 'chatPhoto') return chatPhoto_(a, b);
  if (b.action === 'chatStats') return ROLE_LEVEL[ruolo_(a.user.row)] >= 2 ? chatStats_(a) : err_('forbidden', 'Solo per amministratori');
  if (b.action === 'pushInbox') return pushInbox_(a);
  if (b.action === 'history') return { status: 'success', version: SCRIPT_VERSION, history: history_(norm_(b.pfs), norm_(b.splitter), viewerOf_(a)) };
  // sincronizzazione leggera: se il telefono ha già l'ultima versione di una parte, quella parte non viene rimandata
  if (!Number(props_().getProperty('REV_POS') || 0)) bumpRev_('pos');
  allPosSheets_();   // crea i fogli che mancano prima di calcolare le revisioni
  if (props_().getProperty('PRIVACY_TECH') !== '1') { bumpRev_('rib'); props_().setProperty('PRIVACY_TECH', '1'); }
  if (props_().getProperty('PRIVACY_VER') !== '1') { privacyVerMigrate_(); props_().setProperty('PRIVACY_VER', '1'); }
  const rr = revToken_('rib'), rp = revToken_('pos');
  const out = { status: 'success', version: SCRIPT_VERSION, revRib: rr, revPos: rp };
  if (b.revRib && b.revRib === rr) out.ribUnchanged = true; else out.data = readRib_(viewerOf_(a));
  if (b.revPos && b.revPos === rp) out.posUnchanged = true;
  else if (Number(b.posFmt) === 2) { Object.assign(out, readPosCompact_(b, ROLE_LEVEL[ruolo_(a.user.row)] >= 2)); if (!out.posDelta) countFullDownload_(a); }
  else { out.positions = readPos_(ROLE_LEVEL[ruolo_(a.user.row)] >= 2); countFullDownload_(a); }
  out.chatLast = Number(props_().getProperty('CHAT_LAST') || 0);
  out.chatDm = Number(kvGet_('chat_dmlast_' + normEmail_(a.user.row[U.EMAIL])) || 0);
  chatPurgeMaybe_();
  return out;
}

/**
 * Posizioni in formato compatto: una tabella di testi ripetuti (anello, note, tecnico, data) e righe
 * [pfs, lat, lng, iAnello, iNote, iTecnico, iData, fotoId, iVerificata?]. Se il telefono indica l'ultima revisione che ha,
 * manda solo le righe cambiate dopo e i PFS eliminati (sincronizzazione leggera).
 */
function readPosCompact_(b, admin) {
  const p = props_(), epoch = p.getProperty('POS_EPOCH') || '1';
  const cur = Number(p.getProperty('REV_POS') || 0);
  const since = Number(b.posSince) || 0;
  const delta = since > 0 && String(b.posEpoch || '') === epoch && since >= Number(p.getProperty('POS_DEL_MIN') || 0);
  const strs = [], sidx = {}, rows = [];
  const S = v => { v = String(v || ''); let i = sidx[v]; if (i === undefined) { i = sidx[v] = strs.length; strs.push(v); } return i; };
  allPosSheets_().forEach(sh => {
  const values = sh.getDataRange().getValues();
  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    if (delta && !(Number(row[POS_REV_COL - 1]) > since)) continue;
    const pfs = norm_(row[1]);
    const lat = Number(String(row[2]).replace(',', '.')), lng = Number(String(row[3]).replace(',', '.'));
    if (!pfs || !isFinite(lat) || !isFinite(lng)) continue;
    const x = [pfs, Math.round(lat * 1e6) / 1e6, Math.round(lng * 1e6) / 1e6, S(norm_(row[0])), S(row[4]), S(row[5]), S(row[6]), String(row[7] || '')];
    if (row[10]) x.push(S(verFor_(admin, row[10])));   // verificata sul campo (il nome solo agli amministratori)
    rows.push(x);
  }
  });
  const out = { posC: { s: strs, r: rows }, posRev: cur, posEpoch: epoch, posDelta: delta };
  if (delta) { let list = []; try { list = JSON.parse(p.getProperty('POS_DEL') || '[]'); } catch (e) {} out.posDeleted = list.filter(x => x[1] > since).map(x => x[0]); }
  return out;
}

/* ------------------------------------------------------------------ revisioni (sincronizzazione leggera) */
const REV_PROP = { rib: 'REV_RIB', pos: 'REV_POS' };
/** Identifica la versione di ribattiture o posizioni: cambia a ogni salvataggio dallo script e se cambia il numero di righe del foglio. */
function revToken_(k) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const rows = (k === 'rib' ? [SH_RIB] : [SH_POS, SH_CEN]).reduce((n, name) => { const sh = ss.getSheetByName(name); return n + (sh ? sh.getLastRow() : 0); }, 0);
  return (props_().getProperty(REV_PROP[k]) || '0') + '.' + rows;
}
function bumpRev_(k) { const p = props_(), old = Number(p.getProperty(REV_PROP[k]) || 0); p.setProperty(REV_PROP[k], String(Math.max(Date.now(), old + 1))); }
/**
 * Da eseguire una volta dall'editor: sposta le centrali FiberCop dal foglio PFS_Posizioni al foglio Centrali.
 * Prima copia, poi riscrive i PFS senza le centrali: se si interrompe a metà non si perde nulla (al massimo righe doppie, rieseguibile).
 */
function separaCentrali() {
  const lock = LockService.getScriptLock(); lock.waitLock(60000);
  try {
    const src = posSheet_(), cen = cenSheet_();
    ensureRevHeader_(src); ensureRevHeader_(cen);
    const n = src.getLastRow() - 1;
    if (n < 1) { Logger.log('Niente da spostare'); return; }
    const vals = src.getRange(2, 1, n, POS_VER_COL).getValues().map(r => r.map(v => v == null ? '' : String(v)));
    const keep = [], move = [];
    vals.forEach(r => (isCenCode_(r[1], r[0]) ? move : keep).push(r));
    if (!move.length) { Logger.log('Nessuna centrale da spostare'); return; }
    const ix = posIndex_(cen), add = move.filter(r => !ix.idx[norm_(r[1])]);
    if (add.length) writeRows_(cen, ix.last + 1, add);
    writeRows_(src, 2, keep);
    if (n > keep.length) src.getRange(keep.length + 2, 1, n - keep.length, POS_VER_COL).clearContent();
    bumpRev_('pos');
    log_('Archivio diviso', 'ARCHIVIO', '', 'SCRIPT', move.length + ' centrali spostate nel foglio Centrali, ' + keep.length + ' posizioni restano in PFS_Posizioni');
    Logger.log('Centrali spostate: ' + move.length + ' (nuove nel foglio Centrali: ' + add.length + '). Restano in PFS_Posizioni: ' + keep.length);
  } finally { lock.releaseLock(); }
}

/** Da eseguire una volta dall'editor: autorizza lo script a mandare le notifiche ai telefoni (richiede il permesso "servizi esterni"). */
function autorizzaNotifiche() {
  vapidKeys_();
  UrlFetchApp.fetch('https://www.google.com/generate_204', { muteHttpExceptions: true });
  Logger.log('Notifiche autorizzate. Chiave pubblica: ' + vapidKeys_().pub);
}

/** Da eseguire dall'editor dopo aver modificato il foglio a mano: i telefoni riscaricano tutto alla prossima apertura. */
function segnaFoglioModificato() { bumpRev_('rib'); bumpRev_('pos'); props_().setProperty('POS_EPOCH', String(Date.now())); Logger.log('Fatto: i telefoni riscaricheranno ribattiture e posizioni.'); }

function doPost(e) {
  CHAT_P_ = null;   // ogni richiesta rilegge le proprietà (anche se l'ambiente restasse in memoria)
  KV_ROWS = null;
  let b;
  try { b = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
  catch (err) { return json_({ status: 'error', message: 'Richiesta non valida' }); }
  if (!teamOk_(b.key)) return json_({ status: 'error', code: 'auth', message: 'Codice squadra mancante o errato' });
  if (b.action === 'chatPoll') { try { return json_(chatPoll_(b)); } catch (err) { return json_({ status: 'error', message: String(err) }); } }
  if (['data', 'history', 'stats', 'backupInfo', 'backupNow', 'activity', 'companies', 'popRis', 'fixes', 'comments', 'pushInbox', 'pushKey', 'chatPhoto', 'chatStats'].includes(b.action)) {
    try { return json_(readAction_(b)); } catch (err) { return json_({ status: 'error', message: String(err) }); }
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return json_({ status: 'error', code: 'busy', message: 'Archivio occupato, riprova tra poco' });
  try {
    const action = b.action || 'save';
    // account
    if (action === 'register') return json_(register_(b));
    if (action === 'login') return json_(login_(b));
    if (action === 'me') return json_(me_(b));
    if (action === 'verifyEmail') return json_(verifyEmail_(b));
    if (action === 'resendCode') return json_(resendCode_(b));
    if (action === 'changePassword') return json_(changePassword_(b));
    if (action === 'setProfile') return json_(setProfile_(b));
    if (action === 'users') return json_(listUsers_(b));
    if (action === 'manageUser') return json_(manageUser_(b));
    if (action === 'appeal') return json_(appeal_(b));
    if (action === 'devAck') return json_(devAck_(b));
    if (action === 'devNote') return json_(devNote_(b));
    if (action === 'docsList') return json_(docsList_(b));
    if (action === 'docGet') return json_(docGet_(b));
    if (action === 'docUpload') return json_(docUpload_(b));
    if (action === 'docDelete') return json_(docDelete_(b));
    if (action === 'quizSave') return json_(quizSave_(b));
    if (action === 'quizLive') return json_(quizLive_(b));
    if (action === 'quizMine') return json_(quizMine_(b));
    if (action === 'clientErr') return json_(clientErr_(b));
    if (action === 'health') return json_(health_(b));
    if (action === 'kvMigrate') return json_(kvMigrate_(b));
    if (action === 'guideSecrets') return json_(guideSecrets_(b));
    if (action === 'guideSecretSet') return json_(guideSecretSet_(b));
    if (action === 'quizBoard') return json_(quizBoard_(b));
    if (action === 'sigSet') return json_(sigSet_(b));
    if (action === 'sigGet') return json_(sigGet_(b));
    if (action === 'certIssue') return json_(certIssue_(b));
    if (action === 'geo') return json_(geo_(b));
    if (action === 'geoStats') return json_(geoStats_(b));
    if (action === 'myData') return json_(myData_(b));
    if (action === 'deleteMe') return json_(deleteMe_(b));
    if (action === 'guidesList') return json_(guidesList_(b));
    if (action === 'guideSave') return json_(guideSave_(b));
    if (action === 'guideDelete') return json_(guideDelete_(b));
    // archivio: salvare richiede un account approvato, eliminare un amministratore
    const WRITE = { save: [saveRib_, 1], savePos: [savePos_, 1], savePosBatch: [savePosBatch_, 1], delete: [deleteRib_, 2], deletePos: [deletePos_, 2], proposeFix: [proposeFix_, 1], decideFix: [decideFix_, 2], verifyPos: [verifyPos_, 1], unverifyPos: [unverifyPos_, 2],
      addComment: [addComment_, 1], deleteComment: [deleteComment_, 1], chatSend: [chatSend_, 1], chatReact: [chatReact_, 1], chatReport: [chatReport_, 1], chatDelete: [chatDelete_, 1], chatMod: [chatMod_, 2], chatWords: [chatWordsSet_, 2], chatBlock: [chatBlock_, 1], chatSolve: [chatSolve_, 1], chatPrefs: [chatPrefsSet_, 1], chatQuick: [chatQuickSet_, 2], backupCheck: [backupCheck_, 2], pushSubscribe: [pushSubscribe_, 1], pushUnsubscribe: [pushUnsubscribe_, 1], pushTest: [pushTest_, 1] };
    const w = WRITE[action];
    if (!w) return json_({ status: 'error', message: 'Azione sconosciuta: ' + action });
    const a = authUser_(b.token, action === 'savePosBatch' && b.onlyNew === true ? 2 : w[1]);   // importazione elenco: solo amministratori
    if (a.error) return json_(a.error);
    b.tecnico = String(a.user.row[U.NOME] || normEmail_(a.user.row[U.EMAIL]));   // il nome lo decide l'account, non il telefono
    b._me = a.user.row;
    const res = w[0](b);
    if (res && res.status === 'success' && !res.unchanged && !res.stale) bumpRev_(action === 'save' || action === 'delete' ? 'rib' : 'pos');
    return json_(res);
  } catch (err) {
    return json_({ status: 'error', message: String(err) });
  } finally {
    lock.releaseLock();
  }
}

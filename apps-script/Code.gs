// Ceriels oefenbundel: aanmelden en voortgang bewaren in deze spreadsheet.
// Implementeren als web-app: Uitvoeren als "Ik", Toegang "Iedereen".
// Gebruikers beheer je via het menu "Oefenbundel" bovenaan de spreadsheet.
// Elke leerling heeft zijn eigen voortgang (per vak en per periode). Een meekijker kan één of meer leerlingen volgen
// en mag alleen de instellingen veranderen (niveau, geschrapte leerstof, alles wissen), nooit toetsen toevoegen.
// Wachtwoorden worden nooit leesbaar bewaard: alleen een gezouten hash (SHA-256, 3000 rondes).

const STUK = 40000;                 // max. tekens per cel (een cel kan 50 000 aan)
const MAX_DATA = 4000000;           // max. grootte van de voortgang (tekens)
const RONDES = 3000;                // aantal hash-rondes
const SESSIE_DAGEN = 180;           // zo lang blijft iemand aangemeld op een toestel
const MAX_FOUT = 5;                 // na 5 foute pogingen ...
const WACHT_MIN = 15;               // ... 15 minuten wachten

/* ---------------- web-app ---------------- */

function doGet(e) {
  const s = sessie(e);
  if (!s) return json({ ok: false, fout: 'sessie' });
  if (!s.leerling) return json({ ok: false, fout: 'geen leerling' });
  return json({ ok: true, naam: s.naam, rol: s.rol, leerling: s.leerling, leerlingen: s.leerlingen, data: norm(lees(s.leerling)) });
}

function doPost(e) {
  let invoer;
  try { invoer = JSON.parse(e.postData.contents); } catch (err) { return json({ ok: false, fout: 'ongeldig' }); }
  if (!invoer || typeof invoer !== 'object') return json({ ok: false, fout: 'ongeldig' });
  if (invoer.actie === 'aanmelden') return aanmelden(invoer.naam, invoer.wachtwoord);
  const s = sessie(e);
  if (!s) return json({ ok: false, fout: 'sessie' });
  if (invoer.actie === 'afmelden') { props().deleteProperty('sessie_' + e.parameter.t); return json({ ok: true }); }
  if (invoer.actie !== 'bewaar') return json({ ok: false, fout: 'ongeldig' });
  if (!s.leerling) return json({ ok: false, fout: 'geen leerling' });
  const per = invoer.per && typeof invoer.per === 'object' ? invoer.per : {};
  const slot = LockService.getScriptLock();
  slot.waitLock(20000);
  try {
    const cur = norm(lees(s.leerling));
    Object.keys(per).forEach(pid => {
      if (!/^[a-z0-9-]{1,20}$/.test(pid)) return;
      let inv = per[pid];
      if (!inv || typeof inv !== 'object') return;
      // een meekijker mag alleen de instellingen veranderen, nooit toetsen toevoegen
      if (s.rol !== 'leerling') inv = { att: [], off: inv.off, lvl: inv.lvl, stamp: inv.stamp };
      cur.per[pid] = samenvoegen(cur.per[pid] || leegPer(), inv);
    });
    if (invoer.namen && typeof invoer.namen === 'object') Object.keys(invoer.namen).forEach(pid => { if (/^[a-z0-9-]{1,20}$/.test(pid)) cur.namen[pid] = String(invoer.namen[pid]).slice(0, 120); });
    const tekst = JSON.stringify(cur);
    if (tekst.length > MAX_DATA) return json({ ok: false, fout: 'te groot' });
    schrijf(s.leerling, tekst);
    try { overzicht(s.leerling, cur); } catch (err) { }
    return json({ ok: true, naam: s.naam, rol: s.rol, data: cur });
  } finally {
    slot.releaseLock();
  }
}

function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function props() { return PropertiesService.getScriptProperties(); }
function schoon(naam) { return String(naam || '').trim().toLowerCase(); }
function lijstVan(naam, g) { return g.rol === 'leerling' ? [schoon(naam)] : String(g.volgt || '').split(',').map(schoon).filter(Boolean); }
function leeg() { return { v: 1, per: {}, namen: {} }; }
function norm(d) { const o = d && typeof d === 'object' ? d : {}; return { v: 1, per: o.per && typeof o.per === 'object' ? o.per : {}, namen: o.namen && typeof o.namen === 'object' ? o.namen : {} }; }
function leegPer() { return { att: [], off: [], lvl: 0, stamp: { off: 0, lvl: 0, wipe: 0 } }; }

/* ---------------- aanmelden ---------------- */

function hash(zout, wachtwoord) {
  const D = Utilities.DigestAlgorithm.SHA_256, C = Utilities.Charset.UTF_8;
  const z = Utilities.newBlob(zout).getBytes();
  let h = Utilities.computeDigest(D, zout + '|' + wachtwoord, C);
  for (let i = 0; i < RONDES; i++) h = Utilities.computeDigest(D, h.concat(z));
  return Utilities.base64Encode(h);
}

function gebruiker(naam) {
  const v = props().getProperty('gebruiker_' + schoon(naam));
  return v ? JSON.parse(v) : null;
}

function aanmelden(naam, wachtwoord) {
  naam = schoon(naam);
  if (!naam || typeof wachtwoord !== 'string' || !wachtwoord) return json({ ok: false, fout: 'leeg' });
  const cache = CacheService.getScriptCache(), sleutel = 'fout_' + naam;
  const fouten = +(cache.get(sleutel) || 0);
  if (fouten >= MAX_FOUT) return json({ ok: false, fout: 'wacht', minuten: WACHT_MIN });
  const g = gebruiker(naam);
  if (!g || hash(g.zout, wachtwoord) !== g.hash) {
    cache.put(sleutel, String(fouten + 1), WACHT_MIN * 60);
    return json({ ok: false, fout: 'fout' });
  }
  cache.remove(sleutel);
  const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  props().setProperty('sessie_' + token, JSON.stringify({ naam: naam, verloopt: Date.now() + SESSIE_DAGEN * 86400000 }));
  const lijst = lijstVan(naam, g);
  return json({ ok: true, token: token, naam: naam, rol: g.rol, leerling: lijst[0] || '', leerlingen: lijst });
}

function sessie(e) {
  const t = e && e.parameter && e.parameter.t;
  if (!t || !/^[a-f0-9]{64}$/.test(t)) return null;
  const v = props().getProperty('sessie_' + t);
  if (!v) return null;
  const s = JSON.parse(v);
  if (s.verloopt < Date.now()) { props().deleteProperty('sessie_' + t); return null; }
  const g = gebruiker(s.naam);
  if (!g) return null;
  const lijst = lijstVan(s.naam, g);
  // een meekijker kan meerdere leerlingen volgen: de browser vraagt er één met ?l=
  const gevraagd = schoon(e.parameter.l);
  return { naam: s.naam, rol: g.rol, leerlingen: lijst, leerling: lijst.indexOf(gevraagd) >= 0 ? gevraagd : (lijst[0] || '') };
}

/* ---------------- menu in de spreadsheet ---------------- */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Oefenbundel')
    .addItem('Gebruiker toevoegen of wachtwoord wijzigen', 'menuGebruiker')
    .addItem('Gebruiker verwijderen', 'menuVerwijder')
    .addItem('Overal afmelden', 'menuAfmelden')
    .addItem('Gebruikers bekijken', 'menuLijst')
    .addToUi();
}

function vraag(ui, tekst) {
  const r = ui.prompt("Ceriels oefenbundel", tekst, ui.ButtonSet.OK_CANCEL);
  return r.getSelectedButton() === ui.Button.OK ? r.getResponseText().trim() : null;
}

function menuGebruiker() {
  const ui = SpreadsheetApp.getUi();
  const naam = schoon(vraag(ui, 'Gebruikersnaam (bv. ceriel of philippe):'));
  if (!naam) return;
  if (!/^[a-z0-9._-]{2,30}$/.test(naam)) { ui.alert('Gebruik alleen kleine letters, cijfers, punt, - of _ (2 tot 30 tekens).'); return; }
  const ww = vraag(ui, 'Wachtwoord voor ' + naam + ' (minstens 6 tekens):');
  if (ww === null) return;
  if (ww.length < 6) { ui.alert('Het wachtwoord moet minstens 6 tekens hebben.'); return; }
  const soort = vraag(ui, 'Typ 1 als ' + naam + ' zelf oefent (leerling), of 2 als ' + naam + ' alleen meekijkt:');
  if (soort !== '1' && soort !== '2') return;
  let volgt = '';
  if (soort === '2') {
    const v = vraag(ui, 'Bij welke leerling(en) kijkt ' + naam + ' mee? Meerdere leerlingen scheid je met een komma, bv. ceriel, tibo');
    volgt = String(v || '').split(',').map(schoon).filter(Boolean).join(',');
    if (!volgt) return;
  }
  const zout = Utilities.getUuid();
  props().setProperty('gebruiker_' + naam, JSON.stringify({ zout: zout, hash: hash(zout, ww), rol: soort === '1' ? 'leerling' : 'kijker', volgt: volgt }));
  ui.alert('Klaar: ' + naam + (soort === '1' ? ' (leerling)' : ' (kijkt mee bij ' + volgt.split(',').join(', ') + ')') + '. Het wachtwoord is alleen als hash bewaard.');
}

function menuVerwijder() {
  const ui = SpreadsheetApp.getUi();
  const naam = schoon(vraag(ui, 'Welke gebruiker verwijderen?'));
  if (!naam || !gebruiker(naam)) return;
  props().deleteProperty('gebruiker_' + naam);
  ui.alert(naam + ' is verwijderd. De bewaarde voortgang blijft in de spreadsheet staan.');
}

function menuAfmelden() {
  const p = props(), alles = p.getProperties();
  Object.keys(alles).forEach(k => { if (k.indexOf('sessie_') === 0) p.deleteProperty(k); });
  SpreadsheetApp.getUi().alert('Iedereen is afgemeld. Op elk toestel moet men opnieuw aanmelden.');
}

function menuLijst() {
  const alles = props().getProperties(), lijst = [];
  Object.keys(alles).forEach(k => {
    if (k.indexOf('gebruiker_') !== 0) return;
    const g = JSON.parse(alles[k]);
    lijst.push(k.slice(10) + (g.rol === 'leerling' ? ' (leerling)' : ' (kijkt mee bij ' + String(g.volgt || '').split(',').join(', ') + ')'));
  });
  SpreadsheetApp.getUi().alert(lijst.length ? lijst.join('\n') : 'Nog geen gebruikers.');
}

/* ---------------- opslag ---------------- */

function blad(naam) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(naam) || ss.insertSheet(naam);
}

function lees(leerling) {
  if (!leerling) return null;
  const sh = blad('opslag ' + leerling);
  const n = sh.getLastRow();
  if (!n) return null;
  const tekst = sh.getRange(1, 1, n, 1).getValues().map(r => String(r[0]).replace(/^~/, '')).join('');
  try { return JSON.parse(tekst); } catch (err) { return null; }
}

function schrijf(leerling, tekst) {
  const sh = blad('opslag ' + leerling);
  const rijen = [];
  // elk stuk begint met ~ zodat Sheets het nooit als formule of getal leest
  for (let i = 0; i < tekst.length; i += STUK) rijen.push(['~' + tekst.slice(i, i + STUK)]);
  sh.clearContents();
  const r = sh.getRange(1, 1, rijen.length, 1);
  r.setNumberFormat('@');
  r.setValues(rijen);
}

// leesbare overzichten voor Philippe (de browser stuurt de tabellen mee)
function cel(v) {
  if (typeof v === 'number' && isFinite(v)) return v;
  v = String(v == null ? '' : v).slice(0, 500);
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

function tabel(naam, rijen) {
  if (!Array.isArray(rijen) || !rijen.length) return;
  const breed = Math.min(12, Math.max.apply(null, rijen.map(r => Array.isArray(r) ? r.length : 0)));
  if (!breed) return;
  const data = rijen.slice(0, 5000).map(r => { const a = []; for (let i = 0; i < breed; i++) a.push(cel(Array.isArray(r) ? r[i] : '')); return a; });
  const sh = blad(naam);
  sh.clearContents();
  sh.getRange(1, 1, data.length, breed).setValues(data);
  sh.getRange(1, 1, 1, breed).setFontWeight('bold');
  sh.setFrozenRows(1);
}

/* ---------------- samenvoegen ---------------- */

function samenvoegen(cur, inv) {
  const out = leegPer();
  const cs = cur.stamp || {}, is = inv.stamp || {};
  ['off', 'lvl', 'wipe'].forEach(f => { out.stamp[f] = Math.max(+cs[f] || 0, +is[f] || 0); });
  // geschrapte leerstof en niveau: de jongste wijziging wint
  const bronOff = (+is.off || 0) > (+cs.off || 0) ? inv : cur;
  out.off = (Array.isArray(bronOff.off) ? bronOff.off : []).filter(x => typeof x === 'string' && x.length <= 20).slice(0, 200);
  const bronLvl = (+is.lvl || 0) > (+cs.lvl || 0) ? inv : cur;
  const lvl = parseInt(bronLvl.lvl, 10);
  out.lvl = lvl >= 1 && lvl <= 5 ? lvl : 0;
  // gemaakte toetsen: alles samen, zonder dubbels, behalve wat vóór "alles wissen" gemaakt is
  const wis = out.stamp.wipe ? new Date(out.stamp.wipe).toISOString() : '';
  const per = {};
  [cur, inv].forEach(b => (Array.isArray(b.att) ? b.att : []).forEach(a => {
    if (!a || typeof a.id !== 'string' || !Array.isArray(a.items)) return;
    const t = typeof a.tijd === 'string' ? a.tijd : '';
    if (wis && t <= wis) return;
    if (!per[a.id]) per[a.id] = a;
  }));
  out.att = Object.keys(per).map(k => per[k]).sort((a, b) => (a.tijd < b.tijd ? -1 : 1)).slice(-400);
  return out;
}

// leesbaar overzicht voor Philippe
function overzicht(leerling, data) {
  const sh = blad('Toetsen ' + leerling);
  const rijen = [['Vak en periode', 'Datum', 'Toets', 'Score', 'Max', '%']];
  const lijst = [];
  Object.keys(data.per).forEach(pid => (data.per[pid].att || []).forEach(a => lijst.push([pid, a])));
  lijst.sort((x, y) => (x[1].tijd < y[1].tijd ? 1 : -1));
  lijst.forEach(([pid, a]) => {
    const max = +a.max || 0, sc = +a.score || 0;
    rijen.push([cel(data.namen[pid] || pid), cel(a.datum || a.tijd), cel(a.titel || a.toets), sc, max, max ? Math.round(sc / max * 1000) / 10 : '']);
  });
  sh.clearContents();
  sh.getRange(1, 1, rijen.length, 6).setValues(rijen);
  sh.getRange(1, 1, 1, 6).setFontWeight('bold');
  sh.setFrozenRows(1);
}

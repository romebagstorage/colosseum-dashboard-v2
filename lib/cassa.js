// Spese delle case dalla scheda «AAAA-CASSA» dei fogli contabilità (config/cassa.js).
// Solo lettura: Google Sheets API v4 con un service account (JWT firmato con node:crypto,
// nessuna libreria in più). La dashboard non scrive mai sui fogli.
//
// Regole di conto (le stesse del C.ECONOMICO dei fogli, verificate il 02/12/2026):
//   - una spesa va nel «Mese competenza» (es. «Pulizie gennaio» pagate il 03/02 → gennaio);
//   - importo × Quota (es. la multa unica registrata su Bilocale e Trilocale: 50% e 50%);
//   - Tipo «generale» (commercialista, gestionali, ...) non entra nei costi della casa ma
//     nella riga «Spese generali», che si toglie solo dal totale di tutte le case.

import { createSign } from 'node:crypto';
import { CASSA_SHEETS, CASSA_ANNI } from '../config/cassa.js';

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

// ---------------------------------------------------------------- parsing (puro, testabile)

export function numero(v) {
  if (typeof v === 'number') return v;
  if (v == null) return null;
  let s = String(v).replace(/[€\s ]/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function quota(v) {
  if (v == null || v === '') return 1;
  if (typeof v === 'number') return v > 1 ? v / 100 : v;
  const s = String(v).trim();
  const n = numero(s.replace('%', ''));
  if (n == null) return 1;
  return s.includes('%') || n > 1 ? n / 100 : n;
}

// «gennaio», «Gennaio 2026», «gen», 1..12 → 0..11 (null se non si capisce)
export function meseIdx(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number' && v >= 1 && v <= 12) return Math.round(v) - 1;
  const s = String(v).trim().toLowerCase().replace('0ttobre', 'ottobre');
  if (/^\d{1,2}$/.test(s)) { const n = Number(s); return n >= 1 && n <= 12 ? n - 1 : null; }
  const i = MESI.findIndex(m => s.startsWith(m) || (s.length >= 3 && m.startsWith(s.slice(0, 3)) && /^[a-z]{3}\b/.test(s)));
  return i >= 0 ? i : null;
}

// «03/02/2026» o numero seriale di Sheets → { y, m (0-11) }
export function dataPagamento(v) {
  if (typeof v === 'number') { const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000); return { y: d.getUTCFullYear(), m: d.getUTCMonth() }; }
  const mt = String(v || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return mt ? { y: Number(mt[3]), m: Number(mt[2]) - 1 } : null;
}

const norm = s => String(s || '').trim().toLowerCase();

/** Trasforma le righe della scheda (array di array, A:H) in spese. */
export function parseCassa(values, anno) {
  const rows = values || [];
  const h = rows.findIndex(r => norm(r?.[0]) === 'descrizione');
  if (h < 0) return { spese: [], avvisi: ['intestazione «DESCRIZIONE» non trovata'] };
  const head = rows[h].map(norm);
  const col = (...names) => { for (const n of names) { const i = head.findIndex(x => x.startsWith(n)); if (i >= 0) return i; } return -1; };
  const c = {
    desc: 0, data: col('data'), imp: col('importo'), cat: col('categoria'),
    mese: col('mese'), tipo: col('tipo'), quota: col('quota'),
  };
  const spese = [], avvisi = [];
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const importo = numero(r[c.imp]);
    if (importo == null || importo === 0) continue;
    const desc = String(r[c.desc] ?? '').trim();
    const pag = dataPagamento(r[c.data]);
    let m = c.mese >= 0 ? meseIdx(r[c.mese]) : null;
    let categoria = c.cat >= 0 ? String(r[c.cat] ?? '').trim() : '';
    let daClassificare = false;
    if (m == null || !categoria) {
      daClassificare = true;
      if (m == null) m = pag && pag.y === anno ? pag.m : (pag ? (pag.y < anno ? 0 : 11) : 0);
      if (!categoria) categoria = 'Da classificare';
    }
    const tipo = norm(r[c.tipo]) === 'generale' ? 'generale' : 'casa';
    const q = c.quota >= 0 ? quota(r[c.quota]) : 1;
    spese.push({ riga: i + 1, desc, mese: m, categoria, tipo, importo: importo * q, daClassificare });
  }
  const n = spese.filter(s => s.daClassificare).length;
  if (n) avvisi.push(`${n} spese senza categoria o mese di competenza (contate nel mese di pagamento)`);
  return { spese, avvisi };
}

const zero12 = () => Array(12).fill(0);

/** Somma le spese per mese e categoria, separando le spese della casa da quelle generali. */
export function riassumi(spese) {
  const casa = { mensile: zero12(), perCategoria: {} };
  const generali = { mensile: zero12(), perCategoria: {} };
  for (const s of spese) {
    const t = s.tipo === 'generale' ? generali : casa;
    t.mensile[s.mese] += s.importo;
    (t.perCategoria[s.categoria] ||= zero12())[s.mese] += s.importo;
  }
  const arr = a => a.map(v => Math.round(v * 100) / 100);
  for (const t of [casa, generali]) {
    t.mensile = arr(t.mensile);
    for (const k of Object.keys(t.perCategoria)) t.perCategoria[k] = arr(t.perCategoria[k]);
  }
  return { casa, generali, daClassificare: spese.filter(s => s.daClassificare).length };
}

export { ordinaCategorieClient as ordinaCategorie } from './cassa-client.js';

// ---------------------------------------------------------------- Google (solo lettura)

let tokenCache = null; // { token, exp }

function credenziali() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try {
    const j = JSON.parse(raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
    return j.client_email && j.private_key ? j : null;
  } catch { return null; }
}

export function cassaConfigurata() {
  return !!credenziali() || (!!process.env.CASSA_DIR && !process.env.VERCEL);
}

async function googleToken() {
  if (tokenCache && tokenCache.exp > Date.now() + 60_000) return tokenCache.token;
  const cr = credenziali();
  const now = Math.floor(Date.now() / 1000);
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: cr.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets.readonly',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  })}`;
  const sig = createSign('RSA-SHA256').update(unsigned).sign(cr.private_key, 'base64url');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', cache: 'no-store',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` }),
  });
  if (!res.ok) throw new Error(`Google: accesso negato (${res.status})`);
  const j = await res.json();
  tokenCache = { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return tokenCache.token;
}

async function leggiScheda(houseId, anno) {
  // Prova in locale senza Google: CASSA_DIR/<CASA>-<ANNO>.json = array di righe A:H (solo fuori da Vercel).
  if (process.env.CASSA_DIR && !process.env.VERCEL) {
    const fs = await import('node:fs/promises');
    const path = await import('node:path');
    try { return JSON.parse(await fs.readFile(path.join(process.env.CASSA_DIR, `${houseId}-${anno}.json`), 'utf8')); }
    catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  }
  const token = await googleToken();
  const range = encodeURIComponent(`'${anno}-CASSA'!A1:H1000`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${CASSA_SHEETS[houseId]}/values/${range}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  if (res.status === 400) return null; // scheda dell'anno non esiste
  if (res.status === 403) throw new Error('foglio non condiviso con l\'account tecnico');
  if (!res.ok) throw new Error(`Google Sheets ${res.status}`);
  return (await res.json()).values || [];
}

/**
 * Costi per casa e anno + spese generali. Non lancia mai: in caso di errore ritorna
 * { configurato, anni: {}, avvisi: [...] } e la dashboard mostra il messaggio.
 */
export async function getCassa() {
  const out = { configurato: cassaConfigurata(), anni: {}, avvisi: [] };
  if (!out.configurato) return out;
  const lavori = [];
  for (const anno of CASSA_ANNI) for (const h of Object.keys(CASSA_SHEETS)) lavori.push([anno, h]);
  const esiti = await Promise.all(lavori.map(async ([anno, h]) => {
    try { return [anno, h, await leggiScheda(h, anno), null]; }
    catch (e) { return [anno, h, null, String(e.message || e)]; }
  }));
  for (const [anno, h, values, err] of esiti) {
    const A = (out.anni[anno] ||= { case: {}, generali: { mensile: zero12(), perCategoria: {} } });
    if (err) { out.avvisi.push(`${h} ${anno}: ${err}`); continue; }
    if (values == null) continue;
    const { spese, avvisi } = parseCassa(values, anno);
    for (const a of avvisi) out.avvisi.push(`${h} ${anno}: ${a}`);
    const r = riassumi(spese);
    A.case[h] = { mensile: r.casa.mensile, perCategoria: r.casa.perCategoria, daClassificare: r.daClassificare, righe: spese.length };
    for (let m = 0; m < 12; m++) A.generali.mensile[m] = Math.round((A.generali.mensile[m] + r.generali.mensile[m]) * 100) / 100;
    for (const [k, v] of Object.entries(r.generali.perCategoria)) {
      const t = (A.generali.perCategoria[k] ||= zero12());
      for (let m = 0; m < 12; m++) t[m] = Math.round((t[m] + v[m]) * 100) / 100;
    }
  }
  return out;
}

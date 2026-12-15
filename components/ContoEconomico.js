'use client';

// Scheda «Conto economico»: ricavi e netto da Guesty, costi dalla scheda CASSA dei fogli
// contabilità (lib/cassa.js, sola lettura), utile = netto − imposte (21% dei ricavi) − costi,
// come nel RESOCONTO MENSILE. Le spese «generali» (commercialista, gestionali, ...) non
// stanno in nessuna casa: si tolgono solo dal totale, quando sono scelte tutte le case.

import { useMemo, useState } from 'react';
import { fmtEur, fmtPct, MONTHS, HOUSES_META } from '@/lib/format';
import { ALL_HOUSES } from '@/lib/aggregators';
import { ordinaCategorieClient } from '@/lib/cassa-client';

const sum = a => a.reduce((s, v) => s + (v || 0), 0);
const z12 = () => Array(12).fill(0);
// zero → «—», così le categorie senza spese nel mese non riempiono la tabella di «€ 0»
const eur = v => (v == null || Math.abs(v) < 0.5 ? '—' : fmtEur(v));

export default function ContoEconomicoView({ data, year, houses, monthIdx }) {
  const ce = data?.contoEconomico;
  const [aperte, setAperte] = useState(false);
  const y = String(year);
  const tutte = houses.length === ALL_HOUSES.length;

  const m = useMemo(() => {
    if (!ce?.anni?.includes(Number(year))) return null;
    const curY = data.currentYear, curM = data.currentMonth;
    const lastIdx = Number(year) === curY ? curM : 11;
    const righe = { ricavi: z12(), netto: z12(), imposte: z12(), costi: z12(), utile: z12() };
    const cat = {};
    const perCasa = [];
    for (const h of houses) {
      const mm = data.houses?.[h]?.monthly?.[y];
      if (!mm) continue;
      const r = { id: h, ricavi: 0, netto: 0, costi: 0, utile: 0, notti: 0 };
      for (let i = 0; i <= lastIdx; i++) {
        const ric = mm.ricavi?.monthly?.[i] || 0, net = mm.ricaviNettiOTA?.monthly?.[i] || 0, co = mm.costi?.monthly?.[i] || 0;
        const imp = ric * (ce.aliquotaImposte ?? 0.21);
        righe.ricavi[i] += ric; righe.netto[i] += net; righe.imposte[i] += imp; righe.costi[i] += co; righe.utile[i] += net - imp - co;
        if (monthIdx == null || monthIdx === i) {
          r.ricavi += ric; r.netto += net; r.costi += co; r.utile += net - imp - co; r.notti += mm.notti?.monthly?.[i] || 0;
        }
      }
      for (const [k, v] of Object.entries(mm.costiPerCategoria || {})) {
        const t = (cat[k] ||= z12());
        for (let i = 0; i <= lastIdx; i++) t[i] += v[i] || 0;
      }
      r.hasCosti = !!mm.costi;
      perCasa.push(r);
    }
    const gen = ce.generali?.[y]?.mensile || z12();
    const genCat = ce.generali?.[y]?.perCategoria || {};
    const generali = gen.map((v, i) => (i <= lastIdx ? v : 0));
    const utileTot = righe.utile.map((v, i) => v - generali[i]);
    return { lastIdx, righe, cat, perCasa, generali, genCat, utileTot };
  }, [data, ce, year, y, houses, monthIdx]);

  if (!ce?.configurato) {
    return (
      <div className="panel">
        <h3 className="text-sm font-semibold mb-2" style={{ color: 'var(--brand-dark)' }}>Costi e utile non ancora collegati</h3>
        <p className="text-sm" style={{ color: 'var(--text-dim)' }}>
          La dashboard legge le spese dalla scheda «CASSA» dei fogli contabilità con un account Google tecnico in sola lettura.
          Manca la variabile <code>GOOGLE_SERVICE_ACCOUNT_JSON</code> su Vercel, oppure i fogli non sono condivisi con quell&apos;account.
        </p>
      </div>
    );
  }
  if (!m) {
    return <div className="panel text-sm" style={{ color: 'var(--text-dim)' }}>I costi per categoria ci sono dal {ce.anni?.[0] ?? 2026} (prima i fogli non avevano le colonne Categoria e Mese competenza). Scegli quell&apos;anno in alto.</div>;
  }

  const mesi = [...Array(m.lastIdx + 1).keys()].filter(i => monthIdx == null || i === monthIdx);
  const tot = arr => (monthIdx == null ? sum(arr.slice(0, m.lastIdx + 1)) : arr[monthIdx] || 0);
  const daCl = Object.entries(ce.daClassificare?.[y] || {}).filter(([h, n]) => n > 0 && houses.includes(h));
  const cats = ordinaCategorieClient(Object.keys(m.cat)).filter(k => tot(m.cat[k]) !== 0);
  const genCats = ordinaCategorieClient(Object.keys(m.genCat)).filter(k => tot(m.genCat[k]) !== 0);
  const ricTot = tot(m.righe.ricavi);

  const Riga = ({ label, arr, strong, neg, indent, title, onClick }) => (
    <tr onClick={onClick} className={onClick ? 'cursor-pointer' : ''} title={title}>
      <td style={{ paddingLeft: indent ? 24 : undefined }}>{strong ? <strong>{label}</strong> : label}</td>
      {mesi.map(i => <td key={i} className="num">{eur(neg ? -arr[i] : arr[i])}</td>)}
      <td className="num">{strong ? <strong>{eur(neg ? -tot(arr) : tot(arr))}</strong> : eur(neg ? -tot(arr) : tot(arr))}</td>
    </tr>
  );

  return (
    <>
      {(ce.avvisi?.length > 0 || daCl.length > 0) && (
        <div className="note mb-4">
          <strong>Da controllare nei fogli:</strong>
          <ul className="list-disc ml-5">
            {daCl.map(([h, n]) => <li key={h}>{HOUSES_META[h]?.name}: {n} spese senza categoria o mese di competenza, contate nel mese di pagamento.</li>)}
            {ce.avvisi.filter(a => !/senza categoria/.test(a)).map(a => <li key={a}>{a}</li>)}
          </ul>
        </div>
      )}

      <div className="kpi-grid grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mb-6">
        {[
          ['Ricavi netti OTA', tot(m.righe.netto)],
          [`Imposte (${Math.round((ce.aliquotaImposte ?? 0.21) * 100)}% dei ricavi)`, -tot(m.righe.imposte)],
          ['Costi delle case', -tot(m.righe.costi)],
          ['Utile delle case', tot(m.righe.utile)],
          ...(tutte ? [['Spese generali', -tot(m.generali)], ['Utile totale', tot(m.utileTot)]] : [['Margine', null]]),
        ].map(([l, v]) => (
          <div key={l} className="panel">
            <div className="kpi-label">{l}</div>
            <div className="kpi-value">{l === 'Margine' ? fmtPct(ricTot ? tot(m.righe.utile) / ricTot * 100 : null) : fmtEur(v)}</div>
          </div>
        ))}
      </div>

      <div className="panel mb-4">
        <h3 className="text-sm font-semibold mb-3" style={{ color: 'var(--brand-dark)' }}>
          Conto economico {year}
          <span className="ml-2 font-normal text-xs" style={{ color: 'var(--text-dim)' }}>— costi per mese di competenza; clic su «Costi delle case» per le categorie</span>
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr><th></th>{mesi.map(i => <th key={i} className="num">{MONTHS[i].slice(0, 3)}</th>)}<th className="num">Totale</th></tr></thead>
            <tbody>
              <Riga label="Ricavi" arr={m.righe.ricavi} />
              <Riga label="Ricavi netti OTA" arr={m.righe.netto} strong />
              <Riga label="Imposte" arr={m.righe.imposte} neg />
              <Riga label={`Costi delle case ${aperte ? '▾' : '▸'}`} arr={m.righe.costi} neg onClick={() => setAperte(a => !a)} />
              {aperte && cats.map(k => <Riga key={k} label={k} arr={m.cat[k]} neg indent />)}
              <Riga label="Utile delle case" arr={m.righe.utile} strong />
              {tutte && <Riga label="Spese generali" arr={m.generali} neg title={genCats.join(', ')} />}
              {tutte && aperte && genCats.map(k => <Riga key={'g' + k} label={k} arr={m.genCat[k]} neg indent />)}
              {tutte && <Riga label="Utile totale" arr={m.utileTot} strong />}
            </tbody>
          </table>
        </div>
        {!tutte && <p className="text-xs mt-2" style={{ color: 'var(--text-dim)' }}>Le spese generali compaiono solo con tutte le case selezionate: non appartengono a una casa.</p>}
      </div>

      <div className="panel">
        <h3 className="text-sm font-semibold mb-3" style={{ color: 'var(--brand-dark)' }}>Utile per casa{monthIdx != null ? ` — ${MONTHS[monthIdx]}` : ''}</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr><th>Casa</th><th className="num">Ricavi</th><th className="num">Netto OTA</th><th className="num">Costi</th><th className="num">Utile</th><th className="num">Utile / ricavi</th><th className="num">Utile per notte</th></tr></thead>
            <tbody>
              {m.perCasa.map(r => (
                <tr key={r.id}>
                  <td><strong>{HOUSES_META[r.id]?.name}</strong>{!r.hasCosti && <span className="pill ml-2">senza CASSA</span>}</td>
                  <td className="num">{fmtEur(r.ricavi)}</td>
                  <td className="num">{fmtEur(r.netto)}</td>
                  <td className="num">{fmtEur(-r.costi)}</td>
                  <td className="num"><strong>{fmtEur(r.utile)}</strong></td>
                  <td className="num">{fmtPct(r.ricavi ? r.utile / r.ricavi * 100 : null)}</td>
                  <td className="num">{fmtEur(r.notti ? r.utile / r.notti : null)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs mt-2" style={{ color: 'var(--text-dim)' }}>
          Netto OTA dalla dashboard (commissione Booking misurata per casa), quindi può differire di qualche punto dal netto del C.ECONOMICO, che usa ancora il 23,79% per tutte.
          I costi sono quelli scritti nella scheda CASSA, ognuno nel suo mese di competenza e moltiplicato per la quota.
        </p>
      </div>
    </>
  );
}

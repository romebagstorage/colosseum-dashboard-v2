// ============================================================================
// SPESE DELLE CASE — scheda «AAAA-CASSA» dei fogli «<Casa> - Contabilità».
// La dashboard la legge in sola lettura (lib/cassa.js) con un account Google tecnico
// (service account, env GOOGLE_SERVICE_ACCOUNT_JSON) a cui i fogli sono condivisi come
// «Visualizzatore». Legge solo le colonne A:H della scheda CASSA: niente nomi di ospiti.
//
// Colonne attese (intestazione nella riga con «DESCRIZIONE» in colonna A, oggi la 4):
//   A Descrizione · B Data (pagamento) · C Importo · D note libere ·
//   E Categoria · F Mese competenza (nome del mese) · G Tipo (casa/generale) · H Quota
// Una riga senza Categoria o senza Mese competenza conta lo stesso, nel mese di
// pagamento, come «Da classificare», e la scheda «Conto economico» lo segnala.
// ============================================================================

export const CASSA_SHEETS = {
  MA:  '1ugdxmUE9JGDP7LvkDZ9F-QI8D3w8t9NJIElKcuepnKY',
  POL: '1jqM5VWeLicfZ3hOm8ymSVajC70Z9hfg7YMkAiV4-Kd4',
  PRE: '1YrSFnOZn_dJ07vhgfExvKw-cGspQdVRjcFKlbuofZKo',
  BIL: '1hDZeU40qzTYqjbMqMUoBVC44ADbt7IfP3PrwalFJymk',
  TRI: '1oufju77YTQyHGCSWxELA_c8zebYER3-eDkC2bsSFy8s',
};

// Anni letti. Il 2026 è il primo con le colonne Categoria / Mese competenza (02/12/2026).
// Per aggiungere un anno basta che il foglio abbia la scheda «AAAA-CASSA» con le stesse colonne.
export const CASSA_ANNI = [2026];

// Imposte sui ricavi come nel RESOCONTO MENSILE dei fogli (cedolare secca 21%).
export const ALIQUOTA_IMPOSTE = 0.21;

// Ordine delle categorie nelle tabelle (le altre vanno in fondo, in ordine alfabetico).
export const CATEGORIE_ORDINE = [
  'Pulizie', 'Elettricità', 'Gas', 'Telefono', 'Condominio', 'TARI', 'IMU', 'Assicurazione casa',
  'Biancheria', 'Multa tassa di soggiorno', 'Varie AB Colosseo', 'Varie',
  'Commercialista', 'Software e gestionali', 'Da classificare',
];

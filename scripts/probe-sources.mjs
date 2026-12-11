// Sonde temporaire (accord de l'utilisateur) : adresse de la liste publique des ETF Euronext.
const UA = 'Mozilla/5.0 (compatible; investor-app/1.0)';
const urls = [
  'https://live.euronext.com/en/pd_es/data/track/download?mics=XPAR',
  'https://live.euronext.com/en/pd_es/data/track/download?mics=XAMS',
  'https://live.euronext.com/en/pd_es/data/track/download?mics=dm_all_track',
  'https://live.euronext.com/en/pd_es/data/track/download?mics=dm_all_etf&display_datapoints=dp_track&display_filters=df_track',
  'https://live.euronext.com/pd_es/data/track/download?mics=XPAR,XAMS,XBRU,XMIL,XLIS,XDUB,XOSL,ETLX',
  'https://live.euronext.com/en/pd_es/data/etfs/download?mics=XPAR',
];
for (const u of urls) {
  try {
    const r = await fetch(u, { headers: { 'User-Agent': UA, Accept: '*/*' } });
    const t = await r.text();
    const lines = t.split('\n');
    console.log(`\n### ${r.status} ${u} — ${lines.length} lignes\n${lines.slice(0, 7).join('\n').slice(0, 600)}`);
    for (const isin of ['IE00B53QG562', 'IE0002XZSHO1', 'DE000A2QP372']) console.log(lines.filter((l) => l.includes(isin)).join('\n').slice(0, 300));
  } catch (e) {
    console.log(`\n### ERR ${u} ${e.message}`);
  }
}

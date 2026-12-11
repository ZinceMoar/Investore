// Sonde temporaire : vérifie quelles sources publiques sont joignables depuis GitHub Actions.
const UA = 'Mozilla/5.0 (compatible; investor-app/1.0)';
const urls = [
  'https://live.euronext.com/en/pd_es/data/stocks/download?mics=dm_all_stock',
  'https://live.euronext.com/en/pd_es/data/etfs/download?mics=dm_all_etf',
  'https://live.euronext.com/en/pd_es/data/track/download?mics=dm_all_etf',
  'https://live.euronext.com/pd_es/data/stocks/download?mics=XPAR',
  'https://query1.finance.yahoo.com/v7/finance/spark?symbols=CSX5.AS,WPEA.PA,EXA1.AS,CEMU.AS,PSPH.PA,NVDA,MC.PA&range=1d&interval=1d',
  'https://query2.finance.yahoo.com/v1/finance/search?q=IE00B53QG562&quotesCount=10&newsCount=0',
  'https://query2.finance.yahoo.com/v1/finance/search?q=DE000A2QP372&quotesCount=10&newsCount=0',
  'https://query2.finance.yahoo.com/v1/finance/search?q=FR0013341781&quotesCount=10&newsCount=0',
];
for (const u of urls) {
  try {
    const r = await fetch(u, { headers: { 'User-Agent': UA, Accept: '*/*' } });
    const t = await r.text();
    console.log(`\n### ${r.status} ${u}\n${t.slice(0, 700)}`);
  } catch (e) {
    console.log(`\n### ERR ${u} ${e.message}`);
  }
}

const UA = 'Mozilla/5.0 (compatible; investore-app/1.0)';
for (const u of process.argv.slice(2)) {
  try {
    const r = await fetch(u, { headers: { 'User-Agent': UA, Accept: '*/*' }, redirect: 'follow' });
    const t = await r.text();
    console.log(`\n=== ${u} -> ${r.status} ${r.headers.get('content-type')} ${t.length} final=${r.url}`);
    const refs = new Set([...t.matchAll(/["'(]((?:https?:\/\/[^"'()\s]+)?\/[^"'()\s]*(?:api|json|fund|fonds|product|search|nav)[^"'()\s]*)["')]/gi)].map((m) => m[1]));
    console.log([...refs].slice(0, 80).join('\n'));
    console.log('--- head:', t.replace(/\s+/g, ' ').slice(0, 1500));
    const scripts = [...t.matchAll(/<script[^>]+src="([^"]+)"/gi)].map((m) => new URL(m[1], r.url).href);
    console.log('scripts:', scripts.join(' '));
    for (const s of scripts.filter((x) => /main|app|index|chunk/i.test(x)).slice(0, 4)) {
      const js = await (await fetch(s, { headers: { 'User-Agent': UA } })).text();
      const apis = new Set([...js.matchAll(/["'`]((?:https?:\/\/[^"'`\s]+)?\/[^"'`\s]*(?:api|mapi|json|nav|Product)[^"'`\s]*)["'`]/gi)].map((m) => m[1]));
      console.log(`  js ${s} ${js.length}:\n   ` + [...apis].slice(0, 60).join('\n   '));
    }
  } catch (e) {
    console.log(`\n=== ${u} -> ERROR ${e.message}`);
  }
}

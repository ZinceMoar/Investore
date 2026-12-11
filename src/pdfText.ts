/**
 * Extraction du texte d'un PDF dans le navigateur (pdf.js), ligne par ligne.
 * Le fichier ne quitte pas l'appareil. pdf.js n'est chargé qu'au premier PDF.
 */
export async function pdfToText(data: ArrayBuffer): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  }
  const task = pdfjs.getDocument({ data: new Uint8Array(data) });
  const doc = await task.promise;
  const out: string[] = [];
  for (let p = 1; p <= Math.min(doc.numPages, 5); p++) {
    const content = await (await doc.getPage(p)).getTextContent();
    // Regroupe les morceaux de texte par ligne (même hauteur), de gauche à droite.
    const rows: { y: number; items: { x: number; s: string }[] }[] = [];
    for (const it of content.items) {
      if (!('str' in it) || !it.str.trim()) continue;
      const [, , , , x, y] = it.transform as number[];
      let row = rows.find((r) => Math.abs(r.y - y) < 3);
      if (!row) rows.push((row = { y, items: [] }));
      row.items.push({ x, s: it.str });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) out.push(r.items.sort((a, b) => a.x - b.x).map((i) => i.s.trim()).join(' '));
  }
  await task.destroy();
  return out.join('\n');
}

import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

export function bocUrl(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date) throw new Error('Date BOC invalide');
  return `https://bfin.brvm.org/boc/BOC_JOUR/BOC_${date.replaceAll('-','')}.pdf`;
}
const numeric = value => {
  if (!/^\d+(?:[ \u00a0\u202f]\d{3})*$/.test(value || '')) throw new Error(`Nombre BOC invalide: ${value}`);
  return Number(value.replace(/\s/g,''));
};
export function parseOfficialBoc(layout, date, expectedSymbols) {
  const month = new Intl.DateTimeFormat('fr-FR',{timeZone:'UTC',month:'long'}).format(new Date(date+'T12:00:00Z'));
  const day = Number(date.slice(8));
  const expectedDate = new RegExp(`\\b0?${day}\\s+${month}\\s+${date.slice(0,4)}\\b`,'i');
  const rows = new Map();
  for (const page of layout.split('\f')) {
    if (!/Cours du jour/i.test(page) || !/Précédent/i.test(page) || !/Clôt\./i.test(page)) continue;
    if (!expectedDate.test(page)) throw new Error('Date de page BOC différente de '+date);
    for (const line of page.split('\n')) {
      const fields = line.trim().split(/\s{2,}/);
      if (!expectedSymbols.has(fields[0]) && expectedSymbols.has(fields[1])) fields.shift();
      const [symbol, name, previous, open, close, pct, volume, amount, reference] = fields;
      if (!expectedSymbols.has(symbol)) continue;
      if (rows.has(symbol)) throw new Error('Ticker BOC dupliqué: '+symbol);
      if (!/^-?\d+,\d{2}\s*%$/.test(pct||'')) throw new Error('Variation BOC invalide: '+symbol);
      const previousClose = numeric(previous);
      const dayChangePct = Number(pct.replace(',','.').replace(/\s*%/,''));
      const noTrade = ['SP','NC'].includes(open) && ['SP','NC'].includes(close);
      const lastPrice = noTrade ? numeric(volume) : numeric(close);
      const dayVolume = noTrade ? 0 : numeric(volume);
      const openPrice = noTrade ? undefined : numeric(open);
      if (previousClose<=0 || lastPrice<=0 || (!noTrade && (numeric(reference)!==lastPrice || dayVolume<=0 || numeric(amount)<=0))) throw new Error('Cours/référence BOC invalide: '+symbol);
      if (Math.abs((lastPrice/previousClose-1)*100-dayChangePct)>0.011) throw new Error('Variation BOC à examiner: '+symbol);
      rows.set(symbol,{symbol,name,previousClose,lastPrice,openPrice,dayChangePct,dailyChangePercent:dayChangePct,dayVolume});
    }
  }
  if (rows.size!==expectedSymbols.size) throw new Error(`BOC incomplet: ${rows.size}/${expectedSymbols.size}, absents: ${[...expectedSymbols].filter(s=>!rows.has(s)).join(',')}`);
  return rows;
}
export async function fetchOfficialBoc(date, expectedSymbols) {
  const url = bocUrl(date);
  let response;
  for (const candidate of [url, url+'?download=1']) {
    try { response=await fetch(candidate,{headers:{Accept:'application/pdf'},signal:AbortSignal.timeout(30000)}); if (response.ok) break; } catch { response=undefined; }
  }
  if (!response?.ok) throw new Error(`BOC officiel ${date} indisponible`);
  const bytes=Buffer.from(await response.arrayBuffer());
  if (bytes.subarray(0,4).toString()!=='%PDF' || bytes.length<1000) throw new Error('PDF BOC invalide');
  const dir=await mkdtemp(join(tmpdir(),'brvm-boc-'));
  try {
    const input=join(dir,'bulletin.pdf'); await writeFile(input,bytes);
    const layout=execFileSync('pdftotext',['-layout','-f','2','-l','6',input,'-'],{encoding:'utf8',maxBuffer:8_000_000,timeout:30000});
    return {rows:parseOfficialBoc(layout,date,expectedSymbols),url,sha256:createHash('sha256').update(bytes).digest('hex')};
  } finally { await rm(dir,{recursive:true,force:true}); }
}

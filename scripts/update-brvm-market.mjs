import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isoDateInAbidjan, previousWeekday } from './market-calendar.mjs';
import { EXPECTED_SYMBOLS } from './universe.mjs';
import { fetchOfficialBoc } from './official-boc.mjs';

export function buildCertifiedBatch({rows,url,sha256}, date, previous, fetchedAt=new Date().toISOString()) {
  if (previous?.sessionDate > date) throw new Error('Refus de rétrograder la dernière séance');
  const priorQuotes=new Map((previous?.quotes??[]).map(q=>[q.symbol,q]));
  const source='BRVM — Bulletin officiel de la cote (clôture validée)';
  const quotes=[...EXPECTED_SYMBOLS].map(symbol=>{
    const row=rows.get(symbol); if(!row) throw new Error('BOC incomplet: '+symbol);
    return {...row,name:priorQuotes.get(symbol)?.name??row.name,currency:'XOF',sessionDate:date,
      priceSeries:[{date,close:row.lastPrice,volume:row.dayVolume}],source,sourceUrl:url,fetchedAt};
  });
  const checked=previous?.sessionDate===previousWeekday(date) && priorQuotes.size===EXPECTED_SYMBOLS.size;
  const matches=checked?quotes.filter(q=>priorQuotes.get(q.symbol)?.lastPrice===q.previousClose).length:0;
  return {schemaVersion:'2.0',quoteCount:quotes.length,quotes,source,sourceUrl:url,
    certification:{status:'official-brvm-session-closed',sessionDate:date,sourceUrl:url,
      method:'boc-pdf',documentSha256:sha256,continuityChecked:checked,
      continuityStatus:checked?(matches===quotes.length?'ok':'warning'):'not-checked',
      continuityRate:checked?matches/quotes.length:null,continuityMatches:matches,
      continuityComparable:checked?quotes.length:0,previousPublishedSession:previous?.sessionDate===date?previous?.certification?.previousPublishedSession??null:previous?.sessionDate??null},
    sessionDate:date,fetchedAt};
}
export async function main() {
  const date=process.env.BOC_SESSION_DATE||isoDateInAbidjan();
  if(date>isoDateInAbidjan()) throw new Error('Date future interdite');
  const output=resolve(process.env.OUTPUT_PATH??'latest.json');
  let previous; try {previous=JSON.parse(await readFile(output,'utf8'));} catch {}
  const official=await fetchOfficialBoc(date,EXPECTED_SYMBOLS);
  if (previous?.sessionDate===date && previous?.certification?.method==='boc-pdf' && previous?.certification?.documentSha256===official.sha256) {
    console.log('BOC inchangé : '+date);return;
  }
  const batch=buildCertifiedBatch(official,date,previous);
  await mkdir(dirname(output),{recursive:true});
  await writeFile(output,JSON.stringify(batch,null,2)+'\n');
  console.log(`BOC officiel extrait et validé : ${batch.quoteCount}/48, séance ${date}`);
}
if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) await main();

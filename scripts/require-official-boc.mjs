import { appendFile, readFile } from 'node:fs/promises';
import { isoDateInAbidjan, previousWeekday } from './market-calendar.mjs';
import { EXPECTED_SYMBOLS } from './universe.mjs';
import { fetchOfficialBoc } from './official-boc.mjs';
const today=isoDateInAbidjan();
const requested=process.env.BOC_SESSION_DATE;
if(requested&&requested>today) throw new Error('Date future interdite');
let existing;try{existing=JSON.parse(await readFile('latest.json','utf8'));}catch{}
const candidates=requested?[requested]:[today,previousWeekday(today)];
let selected;
for(const date of candidates){
 if(existing?.sessionDate>date || (date!==today&&!requested&&existing?.sessionDate===date&&existing?.certification?.method==='boc-pdf')) continue;
 try{const {rows}=await fetchOfficialBoc(date,EXPECTED_SYMBOLS);if(rows.size===EXPECTED_SYMBOLS.size){selected=date;break;}}
 catch(error){console.log(`Attente BOC ${date} : ${error.message}. Dernière clôture conservée.`);}
}
if(process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT,`ready=${Boolean(selected)}\nsession_date=${selected??''}\n`);
if(selected) console.log(`BOC ${selected} : 48 valeurs extraites et validées.`);

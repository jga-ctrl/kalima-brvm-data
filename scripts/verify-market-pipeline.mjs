import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {EXPECTED_SYMBOLS} from './universe.mjs';
const feed=JSON.parse(await readFile('latest.json','utf8'));
assert(/^\d{4}-\d{2}-\d{2}$/.test(feed.sessionDate));
assert.equal(feed.certification?.status,'official-brvm-session-closed');
assert.equal(feed.certification?.method,'boc-pdf');
assert.match(feed.certification.documentSha256,/^[a-f0-9]{64}$/);
assert.equal(feed.certification.sessionDate,feed.sessionDate);
assert.equal(feed.quoteCount,48); assert.equal(feed.quotes.length,48);
const symbols=new Set();
for(const q of feed.quotes){
 assert(EXPECTED_SYMBOLS.has(q.symbol)&&!symbols.has(q.symbol)); symbols.add(q.symbol);
 assert.equal(q.sessionDate,feed.sessionDate);assert(q.lastPrice>0&&q.previousClose>0);
 assert.equal(q.sourceUrl,feed.sourceUrl);
 assert(Math.abs((q.lastPrice/q.previousClose-1)*100-q.dayChangePct)<=0.011,`Variation ${q.symbol}`);
 assert.equal(q.priceSeries[0].close,q.lastPrice);
}
assert.equal(symbols.size,EXPECTED_SYMBOLS.size);
console.log('48/48 BOC, champs cohérents; aucune donnée provisoire dans latest.json.');

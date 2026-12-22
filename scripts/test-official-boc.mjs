import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseOfficialBoc,bocUrl} from './official-boc.mjs';
import {EXPECTED_SYMBOLS} from './universe.mjs';
import {buildCertifiedBatch} from './update-brvm-market.mjs';
const date='2026-12-21';
const fixture=readFileSync(new URL('../test-fixtures/boc-20261221-layout.txt',import.meta.url),'utf8');
const parse=(value=fixture,session=date)=>parseOfficialBoc(value,session,EXPECTED_SYMBOLS);
test('48 official values, including BICI, Bridge Bank, SOGB and SP',()=>{
 const rows=parse();assert.equal(rows.size,48);
 for(const [ticker,prev,last,pct] of [['BICC',27500,28150,2.36],['BBGC',7995,7950,-0.56],['SOGC',7600,7550,-0.66],['SICC',8400,8400,0]]){
 const q=rows.get(ticker);assert.deepEqual([q.previousClose,q.lastPrice,q.dayChangePct],[prev,last,pct]); }
 assert.equal(rows.get('SICC').dayVolume,0);assert.equal(rows.get('SICC').openPrice,undefined);
 const batch=buildCertifiedBatch({rows,url:bocUrl(date),sha256:'a'.repeat(64)},date,null,'2026-12-22T00:00:00Z');
 assert.equal(batch.certification.method,'boc-pdf');assert.equal(batch.quoteCount,48);
 assert.deepEqual(batch.quotes.find(q=>q.symbol==='BICC').priceSeries,[{date,close:28150,volume:22}]);
});
test('rejects missing, duplicate, wrong day and wrong prior price',()=>{
 const row=fixture.split('\n').find(l=>l.includes('BICC'));
 assert.throws(()=>parse(fixture.replace(row,'')),/incomplet/);
 assert.throws(()=>parse(fixture.replace(row,row+'\n'+row)),/dupliqué/);
 assert.throws(()=>parse(fixture,'2026-12-22'),/Date/);
 assert.throws(()=>parse(fixture.replace(row,row.replace('27 500','28 000'))),/Variation/);
});
test('refuses backdated publication',()=>assert.throws(()=>buildCertifiedBatch({rows:parse(),url:bocUrl(date)},date,{sessionDate:'2026-12-22'}),/rétrograder/));
test('all 48 prior-day prices equal the 18 December BOC closing prices',()=>{
 const prior=parseOfficialBoc(readFileSync(new URL('../test-fixtures/boc-20261218-layout.txt',import.meta.url),'utf8'),'2026-12-18',EXPECTED_SYMBOLS);
 const rows=parse();for(const [symbol,q] of rows)assert.equal(q.previousClose,prior.get(symbol).lastPrice,symbol);
});

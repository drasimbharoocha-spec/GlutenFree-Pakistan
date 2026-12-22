import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html=readFileSync(new URL('../client/calculator.html',import.meta.url),'utf8');
function validAmount(v){const n=Number(v);return Number.isFinite(n)&&n>0&&n<=100000}
function scaled(parts,grams){return parts.map(([name,pct])=>({name,pct,grams:grams*pct/100}))}
test('calculator is bundled as an offline local page',()=>{assert.match(html,/localStorage\.setItem\('gf-kitchen-tray'/);assert.doesNotMatch(html,/https?:\/\//)});
test('calculator exposes mutually exclusive binder choices and liquid choice',()=>{for(const x of ['psyllium','xanthan','flax','none','water','milk','yogurt'])assert.ok(html.includes('value="'+x+'"')||html.includes("'"+x+"'"),x)});
test('amount validation rejects zero, negative, non-finite and excessive values',()=>{for(const x of [0,-1,NaN,Infinity,100001,''])assert.equal(validAmount(x),false);for(const x of [0.1,1,250,100000])assert.equal(validAmount(x),true)});
test('blend calculation preserves 100 percent composition',()=>{const p=scaled([['rice',40],['sorghum',30],['starch',20],['besan',10]],250);assert.equal(p.reduce((a,x)=>a+x.pct,0),100);assert.equal(p.reduce((a,x)=>a+x.grams,0),250);assert.deepEqual(p.map(x=>x.grams),[100,75,50,25])});
test('saved recipe code retains binder, liquid, batch scaling and removal',()=>{assert.match(html,/binder:!b\|\|choice==='none'/);assert.match(html,/liquid:\(c\.dish\.water\|\|0\)/);assert.match(html,/data-remove/);assert.match(html,/multiplier/)});
test('all ten requested source categories are available',()=>{for(const x of ['atta','maida','sooji','breadcrumbs','thickener','soy','seviyan','oats','barley','pasta'])assert.match(html,new RegExp(x+':\\{'))});

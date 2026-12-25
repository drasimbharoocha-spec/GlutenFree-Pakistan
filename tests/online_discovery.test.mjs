import test from 'node:test';
import assert from 'node:assert/strict';
import { searchOpenFoodFacts, submitCommunityRecord } from '../client/online.js';

test('barcode lookup requests exact barcode through product API', async()=>{
 const original=globalThis.fetch;let requested='';
 globalThis.fetch=async url=>{requested=String(url);return{ok:true,json:async()=>({status:1,product:{code:'12345678',product_name:'Test product'}})}};
 try{const result=await searchOpenFoodFacts('barcode','12345678');assert.match(requested,/api\/v2\/product\/12345678\.json/);assert.equal(result[0].product_name,'Test product');}
 finally{globalThis.fetch=original;}
});
test('ingredient and free-text searches use supported legacy full-text endpoint',async()=>{
 const original=globalThis.fetch;let requested='';
 globalThis.fetch=async url=>{requested=String(url);return{ok:true,json:async()=>({products:[{code:'12345678',product_name:'Rice flour'}]})}};
 try{const result=await searchOpenFoodFacts('ingredients','rice flour sugar');assert.match(requested,/cgi\/search\.pl/);assert.match(requested,/search_terms=/);assert.equal(result[0].product_name,'Rice flour');}
 finally{globalThis.fetch=original;}
});
test('shared contribution uses consented Supabase RPC and never uploads photos',async()=>{
 const original=globalThis.fetch;let request;
 globalThis.fetch=async(url,options)=>{request={url:String(url),options};return{ok:true};};
 try{const result=await submitCommunityRecord({supabase_url:'https://example.supabase.co',supabase_anon_key:'public-anon-key'},{kind:'ingredients',query:'rice flour',barcode:null,results:[],source:'on_device_ocr_glossary'});assert.equal(result.ok,true);assert.match(request.url,/rpc\/submit_product_search_contribution/);const body=JSON.parse(request.options.body);assert.equal(body.p_query,'rice flour');assert.equal(body.p_consent_version,'2026-12-25-v1');assert.equal('photo'in body,false);assert.equal('image'in body,false);}
 finally{globalThis.fetch=original;}
});
test('invalid barcode rejected before network request',async()=>{await assert.rejects(()=>searchOpenFoodFacts('barcode','not-a-barcode'));});
test('network failure reports a useful error rather than returning an empty match',async()=>{
 const original=globalThis.fetch;globalThis.fetch=async()=>{throw new TypeError('Failed to fetch');};
 try{await assert.rejects(()=>searchOpenFoodFacts('barcode','12345678'),/Failed to fetch/);}
 finally{globalThis.fetch=original;}
});

test('barcode 404 is a normal not-found result, not a service failure',async()=>{ const original=globalThis.fetch; globalThis.fetch=async()=>({ok:false,status:404}); try{const result=await searchOpenFoodFacts('barcode','8964000572733'); assert.deepEqual(result,[]);} finally{globalThis.fetch=original;} });

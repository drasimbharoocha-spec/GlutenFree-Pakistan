// Free Open Food Facts discovery. These records are candidates, never safety verdicts.
const API='https://world.openfoodfacts.org';
const FIELDS='code,product_name,brands,quantity,ingredients_text,allergens,traces,countries,labels_tags,url,image_url';
export async function searchOpenFoodFacts(kind,value){
 const q=String(value||'').trim();
 if(kind==='barcode'){
  const code=q.replace(/\D/g,''); if(!/^\d{8,14}$/.test(code)) throw new Error('Invalid barcode');
  const r=await fetch(`${API}/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`,{headers:{Accept:'application/json'}});
  if(!r.ok) throw new Error('Lookup failed'); const j=await r.json();
  return j.status===1&&j.product?[{...j.product,code,url:j.product.url||`${API}/product/${code}` }]:[];
 }
 const terms=q.split(/[\s,;]+/).filter(x=>x.length>2).slice(0,12).join(' '); if(!terms)return [];
 const u=new URL(`${API}/api/v2/search`);u.search=new URLSearchParams({search_terms:terms,fields:FIELDS,page_size:'10',json:'1'}).toString();
 const r=await fetch(u,{headers:{Accept:'application/json'}});if(!r.ok)throw new Error('Search failed');
 const j=await r.json();return(j.products||[]).filter(x=>x.code);
}
export async function submitCommunityRecord(config,record){
 const base=String(config?.supabase_url||'').replace(/\/$/,'');const key=String(config?.supabase_anon_key||'');
 if(!/^https:\/\/[a-z0-9.-]+\.supabase\.co$/i.test(base)||!key)return{ok:false,reason:'not_configured'};
 const r=await fetch(`${base}/rest/v1/rpc/submit_product_search_contribution`,{method:'POST',headers:{apikey:key,Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({p_kind:record.kind,p_query:record.query,p_barcode:record.barcode,p_results:record.results,p_source:record.source,p_consent_version:'2026-12-25-v1'})});
 return{ok:r.ok,reason:r.ok?null:'rejected'};
}
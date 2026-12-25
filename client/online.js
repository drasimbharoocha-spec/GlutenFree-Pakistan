// Free Open Food Facts discovery. Search results are leads, never safety verdicts.
const HOSTS=['https://world.openfoodfacts.org','https://world.openfoodfacts.net'];
const FIELDS='code,product_name,brands,quantity,ingredients_text,allergens,traces,countries,labels_tags,url,image_url';
async function requestJson(url){
 let last;
 for(const base of HOSTS){
  try{
   const target=url.replace(HOSTS[0],base);
   const controller=typeof AbortController!=='undefined'?new AbortController():null;
   const timer=controller?setTimeout(()=>controller.abort(),18000):null;
   try{
    const response=await fetch(target,{method:'GET',mode:'cors',credentials:'omit',cache:'no-store',headers:{Accept:'application/json'},signal:controller?.signal});
    if(!response.ok)throw new Error('Open Food Facts returned HTTP '+response.status);
    return await response.json();
   }finally{if(timer)clearTimeout(timer);}
  }catch(error){last=error;}
 }
 throw new Error(last?.name==='AbortError'?'Online product service timed out':(last?.message||'Could not reach online product service'));
}
export async function searchOpenFoodFacts(kind,value){
 const q=String(value||'').trim();
 if(kind==='barcode'){
  const code=q.replace(/\D/g,'');
  if(!/^\d{8,14}$/.test(code))throw new Error('Enter a valid 8–14 digit barcode');
  const url=`${HOSTS[0]}/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`;
  try {
   const j=await requestJson(url.replace('.json?fields=', '.json?product_type=all&fields='));
   return j.status===1&&j.product?[{...j.product,code,url:j.product.url||`${HOSTS[0]}/product/${code}`}]:[];
  } catch(error) {
   if(String(error?.message||'').includes('HTTP 404')) return [];
   throw error;
  }
 }
 // Open Food Facts v2 search does NOT support full-text search_terms. Use its legacy
 // keyword endpoint for ingredient and free-text product discovery.
 const terms=q.replace(/[\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().slice(0,500);
 if(!terms)return [];
 const params=new URLSearchParams({search_terms:terms,search_simple:'1',action:'process',json:'1',page_size:'10',fields:FIELDS});
 const j=await requestJson(`${HOSTS[0]}/cgi/search.pl?${params.toString()}`);
 return(j.products||[]).filter(x=>x.code).slice(0,10).map(x=>({...x,url:x.url||`${HOSTS[0]}/product/${x.code}`}));
}
export async function submitCommunityRecord(config,record){
 const base=String(config?.supabase_url||'').replace(/\/$/,'');const key=String(config?.supabase_anon_key||'');
 if(!/^https:\/\/[a-z0-9.-]+\.supabase\.co$/i.test(base)||!key)return{ok:false,reason:'not_configured'};
 try{
  const r=await fetch(`${base}/rest/v1/rpc/submit_product_search_contribution`,{method:'POST',headers:{apikey:key,Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({p_kind:record.kind,p_query:record.query,p_barcode:record.barcode,p_results:record.results,p_source:record.source,p_consent_version:'2026-12-25-v1'})});
  return{ok:r.ok,reason:r.ok?null:'rejected'};
 }catch{return{ok:false,reason:'network'};}
}
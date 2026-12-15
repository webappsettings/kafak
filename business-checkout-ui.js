/* Bind database products to the existing selects without changing page layout. */
(function(){
 'use strict';if(window.KAFAK_BACKEND!=='business')return;
 const storage=window.kafakStorage||localStorage;
 const api=new KafakBusinessApi(),publicSubmit=api.submitOrder.bind(api);
 api.submitOrder=(data,id)=>storage.getItem('kafakAdmin')==='true'?api.createAdminOrder(data,id):publicSubmit(data,id);
 const publicCatalog=api.catalog.bind(api),publicQuote=api.quote.bind(api);let adminCatalog=false;
 api.catalog=async()=>{if(storage.getItem('kafakAdmin')==='true'){try{const products=await api.request('/catalog');adminCatalog=true;return products;}catch(e){if(e.status!==401)throw e;}}adminCatalog=false;return publicCatalog();};
 function creating(quick){
  if(typeof editingOrderId==='undefined'||!editingOrderId)return true;
  const status=String(typeof savedOrderData==='object'?(savedOrderData?.Status||savedOrderData?.status||''):'').toLowerCase();
  return quick&&(storage.getItem('kafakAdmin')==='true'?['dispatched','delivered','completed','refunded']:['delivered','completed','refunded']).includes(status);
 }
 api.quote=(sku,state,provider,context)=>{
  const quick=document.querySelector('#quick-qty')?.offsetParent!==null;
  const oid=context?.newOrder||creating(quick)?null:(typeof editingOrderId!=='undefined'?editingOrderId:null);
  const phone=(quick?document.querySelector('#edit-phone')?.value:document.querySelector('#phone')?.value)||(typeof userData==='object'?userData.phone:'');
  const params=new URLSearchParams({sku,state,...(provider?{provider}:{}),...(oid?{oid}:{phone:phone||''})});
  return api.request((adminCatalog?'/quote?':'/public/quote?')+params,oid&&!adminCatalog?{accessToken:window.kafakOrderEditorUI?.access(oid)}:{});
 };
 const checkout=new KafakBusinessCheckout(api,KafakBusinessOrder,storage);
 const catalog=new KafakBusinessCatalog({catalog:async()=>checkout.products});
 let ready=null,priceGeneration=0;
 const selected=quick=>document.querySelector(quick?'#quick-qty':'#quantity')?.selectedOptions[0]?.dataset.sku;
 function historicalQuote(qty){
  const total=Number(savedOrderData.Grand_Total),courier=Number(savedOrderData.Courier_Charge);
  const amount=savedOrderData.Product_Amount==null||savedOrderData.Product_Amount===''?Math.round((total-courier)*100)/100:Number(savedOrderData.Product_Amount);
  if(!Number.isFinite(total)||!Number.isFinite(courier)||!Number.isFinite(amount)||amount<0)throw Error('Historical order amounts require review.');
  return {product:savedOrderData.product,quantity:Number(qty),productAmount:amount,courierAmount:courier,total,productListAmount:Number(savedOrderData.Product_List_Amount??amount),discountAmount:Number(savedOrderData.Discount_Amount||0),offer:savedOrderData['Offer Type']?{type:savedOrderData['Offer Type'],value:Number(savedOrderData['Offer Value']),duration:savedOrderData['Offer Duration']}:null};
 }
 function render(){
  const productSelect=document.getElementById('admin-product-type');
  const saved=typeof savedOrderData==='object'?savedOrderData:null;
  const changed=!!window.kafakCheckoutUI?.productChanged;
  const savedFamily=catalog.families.find(f=>f.products.some(p=>p.sku===saved?.sku))||catalog.families.find(f=>f.name===saved?.product);
  const priorFamily=catalog.families.find(f=>f.id===productSelect?.value);
  const family=(changed?priorFamily:savedFamily)||priorFamily||catalog.families[0];
  if(family)catalog.select(family.id);
  if(productSelect&&family){
   productSelect.replaceChildren();for(const f of catalog.families){const option=document.createElement('option');option.value=f.id;option.textContent=f.label;option.selected=f.id===family.id;productSelect.append(option);}
  }
  const productPanel=document.getElementById('admin-product-panel');if(productPanel){productPanel.hidden=catalog.families.length<=1;productPanel.style.display=catalog.families.length<=1?'none':'';}
  // Customer quantity values must belong to the saved product, never another honey with the same units.
  const products=(!changed&&saved?.product&&!savedFamily)?[]:catalog.selected?.products||[];
  for(const id of ['quantity','quick-qty']){
   const select=document.getElementById(id);if(!select)continue;
   const priorSku=select.selectedOptions[0]?.dataset.sku;
   const sku=products.some(p=>p.sku===priorSku)?priorSku:(id==='quick-qty'&&!changed?(saved?.sku||(creating(true)?products.find(p=>Number(p.units)===Number(saved?.quantity))?.sku:null)):null);
   select.replaceChildren();const empty=document.createElement('option');empty.value='';empty.textContent=(translations[$('#language-select').val()]||translations.en).dd_select||'Select Quantity';empty.disabled=true;empty.selected=true;select.append(empty);
   for(const p of products){const option=document.createElement('option');option.value=String(p.units);option.dataset.sku=p.sku;option.textContent=[productSelect?'':(p.displayName||p.name),p.variant,p.label||p.units,p.size,p.colour].filter(Boolean).join(' · ');option.selected=p.sku===sku;select.append(option);}
   if(id==='quick-qty'&&editingOrderId&&!creating(true)&&!products.some(p=>p.sku===sku)&&!changed&&savedOrderData?.quantity){const historical=document.createElement('option');historical.value=String(savedOrderData.quantity);historical.textContent=`${savedOrderData.quantity} · ${savedOrderData.product||'Existing order'}`;historical.selected=true;select.append(historical);}
  }
  window.KafakMixedUI?.render();
  window.KafakOrderCourierUI?.render();
 }
 async function load(){if(!ready)ready=checkout.load().then(async result=>{await catalog.load();if(adminCatalog)await window.KafakOrderCourierUI?.load();adminPhone=String(result.settings.contactPhone);isOutOfStock=result.settings.stockStatus==='no';globalQtyList=[...new Set(result.products.map(p=>Number(p.units)))].sort((a,b)=>a-b);render();return true;}).catch(error=>{ready=null;showAlert(error.message);return false;});return ready;}
 window.kafakCheckoutUI={load,render,checkout,productChanged:false,
  displayName(name){return checkout.products?.find(p=>p.name===name)?.displayName||name;},
  productName(){return (!this.productChanged&&savedOrderData?.product)||catalog.selected?.name||'';},
  changeProduct(){this.productChanged=true;render();const quick=$('#quick-qty').is(':visible'),control=document.querySelector(quick?'#quick-qty':'#quantity');if(control){control.selectedIndex=1;updatePrice(control.value,quick);}checkForChanges();},
  async price(qty,quick){
   const generation=++priceGeneration;await load();window.KafakOrderCourierUI?.render();checkout.serial++;checkout.order.quoteSerial++;const provider=window.KafakOrderCourierUI?.provider(quick),providerChanged=quick&&window.KafakOrderCourierUI?.changed();const sku=selected(quick),state=quick?$('#edit-state').val():(userData.state||$('#state').val());
   const fresh=creating(quick);
   if(quick&&!fresh&&savedOrderData?.items?.length){if(state===savedOrderData.state&&!providerChanged){checkout.priced=null;return historicalQuote(qty);}try{return await window.KafakMixedUI?.price(state,provider);}catch(error){showAlert(error.message);return null;}}
   if(quick&&!fresh&&providerChanged&&!this.productChanged&&Number(qty)===Number(savedOrderData.quantity)&&state===savedOrderData.state&&['pending','sent','paid'].includes(String(savedOrderData.Status||savedOrderData.status).toLowerCase())){
    try{const quote=await api.request('/admin/courier-quote?'+new URLSearchParams({oid:editingOrderId,provider}));if(generation!==priceGeneration)return null;checkout.priced={sku:sku||savedOrderData.sku,state,provider,quote};return quote;}catch(error){checkout.priced=null;showAlert(error.message);return null;}
   }
   if(quick&&!fresh&&editingOrderId&&(!savedOrderData?.sku||sku===savedOrderData.sku)&&!this.productChanged&&!providerChanged&&Number(qty)===Number(savedOrderData.quantity)&&state===savedOrderData.state){checkout.priced=null;return historicalQuote(qty);}
   if(!sku){checkout.priced=null;if(quick&&!fresh&&editingOrderId&&Number(qty)===Number(savedOrderData.quantity)&&state===savedOrderData.state&&!providerChanged)return historicalQuote(qty);return null;}
   try{return await checkout.price(sku,state,provider);}catch(error){checkout.priced=null;showAlert(error.message);return null;}
  },
  async submit(data){await load();const quick=$('#quick-qty').is(':visible'),sku=selected(quick),provider=window.KafakOrderCourierUI?.provider(quick);
   // A reorder needs a new-order quote, even when the edit view has a courier-only quote.
   if(sku&&storage.getItem('kafakAdmin')==='true'&&!await checkout.price(sku,data.state,provider,{newOrder:true}))throw Error('Wait for the current delivery total before submitting.');
   const result=await checkout.submit({...data,provider,preorderConfirmed:isOutOfStock},sku);return {res:result,data:result.legacy};}
 };
})();

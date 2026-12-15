/* Existing order-page adapter; catalog and server quotes own every new order amount. */
(function(scope){
 'use strict';
 const fields=['name','phone','house','place','postoffice','pincode','district','state','whatsapp','altphone','message','language'];
 class Checkout {
  constructor(api,Order,storage){this.api=api;this.order=new Order(api,storage);this.products=[];this.serial=0;this.priced=null;}
  async load(){const result=await this.order.load();this.products=result.products;this.settings=result.settings;return result;}
  product(sku){const p=this.products.find(p=>p.sku===sku);if(!p)throw Error('Select an available product and quantity.');return p;}
  async price(sku,state,provider,context){this.product(sku);const serial=++this.serial;this.priced=null;const q=await this.order.price(sku,state,provider,context);if(serial!==this.serial||!q)return null;this.priced={sku,state,provider:provider||'',quote:q};return q;}
  async submit(input,sku){
   if(input.orderid)throw Error('Use the existing-order edit workflow; do not create a duplicate.');
   const product=this.product(sku),priced=this.priced;
   if(!priced||priced.sku!==sku||priced.state!==input.state||(priced.provider||'')!==(input.provider||''))throw Error('Wait for the current delivery total before submitting.');
   const data=Object.fromEntries(fields.map(f=>[f,String(input[f]??'').trim()]));data.sku=sku;if(input.provider)data.provider=String(input.provider);data.preorderConfirmed=input.preorderConfirmed===true;
   if(this.order.pending){
    const expected={...data,expectedTotal:priced.quote.total};
    if(JSON.stringify(expected)!==JSON.stringify(this.order.pending.data))throw Error('A previous order is awaiting confirmation. Restore that draft and retry before changing it.');
   }
   // Editing an existing order can invalidate the inner quote while the checkout
   // still owns the verified new-order quote. Submit that same snapshot atomically;
   // an older in-flight edit quote must not replace it during this submission.
   if(!this.order.pending){this.order.quoteSerial++;this.order.currentQuote=priced;}
   const result=this.order.pending?await this.order.retry():await this.order.submit(data);
   const address=scope.KafakAddress?.normalize(data)||data;
   return {...result,legacy:{...address,provider:result.quote.provider,courier:result.quote.provider,orderid:result.orderid,timestamp:result.timestamp,accessToken:result.accessToken,shortCode:result.shortCode,quantity:product.units,sku,product:result.quote.product,variant:result.quote.variant,Product_List_Amount:result.quote.productListAmount,Discount_Amount:result.quote.discountAmount,'Offer Type':result.quote.offer?.type||'','Offer Value':result.quote.offer?.value,'Offer Duration':result.quote.offer?.duration||'',Product_Amount:result.quote.productAmount,Courier_Charge:result.quote.courierAmount,Grand_Total:result.quote.total,quote:result.quote,Status:'Pending'}};
  }
 }
 if(typeof module!=='undefined'&&module.exports)module.exports=Checkout;else scope.KafakBusinessCheckout=Checkout;
})(typeof window==='undefined'?globalThis:window);

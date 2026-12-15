/* Admin pincode maintenance; uses the authenticated business writer. */
(function(){
 'use strict';const api=new KafakBusinessApi(),escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let current=null,pending=null,busy=false;
 const el=id=>document.getElementById(id);
 function message(text,error=false){const node=el('pin-status');node.textContent=text;node.className='small mt-2 '+(error?'text-danger':'text-success');}
 function lock(value){busy=value;for(const node of el('pin-manager').querySelectorAll('input,button'))node.disabled=value;}
 function rows(){return [...el('pin-rows').children].map((node,index)=>({...current.rows[index],pincode:current.pincode,officename:node.querySelector('[data-field="officename"]').value.trim(),district:node.querySelector('[data-field="district"]').value.trim(),statename:node.querySelector('[data-field="statename"]').value.trim()}));}
 function draw(){
  el('pin-details').hidden=false;
  el('pin-rows').innerHTML=current.rows.map((row,index)=>`<div class="border rounded p-2 mb-2"><div class="d-flex justify-content-between mb-1"><strong class="small">Post office ${index+1}</strong><button type="button" class="btn btn-sm btn-outline-danger py-0" data-remove="${index}" aria-label="Remove post office">×</button></div>${[['officename','Post office'],['district','District'],['statename','State']].map(([key,label])=>`<label class="small text-muted d-block">${label} *</label><input class="form-control form-control-sm mb-1" data-field="${key}" maxlength="150" required value="${escape(row[key]||'')}">`).join('')}</div>`).join('');
 }
 async function load(){if(busy)return;const pin=el('pin-number').value.trim();if(!/^[1-9]\d{5}$/.test(pin)){message('Enter a valid six digit pincode.',true);return;}
  if(pending){message('Retry the pending save before loading another pincode.',true);return;}
  lock(true);try{current=await api.request('/admin/pincode?pin='+pin);draw();message(current.rows.length?`${current.rows.length} post office(s) loaded. Edit or add below.`:'No active post office. Add one below.');}catch(e){message(e.message,true);}finally{lock(false);}
 }
 async function save(removeAll=false){if(busy||!current)return;
  if(!pending){
   const data=rows();if(!removeAll&&data.some(r=>!r.officename||!r.district||!r.statename)){message('Post office, district and state are required.',true);return;}
   if((removeAll||!data.length)&&!confirm('Remove pincode '+current.pincode+' from future address lookups? Existing orders will stay unchanged.'))return;
   pending={id:crypto.randomUUID(),data:{pincode:current.pincode,version:current.version,rows:removeAll?[]:data}};
   sessionStorage.setItem('kafak-pincode-pending',JSON.stringify(pending));
  }
  lock(true);try{current=await api.mutation('/admin/pincode',pending.data,pending.id);pending=null;sessionStorage.removeItem('kafak-pincode-pending');draw();message('Saved. Customer/admin address lookup is updated.');}
  catch(e){if([400,403,409,422].includes(e.status)){pending=null;sessionStorage.removeItem('kafak-pincode-pending');}message(e.message+(pending?' Retry Save to confirm the same update.':''),true);}
  finally{lock(false);}
 }
 window.openPincodeSetup=function(){
  if(el('pin-manager')){el('pin-manager').scrollIntoView({block:'center'});return;}
  const host=document.createElement('div');host.id='pin-manager';host.className='bg-white p-3 rounded-4 border shadow-sm mx-auto mt-3';host.style.maxWidth='350px';
  host.innerHTML='<h6 class="fw-bold mb-2" style="font-size:14px">Pincode / Post offices</h6><label class="small text-muted">Pincode *</label><div class="input-group input-group-sm"><input id="pin-number" class="form-control" inputmode="numeric" maxlength="6" pattern="[1-9][0-9]{5}" placeholder="6 digit pincode"><button id="pin-load" class="btn btn-dark" type="button">Load / Add</button></div><div id="pin-status" role="status" class="small mt-2"></div><div id="pin-details" hidden><div id="pin-rows" class="mt-2"></div><button id="pin-add" class="btn btn-sm btn-outline-dark">+ Post office</button><div class="d-flex gap-2 mt-3"><button id="pin-save" class="btn btn-sm btn-dark flex-grow-1">Save</button><button id="pin-delete" class="btn btn-sm btn-outline-danger">Remove pincode</button></div><p class="small text-muted mt-2 mb-0">Changes apply to future lookups. Existing order addresses stay unchanged.</p></div>';
  el('drawer-settings').append(host);el('pin-load').onclick=load;el('pin-number').oninput=()=>{if(!busy)el('pin-details').hidden=true;};
  el('pin-add').onclick=()=>{if(busy||pending)return;current.rows=rows();const previous=current.rows[0]||{};current.rows.push({pincode:current.pincode,officename:'',district:previous.district||'',statename:previous.statename||''});draw();};
  el('pin-rows').onclick=e=>{const button=e.target.closest('[data-remove]');if(!button||busy||pending)return;current.rows=rows();current.rows.splice(Number(button.dataset.remove),1);draw();};
  el('pin-save').onclick=()=>save();el('pin-delete').onclick=()=>save(true);
  try{pending=JSON.parse(sessionStorage.getItem('kafak-pincode-pending')||'null');}catch{pending=null;}
  if(pending){current={pincode:pending.data.pincode,version:pending.data.version,rows:pending.data.rows};el('pin-number').value=current.pincode;draw();message('A save is awaiting confirmation. Click Save to retry.',true);}
  host.scrollIntoView({block:'center'});
 };
})();

// Private owner-register metadata; never copied into app entitlement tokens.
export const PURCHASE_FIELDS=['email','license_kind','amount_paid_minor','currency','paid_at','transaction_id','payment_provider'];
export function purchaseFields(raw){
 const out={};
 for(const field of PURCHASE_FIELDS){
  if(!Object.hasOwn(raw,field))continue;
  let value=raw[field];
  if(field==='amount_paid_minor'){
   if(value!==null&&(!Number.isSafeInteger(value)||value<0||value>1000000000000))throw new TypeError('Paid amount must be a nonnegative integer in currency minor units, or null');
  }else{
   if(typeof value!=='string')throw new TypeError(field+' must be a string');
   value=value.trim();
   const max=field==='email'?254:field==='transaction_id'?200:80;
   if(value.length>max||/[\x00-\x1f\x7f]/.test(value))throw new TypeError('Invalid '+field);
   if(field==='email'&&value&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))throw new TypeError('Invalid purchaser email');
   if(field==='license_kind'&&!['individual','demo'].includes(value))throw new TypeError('Choose individual or demo license');
   if(field==='currency'){value=value.toUpperCase();if(value&&!/^[A-Z]{3}$/.test(value))throw new TypeError('Currency must be a three-letter code');}
   if(field==='paid_at'&&value){
    if(!/(Z|[+-]\d\d:\d\d)$/.test(value)||!Number.isFinite(Date.parse(value)))throw new TypeError('Payment date must include UTC Z or a time-zone offset');
    value=new Date(value).toISOString();
   }
  }
  out[field]=value;
 }
 return out;
}

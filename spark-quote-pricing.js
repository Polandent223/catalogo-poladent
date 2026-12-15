// Cálculo monetario de cotización comercial sobre el índice público de precios.
// Nunca se aceptan importes incluidos en el hash o enviados por el cliente.
export function calculateReviewedQuote(items,products,pricesEnabled,rate=null){
 const validRate=rate!==null&&Number.isFinite(Number(rate))&&Number(rate)>0?Number(rate):null;
 const byId=new Map((products||[]).map(p=>[String(p.id),p]));
 let totalCents=0,priced=0,missing=0,confirmed=0;
 const lines=items.map(({id,quantity})=>{
  const count=Number(quantity),p=byId.get(String(id));
  const validCount=Number.isSafeInteger(count)&&count>=0&&count<=9999;
  if(!validCount)throw Error('Cantidad confirmada inválida.');
  const visible=p&&['available','sold_out'].includes(p.status)&&!p.kind;
  const price=visible&&pricesEnabled?Number(p.price_usd):NaN;
  const validPrice=Number.isFinite(price)&&price>0&&price<=100000000&&Math.abs(price*100-Math.round(price*100))<0.000001;
  const unitCents=validPrice?Math.round(price*100):null;
  const subtotalCents=unitCents!==null?unitCents*count:null;
  if(count>0){confirmed+=count;if(unitCents!==null){totalCents+=subtotalCents;priced++;}else missing++;}
  return {id:String(id),name:visible?String(p.name):'Producto retirado o no disponible',
    brand:visible?String(p.brand||''):'',status:visible?p.status:'missing',quantity:count,
    unitUSD:unitCents!==null?unitCents/100:null,
    subtotalUSD:subtotalCents!==null?subtotalCents/100:null};
 });
 const complete=confirmed>0&&missing===0;
 const totalUSD=complete?totalCents/100:null;
 return {lines,confirmed,complete,priced,missing,totalUSD,
  totalVES:complete&&validRate!==null?Math.round(totalCents*validRate)/100:null,
  rate:validRate};
}

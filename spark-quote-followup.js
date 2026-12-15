// Clasificación de seguimiento de cotizaciones Poladent.
// No altera estados comerciales ni cierra pedidos automáticamente.
export const QUOTE_FOLLOWUP_HOURS=24;
export function quoteFollowup(q,reply=null,now=Date.now()){
 const closed=['pagada','cancelada','entregada'].includes(q?.status)||Boolean(reply?.closure);
 if(closed)return 'cerradas';
 if(q?.status==='en_revision')return 'sin_atender';
 if(reply?.choice==='change')return 'sin_seguimiento';
 if(reply?.choice==='decline')return 'no_continuan';
 const time=(q?.updated_at?.toMillis?.() ??
  (Number.isFinite(Number(q?.updated_at?.seconds))?Number(q.updated_at.seconds)*1000:now));
 const overdue=now-time>=QUOTE_FOLLOWUP_HOURS*3600000;
 if(reply?.choice==='accept')return overdue?'sin_seguimiento':'en_gestion';
 if(!reply?.choice)return overdue?'sin_seguimiento':'en_gestion';
 return 'en_gestion';
}
export const QUOTE_FOLLOWUP_LABELS={
 sin_atender:'Sin atender',
 sin_seguimiento:'Sin seguimiento',
 en_gestion:'En gestión',
 no_continuan:'Cliente no continúa',
 cerradas:'Cerradas'
};

// Compartido por la página y el service worker. Solo admite datos comerciales.
(function(root){
  function notification(data,scope){
    if(!data || data.kind!=='poladent-product-notice') return null;
    const title=typeof data.title==='string'?data.title.trim().slice(0,180):'';
    const id=String(data.product_id||'');
    const brand=String(data.brand||'').trim().slice(0,80);
    const event=String(data.event_id||'');
    if(!title||!brand||!/^[A-Za-z0-9_-]{1,140}$/.test(id)||!/^[A-Za-z0-9_-]{1,100}$/.test(event))return null;
    const link=new URL('./',scope);
    link.searchParams.set('catalogo','1');
    link.searchParams.set('marca',brand);
    link.hash='producto='+encodeURIComponent(id);
    return {title:'POLADENT Casa Dental',options:{
      body:title+' · '+brand,
      icon:new URL('icons/icon-192.png',scope).href,
      tag:'poladent-'+event,
      renotify:false,
      data:{kind:'poladent-product-notice',url:link.href}
    }};
  }
  function destination(data,scope){
    if(data?.kind!=='poladent-product-notice'||typeof data.url!=='string')return null;
    try{
      const base=new URL(scope),u=new URL(data.url);
      if(u.origin!==base.origin||u.pathname!==base.pathname||u.searchParams.get('catalogo')!=='1'||!/^#producto=[A-Za-z0-9_-]{1,140}$/.test(u.hash))return null;
      return u.href;
    }catch{return null;}
  }
  root.POLADENT_PUSH_SHARED=Object.freeze({notification,destination});
})(globalThis);

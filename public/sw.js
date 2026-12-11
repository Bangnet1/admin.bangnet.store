/* Bangnet Admin PWA service worker */
self.addEventListener("install", event => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  const request=event.request;
  if(request.method!=="GET" || new URL(request.url).origin!==self.location.origin) return;
  event.respondWith(fetch(request));
});
self.addEventListener("push", event => {
  let payload={};
  try { payload=event.data ? event.data.json() : {}; } catch {
    try { payload={body:event.data?.text()||""}; } catch {}
  }
  const title=payload.title||"Bangnet Store Admin";
  const options={
    body:payload.body||"Ada aktivitas baru pada pesanan.",
    icon:"/icons/icon-192.png",
    badge:"/icons/icon-192.png",
    tag:payload.tag||"bangnet-admin",
    renotify:true,
    data:{url:payload.url||"/#orders"}
  };
  event.waitUntil(self.registration.showNotification(title,options));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const raw=event.notification.data?.url||"/#orders";
  const target=new URL(raw,self.location.origin);
  if(target.origin!==self.location.origin) target.href=new URL("/#orders",self.location.origin).href;
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:"window",includeUncontrolled:true});
    for(const client of windows){
      if(new URL(client.url).origin!==self.location.origin) continue;
      try {
        const navigated=await client.navigate(target.href);
        if(navigated){await navigated.focus();return;}
        await client.focus();return;
      } catch {}
    }
    await self.clients.openWindow(target.href);
  })());
});

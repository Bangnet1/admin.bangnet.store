/* Bangnet Admin PWA service worker */
self.addEventListener("install",event=>{self.skipWaiting()});
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
self.addEventListener("fetch",event=>{
 const req=event.request;
 if(req.method!=="GET"||new URL(req.url).origin!==self.location.origin)return;
 event.respondWith(fetch(req));
});
self.addEventListener("push",event=>{
 let payload={};
 try{payload=event.data?event.data.json():{}}catch{try{payload={body:event.data?.text()||""}}catch{}}
 event.waitUntil(self.registration.showNotification(payload.title||"Bangnet Store Admin",{
  body:payload.body||"Ada pesanan baru.",
  icon:"/icons/icon-192.png",badge:"/icons/icon-192.png",
  tag:payload.tag||"bangnet-admin",renotify:true,
  data:{url:payload.url||"/#orders",tab:"orders"}
 }));
});
self.addEventListener("notificationclick",event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const raw=event.notification.data?.url||"/#orders";
  let target;
  try{target=new URL(raw,self.location.origin)}catch{target=new URL("/#orders",self.location.origin)}
  if(target.origin!==self.location.origin)target=new URL("/#orders",self.location.origin);
  // Always use the root SPA URL; /index.html can bypass the installed app's start URL.
  target.pathname="/";
  if(!target.hash)target.hash="#orders";
  const tab=target.hash.replace(/^#\/?/,"").split(/[?&]/)[0]||"orders";
  const windows=await self.clients.matchAll({type:"window",includeUncontrolled:true});
  const sameOrigin=windows.filter(client=>new URL(client.url).origin===self.location.origin);
  if(sameOrigin.length){
   const client=sameOrigin[0];
   client.postMessage({type:"BANGNET_NAVIGATE",tab});
   await client.focus();
   return;
  }
  await self.clients.openWindow(target.href);
 })());
});

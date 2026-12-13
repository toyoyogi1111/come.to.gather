const C='ctg-launch-2';
const FILES=['./','index.html','manifest.webmanifest','img/shell.svg','img/voice.jpg','img/unity.jpg','img/reflect.jpg','img/hdcircle.jpg','img/journal.jpg','icons/icon-192.png'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(FILES)))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;
 const u=new URL(e.request.url);
 // Booking, forms, studio and the API always come fresh from the network
 if(u.origin!==location.origin||/^\/(api|book|manage|forms|studio|ctg)(\/|$)/.test(u.pathname))return;
 if(e.request.mode==='navigate'){const home=u.pathname==='/'||u.pathname==='/index.html';
  e.respondWith(fetch(e.request).then(r=>{if(home&&r.ok)caches.open(C).then(c=>c.put('index.html',r.clone()));return r}).catch(()=>caches.match('index.html')));return}
 e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)))});

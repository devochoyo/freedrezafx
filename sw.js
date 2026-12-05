const C='dzfx-v2',SHELL=['./','index.html','assets/manifest.webmanifest','assets/icon-192.png','assets/icon-512.png','assets/icon-maskable-512.png','assets/apple-touch-icon.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!=C).map(x=>caches.delete(x)))).then(()=>clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!='GET'||!/^https?:/.test(r.url))return;
 e.respondWith(caches.match(r).then(h=>{const n=fetch(r).then(res=>{if(res.ok||res.type=='opaque')caches.open(C).then(c=>c.put(r,res.clone()));return res}).catch(()=>h);return h||n}))});

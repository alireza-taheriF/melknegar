// Each production build replaces this version and the asset paths together.
const VERSION = 'pn-v19';
const SHELL = ['/', '/css/app.css','/js/theme.js','/js/app.js','/js/core.js','/js/labels.js',
  '/js/views/office.js','/js/views/finance.js','/js/views/desk.js','/js/shop.js','/js/demo.js','/js/flow.js','/js/views/work.js','/js/views/auth.js','/js/views/home.js',
  '/js/views/properties.js','/js/views/clients.js','/js/views/capture.js','/js/views/services.js',
  '/js/views/settings.js','/js/views/admin.js','/js/views/public.js','/fonts/Vazirmatn.woff2',
  '/img/skyline.svg','/icons/towers-64.png','/icons/towers-180.png','/icons/towers-192.png',
  '/manifest.webmanifest'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(SHELL.map(path => new Request(path,{cache:'reload'})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k=>k.startsWith('pn-') && k!==VERSION).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method!=='GET'||url.origin!==location.origin||url.pathname.startsWith('/api/')) return;
  if (request.mode==='navigate') {
    event.respondWith(fetch(request,{cache:'no-cache'}).catch(async()=> (await caches.open(VERSION)).match('/')));
  } else if (SHELL.includes(url.pathname) && !url.search) {
    event.respondWith((async()=>{
      const cache=await caches.open(VERSION);
      return (await cache.match(request)) || fetch(request);
    })());
  }
});

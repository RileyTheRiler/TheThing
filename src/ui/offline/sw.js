// The packager replaces VERSION with the content digest of the standalone page.
const key = 'rose-m13-flight-VERSION';
self.oninstall = event => event.waitUntil((async () => {
  const response = await fetch('/', { cache: 'reload' });
  if (!response.ok || !(await response.clone().text()).includes('id="notebook"')) {
    throw Error('Incomplete game download');
  }
  await (await caches.open(key)).put('/', response);
  await self.skipWaiting();
})());
self.onactivate = event => event.waitUntil((async () => {
  await self.clients.claim();
  for (const name of await caches.keys()) {
    if (name !== key && /^rose-m\d+-flight-/.test(name)) await caches.delete(name);
  }
})());
self.onfetch = event => {
  const url = new URL(event.request.url);
  if (url.origin === location.origin && url.pathname === '/' && event.request.mode === 'navigate') {
    event.respondWith(caches.open(key).then(cache => cache.match('/')).then(hit => hit || fetch(event.request)));
  }
};

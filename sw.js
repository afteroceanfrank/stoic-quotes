// 인터넷이 없어도 열리게: 새 버전을 먼저 받고, 안 되면 저장해 둔 것을 씀
importScripts('quotes.js'); // PACKS: 알림에 띄울 명언을 여기서 고름
const C = 'myeongeon-v1', NT = 'myeongeon-nt';
const FILES = ['./', 'index.html', 'quotes.js', 'manifest.webmanifest', 'fonts/PretendardVariable.woff2', 'icons/icon-192.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  if (e.request.url.includes('/fonts/')) { e.respondWith(caches.match(e.request).then(r => r || fetch(e.request))); return; }
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

/* 명언 알림: 서버는 시간만 알려주고, 어떤 명언인지는 이 기기에서 랜덤으로 고름 */
const load = async (k, or) => { try { return await (await (await caches.open(NT)).match(k)).json(); } catch { return or; } };
const store = async (k, v) => { try { await (await caches.open(NT)).put(k, new Response(JSON.stringify(v))); } catch {} };
async function choose() {
  const cfg = await load('cfg', {}), all = PACKS.flatMap(p => p.topics.flatMap(t => t.items.map(([text, src], i) => ({ id: t.id + '-' + (i + 1), text, src, pack: p.id }))));
  let pool = all;
  if (cfg.pack === 'saved') { const s = new Set(cfg.saved); pool = [...(cfg.mine || []), ...all].filter(q => s.has(q.id)); }
  else if (cfg.pack !== 'all') pool = all.filter(q => q.pack === (cfg.pack || 'stoic'));
  if (!pool.length) pool = all;
  const recent = (await load('recent', [])).slice(-Math.min(500, Math.floor(pool.length / 2))), seen = new Set(recent); // 최근에 온 것은 빼고
  const fresh = pool.filter(q => !seen.has(q.id)), q = fresh[Math.floor(Math.random() * fresh.length)];
  await store('recent', [...recent, q.id]);
  return q;
}
self.addEventListener('push', e => e.waitUntil(choose().catch(() => null).then(q => self.registration.showNotification(q?.src || '명언', {
  body: q ? q.text : '오늘의 명언을 확인해 보세요.', icon: 'icons/icon-192.png', tag: 'quote', renotify: true, data: { id: q?.id || '' },
}))));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const id = e.notification.data?.id || '';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async cs => {
    const w = cs.find(c => c.url.startsWith(self.registration.scope));
    if (w) { w.postMessage({ quote: id }); return w.focus(); }
    return self.clients.openWindow(self.registration.scope + '#q=' + encodeURIComponent(id));
  }));
});

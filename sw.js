// 轻量离线缓存 Service Worker：缓存 MediaPipe WASM/模型文件与前端静态资源
// 现场演示前打开一次页面即可离线运行 3D 倒车雷达，绝不缓存 /api/* 动态接口
const CACHE = 'ailine-offline-v2';
const IMMUTABLE_HOSTS = ['cdn.jsdelivr.net', 'storage.googleapis.com'];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.pathname.startsWith('/api/')) return; // 动态 AI / 路线 / TTS 接口不缓存

  // MediaPipe 模型与 WASM 版本固定：优先读缓存（0ms 离线秒开），未命中再拉网并写入缓存
  if (IMMUTABLE_HOSTS.includes(url.hostname)) {
    e.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(e.request);
        if (hit) return hit;
        const res = await fetch(e.request);
        if (res.ok || res.type === 'opaque') cache.put(e.request, res.clone());
        return res;
      }),
    );
    return;
  }

  // 本地路面模型（~144 MB）：文件名固定，缓存优先，避免每次打开都重新下载。换模型时请改文件名或 CACHE 版本
  // head.json (~60 KB, retrained often): network first so phones get a new head; offline falls back to the cached one
  if (url.origin === self.location.origin && url.pathname.startsWith('/models/') && url.pathname.endsWith('.json')) {
    e.respondWith(
      caches.open(CACHE).then((cache) =>
        fetch(e.request)
          .then((res) => (res.ok && cache.put(e.request, res.clone()), res))
          .catch(() => cache.match(e.request)),
      ),
    );
    return;
  }
  if (url.origin === self.location.origin && url.pathname.startsWith('/models/')) {
    e.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(e.request);
        if (hit) return hit;
        const res = await fetch(e.request);
        if (res.ok) cache.put(e.request, res.clone());
        return res;
      }),
    );
    return;
  }

  // 本站静态资源：联网优先拿最新版本，断网时无缝回退缓存
  if (url.origin === self.location.origin) {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          if (res.ok) caches.open(CACHE).then((c) => c.put(e.request, res.clone()));
          return res;
        })
        .catch(() => caches.match(e.request)),
    );
  }
});

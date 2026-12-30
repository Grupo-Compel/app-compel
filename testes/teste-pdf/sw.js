/* Guarda a página de teste do 830 para abrir sem internet. Escopo: só esta pasta. */
'use strict';
var CACHE = 'teste830-pagina-1';
var ARQUIVOS = ['./', './index.html', './pagina.js', './manifest.webmanifest', './icone-192.png', './icone-512.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ARQUIVOS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true, cacheName: CACHE }).then(function (g) { return g || fetch(e.request); }));
});

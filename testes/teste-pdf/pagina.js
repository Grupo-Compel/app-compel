/* Teste do 830 (30/12/2026): o celular guarda um PDF e uma imagem inventados no IndexedDB, como o App faria, e tenta mostrar
   sem internet de quatro jeitos. Decide se a Frota manda o arquivo como está ou uma imagem por página. */
'use strict';
var ARQUIVOS = { pdf: ['amostra.pdf', 'application/pdf'], p1: ['pagina1.jpg', 'image/jpeg'], p2: ['pagina2.jpg', 'image/jpeg'] };
var guardado = {};
var $ = function (id) { return document.getElementById(id); };
function dizer(t) { $('estado').textContent = t; }

function banco() {
  return new Promise(function (ok, falhou) {
    var p = indexedDB.open('teste830', 1);
    p.onupgradeneeded = function () { p.result.createObjectStore('docs'); };
    p.onsuccess = function () { ok(p.result); };
    p.onerror = function () { falhou(p.error); };
  });
}
function loja(db, modo, feito) {
  return new Promise(function (ok, falhou) {
    var t = db.transaction('docs', modo), r = feito(t.objectStore('docs'));
    t.oncomplete = function () { ok(r.result); };
    t.onerror = t.onabort = function () { falhou(t.error); };
  });
}
/* Guarda os bytes, e não o Blob: há versões do Safari que perdem Blob guardado. */
function obter(db, chave) {
  var nome = ARQUIVOS[chave][0], tipo = ARQUIVOS[chave][1];
  return loja(db, 'readonly', function (s) { return s.get(nome); }).then(function (bytes) {
    if (bytes) return bytes;
    return fetch(nome, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error(nome + ': ' + r.status);
      return r.arrayBuffer();
    }).then(function (novo) {
      return loja(db, 'readwrite', function (s) { return s.put(novo, nome); }).then(function () { return novo; });
    });
  }).then(function (bytes) { guardado[chave] = new Blob([bytes], { type: tipo }); });
}

function preparar() {
  if (!('serviceWorker' in navigator)) { dizer('Este navegador não guarda a página.'); return; }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () { });
  navigator.serviceWorker.register('sw.js')
    .then(function () { return navigator.serviceWorker.ready; })
    .then(banco)
    .then(function (db) { return Promise.all(Object.keys(ARQUIVOS).map(function (k) { return obter(db, k); })); })
    .then(function () {
      $('visor').href = URL.createObjectURL(guardado.pdf);
      dizer('Pronto' + (navigator.onLine ? '. Agora dá para ligar o modo avião.' : ' (sem internet).'));
    })
    .catch(function (e) { dizer('Não ficou pronto: ' + (e && e.message ? e.message : e)); });
}

function mostrar(no) { $('vista').textContent = ''; $('vista').appendChild(no); }
function semDocumento() { if (guardado.pdf) return false; dizer('O documento ainda não está guardado.'); return true; }

$('dentro').onclick = function () {
  if (semDocumento()) return;
  var f = document.createElement('iframe');
  f.title = 'PDF';
  f.src = URL.createObjectURL(guardado.pdf);
  mostrar(f);
};
$('fora').onclick = function () {
  if (semDocumento()) return;
  var arquivo = new File([guardado.pdf], 'documento-teste.pdf', { type: 'application/pdf' });
  if (!navigator.canShare || !navigator.canShare({ files: [arquivo] })) { dizer('O botão 3 não funciona neste celular.'); return; }
  navigator.share({ files: [arquivo] }).catch(function () { });
};
$('imagem').onclick = function () {
  if (semDocumento()) return;
  var caixa = document.createElement('div');
  ['p1', 'p2'].forEach(function (k, i) {
    var img = document.createElement('img');
    img.alt = 'Página ' + (i + 1);
    img.src = URL.createObjectURL(guardado[k]);
    caixa.appendChild(img);
  });
  mostrar(caixa);
};
preparar();

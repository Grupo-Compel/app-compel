#!/usr/bin/env node
/* Monta a pasta do endereço de TESTE do App: o mesmo código deste ramo, para servir em outro endereço, sem dividir com
   o App de verdade (nem com o site) cache, banco do aparelho, trava ou aviso. Fica em testes/, que a publicação não leva.
   Uso: node testes/endereco/montar.js <pasta nova> */
'use strict';
var fs = require('fs');
var path = require('path');
var crypto = require('crypto');
var RAIZ = path.resolve(__dirname, '..', '..');
var FORA = ['.git', '.github', 'testes', 'conferencia', 'node_modules'];

function trocar(arquivo, de, para) {
  var t = fs.readFileSync(arquivo, 'utf8');
  if (t.indexOf(de) < 0) throw new Error('não achei ' + JSON.stringify(de) + ' em ' + arquivo);
  fs.writeFileSync(arquivo, t.replace(de, para));
}

function montar(saida) {
  if (fs.existsSync(saida) && fs.readdirSync(saida).length) throw new Error('a pasta de saída tem de estar vazia: ' + saida);
  fs.mkdirSync(saida, { recursive: true });
  fs.readdirSync(RAIZ).filter(function (n) { return FORA.indexOf(n) < 0 && path.join(RAIZ, n) !== saida; })
    .forEach(function (n) { fs.cpSync(path.join(RAIZ, n), path.join(saida, n), { recursive: true }); });
  var r = require(path.join(RAIZ, 'conferencia', 'indice.js')).montar(saida);
  if (r.erro) throw new Error('índice dos blocos: ' + JSON.stringify(r.erro));
  var isola = fs.readFileSync(path.join(__dirname, 'isola.js'), 'utf8'), fim = fs.readFileSync(path.join(__dirname, 'fim.js'), 'utf8');
  fs.writeFileSync(path.join(saida, 'teste-isola.js'), isola);
  fs.writeFileSync(path.join(saida, 'teste-fim.js'), fim);

  var paginas = ['index.html'].concat(r.blocos.map(function (b) { return 'blocos/' + b.id + '/index.html'; }));
  paginas.forEach(function (p) {
    var arq = path.join(saida, p), base = p === 'index.html' ? '' : '../../';
    trocar(arq, '<script src="' + base + 'config/login.js"></script>', '<script src="' + base + 'teste-isola.js"></script>\n<script src="' + base + 'config/login.js"></script>');
    trocar(arq, '</body>', '<script src="' + base + 'teste-fim.js"></script>\n</body>');
  });

  // A marca muda o sw.js quando o teste muda: sem ela o celular não baixaria de novo.
  var marca = crypto.createHash('sha256').update(isola + fim + r.versao).digest('hex').slice(0, 12);
  var sw = path.join(saida, 'sw.js');
  trocar(sw, "importScripts('servicos.js');", "/* teste " + marca + " */\nimportScripts('teste-isola.js');\nimportScripts('servicos.js');");
  trocar(sw, "var ARQUIVOS = ['./',", "var ARQUIVOS = ['./teste-isola.js', './teste-fim.js', './',");

  var man = path.join(saida, 'manifest.webmanifest'), m = JSON.parse(fs.readFileSync(man, 'utf8'));
  // `id` é resolvido contra a origem, e não contra a pasta: "./" viraria a raiz do site.
  m.name = 'App Compel TESTE'; m.short_name = 'TESTE'; m.id = 'app-compel-teste';
  fs.writeFileSync(man, JSON.stringify(m, null, 2) + '\n');
  return { paginas: paginas, marca: marca };
}

module.exports = { montar: montar };
if (require.main === module) {
  if (!process.argv[2]) { console.log('Uso: node testes/endereco/montar.js <pasta nova>'); process.exit(1); }
  var r = montar(path.resolve(process.argv[2]));
  console.log('Pasta de teste montada: ' + r.paginas.length + ' páginas, marca ' + r.marca + '.');
}

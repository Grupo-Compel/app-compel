/* As regras do SQP completo (perguntas.js), sem navegador: o que sai em `respostas` e o que trava o Continuar.
   Roda com `node blocos/seguranca/perguntas.teste.js`. Perguntas e respostas inventadas. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var falhas = 0;
function afirmar(c, msg) { if (!c) { falhas++; console.log('  FALHA ' + msg); } else console.log('  ok    ' + msg); }
var caixa = {};
vm.createContext(caixa);
vm.runInContext(fs.readFileSync(path.join(__dirname, 'perguntas.js'), 'utf8'), caixa);

var L = [
  { k: 'F', sec: 'Quem, onde e quando', tipo: 'campo', onde: 'inspecao' },
  { k: 'BO', sec: 'Segurança no local', tipo: 'um', op: ['Sim', 'Não'] },
  { k: 'BP', sec: 'Segurança no local', tipo: 'texto', quando: { k: 'BO', v: 'Não' } },
  { k: 'V', sec: 'Segurança no local', tipo: 'varios', op: ['A'], outro: 'Outro (escreva)' },
  { k: 'Y', sec: '5 Regras de Ouro', tipo: 'um', op: ['Sim'], obs: 'Z' },
  { k: 'BB', sec: 'Perdas e qualidade', tipo: 'texto', opcional: true }
];
function json(x) { return JSON.stringify(x); }
function sem(r, o) { var p = caixa.sqpPrimeiraSemResposta(L.slice(1), r, o); return p ? p.k : ''; }

afirmar(sem({}, {}) === 'BO', 'em branco, falta a primeira');
afirmar(sem({ BO: 'Sim', V: ['A'], Y: 'Sim' }, {}) === '', 'a condicional escondida e a opcional não travam');
afirmar(sem({ BO: 'Não', V: ['A'], Y: 'Sim' }, {}) === 'BP', 'a condicional que apareceu trava');
afirmar(sem({ BO: 'Sim', V: ['A', '__outro'], Y: 'Sim' }, {}) === 'V', '"outro" sem texto trava, mesmo com outra opção marcada');
var saida = caixa.sqpRespostasDe(L, { BO: 'Sim', BP: 'sobrou de antes', V: ['A', '__outro'], Y: 'Sim', Z: ' obs ' }, { V: ' escrito ' });
afirmar(json(saida) === json({ BO: 'Sim', V: ['A', 'escrito'], Y: 'Sim', Z: 'obs' }), 'sai sem a condicional escondida, sem campo da inspeção, com o "outro" escrito e a observação: ' + json(saida));
afirmar(caixa.sqpFaltaNaIrregularidade({}).length === 3, 'irregularidade sem nada: três faltas');
afirmar(caixa.sqpFaltaNaIrregularidade({ AP: ['EPI'], AS: 'Sim', AU: 'Não' }).length === 0, 'irregularidade respondida');

console.log(falhas ? falhas + ' falha(s)' : 'tudo certo');
process.exit(falhas ? 1 : 0);

/* A linha do último km no checklist veicular. Roda com `node blocos/seguranca/km.teste.js`. Dados inventados. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var fonte = fs.readFileSync(path.join(__dirname, 'tela.js'), 'utf8'), falhas = 0;
function afirmar(c, msg) { if (!c) { falhas++; console.log('  FALHA ' + msg); } else console.log('  ok    ' + msg); }
function funcao(nome) { var m = new RegExp('^function ' + nome + '\\([\\s\\S]*?(\\n}|}$)', 'm').exec(fonte); return m ? m[0] : ''; }
var caixa = { S: { pacote: { ultimoKm: { ABC1D23: { km: 269154, dia: '28/12/2026' }, XYZ9A88: { km: 900, dia: '' } } } }, h: String };
vm.createContext(caixa);
vm.runInContext(['soPlaca', 'milhar', 'ultimoKmDaPlaca'].map(funcao).join('\n'), caixa);
function linha(placa) { return caixa.ultimoKmDaPlaca ? caixa.ultimoKmDaPlaca({ placa: placa, km: '' }) : ''; }
afirmar(linha('abc-1d23') === '<p class="seg-sub">Último km da Frota: 269.154 em 28/12</p>', 'placa conhecida: km com ponto e dia');
afirmar(linha('XYZ9A88') === '<p class="seg-sub">Último km da Frota: 900</p>', 'sem dia, só o km');
afirmar(linha('QQQ0000') === '' && linha('') === '', 'sem placa conhecida, nada aparece');
afirmar(/<\/div>' \+ ultimoKmDaPlaca\(f\)/.test(fonte) && /campoDoKm\(f\) \+ '<b>/.test(fonte), 'a tela do veicular mostra a linha embaixo do campo');
/* O km obrigatório (30/12/2026). */
vm.runInContext(['kmDoCampo', 'faltaOKm'].map(funcao).join('\n'), caixa);
function falta(f) { return caixa.faltaOKm ? caixa.faltaOKm(f) : ''; }
afirmar(falta({ km: '' }) !== '' && falta({ km: '0' }) !== '', 'sem km, ou com zero, falta o km');
afirmar(falta({ km: '269.154' }) === '' && falta({ km: '', semKm: 'sim' }) === '', 'com o km, ou marcando que o painel não mostra, passa');
afirmar(/faltaOKm\(f\) && falta\(faltaOKm\(f\)\)\) return;\n\s*if \(a === 'salvarVeicular'/.test(fonte), 'o Salvar confere o km antes de gravar');
afirmar(/km: f\.semKm \? '' : kmDoCampo\(f\.km\)/.test(fonte), 'painel que não mostra sobe vazio, não zero');
afirmar(!/km: *u\.km|f\.km *= *u/.test(fonte), 'o campo não é preenchido sozinho');
/* Quem vê o carro sem a função mandar, e os campos do formulário antigo (30/12/2026). */
var c2 = { S: { pacote: { exigencias: { veicular: false } } }, TITULOS: { veicular: 'Checklist veicular' }, h: String, feito: null, iconeDoCarro: function () { return ''; },
  feitoHoje: function () { return c2.feito; }, hora: function () { return '07:00'; }, tile: function (t, n, sub) { return t + '|' + n + '|' + sub; } };
vm.createContext(c2);
vm.runInContext(['cartaoDoCarro', 'obsEFotoDoCarro', 'faltaAFotoDoCarro'].map(funcao).join('\n'), c2);
function cartao() { return c2.cartaoDoCarro ? c2.cartaoDoCarro('1') : ''; }
afirmar(cartao().indexOf('Vou dirigir hoje') >= 0, 'sem função e sem histórico: "Vou dirigir hoje"');
c2.S.pacote.veicularNaTela = true;
afirmar(cartao() === 'veicular|Checklist veicular|quando for dirigir', 'quem dirigiu ou tem carro no nome vê o cartão');
c2.S.pacote.exigencias.veicular = true;
afirmar(cartao() === '', 'quem a função manda não ganha cartão repetido');
var campos = c2.obsEFotoDoCarro ? c2.obsEFotoDoCarro({ observacao: 'pneu gasto' }) : '';
afirmar(/data-campo="observacao"[^>]*>pneu gasto</.test(campos) && /data-c="fotoGeral"/.test(campos), 'observação e foto do veículo na tela');
afirmar(/obs: String\(f\.observacao \|\| ''\)\.trim\(\), foto: f\.semFoto \? '' : f\.fotoGeral/.test(fonte), 'os dois sobem com o checklist');
afirmar(!/devidosHoje[\s\S]{0,400}veicularNaTela/.test(funcao('devidosHoje')), 'quem só vê não é cobrado');
/* A foto do veículo é obrigatória, com saída escrita. */
function semFoto(f) { return c2.faltaAFotoDoCarro ? c2.faltaAFotoDoCarro(f) : ''; }
afirmar(semFoto({}) !== '' && semFoto({ fotoGeral: 'a' }) === '', 'sem foto não salva; com foto salva');
afirmar(semFoto({ semFoto: 'sim' }) !== '' && semFoto({ semFoto: 'sim', semFotoMotivo: 'celular sem câmera' }) === '', 'sem conseguir a foto, pede o motivo');
afirmar(/faltaAFotoDoCarro\(f\) && falta\(faltaAFotoDoCarro\(f\)\)\) return;/.test(fonte), 'o Salvar confere a foto');
afirmar(/equipeDaBlitz\(f\)\) return 'Diga a equipe/.test(fonte) && /equipe: equipeDaBlitz\(f\), placa/.test(fonte), 'a Blitz exige a equipe e a manda');
process.exit(falhas ? 1 : 0);

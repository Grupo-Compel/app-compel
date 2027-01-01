#!/usr/bin/env node
/*
 * A BATERIA DA CASCA (21/10/2026). Abre o app de verdade no Chromium, nas larguras de celular, e confere as regras da
 * entrada, do Início, dos Avisos e do Perfil.
 *
 * O login do Núcleo aqui é IMITADO, só dentro do teste: o Chromium intercepta o endereço e responde no formato
 * combinado por carta (cartas nº 8 a 10 do Núcleo, nº 12 do App). O app publicado não tem login imitado nenhum: ele
 * fala com o endereço de config/login.js, e enquanto esse endereço está vazio ninguém entra.
 *
 * Nenhum dado da Compel: os CPFs são sorteados na hora (dígitos certos, ninguém real por escolha), os nomes são
 * inventados, e nada disso fica escrito neste arquivo.
 *
 * O SITE DA BATERIA É UMA CÓPIA (21/10/2026): o repositório é copiado para uma pasta temporária, e nela entram o
 * bloco de exemplo (testes/bloco-exemplo, em blocos/exemplo/), o resumo do endereço inventado do servidor dele e o
 * índice dos blocos, montado pela mesma função da publicação (conferencia/indice.js). O repositório não muda: o bloco
 * de exemplo nunca é publicado, e o resumo do servidor inventado nunca vai para um arquivo publicado (carta nº 8 do
 * App à Operação: o arquivo publicado aceita um resumo só, o do servidor de verdade).
 *
 * Uso: node testes/casca.js            (precisa do Playwright; neste ambiente, NODE_PATH=/opt/npm-tools/node_modules)
 *      node testes/casca.js --so T08    (um teste só)
 */
'use strict';
var http = require('http');
var fs = require('fs');
var os = require('os');
var path = require('path');
var crypto = require('crypto');
// O envio em segundo plano sai do service worker: sem isto, o Chromium não deixa a bateria imitar o servidor do bloco
// para os pedidos que saem de lá.
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = '1';
var pw;
try { pw = require('playwright'); } catch (e) { pw = require('/opt/npm-tools/node_modules/playwright'); }

var REPOSITORIO = path.resolve(__dirname, '..');
var LOGIN = 'https://login.teste.invalid/exec';
var SERVIDOR_EXEMPLO = 'https://exemplo.teste.invalid/exec';
var SERVIDOR_OUTRO = 'https://outro.teste.invalid/exec';
var SERVIDOR_OPERACAO = 'https://operacao.teste.invalid/exec';
var SERVIDOR_SUPORTE_NOVO = 'https://suporte-novo.teste.invalid/exec';
var SERVIDOR_CONVERSA = 'https://conversa.teste.invalid/exec';

/* ---------- a cópia do site, com o bloco de exemplo ---------- */
function prepararSite() {
  var raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'casca-site-'));
  fs.cpSync(REPOSITORIO, raiz, { recursive: true, filter: function (o) { var b = path.basename(o); return b !== '.git' && b !== 'node_modules'; } });
  fs.rmSync(path.join(raiz, 'blocos', 'indice.js'), { force: true });
  // A bateria nunca fala com o login de verdade: na cópia, o endereço fica vazio, e cada teste que precisa de login
  // põe o imitado no lugar (abrir, mais abaixo).
  fs.writeFileSync(path.join(raiz, 'config', 'login.js'), "var ENDERECO_DO_LOGIN = '';\n");
  fs.cpSync(path.join(REPOSITORIO, 'testes', 'bloco-exemplo'), path.join(raiz, 'blocos', 'exemplo'), { recursive: true });
  fs.writeFileSync(path.join(raiz, 'blocos', 'exemplo', 'servidor.sha256'), crypto.createHash('sha256').update(SERVIDOR_EXEMPLO).digest('hex') + '\n');
  // O bloco da Operação (T46) fala com um servidor imitado: na cópia, o resumo é o do endereço inventado. O arquivo do
  // repositório, com o resumo do servidor de verdade, não muda.
  fs.writeFileSync(path.join(raiz, 'blocos', 'operacao', 'servidor.sha256'), crypto.createHash('sha256').update(SERVIDOR_OPERACAO).digest('hex') + '\n');
  // O bloco do Financeiro (T82) também fala com o servidor imitado do exemplo: na cópia, o resumo é o do endereço inventado.
  fs.writeFileSync(path.join(raiz, 'blocos', 'financeiro', 'servidor.sha256'), crypto.createHash('sha256').update(SERVIDOR_EXEMPLO).digest('hex') + '\n');
  // O bloco da Segurança (T92), o mesmo.
  fs.writeFileSync(path.join(raiz, 'blocos', 'seguranca', 'servidor.sha256'), crypto.createHash('sha256').update(SERVIDOR_EXEMPLO).digest('hex') + '\n');
  // O bloco da Portaria (T85) também fala com o servidor imitado do exemplo: na cópia, o resumo é o do endereço inventado.
  fs.writeFileSync(path.join(raiz, 'blocos', 'portaria', 'servidor.sha256'), crypto.createHash('sha256').update(SERVIDOR_EXEMPLO).digest('hex') + '\n');
  // O bloco do Suporte (T63) fala com um servidor imitado: o resumo, na cópia, é o do endereço inventado do teste.
  // Duas linhas: a versão de transição da virada (o servidor de hoje e o novo), como o bloco real terá no dia (casca 1.29.5).
  fs.writeFileSync(path.join(raiz, 'blocos', 'suporte', 'servidor.sha256'), crypto.createHash('sha256').update(SERVIDOR_OUTRO).digest('hex') + '\n' + crypto.createHash('sha256').update(SERVIDOR_SUPORTE_NOVO).digest('hex') + '\n');
  // Um segundo bloco, só do celular e sem envio, para o exemplo abrir com contexto (FRONTEIRA §5.4; T38). É a forma do
  // checklist da Segurança aberto pelo diário da Operação, sem o que é de cada um.
  var outro = path.join(raiz, 'blocos', 'outro'); fs.mkdirSync(outro, { recursive: true });
  fs.writeFileSync(path.join(outro, 'bloco.json'), JSON.stringify({ nome: 'Outro', dono: 'App Compel (só na bateria)', especie: 'celular', quemVe: ['ELETRICISTA'],
    servidor: 'OUTRO', versao: '1', entrada: 'index.html', arquivos: ['index.html', 'tela.js'], cache: 'outro-bloco-',
    // O acesso rápido (T43): um formulário de todos, um só do inspetor, e o sistema completo só para o inspetor.
    atalhos: [{ id: 'epi', nome: 'Checklist EPI/EPC', icone: '🦺', perfis: ['*'] }, { id: 'sqp', nome: 'Inspeção SQP', perfis: ['inspetor'] },
      // Fora do Início, mas declarado (casca 1.21.0, T43): a agenda ainda abre o formulário por ele.
      { id: 'luvas', nome: 'Teste de luvas', perfis: ['*'], noInicio: false },
      // O "relato" vai para o topo do Início, fora da grade (casca 1.22.0, T61).
      { id: 'relato', nome: 'Relatar acidente ou ocorrência', icone: '⚠️', perfis: ['*'] }],
    completo: ['INSPETOR'] }));
  fs.writeFileSync(path.join(outro, 'index.html'), fs.readFileSync(path.join(raiz, 'blocos', 'exemplo', 'index.html'), 'utf8')
    .replace('<title>Exemplo', '<title>Outro').replace('<script src="envio.js"></script>\n', ''));
  fs.writeFileSync(path.join(outro, 'tela.js'), "'use strict';\nCasca.iniciar('outro').then(function (r) {\n  window.INICIO_DO_BLOCO = r;\n" +
    "  document.getElementById('corpo').innerHTML = '<p id=\"pronto\">Outro</p><button type=\"button\" class=\"btn fantasma\" id=\"voltar\">Voltar</button><div id=\"ajuda\"></div>';\n" +
    "  Casca.ajuda(document.getElementById('ajuda'), 'A tela do outro bloco (só na bateria).');\n" +
    "  document.getElementById('voltar').addEventListener('click', function () { Casca.voltar(); });\n});\n");
  // Um terceiro bloco, das duas espécies e com acesso rápido (T45): o cartão de baixo dele é o sistema do Google.
  var terceiro = path.join(raiz, 'blocos', 'terceiro'); fs.mkdirSync(terceiro, { recursive: true });
  fs.writeFileSync(path.join(terceiro, 'bloco.json'), JSON.stringify({ nome: 'Terceiro', dono: 'App Compel (só na bateria)', especie: 'ambas', quemVe: ['SUPERVISOR'],
    servidor: 'TERCEIRO', versao: '1', entrada: 'index.html', arquivos: ['index.html', 'tela.js'], cache: 'terceiro-bloco-',
    // O endereço do módulo no servidor novo é o do BLOCO (a porta); o do sistema inteiro é outro caminho do mesmo servidor (T81).
    sistemaNoServidorNovo: { porta: '/terceiro/api/app', abre: '/terceiro/entrar' },
    atalhos: [{ id: 'diario', nome: 'Diário da equipe', perfis: ['*'] }, { id: 'gastei', nome: 'Gastei do meu bolso', perfis: ['*'], tela: 'TER-24' }], completo: ['SUPERVISOR'] }));
  fs.copyFileSync(path.join(outro, 'index.html'), path.join(terceiro, 'index.html'));
  fs.writeFileSync(path.join(terceiro, 'tela.js'), fs.readFileSync(path.join(outro, 'tela.js'), 'utf8').replace("Casca.iniciar('outro')", "Casca.iniciar('terceiro')"));
  // Um quarto bloco, que só conversa com o servidor, sem fila (`posta`, casca 1.20.0; T60): é a forma do chat do Suporte.
  var conversa = path.join(raiz, 'blocos', 'conversa'); fs.mkdirSync(conversa, { recursive: true });
  fs.writeFileSync(path.join(conversa, 'bloco.json'), JSON.stringify({ nome: 'Conversa', dono: 'App Compel (só na bateria)', especie: 'celular', quemVe: ['*'],
    servidor: 'CONVERSA', versao: '1', entrada: 'index.html', arquivos: ['index.html', 'tela.js'], cache: 'conversa-bloco-', posta: { app: 'conversa' } }));
  fs.writeFileSync(path.join(conversa, 'servidor.sha256'), crypto.createHash('sha256').update(SERVIDOR_CONVERSA).digest('hex') + '\n');
  fs.copyFileSync(path.join(outro, 'index.html'), path.join(conversa, 'index.html'));
  fs.writeFileSync(path.join(conversa, 'tela.js'), fs.readFileSync(path.join(outro, 'tela.js'), 'utf8').replace("Casca.iniciar('outro')", "Casca.iniciar('conversa')"));
  // Uma página vazia do mesmo site, para a bateria preparar o celular antes de o app abrir (T26).
  fs.writeFileSync(path.join(raiz, 'vazio.html'), '<!doctype html><title>vazio</title>');
  var r = require(path.join(REPOSITORIO, 'conferencia', 'indice.js')).montar(raiz);
  if (r.erro) throw new Error('o índice da bateria não montou: ' + JSON.stringify(r.erro));
  return raiz;
}
var RAIZ = prepararSite();

/* ---------- um CPF sorteado, com os dígitos certos ---------- */
function cpfSorteado() {
  for (;;) {
    var d = []; for (var i = 0; i < 9; i++) d.push(Math.floor(Math.random() * 10));
    for (var t = 9; t <= 10; t++) { var s = 0; for (var j = 0; j < t; j++) s += d[j] * (t + 1 - j); d.push((s * 10) % 11 % 10); }
    var c = d.join('');
    if (!/^(\d)\1{10}$/.test(c)) return c;
  }
}
function formatado(c) { return c.slice(0, 3) + '.' + c.slice(3, 6) + '.' + c.slice(6, 9) + '-' + c.slice(9); }
function isoMenosDias(base, n) { var d = new Date(base); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); }

/* ---------- o login imitado ---------- */
function novoLogin() {
  var L = {
    pessoas: {}, sessoes: {}, pedidos: [], fora: false, hoje: '2026-10-21', cortadas: {}, senhaMudou: {}, aceitos: {}, termo: null,
    criar: function (nome, dados) { var cpf = cpfSorteado(); L.pessoas[cpf] = Object.assign({ cpf: cpf, nome: nome }, dados); return cpf; }
  };
  L.resposta = function (p) {
    var sessao = 'sess-' + Math.random().toString(36).slice(2); L.sessoes[sessao] = p.cpf;
    return {
      ok: true,
      aparelho: { sessao: sessao, validaAte: isoMenosDias(L.hoje + 'T12:00:00Z', -30) },
      entrada: { ate: 'fimDoDia', fuso: p.fuso || 'America/Sao_Paulo' },
      pessoa: { nome: p.nome.split(' ').slice(0, 2).join(' '), nomeCompleto: p.nome, matricula: p.matricula || '', funcao: p.funcao || 'ELETRICISTA', lotacao: p.lotacao || 'DOURADOS', trocarSenha: !!p.temporaria },
      bases: ['DOU'],
      verificador: { algo: 'PBKDF2-SHA256', rodadas: 100000 },
      parametros: { errosAteTravar: 5, minutosDeTrava: 30, diasSemSinal: 7 },
      modulos: p.modulos || []
    };
  };
  L.atender = function (corpo) {
    L.pedidos.push(corpo);
    if (L.fora) return { respondeu: false };
    var p = corpo.cpf ? L.pessoas[corpo.cpf] : L.pessoas[L.sessoes[corpo.sessao]];
    // A notificação no aparelho (pedidos 370 e 753): `L.push` liga, como a chave do login.
    if (L.push && corpo.acao === 'chaveDaNotificacao') return { ok: true, chavePublica: 'BAECAwQFBgcICQ' };
    if (L.push && (corpo.acao === 'inscreverNotificacao' || corpo.acao === 'cancelarNotificacao')) return { ok: true };
    switch (corpo.acao) {
      case 'entrar':
        if (!p) return corpo.sessao ? { ok: false, pedirCpf: true, erro: 'Entre com o CPF.' } : { ok: false, erro: 'CPF ou senha não conferem.' };
        // A chave do Núcleo (EXIGIR_MATRICULA_NO_LOGIN): pede a matrícula antes da senha e a confere no servidor (T50).
        // A entrega 62 do Núcleo (carta Núcleo → Interface/App/PESSOAS/Segurança nº 1, 12/11/2026): com a chave ligada, o
        // login confere tudo de uma vez e recusa com a MESMA frase, sem pedirMatricula. Matrícula em branco só passa para quem
        // não tem matrícula na identidade (T59).
        if (L.verificarAcesso) {
          if (p.matricula ? corpo.matricula !== p.matricula : !!corpo.matricula) return { ok: false, erro: 'CPF, matrícula ou senha não conferem.', bloqueado: false, restantes: 4 };
          if (!p.senha) return { ok: false, semSenha: true, erro: 'Você ainda não tem senha.' };
          if (p.senha !== corpo.senha) return { ok: false, erro: 'CPF, matrícula ou senha não conferem.', bloqueado: false, restantes: 4 };
          return L.resposta(p);
        }
        if (L.exigeMatricula && p.matricula) {
          // O contrato da carta nº 26 do Núcleo (04/11/2026): sem matrícula → pedirMatricula, sem gastar tentativa;
          // errada → erro comum; certa mas sem senha → semSenha + pedirMatricula. `formaAntiga` mantém o palpite da 1.14.0.
          var pedir = L.formaAntiga ? { ok: true, etapa: 'MATRICULA', cpf: corpo.cpf } : { ok: false, pedirMatricula: true, erro: 'Informe a sua matrícula.' };
          if (!corpo.matricula) return pedir;
          if (L.laco) return pedir;
          if (corpo.matricula !== p.matricula) return { ok: false, erro: 'A matrícula não confere.', restantes: 2 };
          if (!p.senha) return { ok: false, semSenha: true, pedirMatricula: true, erro: 'Você ainda não tem senha.' };
        }
        if (!p.senha) return { ok: false, semSenha: true, erro: 'Você ainda não tem senha.' };
        if (p.senha !== corpo.senha) return { ok: false, erro: 'CPF ou senha não conferem.' };
        return L.resposta(p);
      // Sem sessão e sem CPF (entrega 62). `pedeNovo` indefinido = o login antigo, que não conhece a ação.
      // A grade de endereços de hoje, pela sessão do aparelho, sem senha (1/12/2026). `gradeModulos` indefinido = o login antigo,
      // que não conhece a ação. Sessão cortada responde pedirCpf, como as outras.
      case 'modulos':
        if (L.gradeModulos === undefined) return { ok: false, erro: 'Ação desconhecida.' };
        if (!p || L.gradeCortada) return { ok: false, pedirCpf: true, entrarDeNovo: false, erro: 'Este celular foi desligado. Entre com o CPF.' };
        return { ok: true, modulos: L.gradeModulos };
      case 'loginPedeMatricula':
        if (L.pedeNovo === undefined) return { ok: false, erro: 'Ação desconhecida.' };
        return L.confirmaEmail ? { ok: true, pede: L.pedeNovo, confirmaEmail: true } : { ok: true, pede: L.pedeNovo };
      case 'criarSenha':
        if (!p) return { ok: false, erro: 'CPF não encontrado.' };
        if (p.senha) return { ok: false, erro: 'Você já tem senha.' };
        if (L.exigeMatricula && p.matricula) {
          if (!corpo.matricula) return { ok: false, pedirMatricula: true, erro: 'Informe a sua matrícula.' };
          if (corpo.matricula !== p.matricula) return { ok: false, erro: 'A matrícula não confere.', restantes: 2 };
        }
        // A segunda confirmação (decisão 273): `L.prova` = 'CODIGO' ou 'NASCIMENTO' liga, como a chave do login.
        if (L.prova === 'CODIGO' && corpo.codigo !== '123456') return { ok: false, pedirProva: 'CODIGO', erro: corpo.codigo ? 'Não foi possível confirmar seus dados.' : 'Mandamos um código para an***@e***.com.' };
        if (L.prova === 'NASCIMENTO' && corpo.nascimento !== '31/05/1990') return { ok: false, pedirProva: 'NASCIMENTO', erro: corpo.nascimento ? 'Não foi possível confirmar seus dados.' : 'Informe a sua data de nascimento.' };
        // 823: a confirmação do e-mail, na forma do login (perguntar, trocar, mandar o código).
        if (L.confirmaEmail) {
          if (!corpo.comConfirmacao) return { ok: false, erro: 'Atualize o App para criar a senha.' };
          if (!corpo.emailCerto) return { ok: false, pedirProva: 'EMAIL_CERTO', onde: 'an***@exemplo.com', erro: 'Este e-mail está certo?' };
          if (corpo.emailCerto === 'NAO' && !(corpo.conta === '432X' && corpo.nascimento === '31/05/1990' && corpo.emailNovo)) return { ok: false, pedirProva: 'TROCA', erro: corpo.conta ? 'Não foi possível confirmar seus dados.' : 'Para trocar o e-mail, confirme os seus dados.' };
          if (corpo.codigo !== '123456') return { ok: false, pedirProva: 'CODIGO', erro: corpo.codigo ? 'Não foi possível confirmar seus dados.' : 'Mandamos um código para o e-mail.' };
          p.senha = corpo.senha; p.email = corpo.emailCerto === 'NAO' ? corpo.emailNovo : 'ficha'; return L.resposta(p);
        }
        p.senha = corpo.senha; p.email = corpo.email; return L.resposta(p);
      case 'trocarSenha':
        if (!p || p.senha !== corpo.senhaAtual) return { ok: false, erro: 'A senha atual não confere.' };
        p.senha = corpo.senhaNova; p.temporaria = false; return L.resposta(p);
      case 'esqueciSenha':
        if (!p) return { ok: false, erro: 'CPF não encontrado.' };
        return { ok: true, mensagem: 'Mandamos uma senha temporária para o e-mail cadastrado.' };
      // As respostas das cartas nº 14 e nº 15 do Núcleo (22/10/2026), com as duas marcas sempre escritas, uma o
      // contrário da outra, como o login de verdade manda: sessão cortada → pedirCpf; senha mudada em outro celular
      // → entrarDeNovo, também no aceite; termo pendente → a forma do api_abrir do Portal, um por vez, com `quantos`.
      case 'token':
      case 'avisos':
      case 'aceitarTermo':
        if (!p || L.cortadas[corpo.sessao]) return { ok: false, pedirCpf: true, entrarDeNovo: false, erro: 'Este celular foi desligado. Entre com o CPF.' };
        if (L.senhaMudou[corpo.sessao]) return { ok: false, entrarDeNovo: true, pedirCpf: false, erro: 'Sua senha mudou. Entre de novo com a senha nova.' };
        var termos = (L.termos || (L.termo ? [L.termo] : [])).filter(function (t) { return !L.aceitos[p.cpf + '|' + t.id]; });
        if (corpo.acao === 'avisos' && L.avisosFalham) return { ok: false, erro: 'fora do ar' };
        if (corpo.acao === 'avisos') { var resp = { ok: true, comunicacoes: L.comunicacoes || [] }; if (L.avisosDaPessoa !== undefined) resp.avisosDaPessoa = L.avisosDaPessoa; return resp; }
        if (corpo.acao === 'aceitarTermo') {
          var t = termos.filter(function (u) { return u.id === corpo.id && u.versao === corpo.versao; })[0];
          if (!t) return { ok: false, erro: 'Termo desconhecido.' };
          L.aceitos[p.cpf + '|' + t.id] = true; return { ok: true };
        }
        if (p.temporaria) return { ok: false, precisaTrocar: true, erro: 'Troque a senha temporária antes de abrir os sistemas.' };
        if (termos.length) { var u = termos[0]; return { ok: false, precisaAceitarTermo: true, id: u.id, versao: u.versao, titulo: u.titulo, texto: u.texto, link: u.link, quantos: termos.length, erro: 'Há termo para aceitar.' }; }
        return { ok: true, token: 'tok-' + Math.random().toString(36).slice(2) };
      // As duas ações combinadas com o Núcleo nas cartas nº 18 e 19 (25/10/2026): o "lido" só para o que é marcável, e o
      // relato com o CPF tirado da sessão (o corpo nunca traz CPF).
      case 'marcarAvisoLido':
      case 'enviarRelato':
        if (!p || L.cortadas[corpo.sessao]) return { ok: false, pedirCpf: true, entrarDeNovo: false, erro: 'Este celular foi desligado. Entre com o CPF.' };
        if (corpo.acao === 'marcarAvisoLido') {
          var av = (L.avisosDaPessoa || []).filter(function (x) { return x.id === corpo.id; })[0];
          if (!av || !av.marcavel) return { ok: false, erro: 'Este aviso não se marca como lido.' };
          L.avisosDaPessoa = L.avisosDaPessoa.filter(function (x) { return x.id !== corpo.id; }); return { ok: true };
        }
        if (L.recusarRelato) return { ok: false, erro: L.recusarRelato };
        return { ok: true, id: 'R-7' };
      // A agenda (cartas nº 30 e 33 do Núcleo, 06/11/2026): a pessoa vem sempre da sessão; o corpo nunca traz CPF nem dono.
      case 'agenda':
      case 'salvarCompromisso':
      case 'excluirCompromisso':
      case 'marcarTarefa':
        if (!p || L.cortadas[corpo.sessao]) return { ok: false, pedirCpf: true, entrarDeNovo: false, erro: 'Este celular foi desligado. Entre com o CPF.' };
        if (L.agendaSemAcesso) return { ok: false, erro: 'Você não tem acesso à agenda.' };
        L.agendaItens = L.agendaItens || [];
        if (corpo.acao === 'agenda') return { ok: true, itens: L.agendaItens.filter(function (i) { return i.data >= corpo.de && i.data <= corpo.ate; }), tipos: ['Lembrete', 'Compromisso', 'Reunião', 'Visita à obra', 'Dentista'], equipe: [], truncado: !!L.agendaTruncada };
        if (corpo.acao === 'salvarCompromisso') {
          var c = corpo.compromisso || {};
          if (c.horaFim && !c.hora) return { ok: false, erro: 'Para marcar o termino, informe tambem a hora de inicio.' };
          if (L.recusarCompromisso) return { ok: false, erro: L.recusarCompromisso };
          L.agendaItens = L.agendaItens.filter(function (i) { return !c.id || i.id !== c.id; });
          var novo = Object.assign({}, c, { id: c.id || 'C' + (L.agendaItens.length + 1), data: c.inicio, tipo: 'PESSOAL', feita: false, editavel: true, ordem: 0 });
          L.agendaItens.push(novo); return { ok: true, id: novo.id };
        }
        if (corpo.acao === 'excluirCompromisso') { L.agendaItens = L.agendaItens.filter(function (i) { return i.id !== corpo.id; }); return { ok: true }; }
        if (corpo.data > L.hojeAgenda) return { ok: false, erro: 'Nao da para marcar um dia que ainda nao chegou.' };
        var tar = L.agendaItens.filter(function (i) { return i.id === corpo.id && i.data === corpo.data; })[0];
        if (!tar) return { ok: false, erro: 'Esta tarefa nao e sua neste dia.' };
        tar.feita = corpo.feita === true; tar.feitaEm = tar.feita ? '2026-11-05T14:30:00Z' : ''; return { ok: true, feitaEm: tar.feitaEm };
    }
    return { ok: false, erro: 'ação desconhecida' };
  };
  return L;
}

/* ---------- o site do app, servido da cópia ----------
   Todo servidor aberto fica na lista e é fechado no fim, mesmo o de um teste que falhou no meio: um servidor esquecido
   aberto segura o processo, e a publicação ficaria esperando em vez de dizer que falhou (visto em 21/10/2026). */
var SERVIDORES = [];
function servir() {
  var tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
  var srv = http.createServer(function (req, res) {
    var rel = decodeURIComponent(req.url.split('?')[0]); if (rel.endsWith('/')) rel += 'index.html';
    var arq = path.join(RAIZ, rel);
    if (!arq.startsWith(RAIZ) || !fs.existsSync(arq) || fs.statSync(arq).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': tipos[path.extname(arq)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(arq).pipe(res);
  });
  SERVIDORES.push(srv);
  return new Promise(function (ok) { srv.listen(0, '127.0.0.1', function () { ok(srv); }); });
}

/* ---------- abrir o app num celular de teste ---------- */
var navegador, site, base;
async function abrir(L, op) {
  op = op || {};
  var ctx = await navegador.newContext({ viewport: { width: op.largura || 390, height: 800 }, timezoneId: op.fuso || 'America/Sao_Paulo', locale: 'pt-BR',
    serviceWorkers: op.comServiceWorker ? 'allow' : 'block', isMobile: true, hasTouch: true, userAgent: op.ua });
  if (op.antes) await op.antes(ctx);
  if (L) {
    await ctx.route('**/config/login.js', function (r) { r.fulfill({ contentType: 'text/javascript', body: "var ENDERECO_DO_LOGIN = '" + LOGIN + "';" }); });
    // O modo da Operação (config/modo.js): o teste troca a palavra sem mexer no arquivo do repositório.
    /* Sem pedido, os testes rodam no modo antigo (bloco da Operação na casca): é o que eles descrevem. O modo novo do
       repositório tem o teste dele (T74). */
    await ctx.route('**/config/modo.js', function (r) { r.fulfill({ contentType: 'text/javascript', body: "var MODO_DA_OPERACAO = '" + (op.modoOperacao || 'appsscript') + "'; var CAMINHO_DO_CELULAR_DA_OPERACAO = '/operacao/celular';" }); });
    await ctx.route(LOGIN + '*', function (r) {
      var corpo = JSON.parse(r.request().postData() || '{}'), resposta = L.atender(corpo);
      // O relato gravado e a resposta perdida no caminho (casca 1.10): o login atende, e o app não recebe nada.
      if (L.cortarRelato && corpo.acao === 'enviarRelato') return r.abort('failed');
      // A grade que chega como página (a tela de login do Google, um 404 em HTML): não é JSON.
      if (L.paginaNoLugarDaGrade && corpo.acao === 'modulos') return r.fulfill({ status: 200, contentType: 'text/html', body: '<html>Fazer login</html>' });
      setTimeout(function () { r.fulfill({ contentType: 'application/json', body: JSON.stringify(resposta) }).catch(function () { }); }, L.demora || 0);
    });
    await ctx.route('https://modulo.teste.invalid/**', function (r) { r.fulfill({ contentType: 'text/html', body: '<p>módulo</p>' }); });
  }
  if (op.servidor) await rotearServidores(ctx, op.servidor);
  var page = await ctx.newPage();
  if (op.relogio) await page.clock.install({ time: new Date(op.relogio) });
  await page.goto(base + '/index.html');
  await page.waitForSelector('#corpo .cartao');
  return { ctx: ctx, page: page };
}
/* O servidor imitado do bloco de exemplo: anota cada pedido, e pode demorar para responder. O outro endereço é o de
   uma "Nova implantação" feita por engano: se algum pedido chegar lá, a trava do resumo falhou. */
function novoServidor() { return { pedidos: [], noOutro: [], demora: 0 }; }
async function rotearServidores(ctx, S) {
  await ctx.route(SERVIDOR_EXEMPLO + '*', function (r) {
    var corpo = JSON.parse(r.request().postData() || '{}');
    S.pedidos.push(corpo);
    var resposta = S.responder ? S.responder(corpo) : { ok: true };
    setTimeout(function () { r.fulfill({ contentType: 'application/json', body: JSON.stringify(resposta) }).catch(function () { }); }, S.demora);
  });
  await ctx.route(SERVIDOR_OPERACAO + '*', function (r) {
    var corpo = JSON.parse(r.request().postData() || '{}');
    (S.operacao = S.operacao || []).push(corpo);
    var resposta = S.responderOperacao ? S.responderOperacao(corpo) : { ok: true };
    r.fulfill({ contentType: 'application/json', body: JSON.stringify(resposta) }).catch(function () { });
  });
  await ctx.route(SERVIDOR_CONVERSA + '*', function (r) {
    var corpo = JSON.parse(r.request().postData() || '{}');
    (S.conversa = S.conversa || []).push(corpo);
    var resposta = S.responderConversa ? S.responderConversa(corpo) : { ok: true };
    r.fulfill({ contentType: 'application/json', body: JSON.stringify(resposta) }).catch(function () { });
  });
  await ctx.route(SERVIDOR_OUTRO + '*', function (r) { S.noOutro.push(r.request().postData()); r.fulfill({ contentType: 'application/json', body: '{"ok":true}' }); });
}
async function texto(page, sel) { return (await page.textContent(sel || '#corpo')) || ''; }
async function esperarTexto(page, trecho, sel) {
  await page.waitForFunction(function (a) { var el = document.querySelector(a[1] || '#corpo'); return el && el.textContent.indexOf(a[0]) >= 0; }, [trecho, sel], { timeout: 15000 });
}
async function entrarCpf(page, cpf, senha) {
  await page.fill('#cpf', cpf); await page.fill('#senha', senha); await page.click('[data-acao="entrarCpf"]');
}
async function oQueEstaGuardado(page) {
  return page.evaluate(function () {
    return new Promise(function (ok) {
      var r = indexedDB.open('app-compel-casca');
      r.onsuccess = function () {
        var t = r.result.transaction('kv'), st = t.objectStore('kv'), saida = {};
        var c = st.openCursor();
        c.onsuccess = function () { var x = c.result; if (x) { saida[x.key] = x.value; x.continue(); } else ok(JSON.stringify(saida) + JSON.stringify(Object.assign({}, localStorage)) + JSON.stringify(Object.assign({}, sessionStorage))); };
      };
    });
  });
}
function afirmar(cond, msg) { if (!cond) throw new Error(msg); }

/* Uma pessoa com módulos na ordem da ORDEM da MODULOS (que não é a alfabética, de propósito). */
/* O código PRODUCAO, e não OPERACAO, de propósito (27/10/2026): desde que a Operação é um bloco de verdade no repositório,
   um módulo OPERACAO aqui mudaria o Início de todo teste (o acesso rápido dela). O bloco é provado no T46. */
var MODULOS_DA_ANA = [
  { modulo: 'TREINAMENTO', nome: 'Treinamentos', url: 'https://modulo.teste.invalid/treino', perfil: 'ALUNO', liberado: true },
  { modulo: 'PRODUCAO', nome: 'Operação', url: 'https://modulo.teste.invalid/operacao', perfil: 'ENCARREGADO', liberado: true },
  { modulo: 'FINANCEIRO', nome: 'Financeiro', url: 'https://modulo.teste.invalid/fin', perfil: 'CONSULTA', liberado: false, motivo: 'Complete seu cadastro para liberar' },
  { modulo: 'GESTAO_A_VISTA', nome: 'Gestão à Vista', url: '', perfil: 'CONSULTA', liberado: true },
  // A célula com uma quebra de linha no meio (carta nº 11 do Núcleo): o trim do Núcleo não a tira.
  { modulo: 'BENEFICIOS', nome: 'Benefícios', url: 'https://modulo.teste.invalid/bene\nficios', perfil: 'CONSULTA', liberado: true }
];
var MODULO_EXEMPLO = { modulo: 'EXEMPLO', nome: 'Exemplo', url: SERVIDOR_EXEMPLO, perfil: 'ELETRICISTA', liberado: true };
function anaComExemplo(url) {
  return loginComAna({ modulos: MODULOS_DA_ANA.concat([Object.assign({}, MODULO_EXEMPLO, { url: url || SERVIDOR_EXEMPLO })]) });
}
/* Entra, abre o bloco pelo cartão do Início e espera a tela dele. */
async function entrarNoExemplo(a, x) {
  await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana');
  await a.page.click('#modulos .n-modulo[data-i="5"]');
  await a.page.waitForURL(/\/blocos\/exemplo\/index\.html$/);
  await a.page.waitForSelector('#anotar');
}
/* Para os testes do endereço que não bate: com o endereço guardado que o resumo não reconhece, o cartão NÃO abre mais o bloco (a
   tela some e o cartão abre o sistema, 30/11/2026). A trava que impede o envio continua valendo se alguém abrir a página do bloco
   direto, e é isso que estes testes provam: então entram pela página, sem passar pelo cartão. */
async function entrarNoExemploPelaPagina(a, x) {
  await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana');
  await a.page.goto(base + '/blocos/exemplo/index.html'); await a.page.waitForSelector('#anotar');
}
async function anotar(a, txt) {
  await a.page.fill('#texto', txt); await a.page.click('#anotar');
  await a.page.waitForFunction(function () { return document.getElementById('resultado').textContent; });
  return a.page.textContent('#resultado');
}
function loginComAna(dados) {
  var L = novoLogin();
  var cpf = L.criar('Ana Teste Exemplo', Object.assign({ senha: 'senha-da-ana', fuso: 'America/Campo_Grande', matricula: '99901', modulos: MODULOS_DA_ANA }, dados || {}));
  return { L: L, cpf: cpf };
}

/* ---------- o "Gastei do meu bolso" (T99 a T104) ---------- */
var FIN_ADMIN = { modulo: 'FINANCEIRO', nome: 'Prestar contas', url: SERVIDOR_EXEMPLO, perfil: 'ADMIN', liberado: true };
function centavos(v) { return v ? Math.round(Number(String(v).replace(/\./g, '').replace(',', '.')) * 100) : 0; }
function emReais(c) { return (c / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
function preencher(d, valor) { d.valor = valor; d.fornecedor = d.fornecedor || 'Loja Exemplo'; d.idClassificacao = d.idClassificacao || 'CXC001'; return d; }
/* A lista do servidor, com as mesmas respostas do reembolso_do_app do Financeiro. */
function novoBolso(op) {
  var M = { itens: [], recibos: [], marcas: {}, salvoEm: 1, enviados: 0, perdidas: 0, repetidasNaFila: 0, perderResposta: 0, recusarTudo: '', recusarFoto: '', contaMudou: false };
  function item(id, d) { return Object.assign({ id: id, valor: '', dataDespesa: '2026-12-20', fornecedor: '', idClassificacao: '', descricao: '', tipoDocumento: 'CUPOM', numDocumento: '', fotos: ['a-' + id], lidoPorIa: false, conferido: false }, d || {}); }
  for (var i = 1; i <= (op.itens || 0); i++) M.itens.push(item('d-' + i, { fotos: ['a-igual'] }));
  if (op.aprovada) {
    M.itens = [item('d-1', { fornecedor: 'Restaurante Exemplo', valor: '64,90', idClassificacao: 'CXC002' }), item('d-2', { fornecedor: 'Posto Exemplo', valor: '90,00', idClassificacao: 'CXC001' }), item('d-3', { fornecedor: 'Papelaria Exemplo', valor: '42,50' }), item('d-4'),
      item('d-5', { recibo: 'r-1', fornecedor: 'Mercado Exemplo', valor: '50,00', idClassificacao: 'CXC002' }), item('d-6', { recibo: 'r-1', fornecedor: 'Farmácia Exemplo', valor: '32,00', idClassificacao: 'CXC002' }),
      item('d-7', { recibo: 'r-1', fornecedor: 'Padaria Exemplo', valor: '30,00', idClassificacao: 'CXC002' })];
    M.recibos = [{ id: 'r-1', valor: '120,00', dataDespesa: '2026-12-20', fotos: ['a-r'] }];
  }
  function lista() {
    var faltam = 0, total = 0;
    var ds = M.itens.map(function (d) {
      var f = []; if (!d.valor) f.push('valor'); if (!d.fornecedor) f.push('onde foi'); if (!d.idClassificacao) f.push('classificação');
      if (f.length) faltam++; total += centavos(d.valor); return Object.assign({}, d, { faltas: f });
    });
    var rs = M.recibos.map(function (r) {
      var meus = M.itens.filter(function (d) { return d.recibo === r.id; }), soma = meus.reduce(function (t, d) { return t + centavos(d.valor); }, 0), dif = centavos(r.valor) - soma, f = [];
      if (!r.valor) f.push('valor do recibo'); if (r.valor && dif < 0) f.push('acertar R$ ' + emReais(-dif) + ' que os comprovantes têm a mais');
      if (f.length) faltam++;
      return Object.assign({}, r, { faltas: f, comprovantes: meus.length, soma: emReais(soma), diferenca: emReais(Math.abs(dif)), sentido: dif > 0 ? 1 : dif < 0 ? -1 : 0 });
    });
    return { ok: true, salvoEm: '2026-12-23T10:00:' + String(10 + M.salvoEm) + '.000Z', total: emReais(total), faltam: faltam, despesas: ds, recibos: rs, repetidas: op.itens === 2 && M.itens.length === 2 ? [[1, 2]] : [] };
  }
  M.responder = function (c) {
    if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'sf-1', valeAte: Date.now() + 6 * 36e5 };
    if (op.fechada) return { ok: false, codigo: 'TELA_EM_AJUSTE', erro: 'Esta parte abre pelo Financeiro.' };
    if (c.acao === 'reembolso') return Object.assign(lista(), { maximo: 40, escolheBase: false, idBase: 'B1', bases: [], bancos: [{ codigo: '001', texto: '001 Banco Exemplo' }],
      classificacoes: [{ id: 'CXC001', nome: 'Combustível', grupo: '', dica: '' }, { id: 'CXC002', nome: 'Alimentação', grupo: '', dica: '' }], conta: { texto: 'Banco Exemplo, conta terminada em 21', forma: 'DEPOSITO' } });
    if (c.acao === 'reembolsoFoto') {
      if (M.recusarTudo) return { ok: false, ocupado: true, erro: M.recusarTudo };
      if (M.recusarFoto) return { ok: false, fotoRecusada: true, erro: M.recusarFoto };
      if (M.marcas[c.foto]) { M.repetidasNaFila++; return Object.assign(lista(), { jaTinha: true }); }
      M.marcas[c.foto] = true; M.salvoEm++;
      if (c.papel) {
        var r = M.recibos.filter(function (y) { return y.id === c.recibo; })[0];
        if (!r) M.recibos.push(r = { id: c.recibo, valor: '', dataDespesa: '', fotos: [] });
        r.fotos = ['a-' + c.foto];
      } else M.itens.push(item(c.foto, M.recibos.some(function (y) { return y.id === c.recibo; }) ? { recibo: c.recibo } : {}));
      return c.papel ? lista() : Object.assign(lista(), { despesa: c.foto });
    }
    if (c.acao === 'reembolsoMudar') {
      var d = M.itens.filter(function (y) { return y.id === c.despesa; })[0];
      if (!d) return { ok: false, codigo: 'DESPESA_MUDOU', erro: 'Esta despesa não está mais na lista.', emAndamento: lista() };
      ['valor', 'dataDespesa', 'fornecedor', 'idClassificacao', 'descricao', 'tipoDocumento', 'numDocumento', 'conferido'].forEach(function (k) { if (k in c) d[k] = c[k]; });
      M.salvoEm++; return lista();
    }
    if (c.acao === 'reembolsoRecibo') {
      var q = M.recibos.filter(function (y) { return y.id === c.recibo; })[0];
      if (!q) M.recibos.push(q = { id: c.recibo, valor: '', dataDespesa: '', fotos: [] });
      if ('valor' in c) q.valor = c.valor;
      M.salvoEm++; return lista();
    }
    if (c.acao === 'reembolsoVerFoto') return { ok: true, tipo: 'image/png', dados: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' };
    if (c.acao === 'enviarReembolso') {
      if (c.salvoEm !== lista().salvoEm) return { ok: false, codigo: 'REEMBOLSO_MUDOU', erro: 'O reembolso mudou em outra tela.', emAndamento: lista() };
      if (M.contaMudou && !c.contaConferida) return { ok: false, codigo: 'CONTA_DIFERENTE', erro: 'Confira a conta.', contas: [{ titulo: 'Conta deste pedido', de: 'Último pedido', linhas: [{ campo: 'Conta', antes: '•••21', agora: '•••34', mudou: true }] }] };
      M.enviados++; return { ok: true, id: 'CX-9', total: '99,00', proximoPasso: 'O Financeiro vai conferir.' };
    }
    return { ok: true };
  };
  return M;
}
async function abrirOBolso(op) {
  var S = novoServidor(), M = novoBolso(op || {}), x = loginComAna({ modulos: [FIN_ADMIN] }), a = await abrir(x.L, { servidor: S }), p = a.page;
  S.responder = M.responder;
  // A resposta perdida: o servidor grava, e o celular só vê a queda.
  await a.ctx.route(SERVIDOR_EXEMPLO + '*', function (r) {
    var c = JSON.parse(r.request().postData() || '{}');
    if (c.acao !== 'reembolsoFoto' || !M.perderResposta) return r.fallback();
    M.perderResposta--; M.perdidas++; M.responder(c); r.abort('failed');
  });
  await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
  await p.click('#atalhos [data-atalho="reembolso-app"]'); await p.waitForURL(/\/blocos\/financeiro\/index\.html#ctx=/); await esperarTexto(p, 'Gastei do meu bolso');
  if (!(op && op.fechada)) await p.waitForSelector('[data-acao="bolsoCamera"]');
  return { a: a, p: p, S: S, M: M };
}
/* Pelo mesmo caminho do botão: o arquivo que a câmera devolve chega a guardarFotos. */
async function fotografar(p, n) {
  await p.evaluate(async function (n) {
    var l = [];
    for (var i = 0; i < n; i++) {
      var c = document.createElement('canvas'); c.width = 60 + i; c.height = 80; c.getContext('2d').fillRect(0, 0, 30, 30 + i);
      l.push(new File([await new Promise(function (ok) { c.toBlob(ok, 'image/jpeg'); })], 'f.jpg', { type: 'image/jpeg' }));
    }
    window.guardou = guardarFotos(l); await new Promise(function (ok) { (function ver() { B.guardando ? setTimeout(ver, 20) : ok(); })(); });
  }, n);
}
function naFila(p) { return p.evaluate(function () { return FIN_BANCO.listar('fotos').then(function (l) { return l.map(function (f) { return f.id; }); }); }); }
async function capturar(p, nome) {
  for (var larg of [375, 1280]) { await p.setViewportSize({ width: larg, height: 800 }); await p.screenshot({ path: process.env.CAPTURA + '_' + nome + '_' + larg + '.png', fullPage: true }); }
}

/* ---------- os testes ---------- */
var TESTES = {
  T01_sem_endereco_ninguem_entra: async function () {
    var a = await abrir(null);
    await esperarTexto(a.page, 'ainda não está ligado ao login');
    afirmar(await a.page.isDisabled('[data-acao="entrarCpf"]'), 'o botão Entrar devia estar desligado sem o endereço do login');
    await a.ctx.close();
  },
  T02_entrar_com_cpf_e_a_ordem_dos_modulos: async function () {
    var x = loginComAna(), a = await abrir(x.L);
    await entrarCpf(a.page, formatado(x.cpf), 'senha-da-ana');
    await esperarTexto(a.page, 'Olá, Ana');
    var nomes = await a.page.$$eval('#modulos .n-modulo .n-nome', function (bs) { return bs.map(function (b) { return b.textContent; }); });
    afirmar(nomes.join('|') === 'Treinamentos|Operação|Financeiro|Gestão à Vista|Benefícios', 'a ordem dos módulos tem de ser a do login, e veio ' + nomes.join('|'));
    afirmar(await a.page.isDisabled('#modulos .n-modulo[data-i="2"]'), 'o módulo não liberado devia estar apagado');
    afirmar((await texto(a.page, '#modulos .n-modulo[data-i="2"]')).indexOf('Complete seu cadastro') >= 0, 'o motivo do módulo não liberado não apareceu');
    afirmar((await texto(a.page, '#modulos .n-modulo[data-i="3"]')).indexOf('Em breve') >= 0, 'o módulo sem endereço devia dizer "Em breve"');
    afirmar(await a.page.isDisabled('#modulos .n-modulo[data-i="4"]'), 'o endereço com quebra de linha não pode abrir');
    afirmar((await texto(a.page, '#modulos .n-modulo[data-i="4"]')).indexOf('com defeito na planilha') >= 0, 'o cartão devia dizer que a célula está com defeito');
    afirmar((await texto(a.page, '#codigo')) === 'APP-05', 'o código da tela do Início');
    await a.ctx.close();
  },
  T03_nenhum_cpf_guardado_nem_na_tela: async function () {
    var x = loginComAna(), a = await abrir(x.L);
    await entrarCpf(a.page, x.cpf, 'senha-da-ana');
    await esperarTexto(a.page, 'Olá, Ana');
    await a.page.click('[data-aba="perfil"]'); await esperarTexto(a.page, 'Matrícula');
    var guardado = await oQueEstaGuardado(a.page), tela = await a.page.textContent('body');
    [x.cpf, formatado(x.cpf)].forEach(function (c) {
      afirmar(guardado.indexOf(c) < 0, 'o CPF ficou guardado no celular');
      afirmar(tela.indexOf(c) < 0, 'o CPF apareceu na tela');
    });
    afirmar(guardado.indexOf('senha-da-ana') < 0, 'a senha ficou guardada no celular');
    await a.ctx.close();
  },
  T04_quem_ja_entrou_toca_no_nome_e_o_cpf_nao_vai: async function () {
    var x = loginComAna(), a = await abrir(x.L);
    await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana');
    await a.page.click('[data-aba="perfil"]'); await a.page.click('[data-acao="sair"]');
    await esperarTexto(a.page, 'Já entraram neste celular');
    await a.page.click('[data-acao="escolher"][data-chave]:not([data-chave=""])');
    await a.page.fill('#senha', 'senha-da-ana'); await a.page.click('[data-acao="entrarEscolhida"]');
    await esperarTexto(a.page, 'Olá, Ana');
    var ultimo = x.L.pedidos.filter(function (p) { return p.acao === 'entrar'; }).pop();
    afirmar(!ultimo.cpf && ultimo.sessao, 'a entrada pelo nome devia mandar a sessão do aparelho, e não o CPF');
    await a.ctx.close();
  },
  T05_sem_sinal_entra_pelo_verificador_e_trava: async function () {
    var x = loginComAna(), a = await abrir(x.L);
    await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana');
    await a.page.click('[data-aba="perfil"]'); await a.page.click('[data-acao="sair"]');
    await a.ctx.setOffline(true);
    var antes = x.L.pedidos.length;
    await a.page.click('[data-acao="escolher"][data-chave]:not([data-chave=""])');
    await a.page.fill('#senha', 'errada'); await a.page.click('[data-acao="entrarEscolhida"]');
    await esperarTexto(a.page, '1 de 5, sem sinal');
    for (var i = 2; i <= 5; i++) { await a.page.fill('#senha', 'errada'); await a.page.click('[data-acao="entrarEscolhida"]'); await a.page.waitForSelector('#erro'); }
    await esperarTexto(a.page, 'espere 30 minutos');
    await a.page.fill('#senha', 'senha-da-ana'); await a.page.click('[data-acao="entrarEscolhida"]');
    await esperarTexto(a.page, 'Muitas senhas erradas sem sinal');
    afirmar(x.L.pedidos.length === antes, 'sem sinal, nada podia ir ao login');
    await a.ctx.close();
    // Outro celular, a mesma pessoa: a senha certa sem sinal entra.
    var b = await abrir(x.L);
    await entrarCpf(b.page, x.cpf, 'senha-da-ana'); await esperarTexto(b.page, 'Olá, Ana');
    await b.page.click('[data-aba="perfil"]'); await b.page.click('[data-acao="sair"]');
    await b.ctx.setOffline(true);
    await b.page.click('[data-acao="escolher"][data-chave]:not([data-chave=""])');
    await b.page.fill('#senha', 'senha-da-ana'); await b.page.click('[data-acao="entrarEscolhida"]');
    await esperarTexto(b.page, 'Entrou sem sinal');
    await b.ctx.close();
  },
  T06_login_sem_responder_e_sem_sinal_e_nunca_senha_errada: async function () {
    var x = loginComAna(), a = await abrir(x.L);
    await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana');
    await a.page.click('[data-aba="perfil"]'); await a.page.click('[data-acao="sair"]');
    x.L.fora = true;
    await a.page.click('[data-acao="escolher"][data-chave]:not([data-chave=""])');
    await a.page.fill('#senha', 'senha-da-ana'); await a.page.click('[data-acao="entrarEscolhida"]');
    await esperarTexto(a.page, 'Entrou sem sinal');
    await a.ctx.close();
    // Quem nunca entrou neste celular, com o login sem responder: a mensagem é de sinal, nunca "senha errada".
    var b = await abrir(x.L);
    await entrarCpf(b.page, x.cpf, 'senha-da-ana');
    await esperarTexto(b.page, 'primeira entrada de cada pessoa neste celular precisa de sinal');
    afirmar((await texto(b.page)).indexOf('não conferem') < 0, 'o login sem responder virou "senha errada"');
    await b.ctx.close();
  },
  T07_cpf_invalido_e_senha_errada_com_sinal: async function () {
    var x = loginComAna(), a = await abrir(x.L);
    var errado = x.cpf.slice(0, 10) + String((+x.cpf[10] + 1) % 10);
    await entrarCpf(a.page, errado, 'senha-da-ana');
    await esperarTexto(a.page, 'Confira o CPF');
    afirmar((await a.page.inputValue('#cpf')).replace(/\D/g, '') === errado, 'o CPF digitado devia continuar no campo depois do erro');
    // Desde a 1.18.0 o app pergunta ao abrir se o login pede matrícula (sem CPF); o que não pode sair é o CPF errado.
    afirmar(x.L.pedidos.every(function (q) { return q.acao === 'loginPedeMatricula' && !q.cpf; }), 'CPF que não fecha não vai ao login');
    await entrarCpf(a.page, x.cpf, 'outra');
    await esperarTexto(a.page, 'CPF ou senha não conferem');
    afirmar((await oQueEstaGuardado(a.page)).indexOf('"pessoas":{}') >= 0 || (await oQueEstaGuardado(a.page)).indexOf('"pessoas"') < 0, 'senha errada não guarda ninguém');
    await a.ctx.close();
  },
  T08_a_entrada_vale_ate_o_fim_do_dia_no_fuso_da_base: async function () {
    // Ana é de Campo Grande (UTC−4). O celular está no horário de Brasília. Ela entra às 22h30 de Brasília.
    var x = loginComAna(), a = await abrir(x.L, { relogio: '2026-10-21T22:30:00-03:00' });
    await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana');
    // 00h30 de Brasília = 23h30 em Campo Grande: ainda é o dia dela.
    await a.page.clock.setSystemTime(new Date('2026-10-22T00:30:00-03:00'));
    await a.page.click('[data-aba="perfil"]'); await esperarTexto(a.page, 'Matrícula');
    // O quadro "Como está este celular" (1.23.0) termina de conferir e redesenha: espera-se ele antes de mexer no relógio,
    // senão o redesenho cai depois das 00h10 e já mostra a entrada antes do toque no Início.
    await a.page.waitForFunction(function () { var s = document.getElementById('saude'); return s && s.textContent.indexOf('Conferindo') < 0; });
    // 01h10 de Brasília = 00h10 em Campo Grande: o dia dela acabou.
    await a.page.clock.setSystemTime(new Date('2026-10-22T01:10:00-03:00'));
    await a.page.click('[data-aba="inicio"]');
    await esperarTexto(a.page, 'Senha de Ana');
    await a.ctx.close();
    // A mesma conta para quem é de São Paulo: às 00h30 de Brasília o dia já acabou.
    var y = loginComAna({ fuso: 'America/Sao_Paulo' }), b = await abrir(y.L, { relogio: '2026-10-21T22:30:00-03:00' });
    await entrarCpf(b.page, y.cpf, 'senha-da-ana'); await esperarTexto(b.page, 'Olá, Ana');
    await b.page.clock.setSystemTime(new Date('2026-10-22T00:30:00-03:00'));
    await b.page.click('[data-aba="perfil"]');
    await esperarTexto(b.page, 'Senha de Ana');
    await b.ctx.close();
  },
  T09_primeiro_acesso_cria_a_senha_e_entra: async function () {
    var L = novoLogin(), cpf = L.criar('Bruno Teste Exemplo', { modulos: MODULOS_DA_ANA.slice(0, 1) }), a = await abrir(L);
    await entrarCpf(a.page, cpf, 'qualquer');
    await esperarTexto(a.page, 'ainda não tem senha');
    afirmar((await texto(a.page, '#codigo')) === 'APP-02', 'sem senha, o app devia ir para o primeiro acesso');
    await a.page.fill('#cpf', cpf); await a.page.fill('#email', 'bruno@exemplo.invalid');
    await a.page.fill('#senha', 'nova-do-bruno'); await a.page.fill('#senha2', 'nova-do-bruno');
    await a.page.click('[data-acao="criarSenha"]');
    await esperarTexto(a.page, 'Olá, Bruno');
    afirmar(L.pessoas[cpf].email === 'bruno@exemplo.invalid', 'o e-mail digitado devia ir ao login');
    await a.ctx.close();
  },
  T10_senha_temporaria_pede_a_troca_e_nada_fica_antes: async function () {
    var L = novoLogin(), cpf = L.criar('Carla Teste Exemplo', { senha: 'temp-123', temporaria: true, modulos: MODULOS_DA_ANA.slice(0, 1) }), a = await abrir(L);
    await entrarCpf(a.page, cpf, 'temp-123');
    await esperarTexto(a.page, 'senha temporária');
    afirmar((await texto(a.page, '#codigo')) === 'APP-03', 'a senha temporária devia levar à troca');
    // Espera o tempo de uma conta do verificador (100 mil voltas): o que fosse guardado já estaria lá.
    await a.page.waitForTimeout(1500);
    afirmar((await oQueEstaGuardado(a.page)).indexOf('Carla') < 0, 'com a senha temporária, nada da pessoa podia ficar guardado');
    await a.page.fill('#senha', 'minha-da-carla'); await a.page.fill('#senha2', 'minha-da-carla');
    await a.page.click('[data-acao="trocarSenha"]');
    await esperarTexto(a.page, 'Olá, Carla');
    afirmar(L.pessoas[cpf].senha === 'minha-da-carla', 'a senha nova devia ir ao login');
    await a.ctx.close();
  },
  T11_esqueci_a_senha: async function () {
    var x = loginComAna(), a = await abrir(x.L);
    await a.page.click('[data-acao="irEsqueci"]');
    await a.page.fill('#cpf', x.cpf); await a.page.click('[data-acao="esqueciSenha"]');
    await esperarTexto(a.page, 'senha temporária para o e-mail');
    afirmar((await texto(a.page, '#codigo')) === 'APP-01', 'depois do pedido, a volta é para a entrada');
    await a.ctx.close();
  },
  T12_avisos_de_30_dias_e_o_novo: async function () {
    var x = loginComAna({ fuso: 'America/Sao_Paulo' });
    x.L.comunicacoes = [
      { id: 'a', titulo: 'Aviso de hoje', data: '2026-10-21', categoria: 'Segurança', proporcao: '4:5' },
      { id: 'b', titulo: 'Aviso de 40 dias', data: isoMenosDias('2026-10-21T12:00:00Z', 40) },
      { id: 'c', titulo: 'Aviso de 10 dias', data: isoMenosDias('2026-10-21T12:00:00Z', 10) },
      { id: 'd', titulo: 'Aviso do futuro', data: '2026-11-30' }
    ];
    var a = await abrir(x.L, { relogio: '2026-10-21T10:00:00-03:00' });
    await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana');
    await esperarTexto(a.page, 'Há 2 avisos novos');
    afirmar((await texto(a.page, '#bolinha')) === '2', 'a aba Avisos devia mostrar 2');
    await a.page.click('[data-aba="avisos"]');
    await a.page.waitForSelector('#listaAvisos');
    var titulos = await a.page.$$eval('#listaAvisos .aviso-item .app-titulo', function (bs) { return bs.map(function (b) { return b.textContent; }); });
    afirmar(titulos.join('|') === 'Aviso de hoje|Aviso de 10 dias', 'os avisos da janela de 30 dias, do mais novo para o mais velho; veio ' + titulos.join('|'));
    afirmar((await a.page.$$('#listaAvisos .app-novo')).length === 2, 'na primeira visita, os dois são novos');
    await a.page.click('[data-aba="inicio"]');
    afirmar(await a.page.isHidden('#bolinha'), 'depois de ver, a bolinha some');
    await a.page.click('[data-aba="avisos"]'); await a.page.waitForSelector('#listaAvisos');
    afirmar((await a.page.$$('#listaAvisos .app-novo')).length === 0, 'na segunda visita, nenhum é novo');
    var guardado = await oQueEstaGuardado(a.page);
    afirmar(guardado.indexOf('Aviso de hoje') < 0, 'o conteúdo dos avisos não fica guardado no celular');
    await a.ctx.close();
  },
  T13_o_token_e_pedido_no_toque_e_nao_fica: async function () {
    var x = loginComAna(), a = await abrir(x.L);
    await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana');
    afirmar(!x.L.pedidos.some(function (p) { return p.acao === 'token'; }), 'nenhum token antes do toque');
    var aguardar = a.ctx.waitForEvent('page');
    await a.page.click('#modulos .n-modulo[data-i="0"]');
    var janela = await aguardar;
    await janela.waitForURL(/modulo\.teste\.invalid\/treino\?t=tok-/);
    var pedido = x.L.pedidos.filter(function (p) { return p.acao === 'token'; }).pop();
    afirmar(pedido && pedido.modulo === 'TREINAMENTO' && !pedido.cpf, 'o token é pedido pela sessão, com o módulo');
    var token = new URL(janela.url()).searchParams.get('t');
    afirmar((await oQueEstaGuardado(a.page)).indexOf(token) < 0, 'o token não pode ficar guardado');
    await a.ctx.close();
  },
  T14_nenhuma_tela_passa_da_largura_do_celular: async function () {
    for (var largura of [360, 412]) {
      var x = loginComAna(); x.L.comunicacoes = [{ id: 'a', titulo: 'Um aviso com um título bem comprido para ver se quebra a linha direito', data: '2026-10-21', categoria: 'Comunicação interna' }];
      var a = await abrir(x.L, { largura: largura, relogio: '2026-10-21T10:00:00-03:00' });
      var conferir = async function (nome) {
        var passa = await a.page.evaluate(function () { return document.documentElement.scrollWidth - document.documentElement.clientWidth; });
        afirmar(passa <= 0, 'a tela ' + nome + ' passa ' + passa + ' px da largura de ' + largura);
      };
      await a.page.click('[data-acao="ajuda"]:visible'); await conferir('Entrar com a ajuda aberta');
      await a.page.click('[data-acao="irPrimeiro"]'); await conferir('Primeiro acesso');
      await a.page.click('[data-acao="irEntrar"]'); await a.page.click('[data-acao="irEsqueci"]'); await conferir('Esqueci a senha');
      await a.page.click('[data-acao="irEntrar"]');
      await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana'); await conferir('Início');
      await a.page.click('[data-aba="avisos"]'); await a.page.waitForSelector('#listaAvisos'); await conferir('Avisos');
      await a.page.click('[data-aba="envio"]'); await a.page.waitForSelector('.app-envio'); await conferir('Envio');
      await a.page.click('[data-aba="perfil"]'); await conferir('Perfil');
      await a.page.click('[data-acao="sair"]'); await conferir('Entrar com a lista de quem já entrou');
      await a.ctx.close();
    }
  },
  T15_toda_tela_tem_ajuda: async function () {
    var x = loginComAna(), a = await abrir(x.L);
    var conferir = async function (nome) {
      await a.page.click('[data-acao="ajuda"]:visible');
      var t = await a.page.textContent('#textoAjuda').catch(function () { return ''; });
      afirmar(t && t.length > 40, 'a tela ' + nome + ' não tem ajuda');
    };
    await conferir('Entrar');
    await a.page.click('[data-acao="irPrimeiro"]'); await conferir('Primeiro acesso');
    await a.page.click('[data-acao="irEntrar"]'); await a.page.click('[data-acao="irEsqueci"]'); await conferir('Esqueci a senha');
    await a.page.click('[data-acao="irEntrar"]');
    await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana'); await conferir('Início');
    await a.page.click('[data-aba="avisos"]'); await conferir('Avisos');
    await a.page.click('[data-aba="envio"]'); await conferir('Envio');
    await a.page.click('[data-aba="perfil"]'); await conferir('Perfil');
    await a.ctx.close();
  },
  T16_abre_sem_sinal_depois_de_aberto_uma_vez: async function () {
    // "Sem rede" aqui é o site fora do ar de verdade: o setOffline do Chromium não alcança o que o service worker busca
    // (medido em 21/10/2026: com a página fora da lista do service worker, o teste passava do mesmo jeito).
    var proprio = await servir(), endereco = 'http://127.0.0.1:' + proprio.address().port;
    var ctx = await navegador.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: 'allow' });
    var page = await ctx.newPage();
    await page.goto(endereco + '/index.html');
    await page.evaluate(function () { return navigator.serviceWorker.ready; });
    await page.reload();
    afirmar(await page.evaluate(function () { return !!navigator.serviceWorker.controller; }), 'o service worker não assumiu a página');
    proprio.closeAllConnections(); await new Promise(function (ok) { proprio.close(ok); });
    await ctx.setOffline(true);
    await page.reload();
    await esperarTexto(page, 'Entrar');
    afirmar((await texto(page, '#sinal')) === 'Sem sinal', 'sem rede, o topo devia dizer "Sem sinal"');
    // O visual do Portal sem sinal: as fontes e a marca vêm do próprio app, e não da internet.
    var visual = await page.evaluate(async function () {
      await document.fonts.ready;
      // check() sozinho devolve "sim" quando a fonte nem foi declarada. O que prova é pedir a face e vê-la chegar:
      // sem rede, ela só chega se o app a guardou.
      var carregar = function (f) { return document.fonts.load(f).then(function (l) { return l.length > 0 && l.every(function (x) { return x.status === 'loaded'; }); }, function () { return false; }); };
      var r = await Promise.all([carregar('16px Inter'), carregar('700 20px "Josefin Sans"'), carregar('600 16px "Barlow Condensed"')]);
      return { inter: r[0], josefin: r[1], barlow: r[2],
               marca: !!document.querySelector('symbol#marca-quadrada') && document.querySelector('.login-marca svg use') !== null };
    });
    afirmar(visual.inter && visual.josefin && visual.barlow, 'sem sinal, as fontes do Portal não carregaram: ' + JSON.stringify(visual));
    afirmar(visual.marca, 'sem sinal, a marca da Compel não apareceu');
    await ctx.close();
  },
  T18_o_visual_e_o_do_portal: async function () {
    // As peças que fazem a tela ser a do Portal: a folha do Núcleo, a marca oficial e as três fontes.
    var x = loginComAna(), a = await abrir(x.L);
    var entrada = await a.page.evaluate(async function () {
      await document.fonts.ready;
      var m = document.querySelector('.moldura'), cs = m && getComputedStyle(m);
      // A marca tem de DESENHAR, e não só estar pedida: um <use> que aponta para um símbolo que não existe fica vazio,
      // sem erro nenhum. A largura do que foi desenhado é a prova.
      var uso = document.querySelector('.login-marca svg.logo-oficial use[href="#marca-quadrada"]');
      return { moldura: cs ? cs.borderTopColor : '', marca: !!uso && uso.getBBox().width > 0,
               fonte: getComputedStyle(document.body).fontFamily,
               inter: await document.fonts.load('16px Inter').then(function (l) { return l.length > 0 && l[0].status === 'loaded'; }) };
    });
    afirmar(entrada.moldura === 'rgb(237, 28, 36)', 'a moldura da entrada devia ser o vermelho da marca (#ED1C24), e veio ' + entrada.moldura);
    afirmar(entrada.marca, 'a entrada devia ter a marca quadrada oficial');
    afirmar(/Inter/.test(entrada.fonte) && entrada.inter, 'o texto devia estar na Inter, carregada do próprio app');
    await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana');
    var dentro = await a.page.evaluate(function () {
      var t = document.getElementById('topo');
      var uso = t.querySelector('use[href="#marca-horizontal"]');
      return { barra: getComputedStyle(t).backgroundColor, marca: !!uso && uso.getBBox().width > 0, cartoes: document.querySelectorAll('.n-grade .n-modulo').length };
    });
    afirmar(dentro.barra === 'rgb(35, 31, 32)', 'a barra de cima devia ser a grafite do Portal, e veio ' + dentro.barra);
    afirmar(dentro.marca, 'a barra devia ter a marca horizontal oficial');
    afirmar(dentro.cartoes === 5, 'os sistemas deviam ser os cartões .n-modulo do Portal');
    await a.ctx.close();
  },
  T19_nenhum_texto_no_vermelho_da_marca: async function () {
    // O #ED1C24 é o vermelho da marca e reprova como cor de texto (4,38:1 sobre branco; carta nº 12 do Núcleo,
    // 21/10/2026). Texto vermelho é o --vermelho-forte, #B2101F. Este teste olha a cor de todo texto visível.
    var x = loginComAna(); x.L.comunicacoes = [{ id: 'a', titulo: 'Um aviso', data: '2026-10-21', categoria: 'Segurança', link: 'https://modulo.teste.invalid/aviso' }];
    var a = await abrir(x.L, { relogio: '2026-10-21T10:00:00-03:00' }), achados = [];
    var conferir = async function (nome) {
      var r = await a.page.evaluate(function () {
        var ruins = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (w.nextNode()) {
          var n = w.currentNode, el = n.parentElement;
          if (!n.textContent.trim() || !el || !el.getClientRects().length) continue;
          if (getComputedStyle(el).color === 'rgb(237, 28, 36)') ruins.push(n.textContent.trim().slice(0, 40));
        }
        return ruins;
      });
      r.forEach(function (t) { achados.push(nome + ': "' + t + '"'); });
    };
    await a.page.fill('#cpf', '123'); await a.page.click('[data-acao="entrarCpf"]'); await a.page.waitForSelector('#erro');
    await a.page.click('[data-acao="ajuda"]:visible'); await conferir('Entrar (com erro e ajuda)');
    await a.page.click('[data-acao="irPrimeiro"]'); await conferir('Primeiro acesso');
    await a.page.click('[data-acao="irEntrar"]');
    await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana');
    await a.page.click('[data-acao="ajuda"]:visible'); await conferir('Início');
    await a.page.click('[data-aba="avisos"]'); await a.page.waitForSelector('#listaAvisos'); await conferir('Avisos');
    await a.page.click('[data-aba="envio"]'); await a.page.waitForSelector('.app-envio'); await conferir('Envio');
    await a.page.click('[data-aba="perfil"]'); await conferir('Perfil');
    afirmar(!achados.length, 'texto no vermelho da marca (#ED1C24): ' + achados.join('; '));
    await a.ctx.close();
  },
  /* ---------- os blocos (21/10/2026): o bloco de exemplo, só na cópia do site da bateria ---------- */
  T20_o_bloco_abre_pelo_inicio_e_recebe_a_pessoa_sem_cpf: async function () {
    var x = anaComExemplo(), a = await abrir(x.L, { servidor: novoServidor() });
    await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana');
    afirmar((await texto(a.page, '#modulos .n-modulo[data-i="5"]')).indexOf('funciona sem sinal') >= 0, 'o cartão do bloco do celular devia dizer que funciona sem sinal');
    await a.page.click('#modulos .n-modulo[data-i="5"]');
    await a.page.waitForURL(/\/blocos\/exemplo\/index\.html$/); await esperarTexto(a.page, 'Olá, Ana');
    var p = await a.page.evaluate(function () { return window.PESSOA_DO_BLOCO; }), j = JSON.stringify(p);
    afirmar(Object.keys(p).sort().join(',') === 'bases,funcao,fuso,lotacao,matricula,nome,nomeCompleto', 'o bloco recebeu campos a mais ou a menos: ' + Object.keys(p).join(','));
    afirmar(p.matricula === '99901' && p.nome === 'Ana Teste', 'o bloco devia receber o nome e a matrícula');
    // O celular da bateria está no fuso do Rio, e a Ana é de Dourados: o bloco tem de receber o da base, e não o do celular.
    afirmar(p.fuso === 'America/Campo_Grande', 'o bloco devia receber o fuso da base da pessoa, e recebeu ' + p.fuso);
    afirmar(j.indexOf(x.cpf) < 0 && j.indexOf('sess-') < 0 && !/"base"/.test(j), 'o bloco recebeu o CPF, a sessão ou um campo "base"');
    afirmar(!x.L.pedidos.some(function (q) { return q.acao === 'token'; }), 'a tela do celular abre sem pedir token');
    await a.page.click('#voltar'); await esperarTexto(a.page, 'Seus sistemas');
    await a.ctx.close();
  },
  T21_o_bloco_sem_a_entrada_de_hoje_volta_para_entrar: async function () {
    var a = await abrir(anaComExemplo().L);
    await a.page.goto(base + '/blocos/exemplo/index.html');
    await a.page.waitForURL(function (u) { return !/\/blocos\//.test(u.pathname); });
    await esperarTexto(a.page, 'Entrar');
    afirmar((await texto(a.page, '#codigo')) === 'APP-01', 'sem entrada, a tela do bloco devia levar à entrada da casca');
    await a.ctx.close();
  },
  T22_guarda_sem_sinal_e_envia_quando_o_sinal_volta: async function () {
    var S = novoServidor(), x = anaComExemplo(), a = await abrir(x.L, { servidor: S });
    await entrarNoExemplo(a, x);
    await a.ctx.setOffline(true);
    var r = await anotar(a, 'poste 12 conferido');
    afirmar(/quando houver sinal/.test(r), 'sem sinal, o bloco devia dizer que guardou: ' + r);
    afirmar(S.pedidos.length === 0, 'sem sinal, nada podia ter ido ao servidor');
    await a.ctx.setOffline(false);
    await a.page.waitForFunction(function () { return true; });
    for (var i = 0; i < 50 && !S.pedidos.length; i++) await a.page.waitForTimeout(100);
    afirmar(S.pedidos.length === 1, 'o sinal voltou com a tela do bloco aberta e o registro devia ter subido uma vez; subiram ' + S.pedidos.length);
    var q = S.pedidos[0];
    afirmar(q.app === 'exemplo' && q.versao === '1', 'o envio devia levar o app e a versão do bloco, e levou ' + q.app + ' ' + q.versao);
    afirmar(q.relogio && typeof q.fuso === 'number', 'o envio devia levar o relógio e o fuso do celular');
    afirmar(q.registro.carimbo.feitoPor.matricula === '99901' && q.registro.carimbo.emNomeDe.matricula === '99901' && q.registro.carimbo.noCelularDeOutro === false, 'o registro devia levar quem fez e em nome de quem');
    afirmar(JSON.stringify(q).indexOf(x.cpf) < 0, 'o CPF foi no envio do bloco');
    await a.page.click('#voltar'); await esperarTexto(a.page, 'Seus sistemas');
    await a.page.click('[data-aba="envio"]'); await esperarTexto(a.page, 'nada esperando');
    afirmar((await texto(a.page, '#codigo')) === 'APP-08', 'o código da tela de Envio');
    await a.ctx.close();
  },
  T23_o_endereco_que_nao_bate_e_recusado_e_avisado_uma_vez: async function () {
    // O login devolve outro endereço para o módulo: uma "Nova implantação" por engano (carta nº 6 da Operação).
    var S = novoServidor(), x = anaComExemplo(SERVIDOR_OUTRO), a = await abrir(x.L, { servidor: S });
    await entrarNoExemploPelaPagina(a, x);
    await anotar(a, 'primeiro'); await anotar(a, 'segundo');
    await a.page.click('#voltar'); await esperarTexto(a.page, 'Seus sistemas');
    await a.page.waitForTimeout(500);
    afirmar(S.pedidos.length === 0 && S.noOutro.length === 0, 'com o endereço que não bate, nada podia sair (exemplo: ' + S.pedidos.length + ', outro: ' + S.noOutro.length + ')');
    await a.page.click('[data-aba="envio"]'); await esperarTexto(a.page, '2 esperando');
    var avisos = await a.page.$$eval('.app-endereco', function (l) { return l.map(function (e) { return e.textContent; }); });
    afirmar(avisos.length === 1 && avisos[0] === 'O endereço do servidor de Exemplo mudou. Avise a administração.', 'o aviso do endereço devia aparecer uma vez, com a frase combinada; veio ' + JSON.stringify(avisos));
    afirmar((await texto(a.page, '#bolinhaEnvio')) === '2', 'a aba Envio devia mostrar 2 esperando');
    afirmar(await a.page.isDisabled('[data-acao="enviarBloco"][data-bloco="exemplo"]'), 'com o endereço recusado, o "Enviar agora" devia ficar apagado');
    await a.ctx.close();
  },
  T24_a_trava_unica_nao_manda_o_mesmo_registro_duas_vezes: async function () {
    var S = novoServidor(), x = anaComExemplo(), a = await abrir(x.L, { servidor: S });
    await entrarNoExemplo(a, x);
    await a.ctx.setOffline(true); await anotar(a, 'um'); await anotar(a, 'dois');
    await a.page.click('#voltar').catch(function () { });
    await a.ctx.setOffline(false);
    await a.page.goto(base + '/index.html'); await esperarTexto(a.page, 'Seus sistemas');
    // O app, ao abrir com sinal, já tenta mandar. Duas tentativas a mais ao mesmo tempo, com o servidor lento: só uma
    // pode ter a trava, e cada registro chega uma vez.
    S.demora = 600;
    var r = await a.page.evaluate(function () { return Promise.all([cascaEnviar('exemplo', 'teste A'), cascaEnviar('exemplo', 'teste B')]); });
    for (var i = 0; i < 50 && S.pedidos.length < 2; i++) await a.page.waitForTimeout(100);
    await a.page.waitForTimeout(800);
    var ids = S.pedidos.map(function (q) { return q.registro.id; });
    afirmar(ids.length === 2 && ids[0] !== ids[1], 'cada registro devia chegar uma vez só; chegaram ' + JSON.stringify(ids));
    afirmar(r.some(function (y) { return y && y.ocupado; }), 'uma das tentativas devia ter achado a trava ocupada: ' + JSON.stringify(r));
    await a.ctx.close();
  },
  T25_o_segundo_plano_envia_com_o_service_worker: async function () {
    var proprio = await servir(), endereco = 'http://127.0.0.1:' + proprio.address().port;
    var S = novoServidor(), x = anaComExemplo();
    var ctx = await navegador.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: 'allow', locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
    await ctx.route('**/config/login.js', function (r) { r.fulfill({ contentType: 'text/javascript', body: "var ENDERECO_DO_LOGIN = '" + LOGIN + "';" }); });
    await ctx.route(LOGIN + '*', function (r) { r.fulfill({ contentType: 'application/json', body: JSON.stringify(x.L.atender(JSON.parse(r.request().postData() || '{}'))) }); });
    await rotearServidores(ctx, S);
    var page = await ctx.newPage(), a = { ctx: ctx, page: page };
    await page.goto(endereco + '/index.html');
    await page.evaluate(function () { return navigator.serviceWorker.ready; });
    await page.reload(); await page.waitForSelector('#corpo .cartao');
    await entrarNoExemplo(a, x);
    // A tela do bloco ficou guardada no cache dele, com a versão do bloco no nome.
    var guardados = await page.evaluate(function () {
      return caches.has('exemplo-bloco-1').then(function (tem) {
        return tem ? caches.open('exemplo-bloco-1').then(function (c) { return c.keys(); }).then(function (k) { return k.map(function (r) { return new URL(r.url).pathname; }); }) : [];
      });
    });
    afirmar(['/blocos/exemplo/index.html', '/blocos/exemplo/tela.js', '/blocos/exemplo/envio.js'].every(function (f) { return guardados.indexOf(f) >= 0; }),
      'os três arquivos do bloco deviam estar guardados em exemplo-bloco-1; estão: ' + guardados.join(', '));
    // Sem sinal na tela: o registro fica, e a casca pede ao Android que acorde o app.
    await ctx.setOffline(true);
    await anotar(a, 'pelo segundo plano');
    afirmar(S.pedidos.length === 0, 'sem sinal na tela, nada podia ter saído');
    // O sinal volta com o app FECHADO: nenhuma tela aberta pode mandar, e só o segundo plano pode. O Chromium acorda o
    // service worker na etiqueta do bloco, como o Android faria (a sessão do DevTools vai numa página em branco, que
    // não é do app).
    await page.close();
    var vazia = await ctx.newPage();
    await ctx.setOffline(false);
    var cdp = await ctx.newCDPSession(vazia), reg = null;
    cdp.on('ServiceWorker.workerRegistrationUpdated', function (ev) { (ev.registrations || []).forEach(function (r) { if (!r.isDeleted) reg = r.registrationId; }); });
    await cdp.send('ServiceWorker.enable');
    for (var i = 0; i < 30 && !reg; i++) await vazia.waitForTimeout(100);
    afirmar(reg, 'o Chromium não mostrou o registro do service worker');
    await cdp.send('ServiceWorker.dispatchSyncEvent', { origin: endereco, registrationId: reg, tag: 'enviar-exemplo', lastChance: false });
    for (i = 0; i < 80 && !S.pedidos.length; i++) await vazia.waitForTimeout(100);
    afirmar(S.pedidos.length === 1 && S.pedidos[0].enviadoPor === 'segundo plano', 'o segundo plano devia ter mandado o registro; pedidos: ' + JSON.stringify(S.pedidos.map(function (q) { return q.enviadoPor; })));
    await vazia.waitForTimeout(300);
    page = await ctx.newPage(); a.page = page;
    await page.goto(endereco + '/index.html'); await esperarTexto(page, 'Seus sistemas');
    var acordadas = await page.evaluate(function () { return cascaLer('acordadas:exemplo'); });
    /* O Chromium do sistema acorda o service worker também sozinho quando o sinal volta, além do despacho do teste: vêm duas
       anotações, e a segunda não acha mais nada para mandar. O que se confere é que o envio saiu uma vez só (23/12/2026). */
    afirmar(acordadas && acordadas.filter(function (x) { return /^1 enviado/.test(x.resultado); }).length === 1 && acordadas.every(function (x) { return /^[01] enviado/.test(x.resultado); }), 'a vez em que o app acordou devia ficar anotada: ' + JSON.stringify(acordadas));
    // E a tela do bloco abre sem rede nenhuma: o site fora do ar de verdade (ver T16).
    proprio.closeAllConnections(); await new Promise(function (ok) { proprio.close(ok); });
    await page.goto(endereco + '/blocos/exemplo/index.html'); await page.waitForSelector('#anotar');
    await ctx.close();
  },
  T26_a_casca_nao_apaga_o_que_nao_e_dela: async function () {
    var proprio = await servir(), endereco = 'http://127.0.0.1:' + proprio.address().port;
    var ctx = await navegador.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: 'allow' });
    var page = await ctx.newPage();
    // Antes de o app abrir: o cache de um app que não é bloco deste, uma versão velha do bloco de exemplo, e um banco
    // de outro bloco com um registro esperando.
    await page.goto(endereco + '/vazio.html');
    await page.evaluate(function () {
      return Promise.all([caches.open('outro-app-1'), caches.open('exemplo-bloco-0'), new Promise(function (ok) {
        var r = indexedDB.open('operacao-campo', 1);
        r.onupgradeneeded = function () { r.result.createObjectStore('diarios', { keyPath: 'id' }); };
        r.onsuccess = function () { var t = r.result.transaction('diarios', 'readwrite'); t.objectStore('diarios').put({ id: 'd1', estado: 'encerrado' }); t.oncomplete = function () { r.result.close(); ok(); }; };
      })]);
    });
    await page.goto(endereco + '/index.html');
    await page.evaluate(function () { return navigator.serviceWorker.ready; });
    await page.waitForTimeout(500);
    var r = await page.evaluate(function () {
      return Promise.all([caches.keys(), new Promise(function (ok) {
        var q = indexedDB.open('operacao-campo');
        q.onsuccess = function () { var g = q.result.transaction('diarios').objectStore('diarios').get('d1'); g.onsuccess = function () { ok(g.result); q.result.close(); }; };
      })]);
    });
    var nomes = r[0];
    afirmar(nomes.indexOf('outro-app-1') >= 0, 'a casca apagou um cache que não é dela nem de bloco nenhum: ' + nomes.join(', '));
    afirmar(nomes.indexOf('exemplo-bloco-0') < 0 && nomes.indexOf('exemplo-bloco-1') >= 0, 'a versão velha do bloco devia sair só depois da nova guardada: ' + nomes.join(', '));
    afirmar(r[1] && r[1].estado === 'encerrado', 'o banco de outro bloco perdeu o registro que esperava');
    proprio.closeAllConnections(); await new Promise(function (ok) { proprio.close(ok); });
    await ctx.close();
  },
  /* ---------- o login de verdade (carta nº 14 do Núcleo, 22/10/2026) ---------- */
  T27_sessao_cortada_no_token_volta_a_pedir_o_cpf: async function () {
    var x = loginComAna(), a = await abrir(x.L);
    await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana');
    Object.keys(x.L.sessoes).forEach(function (s) { x.L.cortadas[s] = true; });
    await a.page.click('#modulos .n-modulo[data-i="0"]');
    await esperarTexto(a.page, 'Entre com o CPF');
    afirmar((await texto(a.page, '#codigo')) === 'APP-01', 'com a sessão cortada, o app devia voltar à entrada');
    afirmar(await a.page.isVisible('#cpf'), 'a entrada devia pedir o CPF, e não o nome');
    var abertas = a.ctx.pages().length;
    afirmar(abertas === 1, 'a janela aberta no toque devia ser fechada; há ' + abertas);
    await a.ctx.close();
  },
  /* Relato do Dalton (30/11/2026): o app pediu o CPF duas vezes ao entrar, sem dizer por quê. O CPF pedido de novo logo depois da
     entrada agora diz que foi logo depois de entrar e quem pediu, e a causa fica no registro de erros do celular. */
  T86_cpf_pedido_logo_depois_de_entrar_diz_por_que_e_registra: async function () {
    var x = loginComAna(), a = await abrir(x.L);
    await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana');
    Object.keys(x.L.sessoes).forEach(function (s) { x.L.cortadas[s] = true; });
    await a.page.click('#modulos .n-modulo[data-i="0"]');
    await esperarTexto(a.page, 'logo depois de você entrar (abrirModulo)', '#erro');
    var regs = await a.page.evaluate(function () { return ultimosErros.slice(); });
    afirmar(regs.some(function (r) { return /pedirCpf em abrirModulo \d+ s depois do contato com o login: Este celular foi desligado/.test(r); }), 'a causa devia ficar no registro de erros: ' + JSON.stringify(regs));
    afirmar(!regs.some(function (r) { return /\d{11}/.test(r); }), 'o registro não pode ter CPF');
    await a.ctx.close();
  },
  T28_o_termo_pendente_se_aceita_no_app: async function () {
    var x = loginComAna();
    x.L.termo = { id: 'TERMO-1', versao: '3', titulo: 'Código de Ética', texto: 'Linha um.\nLinha dois.', link: 'https://modulo.teste.invalid/etica' };
    var a = await abrir(x.L);
    await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana');
    await a.page.click('#modulos .n-modulo[data-i="0"]');
    await esperarTexto(a.page, 'Código de Ética');
    afirmar((await texto(a.page, '#codigo')) === 'APP-09', 'o termo pendente devia abrir a tela do termo');
    afirmar(a.ctx.pages().length === 1, 'com o termo pendente, nenhuma janela de sistema podia ficar aberta');
    afirmar(!(await a.page.$('#quantosTermos')), 'com um termo só, não há aviso de quantos');
    await a.page.click('[data-acao="ajuda"]:visible');
    afirmar(((await a.page.textContent('#textoAjuda').catch(function () { return ''; })) || '').length > 40, 'a tela do termo não tem ajuda');
    for (var largura of [360, 412]) {
      await a.page.setViewportSize({ width: largura, height: 800 });
      var passa = await a.page.evaluate(function () { return document.documentElement.scrollWidth - document.documentElement.clientWidth; });
      afirmar(passa <= 0, 'a tela do termo passa ' + passa + ' px da largura de ' + largura);
    }
    await a.page.click('[data-acao="aceitarTermo"]');
    await esperarTexto(a.page, 'Termo aceito');
    var aceite = x.L.pedidos.filter(function (q) { return q.acao === 'aceitarTermo'; }).pop();
    afirmar(aceite && aceite.id === 'TERMO-1' && aceite.versao === '3' && aceite.sessao && !aceite.cpf, 'o aceite devia levar a sessão, o id e a versão, sem CPF: ' + JSON.stringify(aceite));
    var aguardar = a.ctx.waitForEvent('page');
    await a.page.click('#modulos .n-modulo[data-i="0"]');
    var janela = await aguardar;
    await janela.waitForURL(/modulo\.teste\.invalid\/treino\?t=tok-/);
    await a.ctx.close();
  },
  T29_senha_mudada_em_outro_celular_entra_pelo_nome: async function () {
    var x = loginComAna(), a = await abrir(x.L);
    await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana');
    Object.keys(x.L.sessoes).forEach(function (s) { x.L.senhaMudou[s] = true; });
    await a.page.click('#modulos .n-modulo[data-i="0"]');
    await esperarTexto(a.page, 'Sua senha mudou');
    afirmar(await a.page.isVisible('[data-acao="entrarEscolhida"]'), 'com a senha mudada, a entrada devia ser pelo nome');
    afirmar((await texto(a.page)).indexOf('senha temporária') >= 0, 'quem não trocou a senha (o reset) precisa saber da temporária no e-mail');
    afirmar((await texto(a.page)).indexOf('Senha de Ana') >= 0, 'a pessoa escolhida devia ser a Ana');
    await a.ctx.close();
  },
  T30_dois_termos_um_de_cada_vez: async function () {
    var x = loginComAna();
    x.L.termos = [{ id: 'TERMO-1', versao: '3', titulo: 'Código de Ética', texto: 'Um.' }, { id: 'TERMO-2', versao: '1', titulo: 'Uso do celular', texto: 'Dois.' }];
    var a = await abrir(x.L);
    await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana');
    await a.page.click('#modulos .n-modulo[data-i="0"]');
    await esperarTexto(a.page, 'Código de Ética');
    var aviso = await a.page.$('#quantosTermos');
    afirmar(aviso && (await aviso.textContent()).indexOf('Há 2 termos') >= 0, 'com dois termos, a tela devia dizer que há 2');
    await a.page.click('[data-acao="aceitarTermo"]');
    await esperarTexto(a.page, 'Falta mais 1 termo');
    await a.page.click('#modulos .n-modulo[data-i="0"]');
    await esperarTexto(a.page, 'Uso do celular');
    afirmar(!(await a.page.$('#quantosTermos')), 'no último termo, não há aviso de quantos');
    await a.page.click('[data-acao="aceitarTermo"]');
    await esperarTexto(a.page, 'Toque de novo no sistema que você queria abrir');
    afirmar(x.L.pedidos.filter(function (q) { return q.acao === 'aceitarTermo'; }).map(function (q) { return q.id + '/' + q.versao; }).join(' ') === 'TERMO-1/3 TERMO-2/1', 'os dois aceites, cada um com a sua versão');
    await a.ctx.close();
  },
  T31_senha_mudada_no_aceite_do_termo: async function () {
    var x = loginComAna();
    x.L.termo = { id: 'TERMO-1', versao: '3', titulo: 'Código de Ética', texto: 'Um.' };
    var a = await abrir(x.L);
    await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana');
    await a.page.click('#modulos .n-modulo[data-i="0"]');
    await esperarTexto(a.page, 'Código de Ética');
    Object.keys(x.L.sessoes).forEach(function (s) { x.L.senhaMudou[s] = true; });
    await a.page.click('[data-acao="aceitarTermo"]');
    await esperarTexto(a.page, 'Sua senha mudou');
    afirmar((await texto(a.page, '#codigo')) === 'APP-01', 'com a senha mudada no aceite, o app devia voltar à entrada');
    afirmar(await a.page.isVisible('[data-acao="entrarEscolhida"]'), 'e a entrada devia ser pelo nome, com a senha nova');
    await a.ctx.close();
  },
  T32_aviso_sem_arte_e_proporcao_com_decimal: async function () {
    var x = loginComAna({ fuso: 'America/Sao_Paulo' });
    x.L.comunicacoes = [
      { id: 'a', titulo: 'Aviso sem arte', data: '2026-10-21', categoria: 'Segurança', arte: '', proporcao: '' },
      { id: 'b', titulo: 'Aviso largo', data: '2026-10-20', arte: 'https://modulo.teste.invalid/arte.png', proporcao: '1.91:1' }
    ];
    var a = await abrir(x.L, { relogio: '2026-10-21T10:00:00-03:00' });
    await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana');
    await a.page.click('[data-aba="avisos"]'); await a.page.waitForSelector('#listaAvisos');
    var itens = await a.page.$$eval('#listaAvisos .aviso-item', function (cs) { return cs.map(function (c) { var i = c.querySelector('img'); return { titulo: c.querySelector('.app-titulo').textContent, img: !!i, prop: i ? i.style.aspectRatio : '' }; }); });
    afirmar(itens.length === 2 && itens[0].titulo === 'Aviso sem arte', 'o aviso com arte vazia devia aparecer, com o título: ' + JSON.stringify(itens));
    afirmar(!itens[0].img, 'o aviso com arte vazia não pode desenhar uma imagem quebrada');
    afirmar(itens[1].img && itens[1].prop.replace(/\s/g, '') === '1.91/1', 'a proporção com decimal devia valer; veio ' + itens[1].prop);
    await a.ctx.close();
  },
  T33_troca_pedida_pela_administracao_com_o_dia_aberto: async function () {
    var x = loginComAna(), a = await abrir(x.L);
    await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana');
    // A administração marca TROCAR_SENHA = SIM na CENTRAL, sem trocar a senha, com a entrada do dia já aberta: é o
    // único caminho do precisaTrocar até o app (carta nº 16 do Núcleo, 22/10/2026).
    var p = x.L.pessoas[x.cpf]; p.temporaria = true;
    await a.page.click('#modulos .n-modulo[data-i="0"]');
    await esperarTexto(a.page, 'A administração pediu');
    afirmar((await texto(a.page, '#codigo')) === 'APP-01', 'com a troca pedida pela administração, o app devia voltar à entrada');
    afirmar(await a.page.isVisible('[data-acao="entrarEscolhida"]'), 'a entrada devia ser pelo nome, com a senha de sempre');
    afirmar(a.ctx.pages().length === 1, 'a janela aberta no toque devia ser fechada');
    await a.page.fill('#senha', 'senha-da-ana'); await a.page.click('[data-acao="entrarEscolhida"]');
    await esperarTexto(a.page, 'Escolha uma senha sua');
    afirmar((await texto(a.page, '#codigo')) === 'APP-03', 'a entrada devia levar à troca');
    await a.page.fill('#senha', 'nova-da-ana'); await a.page.fill('#senha2', 'nova-da-ana');
    await a.page.click('[data-acao="trocarSenha"]');
    await esperarTexto(a.page, 'Olá, Ana');
    afirmar(p.senha === 'nova-da-ana' && !p.temporaria, 'a senha nova devia ir ao login');
    var aguardar = a.ctx.waitForEvent('page');
    await a.page.click('#modulos .n-modulo[data-i="0"]');
    var janela = await aguardar; await janela.waitForURL(/modulo\.teste\.invalid\/treino\?t=tok-/);
    await a.ctx.close();
  },
  /* A sessão do bloco pelo token do Núcleo (Casca.sessaoNova; cartas nº 8 a 10 da Operação e nº 1 do Módulo Segurança,
     22 a 24/10/2026). */
  T34_sessao_nova_sem_o_token_nem_a_sessao_na_tela: async function () {
    var S = novoServidor(), x = anaComExemplo(), a = await abrir(x.L, { servidor: S });
    S.responder = function (c) {
      return c.acao === 'sessaoDoNucleo' ? { ok: true, sessao: 'sb-1', valeAte: Date.now() + 30 * 864e5, matricula: '099901', nome: 'Ana Teste', perfil: 'ELETRICISTA' } : { ok: true };
    };
    await entrarNoExemplo(a, x);
    afirmar(!(await a.page.evaluate(function () { return Casca.temSessao(); })).tem, 'antes do sessaoNova, não havia sessão');
    // O `extra` não troca o pedido: ação, token e sessão são da casca.
    var r = await a.page.evaluate(function () { return Casca.sessaoNova({ aparelho: 'chave-do-ligar', acao: 'outra', token: 'falso', sessao: 'falsa' }); });
    var q = S.pedidos.filter(function (p) { return p.acao === 'sessaoDoNucleo'; });
    afirmar(q.length === 1 && S.pedidos.length === 1, 'devia ir um pedido só, o sessaoDoNucleo; foram ' + JSON.stringify(S.pedidos.map(function (p) { return p.acao; })));
    afirmar(/^tok-/.test(q[0].token) && q[0].aparelho === 'chave-do-ligar' && q[0].sessao === undefined, 'o pedido devia levar o token do login e o aparelho de quem chamou: ' + JSON.stringify(q[0]));
    afirmar(q[0].app === 'exemplo' && q[0].versao === '1', 'o pedido devia levar o app e a versão do bloco');
    afirmar(JSON.stringify(q[0]).indexOf(x.cpf) < 0 && JSON.stringify(q[0]).indexOf('sess-') < 0, 'o CPF ou a sessão do aparelho foram ao servidor do bloco');
    afirmar(r.ok === true && r.nome === 'Ana Teste' && r.perfil === 'ELETRICISTA', 'a tela devia receber a resposta do servidor: ' + JSON.stringify(r));
    afirmar(r.sessao === undefined && JSON.stringify(r).indexOf('tok-') < 0 && JSON.stringify(r).indexOf('sb-1') < 0, 'a tela não pode receber a sessão nem o token: ' + JSON.stringify(r));
    afirmar((await a.page.evaluate(function () { return Casca.temSessao(); })).tem, 'depois, a sessão devia estar guardada');
    await anotar(a, 'com a sessão nova');
    var reg = S.pedidos.filter(function (p) { return p.acao === 'registro'; });
    afirmar(reg.length === 1 && reg[0].sessao === 'sb-1', 'o registro devia subir com a sessão que o servidor deu: ' + JSON.stringify(reg.map(function (p) { return p.sessao; })));
    // A sessão que já venceu não conta como sessão: o bloco tem de saber que precisa de outra.
    S.responder = function () { return { ok: true, sessao: 'sb-velha', valeAte: Date.now() - 1000 }; };
    await a.page.evaluate(function () { return Casca.sessaoNova(); });
    var t = await a.page.evaluate(function () { return Casca.temSessao(); });
    afirmar(t.tem === false && t.venceu === true, 'a sessão vencida devia aparecer como vencida: ' + JSON.stringify(t));
    await a.ctx.close();
  },
  T35_sessao_nova_com_o_token_recusado_pede_outro_uma_vez: async function () {
    var S = novoServidor(), x = anaComExemplo(), a = await abrir(x.L, { servidor: S }), vezes = 0;
    S.responder = function () { return ++vezes === 1 ? { ok: false, tokenRecusado: true, erro: 'O token já foi usado.' } : { ok: true, sessao: 'sb-2', valeAte: Date.now() + 864e5 }; };
    await entrarNoExemplo(a, x);
    var r = await a.page.evaluate(function () { return Casca.sessaoNova(); });
    var q = S.pedidos.filter(function (p) { return p.acao === 'sessaoDoNucleo'; }), tokens = x.L.pedidos.filter(function (p) { return p.acao === 'token'; });
    afirmar(r.ok === true && q.length === 2 && tokens.length === 2 && q[0].token !== q[1].token, 'com o token recusado, a casca devia pedir outro e tentar de novo: ' + JSON.stringify(r) + ' ' + q.length + ' ' + tokens.length);
    S.responder = function () { return { ok: false, tokenRecusado: true, erro: 'O token já foi usado.' }; };
    r = await a.page.evaluate(function () { return Casca.sessaoNova(); });
    q = S.pedidos.filter(function (p) { return p.acao === 'sessaoDoNucleo'; });
    afirmar(r.ok === false && r.tokenRecusado === true && r.erro === 'O token já foi usado.', 'recusado de novo, a tela devia receber a marca e a frase do servidor: ' + JSON.stringify(r));
    afirmar(q.length === 4, 'só uma segunda tentativa, e não um laço; foram ' + (q.length - 2));
    await a.ctx.close();
  },
  T36_sessao_nova_de_outra_pessoa_ou_recusada_nao_guarda: async function () {
    var S = novoServidor(), x = anaComExemplo(), a = await abrir(x.L, { servidor: S });
    S.responder = function () { return { ok: true, sessao: 'sb-de-outra', valeAte: Date.now() + 864e5, mat: '12345' }; };
    await entrarNoExemplo(a, x);
    var r = await a.page.evaluate(function () { return Casca.sessaoNova(); });
    afirmar(r.ok === false && r.outraPessoa === true, 'a resposta com outra matrícula devia ser recusada: ' + JSON.stringify(r));
    afirmar(!(await a.page.evaluate(function () { return Casca.temSessao(); })).tem, 'a sessão de outra pessoa não podia ser guardada');
    S.responder = function () { return { ok: false, foraDaBase: true, erro: 'A matrícula não é do campo desta base.', sessao: 'nao-devia-passar' }; };
    r = await a.page.evaluate(function () { return Casca.sessaoNova(); });
    afirmar(r.ok === false && r.foraDaBase === true && r.erro === 'A matrícula não é do campo desta base.' && r.sessao === undefined, 'a recusa devia chegar com a marca e a frase, e sem sessão: ' + JSON.stringify(r));
    afirmar(!(await a.page.evaluate(function () { return Casca.temSessao(); })).tem, 'a recusa não guarda sessão');
    await a.ctx.close();
  },
  T37_sessao_nova_confere_o_endereco_e_o_termo_antes_do_token: async function () {
    var S = novoServidor(), x = anaComExemplo(SERVIDOR_OUTRO), a = await abrir(x.L, { servidor: S });
    await entrarNoExemploPelaPagina(a, x);
    var r = await a.page.evaluate(function () { return Casca.sessaoNova(); });
    afirmar(r.ok === false && r.enderecoMudou === true, 'com o endereço que não bate, o sessaoNova devia recusar: ' + JSON.stringify(r));
    afirmar(!x.L.pedidos.some(function (p) { return p.acao === 'token'; }), 'com o endereço errado, nenhum token devia ser pedido');
    afirmar(S.pedidos.length === 0 && S.noOutro.length === 0, 'com o endereço errado, nada podia sair');
    await a.ctx.close();
    var S2 = novoServidor(), x2 = anaComExemplo(), b = await abrir(x2.L, { servidor: S2 });
    await entrarNoExemplo(b, x2);
    x2.L.termo = { id: 'T-1', versao: '3', titulo: 'Código de Ética', texto: 'Texto do termo.' };
    r = await b.page.evaluate(function () { return Casca.sessaoNova(); });
    afirmar(r.ok === false && r.termo === true && /termo/.test(r.erro), 'com termo pendente, o sessaoNova devia mandar aceitar no Início: ' + JSON.stringify(r));
    afirmar(S2.pedidos.length === 0, 'com termo pendente, nada devia ir ao servidor do bloco');
    await b.ctx.close();
  },
  /* Abrir a tela de outro bloco com contexto (FRONTEIRA §5.4; cartas nº 1 do Módulo Segurança, do PESSOAS e da Linha ao
     App, 23/10/2026). */
  T38_abrir_outro_bloco_com_contexto_e_voltar_para_quem_chamou: async function () {
    var x = anaComExemplo(), a = await abrir(x.L, { servidor: novoServidor() });
    await entrarNoExemplo(a, x);
    var ruins = await a.page.evaluate(function () {
      return [Casca.abrirBloco('outro', { equipe: [{ nome: 'José', cpf: '1' }] }), Casca.abrirBloco('outro', { obs: '123.456.789-10' }),
              Casca.abrirBloco('outro', { tokenDoNucleo: 'x' }), Casca.abrirBloco('nao-existe', {})];
    });
    afirmar(ruins.every(function (r) { return r.erro && !r.ok; }), 'contexto com CPF ou token, e bloco que não existe, deviam ser recusados: ' + JSON.stringify(ruins));
    afirmar(/\/blocos\/exemplo\/index\.html$/.test(a.page.url()), 'com o contexto recusado, nenhuma tela podia abrir');
    var ctx = { porta: 'operacao', base: 'DOU', prefixo: 'CPL-DOU-B210', placa: 'ABC1D23', assessor: 'Maria',
                equipe: [{ matricula: '1234', nome: 'José Ação Conceição', funcao: 'ELETRICISTA' }] };
    await a.page.evaluate(function (c) { return Casca.abrirBloco('outro', c); }, ctx);
    await a.page.waitForURL(/\/blocos\/outro\/index\.html#de=exemplo&ctx=/); await a.page.waitForSelector('#pronto');
    var ini = await a.page.evaluate(function () { return window.INICIO_DO_BLOCO; });
    afirmar(ini.de === 'exemplo' && JSON.stringify(ini.contexto) === JSON.stringify(ctx), 'o outro bloco devia receber o contexto inteiro, com os acentos, e quem chamou: ' + JSON.stringify(ini));
    afirmar(ini.pessoa && ini.pessoa.matricula === '99901', 'o outro bloco recebe a pessoa do dia como qualquer bloco');
    // Um link escrito à mão, com CPF no contexto: chega nulo, e não pela metade.
    await a.page.goto(base + '/vazio.html');
    await a.page.goto(base + '/blocos/outro/index.html#de=exemplo&ctx=' + Buffer.from(JSON.stringify({ porta: 'x', cpf: x.cpf })).toString('base64url'));
    await a.page.waitForSelector('#pronto');
    ini = await a.page.evaluate(function () { return window.INICIO_DO_BLOCO; });
    afirmar(ini.contexto === null, 'o contexto com CPF devia chegar nulo: ' + JSON.stringify(ini.contexto));
    await a.page.click('#voltar');
    await a.page.waitForURL(/\/blocos\/exemplo\/index\.html$/); await a.page.waitForSelector('#anotar');
    // Sem quem chamou, o voltar é o de sempre: o Início.
    await a.page.goto(base + '/vazio.html'); await a.page.goto(base + '/blocos/outro/index.html'); await a.page.waitForSelector('#pronto');
    afirmar((await a.page.evaluate(function () { return window.INICIO_DO_BLOCO; })).de === null, 'aberto pelo endereço, sem quem chamou');
    await a.page.click('#voltar'); await esperarTexto(a.page, 'Seus sistemas');
    await a.ctx.close();
  },
  T17_tirar_meus_dados_deste_celular: async function () {
    var x = loginComAna(), a = await abrir(x.L);
    await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana');
    await a.page.click('[data-aba="perfil"]'); await a.page.click('[data-acao="esquecer"]');
    await esperarTexto(a.page, 'Seus dados saíram deste celular');
    afirmar((await oQueEstaGuardado(a.page)).indexOf('Ana') < 0, 'os dados da pessoa deviam ter saído');
    await a.ctx.setOffline(true);
    await entrarCpf(a.page, x.cpf, 'senha-da-ana');
    await esperarTexto(a.page, 'precisa de sinal');
    await a.ctx.close();
  },
  /* 24/12/2026: tirar os dados avisa do que falta enviar e pede a cada bloco que apague o que é da pessoa. */
  T113_tirar_dados_avisa_o_que_falta_e_limpa_nos_blocos: async function () {
    var x = loginComAna(), a = await abrir(x.L), p = a.page, frases = [], aceitar = false;
    await entrarCpf(p, x.cpf, 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    await p.waitForFunction(function () { return !!CASCA_ENVIOS.exemplo; });
    await p.evaluate(function () {
      window.__esquecidos = [];
      CASCA_ENVIOS.exemplo.pendentes = function () { return Promise.resolve(2); };
      CASCA_ENVIOS.exemplo.esquecer = function (m) { window.__esquecidos.push(m); return Promise.resolve(); };
    });
    p.on('dialog', function (d) { frases.push(d.message()); if (aceitar) d.accept(); else d.dismiss(); });
    await p.click('[data-aba="perfil"]'); await p.click('[data-acao="esquecer"]');
    await p.waitForTimeout(500);
    afirmar(/Há 2 lançamentos por enviar/.test(frases[0] || ''), 'devia avisar o que falta enviar: ' + JSON.stringify(frases));
    afirmar((await p.evaluate(function () { return window.__esquecidos.length; })) === 0 && (await oQueEstaGuardado(p)).indexOf('Ana') >= 0, 'quem desiste não perde nada');
    aceitar = true; await p.click('[data-acao="esquecer"]');
    await esperarTexto(p, 'Seus dados saíram deste celular');
    afirmar(JSON.stringify(await p.evaluate(function () { return window.__esquecidos; })) === '["99901"]', 'o bloco recebe a matrícula de quem saiu');
    await a.ctx.close();
  },
  /* Linha, 24/12/2026: duas pessoas no mesmo celular. A sessão de quem tirou os dados serve só para enviar o que faltava. */
  T115_tirar_dados_com_lancamento_por_enviar_nao_deixa_heranca: async function () {
    var SEG = { modulo: 'SEGURANCA', nome: 'Segurança', url: SERVIDOR_EXEMPLO, perfil: 'COLABORADOR', liberado: true };
    var S = novoServidor(), x = loginComAna({ modulos: [SEG] }), a = await abrir(x.L, { servidor: S }), p = a.page, quem = 'ss-ana', aceita = false, enviados = [];
    var bruno = x.L.criar('Bruno Teste Exemplo', { senha: 'senha-do-bruno', fuso: 'America/Campo_Grande', matricula: '99902', modulos: [SEG] });
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: quem, valeAte: new Date(Date.now() + 72 * 36e5).toISOString(), perfil: 'COLABORADOR' };
      if (c.acao === 'registro') { if (!aceita) return { ok: false, erro: 'depois' }; enviados.push(c.sessao); return { ok: true }; }
      return { ok: true };
    };
    function guardado(chave) { return p.evaluate(function (k) { return cascaLer(k).then(function (v) { return JSON.stringify(v || {}); }); }, chave); }
    function lancar(id, mat) {
      return p.evaluate(function (v) {
        return SEG_BANCO.gravar('registros', { id: v[0], estado: 'guardado', guardadoEm: new Date().toISOString(), tipo: 'epi', carimbo: { feitoPor: { matricula: v[1] } }, itens: [] });
      }, [id, mat]);
    }
    async function sairComPendente() {
      await p.goto(base + '/blocos/seguranca/index.html'); await p.waitForFunction(function () { return typeof S !== 'undefined' && !!S.pacote; }, null, { timeout: 15000 });
      await lancar('falta-' + Date.now(), '99901');
      await p.goto(base + '/index.html'); await p.waitForFunction(function () { return !!CASCA_ENVIOS.seguranca; });
      var frase = '';
      p.once('dialog', function (d) { frase = d.message(); d.accept(); });
      await p.click('[data-aba="perfil"]'); await p.click('[data-acao="esquecer"]');
      await esperarTexto(p, 'Seus dados saíram deste celular');
      afirmar(/1 lançamento por enviar.*conecte e espere enviar/.test(frase), 'o aviso diz quantos são e o que fazer: ' + frase);
    }
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    await sairComPendente();
    afirmar((await guardado('sessoes:seguranca')).indexOf('99901') >= 0, 'a sessão fica para enviar');
    afirmar((await oQueEstaGuardado(p)).indexOf('Ana Teste') < 0, 'o nome de quem saiu não fica na casca');

    // Outra pessoa entra no mesmo celular: nada de quem saiu aparece nem é usado em nome dela.
    quem = 'ss-bruno';
    var antesDoBruno = S.pedidos.length;
    await entrarCpf(p, formatado(bruno), 'senha-do-bruno'); await esperarTexto(p, 'Olá, Bruno');
    afirmar((await texto(p, '#corpo')).indexOf('Ana') < 0, 'a tela do Bruno não mostra a Ana');
    await p.goto(base + '/blocos/seguranca/index.html'); await p.waitForFunction(function () { return typeof S !== 'undefined' && !!S.pacote; }, null, { timeout: 15000 });
    var usadas = S.pedidos.slice(antesDoBruno).filter(function (q) { return q.acao !== 'registro' && q.sessao === 'ss-ana'; });
    afirmar(!usadas.length, 'com o Bruno na tela, a sessão de quem saiu só serve ao envio: ' + JSON.stringify(usadas.map(function (q) { return q.acao; })));
    afirmar((await guardado('sessoes:seguranca')).indexOf('99902') >= 0 && (await p.evaluate(function () { return segConfig('pacote').then(function (k) { return !JSON.stringify(k || {}).includes('99901'); }); })), 'o Bruno tem a sessão dele e não herda pacote da Ana');

    // Voltou a aceitar: o que faltava sobe com a sessão de quem fez, e o resto de quem saiu vai embora sem toque.
    aceita = true;
    await p.goto(base + '/index.html');
    for (var i = 0; i < 100 && (await guardado('sessoes:seguranca')).indexOf('99901') >= 0; i++) await p.waitForTimeout(200);
    afirmar(enviados.join() === 'ss-ana', 'sobe com a sessão de quem fez: ' + enviados.join());
    afirmar((await guardado('sessoes:seguranca')).indexOf('99901') < 0, 'enviado tudo, a sessão sai sozinha');

    // Prazo: passadas as 24 horas, a sessão sai, o lançamento fica e a tela de entrada avisa.
    await p.click('[data-aba="perfil"]'); await p.click('[data-acao="sair"]');
    aceita = false; quem = 'ss-ana';
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    await sairComPendente();
    await p.evaluate(function () { return cascaLer('saida').then(function (s) { s['99901'].ate = Date.now() - 1000; return cascaGravar('saida', s); }); });
    afirmar((await p.evaluate(function () { return cascaSessaoDoBloco('seguranca', '99901'); })) === '', 'vencido o prazo, a sessão não serve nem antes de sair');
    aceita = true;
    await p.reload(); await p.waitForSelector('#avisoSaida');
    afirmar((await guardado('sessoes:seguranca')).indexOf('99901') < 0, 'a sessão saiu no prazo');
    afirmar(enviados.length === 1, 'depois do prazo não sobe sozinho');
    afirmar((await texto(p, '#avisoSaida')).indexOf('Ana') < 0, 'o aviso não diz de quem é');
    await p.click('[data-acao="escolher"][data-chave=""]');
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    afirmar((await guardado('saida')).indexOf('99901') < 0, 'a própria pessoa entrou: a marca sai');
    await a.ctx.close();
  },
  /* Carta 2446 L3: se o bloco não sabe contar o que espera, o App pergunta em vez de tratar como zero. */
  T116_tirar_dados_sem_conseguir_contar_avisa: async function () {
    var x = loginComAna(), a = await abrir(x.L), p = a.page, frase = '';
    await entrarCpf(p, x.cpf, 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    await p.waitForFunction(function () { return !!CASCA_ENVIOS.exemplo; });
    await p.evaluate(function () { delete CASCA_ENVIOS.exemplo.pendentes; });
    p.on('dialog', function (d) { frase = d.message(); d.dismiss(); });
    await p.click('[data-aba="perfil"]'); await p.click('[data-acao="esquecer"]');
    await p.waitForTimeout(500);
    afirmar(/Não consegui conferir se falta enviar/.test(frase), 'devia perguntar quando não sabe contar: ' + JSON.stringify(frase));
    afirmar((await oQueEstaGuardado(p)).indexOf('Ana') >= 0, 'quem desiste não perde nada');
    await a.ctx.close();
  },
  /* Carta 2455 L2: o aviso de lançamento parado fica sete dias, e não para sempre. Carta 2475: contados de quando ele aparece. */
  T122_o_aviso_da_saida_vencida_sai_depois_de_sete_dias: async function () {
    var SEG = { modulo: 'SEGURANCA', nome: 'Segurança', url: SERVIDOR_EXEMPLO, perfil: 'COLABORADOR', liberado: true };
    var S = novoServidor(), x = loginComAna({ modulos: [SEG] }), a = await abrir(x.L, { servidor: S }), p = a.page;
    S.responder = function (c) { return c.acao === 'sessaoDoNucleo' ? { ok: true, sessao: 'ss-ana', valeAte: new Date(Date.now() + 36e5).toISOString(), perfil: 'COLABORADOR' } : { ok: c.acao !== 'registro' }; };
    // Um lançamento parado na fila: sem ele a saída se dá por concluída e a marca sai na hora.
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    await p.goto(base + '/blocos/seguranca/index.html'); await p.waitForFunction(function () { return typeof S !== 'undefined' && !!S.pacote; }, null, { timeout: 15000 });
    await p.evaluate(function () { return SEG_BANCO.gravar('registros', { id: 'parado', estado: 'guardado', guardadoEm: new Date().toISOString(), tipo: 'epi', carimbo: { feitoPor: { matricula: '99901' } }, itens: [] }); });
    await p.goto(base + '/index.html'); await p.waitForFunction(function () { return !!CASCA_ENVIOS.seguranca; });
    await p.click('[data-aba="perfil"]'); await p.click('[data-acao="sair"]');
    async function reabrir(marca) {
      await p.evaluate(function (m) { return cascaGravar('saida', { '99901': m }); }, marca);
      await p.reload(); await p.waitForSelector('#corpo .cartao'); await p.waitForTimeout(800);
      return !!(await p.$('#avisoSaida'));
    }
    var dia = 864e5, agora = Date.now();
    afirmar(await reabrir({ ate: agora - 30 * dia, vencida: true }), 'celular que ficou um mês parado ainda mostra o aviso');
    var anotado = await p.evaluate(function () { return cascaLer('saida').then(function (s) { return s['99901'].avisadoEm; }); });
    afirmar(anotado >= agora, 'a primeira vez que apareceu fica anotada: ' + anotado);
    afirmar(await reabrir({ ate: agora - 30 * dia, vencida: true, avisadoEm: agora - 6 * dia }), 'no sexto dia o aviso ainda aparece');
    afirmar(!(await reabrir({ ate: agora - 30 * dia, vencida: true, avisadoEm: agora - 8 * dia })), 'no oitavo dia o aviso saiu');
    afirmar(await p.evaluate(function () { return cascaLer('saida').then(function (s) { return !!s['99901']; }); }), 'a marca do que ficou continua guardada');
    await a.ctx.close();
  },
  /* Carta 2455 L1: as três proteções da saída. Com um bloco que não sabe contar, a sessão de envio fica (na hora de tirar
     os dados e depois); e os atalhos e números de quem saiu vão embora, sem tocar nos do colega. */
  T123_saida_sem_saber_contar_guarda_a_sessao_e_limpa_o_inicio: async function () {
    var x = loginComAna(), a = await abrir(x.L), p = a.page;
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    await p.waitForFunction(function () { return !!CASCA_ENVIOS.exemplo; });
    function guardado(k) { return p.evaluate(function (c) { return cascaLer(c).then(function (v) { return JSON.stringify(v || {}); }); }, k); }
    await p.evaluate(function () {
      delete CASCA_ENVIOS.exemplo.pendentes;
      var dos2 = { exemplo: { '99901': { n: 1 }, '99902': { n: 2 } } };
      return Promise.all([cascaGravar('sessoes:exemplo', { '99901': { sessao: 'ss-ana', validaAte: Date.now() + 36e5 } }), cascaGravar('atalhos', dos2), cascaGravar('resumos', dos2)]);
    });
    p.once('dialog', function (d) { d.accept(); });
    await p.click('[data-aba="perfil"]'); await p.click('[data-acao="esquecer"]');
    await esperarTexto(p, 'Seus dados saíram deste celular');
    afirmar((await guardado('saida')).indexOf('99901') >= 0 && (await guardado('sessoes:exemplo')).indexOf('99901') >= 0, 'sem saber contar, a sessão de envio fica');
    await p.evaluate(function () { return cascaConcluirSaidas(); });
    afirmar((await guardado('sessoes:exemplo')).indexOf('99901') >= 0, '"não sei" não é "enviou tudo"');
    for (var chave of ['atalhos', 'resumos']) {
      var t = await guardado(chave);
      afirmar(t.indexOf('99901') < 0 && t.indexOf('99902') >= 0, chave + ': sai só o de quem tirou os dados: ' + t);
    }
    await a.ctx.close();
  },
  /* Os avisos da pessoa (cartas nº 18 e 19 com o Núcleo, 25/10/2026): só aparecem quando o login os manda, o "lido"
     só onde vier marcavel, e o aviso marcado sai da tela. Sem o campo, nada muda e o "!" não aparece. */
  T40_os_avisos_da_pessoa_e_o_marcar_como_lido: async function () {
    var x = loginComAna(), a = await abrir(x.L), p = a.page;
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana');
    await esperarTexto(p, 'Olá, Ana');
    await p.click('[data-aba="avisos"]'); await esperarTexto(p, 'Nenhum aviso');
    afirmar(!(await p.$('#avisosPessoais')), 'sem o campo do Núcleo, não podia haver aviso da pessoa');
    afirmar(await p.$eval('#botaoRelato', function (b) { return b.classList.contains('oculto'); }), 'sem o campo do Núcleo, o "!" não podia aparecer');
    x.L.avisosDaPessoa = [
      { id: 'FIN#0042', texto: 'O problema que você relatou foi corrigido.', origem: 'Relato', criadoEm: '2026-10-21', valeAte: '2026-10-24', marcavel: true },
      { id: 'PEND-1', texto: 'Há um curso para fazer.', origem: 'Pendência', marcavel: false },
      { id: 'SEM-TEXTO', origem: 'Relato', marcavel: true }
    ];
    // Os avisos são buscados ao abrir o Início; o app reaberto busca de novo, já com o campo do Núcleo.
    await p.reload(); await esperarTexto(p, 'Há 1 aviso novo');
    afirmar((await texto(p, '#bolinha')) === '1', 'a bolinha devia contar só o aviso marcável');
    await p.click('[data-aba="avisos"]'); await p.waitForSelector('#avisosPessoais');
    var itens = await p.$$eval('#avisosPessoais .app-pessoal', function (l) { return l.map(function (d) { return d.textContent; }); });
    afirmar(itens.length === 2, 'devia mostrar os 2 avisos com texto, e mostrou ' + itens.length);
    var botoes = await p.$$eval('[data-acao="marcarLido"]', function (l) { return l.map(function (b) { return b.getAttribute('data-id'); }); });
    afirmar(botoes.join() === 'FIN#0042', 'o "Marcar como lido" só no marcável, e veio em: ' + botoes.join());
    await p.click('[data-acao="marcarLido"]');
    await p.waitForFunction(function () { return !document.querySelector('[data-acao="marcarLido"]'); });
    var pedido = x.L.pedidos.filter(function (q) { return q.acao === 'marcarAvisoLido'; }).pop();
    afirmar(pedido && pedido.id === 'FIN#0042' && pedido.sessao && !pedido.cpf, 'o pedido do lido devia levar a sessão e o id, sem CPF');
    afirmar((await texto(p, '#avisosPessoais')).indexOf('curso') >= 0, 'o aviso que não se marca devia continuar');
    await a.ctx.close();
  },
  /* O "!" (casca 1.9): acende com o campo do Núcleo, abre o relato a partir da tela em que a pessoa estava, pede uma
     frase, leva o print reduzido em JPEG e o contexto sem CPF, e sem sinal não deixa enviar. */
  T93_a_foto_do_relato_nao_leva_senha: async function () {
    var x = loginComAna(), a = await abrir(x.L), p = a.page;
    x.L.avisosDaPessoa = [];
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana');
    await esperarTexto(p, 'Olá, Ana');
    // Fotógrafo de verdade: a foto com um valor tem de sair igual à foto com outro. O campo comum é o controle (tem de mudar).
    async function foto(valor, aVista, comum) {
      return p.evaluate(async function (par) {
        var antigo = document.getElementById('prova'); if (antigo) antigo.remove();
        var d = document.createElement('div'); d.id = 'prova'; d.style.cssText = 'position:fixed;left:0;top:0;width:100%;z-index:999;background:#fff';
        d.innerHTML = par[2] ? '<input id="comum" type="text">' : campoSenha('prova1', 'Senha');
        document.body.appendChild(d);
        var campoDaProva = d.querySelector('input');
        if (par[1]) alternarVerSenha('prova1');
        campoDaProva.value = par[0]; campoDaProva.blur();
        var tipo = campoDaProva.type, r = await tirarRetrato();
        return { tipo: tipo, foto: r.foto && r.foto.base64, motivo: r.motivo, valorNaTela: campoDaProva.value };
      }, [valor, aVista, comum]);
    }
    await foto('abc', false, false); // a primeira foto da sessão sai um pouco diferente das seguintes; não entra na comparação
    // Escondida, o fotógrafo já desenha só pontos: o mesmo tanto de letras dá a mesma foto. O que vazaria é o tamanho.
    afirmar((await foto('abc', false, false)).foto === (await foto('xyz', false, false)).foto, 'senha escondida: a foto leva o valor');
    for (var vista of [true, false]) {
      var um = await foto('abc', vista, false), outro = await foto('Zq9#segredo-longo', vista, false);
      var nome = vista ? 'senha à vista' : 'senha escondida';
      afirmar(um.tipo === (vista ? 'text' : 'password') && !!um.foto, nome + ': a prova não montou (' + um.tipo + ', ' + um.motivo + ')');
      afirmar(um.foto === outro.foto, nome + ': a foto muda com o valor, ou seja, leva a senha');
      afirmar(outro.valorNaTela === 'Zq9#segredo-longo', nome + ': o campo da pessoa não pode ser mexido');
    }
    afirmar((await foto('abc', false, true)).foto !== (await foto('Zq9#segredo-longo', false, true)).foto, 'controle: campo comum tem de aparecer na foto');
    await a.ctx.close();
  },
  T94_preparando_o_relato_aparece_no_toque: async function () {
    var x = loginComAna(), a = await abrir(x.L), p = a.page;
    x.L.avisosDaPessoa = [];
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana');
    await esperarTexto(p, 'Olá, Ana');
    await p.waitForFunction(function () { return !document.getElementById('botaoRelato').classList.contains('oculto'); });
    await p.evaluate(function () {
      window.html2canvas = function (raiz, o) {
        window.avisoFora = o.ignoreElements(document.getElementById('preparandoRelato'));
        return new Promise(function (ok) { window.soltar = function () { ok(document.createElement('canvas')); }; });
      };
    });
    await p.click('#botaoRelato');
    afirmar(await p.isVisible('#preparandoRelato'), 'o aviso devia aparecer no toque');
    await p.waitForFunction(function () { return !!window.soltar; });
    afirmar((await texto(p, '#preparandoRelato')) === 'Preparando o relato…' && (await p.evaluate(function () { return window.avisoFora; })) === true, 'o aviso fica fora da foto');
    await p.evaluate(function () { window.soltar(); });
    await p.waitForSelector('#relatoTexto');
    afirmar(!(await p.$('#preparandoRelato')), 'o aviso sai quando o relato abre');
    await a.ctx.close();
  },
  T98_foto_leva_o_exif_do_original_e_diz_quando_nao_ha_local: async function () {
    var x = loginComAna(), a = await abrir(x.L), p = a.page;
    x.L.avisosDaPessoa = [];
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    await p.evaluate(function () {
      // Um JPEG com o EXIF de um ponto inventado: 10°30' S, 20°15' O, GPS em 2026-11-10 13:05:09 UTC.
      window.fotoDeTeste = function (comExif, semGpsNaData, grande, semFuso) {
        var c = document.createElement('canvas'); c.width = 40; c.height = 30; c.getContext('2d').fillRect(0, 0, 40, 30);
        return new Promise(function (ok) { c.toBlob(ok, 'image/jpeg'); }).then(function (b) { return b.arrayBuffer(); }).then(function (ab) {
          var jpg = new Uint8Array(ab);
          if (!comExif) return new File([jpg], 'f.jpg', { type: 'image/jpeg' });
          var t = new DataView(new ArrayBuffer(400)), livre = 200, le = !grande;
          function ifd(em, campos) {
            t.setUint16(em, campos.length, le);
            campos.forEach(function (c, i) {
              var e = em + 2 + i * 12, tipo = c[1], v = c[2];
              t.setUint16(e, c[0], le); t.setUint16(e + 2, tipo, le);
              if (tipo === 4) { t.setUint32(e + 4, 1, le); t.setUint32(e + 8, v, le); return; }
              var n = tipo === 2 ? v.length + 1 : v.length, onde = e + 8;
              t.setUint32(e + 4, n, le);
              if (tipo === 5 || n > 4) { onde = livre; t.setUint32(e + 8, livre, le); livre += tipo === 5 ? 8 * n : n + (n % 2); }
              for (var k = 0; k < v.length; k++) {
                if (tipo === 2) t.setUint8(onde + k, v.charCodeAt(k));
                else { t.setUint32(onde + k * 8, v[k], le); t.setUint32(onde + k * 8 + 4, 1, le); }
              }
            });
          }
          t.setUint16(0, grande ? 0x4D4D : 0x4949); t.setUint16(2, 42, le); t.setUint32(4, 8, le);
          ifd(8, [[0x8825, 4, 40], [0x8769, 4, 140]]);
          var gps = [[1, 2, 'S'], [2, 5, [10, 30, 0]], [3, 2, 'W'], [4, 5, [20, 15, 0]]];
          if (!semGpsNaData) gps.push([7, 5, [13, 5, 9]], [0x1d, 2, '2026:11:10']);
          ifd(40, gps);
          ifd(140, [[0x9003, 2, '2026:11:10 09:05:09']].concat(semFuso ? [] : [[0x9011, 2, '-04:00']]));
          var corpo = new Uint8Array(t.buffer), tam = corpo.length + 8;
          var app1 = new Uint8Array([0xFF, 0xE1, tam >> 8, tam & 255, 69, 120, 105, 102, 0, 0]);
          return new File([jpg.slice(0, 2), app1, corpo, jpg.slice(2)], 'f.jpg', { type: 'image/jpeg' });
        });
      };
      window.meta = function (comExif, semGpsNaData, opcoes, grande, semFuso) {
        return fotoDeTeste(comExif, semGpsNaData, grande, semFuso).then(function (f) { return Casca.foto(f, opcoes); }).then(function (r) { return r.meta; });
      };
    });
    await a.ctx.clearPermissions();
    var m = await p.evaluate(function () { return meta(true, false); });
    afirmar(m.exifLat === -10.5 && m.exifLon === -20.25 && m.exifEm === '2026-11-10T13:05:09Z', 'EXIF do original: ' + JSON.stringify(m));
    afirmar(m.semLocal === 'negado' && m.lat === undefined && !!m.tiradaEm, 'permissão negada: ' + JSON.stringify(m));
    m = await p.evaluate(function () { return meta(true, true); });
    afirmar(m.exifEm === '2026-11-10T09:05:09-04:00', 'sem hora do GPS vale a da câmera com fuso: ' + m.exifEm);
    m = await p.evaluate(function () { return meta(true, true, undefined, false, true); });
    afirmar(!('exifEm' in m) && m.exifLat === -10.5, 'hora da câmera sem fuso não serve: ' + JSON.stringify(m));
    m = await p.evaluate(function () { return meta(true, false, undefined, true); });
    afirmar(m.exifLat === -10.5 && m.exifLon === -20.25 && m.exifEm === '2026-11-10T13:05:09Z', 'a outra ordem de bytes: ' + JSON.stringify(m));
    m = await p.evaluate(function () {
      return fotoDeTeste(true).then(function (f) {   // o arquivo é montado antes: a montagem usa arrayBuffer
        var antes = Blob.prototype.arrayBuffer; Blob.prototype.arrayBuffer = undefined;
        return Casca.foto(f).then(function (r) { Blob.prototype.arrayBuffer = antes; return r.meta; });
      });
    });
    afirmar(!!m.tiradaEm && !('exifEm' in m), 'sem Blob.arrayBuffer a foto sai, só sem o EXIF: ' + JSON.stringify(m));
    m = await p.evaluate(function () { return meta(false, false, { semGps: true }); });
    afirmar(!('exifEm' in m) && !('exifLat' in m) && !('semLocal' in m), 'galeria sem EXIF não inventa nada: ' + JSON.stringify(m));
    await a.ctx.grantPermissions(['geolocation']); await a.ctx.setGeolocation({ latitude: -1.5, longitude: -2.5, accuracy: 7 });
    m = await p.evaluate(function () { return meta(false, false); });
    afirmar(m.lat === -1.5 && m.lon === -2.5 && !('semLocal' in m), 'com permissão vai a posição, sem semLocal: ' + JSON.stringify(m));
    await a.ctx.close();
  },
  T41_o_relato_do_ponto_de_exclamacao: async function () {
    var x = loginComAna(), a = await abrir(x.L), p = a.page;
    x.L.avisosDaPessoa = [];
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana');
    await esperarTexto(p, 'Olá, Ana');
    await p.waitForFunction(function () { return !document.getElementById('botaoRelato').classList.contains('oculto'); });
    await p.click('[data-aba="perfil"]'); await esperarTexto(p, 'Matrícula');
    await p.click('#botaoRelato'); await p.waitForSelector('#relatoTexto');
    afirmar((await texto(p, '#codigo')) === 'APP-10', 'o código da tela do relato');
    afirmar(!(await p.isDisabled('[data-acao="enviarRelato"]')), 'com a foto da tela, o envio devia estar aceso mesmo sem texto');
    // sem texto, o primeiro Enviar pergunta e não manda nada; "Escrever antes" volta ao formulário
    await p.click('[data-acao="enviarRelato"]');
    await esperarTexto(p, 'Enviar só com a imagem da tela?');
    afirmar(!x.L.pedidos.some(function (q) { return q.acao === 'enviarRelato'; }), 'a pergunta não pode mandar nada');
    await p.click('[data-acao="relatoEscrever"]');
    await p.waitForSelector('[data-acao="enviarRelato"]');
    // sem a foto da tela e sem print, volta a valer a frase mínima
    await p.evaluate(function () { window.retratoGuardado = E.relato.retrato; E.relato.retrato = null; desenhar(); });
    afirmar(await p.isDisabled('[data-acao="enviarRelato"]'), 'sem texto e sem imagem, o envio devia estar apagado');
    await p.evaluate(function () { E.relato.retrato = window.retratoGuardado; desenhar(); });
    afirmar((await p.getAttribute('[data-tipo="ERRO"]', 'aria-pressed')) === 'true' && (await p.getAttribute('[data-tipo="SUGESTAO"]', 'aria-pressed')) === 'false',
      '"Deu erro" devia nascer marcado');
    await p.fill('#relatoTexto', 'curto');
    afirmar(!(await p.isDisabled('[data-acao="enviarRelato"]')), 'com a imagem, texto curto não apaga o envio');
    await p.fill('#relatoTexto', 'O cartão da Segurança não abriu.');
    afirmar(!(await p.isDisabled('[data-acao="enviarRelato"]')), 'com uma frase, o envio devia acender');
    var escolha = p.waitForEvent('filechooser');
    await p.click('[data-acao="anexarPrint"]');
    await (await escolha).setFiles(path.join(REPOSITORIO, 'icone-512.png'));
    await p.waitForSelector('#printAnexado');
    afirmar((await p.inputValue('#relatoTexto')) === 'O cartão da Segurança não abriu.', 'o texto se perdeu ao anexar o print');
    await a.ctx.setOffline(true);
    await p.evaluate(function () { window.dispatchEvent(new Event('offline')); });
    await p.waitForSelector('#relatoSemSinal');
    afirmar(await p.isDisabled('[data-acao="enviarRelato"]'), 'sem sinal, o envio devia ficar apagado');
    await a.ctx.setOffline(false);
    await p.evaluate(function () { window.dispatchEvent(new Event('online')); });
    await p.waitForFunction(function () { var b = document.querySelector('[data-acao="enviarRelato"]'); return b && !b.disabled; });
    await p.click('[data-acao="enviarRelato"]');
    await esperarTexto(p, 'nº R-7');
    var r = x.L.pedidos.filter(function (q) { return q.acao === 'enviarRelato'; }).pop(), txt = JSON.stringify(r);
    afirmar(r.texto === 'O cartão da Segurança não abriu.' && r.sessao, 'o relato devia levar o texto e a sessão');
    afirmar(r.tipo === 'ERRO', 'sem mexer no seletor, o relato devia ir como ERRO, e foi ' + r.tipo);
    afirmar(/^[A-Za-z0-9_-]{8,40}$/.test(r.chave || ''), 'o relato devia levar a chave contra repetição, no formato do Núcleo: ' + r.chave);
    afirmar(r.contexto && r.contexto.tela === 'APP-07', 'a tela do contexto devia ser a de onde a pessoa veio (APP-07), e veio ' + (r.contexto && r.contexto.tela));
    afirmar(r.contexto.versaoApp && r.contexto.fuso === 'America/Campo_Grande' && /^\d{4}-\d{2}-\d{2}T/.test(r.contexto.hora) && Array.isArray(r.contexto.erros), 'o contexto devia ter versão, fuso, hora e erros');
    afirmar(r.foto && r.foto.origem === 'TELA' && r.foto.tipo === 'image/jpeg' && r.foto.base64.length > 1000 && r.foto.base64.length < 1200000, 'a foto da tela devia ir sozinha e primeiro: ' + JSON.stringify(r.foto || null).slice(0, 120) + ' ' + r.contexto.retrato);
    afirmar(/^data:image\/jpeg;base64,/.test((r.fotos || [])[0] || '') && r.fotos[0].length < 2000000, 'o print anexado devia ir depois, reduzido, em JPEG e abaixo de 2 MB');
    afirmar(/^anexada, \d+ KB$/.test(r.contexto.foto || ''), 'o contexto devia dizer que o print foi anexado, e de que tamanho: ' + r.contexto.foto);
    afirmar(txt.indexOf(x.cpf) < 0 && txt.indexOf(formatado(x.cpf)) < 0, 'o relato não pode levar CPF');
    afirmar((await texto(p, '#codigo')) === 'APP-07', 'depois de enviar, devia voltar à tela de onde veio');
    await a.ctx.close();
  },
  /* Erro ou sugestão (casca 1.10, pedido do Dalton de 27/10/2026, 15h33): "Tenho uma sugestão" troca a pergunta, o
     texto escrito fica, e o pedido leva tipo SUGESTAO. E, com sinal, a resposta que não volta não pode dizer "não foi":
     o login pode ter gravado, e quem lê "não foi" toca de novo e duplica o relato (carta nº 2 do Núcleo ao App). */
  T42_erro_ou_sugestao_e_a_resposta_que_nao_volta: async function () {
    var x = loginComAna(), a = await abrir(x.L), p = a.page;
    x.L.avisosDaPessoa = [];
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana');
    await esperarTexto(p, 'Olá, Ana');
    await p.waitForFunction(function () { return !document.getElementById('botaoRelato').classList.contains('oculto'); });
    await p.click('#botaoRelato'); await p.waitForSelector('#relatoTexto');
    afirmar((await texto(p, 'label[for="relatoTexto"]')) === 'O que aconteceu?', 'no erro, a pergunta devia ser "O que aconteceu?"');
    await p.fill('#relatoTexto', 'Podia mostrar a placa em letra maior.');
    await p.click('[data-tipo="SUGESTAO"]');
    await p.waitForFunction(function () { var l = document.querySelector('label[for="relatoTexto"]'); return l && l.textContent === 'O que poderia melhorar?'; });
    afirmar((await p.getAttribute('[data-tipo="SUGESTAO"]', 'aria-pressed')) === 'true', 'a sugestão devia ficar marcada');
    afirmar((await p.inputValue('#relatoTexto')) === 'Podia mostrar a placa em letra maior.', 'o texto se perdeu ao trocar para sugestão');
    afirmar((await texto(p, '[data-acao="enviarRelato"]')) === 'Enviar a sugestão', 'o botão devia dizer "Enviar a sugestão"');
    x.L.cortarRelato = true;
    await p.click('[data-acao="enviarRelato"]');
    await esperarTexto(p, 'Toque de novo em Enviar');
    afirmar((await texto(p, 'body')).indexOf('não foi') < 0, 'com sinal e sem resposta, o app não pode dizer que o relato não foi');
    afirmar((await texto(p, '#codigo')) === 'APP-10', 'sem resposta, devia ficar na tela do relato');
    x.L.cortarRelato = false;
    await p.click('[data-acao="enviarRelato"]');
    await esperarTexto(p, 'Sugestão enviada (nº R-7)');
    var os2 = x.L.pedidos.filter(function (q) { return q.acao === 'enviarRelato'; }), r = os2[os2.length - 1];
    // A resposta perdida e o segundo toque: o mesmo relato, com a mesma chave, para o Núcleo devolver o mesmo número.
    afirmar(os2.length === 2 && os2[0].chave && os2[0].chave === os2[1].chave, 'os dois toques do mesmo relato deviam levar a mesma chave: ' + JSON.stringify(os2.map(function (q) { return q.chave; })));
    afirmar(r.contexto && r.contexto.foto === 'sem', 'sem print, o contexto devia dizer "sem": ' + (r.contexto && r.contexto.foto));
    afirmar(r.tipo === 'SUGESTAO' && r.texto === 'Podia mostrar a placa em letra maior.', 'a sugestão devia ir com tipo SUGESTAO, e foi ' + r.tipo);
    afirmar((await texto(p, 'body')).indexOf('Quando for avaliada') >= 0, 'a sugestão é avaliada, e não corrigida');
    await a.ctx.close();
  },
  /* O Início em duas partes (casca 1.11, decisão do Dalton de 27/10/2026, 20h07): em cima o acesso rápido, pelo perfil da
     pessoa em cada módulo, abrindo o bloco direto no formulário; embaixo os sistemas completos, os soltos antes e os
     outros pelo grupo da MODULOS. Quem só tem acesso rápido não vê a parte de baixo. */
  T43_acesso_rapido_e_sistemas_completos_por_perfil: async function () {
    var OUTRO = { modulo: 'OUTRO', nome: 'Segurança', url: SERVIDOR_OUTRO, perfil: 'ELETRICISTA', liberado: true, grupo: 'Gestão de Segurança' };
    var mods = [
      { modulo: 'TREINAMENTO', nome: 'Treinamentos', url: 'https://modulo.teste.invalid/treino', perfil: 'ALUNO', liberado: true, grupo: 'Gestão de DP/RH' },
      { modulo: 'PRODUCAO', nome: 'Operação', url: 'https://modulo.teste.invalid/operacao', perfil: 'ENCARREGADO', liberado: true },
      OUTRO,
      { modulo: 'BENEFICIOS', nome: 'Benefícios', url: 'https://modulo.teste.invalid/bene', perfil: 'CONSULTA', liberado: true, grupo: 'Gestão de DP/RH' }];
    var x = loginComAna({ modulos: mods }), a = await abrir(x.L), p = a.page;
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    var nomes = await p.$$eval('#atalhos .app-atalho .app-atalho-nome', function (bs) { return bs.map(function (b) { return b.textContent; }); });
    afirmar(nomes.join('|') === 'Checklist EPI/EPC', 'o eletricista devia ver só o checklist de todos (o de luvas tem noInicio false), e viu ' + nomes.join('|'));
    var naAgenda = await p.evaluate(function () { return !!agAtalhoDaTela({ modulo: 'OUTRO', id: 'luvas' }); });
    afirmar(naAgenda, 'o atalho fora do Início continua valendo para a tarefa da agenda abrir o formulário');
    var partes = await p.$$eval('#modulos .app-grupo, #modulos .n-modulo .n-nome', function (es) { return es.map(function (e) { return e.textContent; }); });
    afirmar(partes.join('|') === 'Operação|Gestão de DP/RH|Treinamentos|Benefícios', 'os completos: os soltos primeiro, depois cada grupo com os dele, sem a Segurança do eletricista; veio ' + partes.join('|'));
    afirmar((await texto(p)).indexOf('Sistemas completos') >= 0, 'com acesso rápido, a parte de baixo se chama Sistemas completos');
    await p.click('#atalhos [data-atalho="epi"]');
    await p.waitForURL(/\/blocos\/outro\/index\.html#ctx=/); await p.waitForSelector('#pronto');
    var r = await p.evaluate(function () { return window.INICIO_DO_BLOCO; });
    afirmar(r.contexto && r.contexto.abrir === 'epi' && r.de === null, 'o bloco devia abrir no formulário pedido: ' + JSON.stringify(r && { contexto: r.contexto, de: r.de }));
    await p.click('#voltar'); await esperarTexto(p, 'Acesso rápido');
    afirmar((await texto(p, '#codigo')) === 'APP-05', 'o voltar do bloco devia trazer ao Início');
    await a.ctx.close();
    // O inspetor vê o formulário dele e o sistema completo; quem só tem a Segurança, sem ser inspetor, não vê parte de baixo.
    // Dois perfis na mesma célula (carta nº 1 do Núcleo de 28/10): o app separa pela vírgula.
    var y = loginComAna({ modulos: [Object.assign({}, OUTRO, { perfil: 'ELETRICISTA, Inspetor' })] }), b = await abrir(y.L);
    await entrarCpf(b.page, formatado(y.cpf), 'senha-da-ana'); await esperarTexto(b.page, 'Olá, Ana');
    nomes = await b.page.$$eval('#atalhos .app-atalho-nome', function (bs) { return bs.map(function (e) { return e.textContent; }); });
    afirmar(nomes.join('|') === 'Checklist EPI/EPC|Inspeção SQP', 'o inspetor devia ver os dois formulários, e viu ' + nomes.join('|'));
    afirmar((await b.page.$$('#modulos .n-modulo')).length === 1, 'o inspetor devia ver o sistema completo da Segurança');
    await b.ctx.close();
    var z = loginComAna({ modulos: [OUTRO] }), c = await abrir(z.L);
    await entrarCpf(c.page, formatado(z.cpf), 'senha-da-ana'); await esperarTexto(c.page, 'Acesso rápido');
    afirmar(!(await c.page.$('#modulos')) && !(await c.page.$('#semModulos')), 'quem só tem acesso rápido não vê a parte de baixo, nem a frase de "nenhum sistema"');
    // Módulo travado não dá atalho: o formulário não teria para onde mandar.
    await c.ctx.close();
    var w = loginComAna({ modulos: [Object.assign({}, OUTRO, { liberado: false, motivo: 'Complete o cadastro' }), mods[1]] }), d = await abrir(w.L);
    await entrarCpf(d.page, formatado(w.cpf), 'senha-da-ana'); await esperarTexto(d.page, 'Olá, Ana');
    afirmar(!(await d.page.$('#atalhos')), 'o módulo travado não pode dar atalho');
    await d.ctx.close();
  },
  /* O bloco das duas espécies com acesso rápido (casca 1.11): o atalho abre a tela do celular, e o cartão de baixo abre o
     sistema do Google, com o token, numa janela. O cartão não diz "funciona sem sinal", porque o sistema precisa. */
  T45_o_cartao_completo_abre_o_sistema: async function () {
    var M = { modulo: 'TERCEIRO', nome: 'Operação', url: 'https://modulo.teste.invalid/terceiro', perfil: 'SUPERVISOR', liberado: true };
    var x = loginComAna({ modulos: [M] }), a = await abrir(x.L), p = a.page;
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    afirmar((await texto(p, '#modulos')).indexOf('funciona sem sinal') < 0, 'o cartão do sistema completo não funciona sem sinal');
    var aguardar = a.ctx.waitForEvent('page');
    await p.click('#modulos .n-modulo[data-i="0"]');
    var janela = await aguardar;
    await janela.waitForURL(/modulo\.teste\.invalid\/terceiro\?t=tok-/);
    afirmar(/\/index\.html$|\/$/.test(p.url()) && !/blocos/.test(p.url()), 'o app não podia ir para a tela do celular: ' + p.url());
    await janela.close();
    await p.click('#atalhos [data-atalho="diario"]');
    await p.waitForURL(/\/blocos\/terceiro\/index\.html#ctx=/); await p.waitForSelector('#pronto');
    await a.ctx.close();
  },
  /* A tela do bloco fala com o servidor dela pelo Casca.postar (casca 1.11): o endereço do login, conferido pelo resumo,
     com o app e a versão do bloco. Com o endereço trocado, nada sai. */
  T44_o_postar_da_tela_do_bloco: async function () {
    var S = novoServidor(), x = anaComExemplo(), a = await abrir(x.L, { servidor: S });
    S.responder = function (c) { return c.acao === 'ligar' ? { ok: true, token: 'chave-1' } : { ok: true }; };
    await entrarNoExemplo(a, x);
    var r = await a.page.evaluate(function () { return Casca.postar({ acao: 'ligar', codigo: '123456' }); });
    var q = S.pedidos.filter(function (c) { return c.acao === 'ligar'; });
    afirmar(r.ok === true && r.token === 'chave-1', 'a tela devia receber a resposta do servidor: ' + JSON.stringify(r));
    afirmar(q.length === 1 && q[0].codigo === '123456' && q[0].app === 'exemplo' && q[0].versao === '1' && q[0].relogio && q[0].fuso !== undefined,
      'o pedido devia levar o app, a versão, o relógio e o fuso: ' + JSON.stringify(q[0]));
    afirmar(JSON.stringify(q[0]).indexOf(x.cpf) < 0 && JSON.stringify(q[0]).indexOf('sess-') < 0 && q[0].sessao === undefined, 'o postar não leva CPF nem sessão');
    await a.ctx.close();
    var T = novoServidor(), y = anaComExemplo(SERVIDOR_OUTRO), b = await abrir(y.L, { servidor: T });
    await entrarNoExemploPelaPagina(b, y);
    var e = await b.page.evaluate(function () { return Casca.postar({ acao: 'ligar', codigo: '123456' }).then(function () { return 'foi'; }, function (x) { return x; }); });
    afirmar(e && e.servidorRecusado && e.msg && T.noOutro.length === 0 && T.pedidos.length === 0, 'com o endereço que não bate, nada podia sair: ' + JSON.stringify(e) + ' / ' + T.noOutro.length);
    await b.ctx.close();
  },
  /* O app de campo da Operação dentro do App Compel (27/10/2026, decisão do Dalton às 20h07): o encarregado toca no acesso
     rápido, liga o celular à equipe só com o código (o endereço é o do login, conferido pelo resumo), entra na equipe
     com o token do Núcleo (sessaoDoNucleo, com a chave do ligar), e o diário encerrado sobe pela fila da casca com a
     sessão dele. Sem sinal, no dia seguinte, a tela abre direto. */
  T46_o_bloco_da_operacao_na_casca: async function () {
    var S = novoServidor(), OP = { modulo: 'OPERACAO', nome: 'Operação', url: SERVIDOR_OPERACAO, perfil: 'ENCARREGADO', liberado: true };
    S.responderOperacao = function (c) {
      if (c.acao === 'ligar') return { ok: true, token: 'chave-eq', aparelho: 'Celular 7', prefixo: 'CPL-DOU-B210', login: true, base: 'DOU', nome: 'Equipe B210', mat: '' };
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'sop-1', valeAte: Date.now() + 30 * 864e5, mat: '99901', nome: 'Ana Teste', funcoes: ['ENCARREGADO'], prefixos: ['CPL-DOU-B210'], via: 'NUCLEO' };
      if (c.acao === 'pacote') return { ok: false, erro: 'Sem pacote na bateria.' };
      if (c.acao === 'lancamento') return { ok: true };
      return { ok: true };
    };
    var x = loginComAna({ modulos: [OP] }), a = await abrir(x.L, { servidor: S }), p = a.page;
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    afirmar(!(await p.$('#modulos')), 'o encarregado não vê o sistema completo da Operação');
    await p.click('#atalhos [data-atalho="diario"]');
    await p.waitForURL(/\/blocos\/operacao\/index\.html#ctx=/);
    await p.waitForSelector('#ligCodigo');
    afirmar(!(await p.$('#ligUrl')), 'o endereço do servidor não se digita: vem do login');
    await p.fill('#ligCodigo', '123456'); await p.click('[data-acao="ligar"]');
    // "Ana Teste · 99901" só aparece na aba Hoje, depois de entrar (a tela de Entrar também diz o nome e a equipe).
    await p.waitForFunction(function () { return /Ana Teste · 99901/.test(document.getElementById('corpo').textContent); }, null, { timeout: 15000 });
    var lig = S.operacao.filter(function (c) { return c.acao === 'ligar'; }), ses = S.operacao.filter(function (c) { return c.acao === 'sessaoDoNucleo'; });
    afirmar(lig.length === 1 && lig[0].codigo === '123456' && lig[0].app === 'campo' && lig[0].versao === JSON.parse(fs.readFileSync(path.join(RAIZ, 'blocos/operacao/bloco.json'), 'utf8')).versao, 'o ligar devia ir ao servidor da Operação com o código, o app "campo" e a versão do bloco: ' + JSON.stringify(lig[0]));
    afirmar(ses.length === 1 && ses[0].aparelho === 'chave-eq' && /^tok-/.test(ses[0].token), 'a entrada devia ser o sessaoDoNucleo com a chave do ligar e o token do Núcleo: ' + JSON.stringify(ses[0]));
    afirmar(JSON.stringify(S.operacao).indexOf(x.cpf) < 0, 'nenhum pedido à Operação pode levar o CPF');
    afirmar((await p.evaluate(function () { return Casca.temSessao(); })).tem, 'a sessão da Operação devia ficar guardada na casca');
    // Um diário encerrado (plantão, sem foto) sobe pela fila da casca, com a sessão de quem o encerrou.
    await p.evaluate(function () {
      return guardarDiario({ id: 'd-teste-1', dia: hojeLocal(), estado: 'encerrado', encerradoEm: new Date().toISOString(), fotos: {}, arquivos: {},
        form: { prefixo: 'CPL-DOU-B210', matEnc: '99901', nomeEnc: 'Ana Teste', tipoDia: 'PLANTAO', pessoas: [], codigos: [] } });
    });
    // A tela manda sozinha ao ligar (enviar('celular ligado')); a trava da casca responde "ocupado" a quem chega junto.
    var r = { ocupado: true };
    for (var k = 0; k < 20 && r && r.ocupado; k++) { r = await p.evaluate(function () { return Casca.pedirEnvio(); }); if (r && r.ocupado) await new Promise(function (ok) { setTimeout(ok, 250); }); }
    var lanc = S.operacao.filter(function (c) { return c.acao === 'lancamento'; });
    // Subir pelo pedido do teste ou pelo envio que a tela já fazia sozinha dá no mesmo: uma vez, e não duas.
    afirmar(r && !r.ocupado && !r.erro && lanc.length === 1, 'o diário devia subir uma vez: ' + JSON.stringify(r) + ' / ' + lanc.length);
    afirmar(lanc[0].sessao === 'sop-1' && lanc[0].token === 'chave-eq' && lanc[0].app === 'campo' && lanc[0].pacote.prefixo === 'CPL-DOU-B210', 'o lançamento devia levar a sessão da casca e a chave do celular: ' + JSON.stringify({ s: lanc[0].sessao, t: lanc[0].token, app: lanc[0].app }));
    var estado = await p.evaluate(function () { return lerDiario('d-teste-1').then(function (d) { return d.estado; }); });
    afirmar(estado === 'enviado', 'o diário devia ficar como enviado, e ficou ' + estado);
    // O voltar leva ao Início do app.
    await p.click('#voltarApp'); await esperarTexto(p, 'Acesso rápido');
    // Sem sinal, a tela abre direto, com a pessoa que já entrou nesta equipe, e nada vai ao servidor. O "sem sinal" aqui é o
    // que o celular diz à página (navigator.onLine), que é o que a tela consulta; a cópia guardada pelo service worker é
    // provada no T16 e no T21.
    var antes = S.operacao.length;
    await a.ctx.addInitScript(function () { Object.defineProperty(Navigator.prototype, 'onLine', { get: function () { return false; } }); });
    await p.click('#atalhos [data-atalho="diario"]');
    await p.waitForFunction(function () { var c = document.getElementById('corpo'); return !!c && /Ana Teste · 99901/.test(c.textContent); }, null, { timeout: 15000 });
    afirmar(!(await p.$('#ligCodigo')) && !(await p.$('[data-acao="entrar"]')), 'sem sinal, quem já entrou não devia ver Ligar nem Entrar');
    afirmar(S.operacao.length === antes, 'sem sinal, nada podia ir ao servidor');
    await a.ctx.close();
  },
  /* Ligar sem código (Operação 7v.1-app2, cartas nº 18/19 da Operação, 18/11/2026): um toque liga o celular à equipe pelo
     sessaoDoNucleo SEM `aparelho`; depois da ligação, toda entrada leva a chave guardada; duas equipes pedem escolha;
     quem não é encarregado lê a frase do servidor e ainda tem o código. */
  T66_ligar_sem_codigo: async function () {
    var OP = { modulo: 'OPERACAO', nome: 'Operação', url: SERVIDOR_OPERACAO, perfil: 'ENCARREGADO', liberado: true };
    var sessao = function (extra) { return Object.assign({ ok: true, sessao: 'sop-1', valeAte: Date.now() + 30 * 864e5, mat: '99901', nome: 'Ana Teste', funcoes: ['ENCARREGADO'], prefixos: ['CPL-DOU-B210'], via: 'NUCLEO' }, extra || {}); };
    var abrirTela = async function (S) {
      var x = loginComAna({ modulos: [OP] }), a = await abrir(x.L, { servidor: S }), p = a.page;
      await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
      await p.click('#atalhos [data-atalho="diario"]'); await p.waitForSelector('#ligCodigo');
      return { a: a, p: p, x: x };
    };
    // 1) Um toque liga; o pedido não leva `aparelho`; a entrada seguinte leva a chave.
    var S = novoServidor();
    S.responderOperacao = function (c) {
      if (c.acao === 'sessaoDoNucleo') return c.aparelho ? sessao() : sessao({ ligacao: { token: 'chave-eq', prefixo: 'CPL-DOU-B210', base: 'DOU', aparelho: 'Celular 7', login: true } });
      if (c.acao === 'pacote') return { ok: false, erro: 'Sem pacote na bateria.' };
      // O envio que a tela faz sozinha ao ligar não pode levar o diário do R6 antes de a tela dizer que ele está na fila.
      if (c.acao === 'lancamento') return { ok: false, erro: 'Servidor ocupado.' };
      return { ok: true };
    };
    var t = await abrirTela(S), p = t.p;
    afirmar(!!(await p.$('[data-acao="ligarApp"]')), 'a tela devia ter o botão de ligar com um toque');
    afirmar(!S.operacao || S.operacao.length === 0, 'abrir a tela não pode chamar o servidor (cada chamada sem chave desliga o celular da equipe)');
    await p.click('[data-acao="ligarApp"]');
    await p.waitForFunction(function () { return /Ana Teste · 99901/.test(document.getElementById('corpo').textContent); }, null, { timeout: 15000 });
    var ses = S.operacao.filter(function (c) { return c.acao === 'sessaoDoNucleo'; });
    afirmar(ses.length === 1 && ses[0].aparelho === undefined && typeof ses[0].celular === 'string' && ses[0].celular.length <= 80, 'o primeiro pedido vai sem `aparelho` e com o `celular`: ' + JSON.stringify(ses[0]));
    afirmar(S.operacao.filter(function (c) { return c.acao === 'ligar'; }).length === 0, 'sem código, não há pedido de ligar');
    await p.evaluate(function () { return entrarPeloApp(); });
    ses = S.operacao.filter(function (c) { return c.acao === 'sessaoDoNucleo'; });
    afirmar(ses.length === 2 && ses[1].aparelho === 'chave-eq', 'depois de ligado, a entrada leva SEMPRE a chave guardada: ' + JSON.stringify(ses[1]));
    // Celular ligado que perdeu a chave não chama o servidor sem ela.
    await p.evaluate(function () { E.cfg.token = ''; return entrarPeloApp(); });
    afirmar(S.operacao.filter(function (c) { return c.acao === 'sessaoDoNucleo'; }).length === 2, 'sem chave guardada, a entrada não pode ir ao servidor sem `aparelho`');
    // R6: diário encerrado e ainda na fila => a tela diz que NÃO foi enviado.
    await p.evaluate(function () {
      var d = { id: 'd-r6', dia: hojeLocal(), estado: 'encerrado', encerradoEm: new Date().toISOString(), fotos: {}, arquivos: {},
        form: { prefixo: 'CPL-DOU-B210', matEnc: '99901', nomeEnc: 'Ana Teste', tipoDia: 'PLANTAO', pessoas: [], codigos: [] } };
      return guardarDiario(d).then(function () { return recarregarDiarios(); }).then(function () { E.aberto = d; irPara('encerrar'); });
    });
    await esperarTexto(p, 'Ainda NÃO foi enviado');
    await t.a.ctx.close();
    // 2) Duas equipes: escolher e pedir de novo com o prefixo.
    var S2 = novoServidor();
    S2.responderOperacao = function (c) {
      if (c.acao === 'sessaoDoNucleo' && !c.prefixo && !c.aparelho) return { ok: false, escolherEquipe: true, equipes: [{ base: 'DOU', prefixo: 'CPL-DOU-B210' }, { base: 'DOU', prefixo: 'CPL-DOU-B211' }] };
      if (c.acao === 'sessaoDoNucleo') return c.aparelho ? sessao() : sessao({ ligacao: { token: 'chave-2', prefixo: c.prefixo, base: 'DOU', aparelho: 'Celular 7', login: true } });
      return { ok: false, erro: 'Sem pacote.' };
    };
    var t2 = await abrirTela(S2);
    await t2.p.click('[data-acao="ligarApp"]'); await t2.p.waitForSelector('[data-acao="escolherEquipe"]');
    afirmar((await t2.p.$$('[data-acao="escolherEquipe"]')).length === 2, 'uma opção por equipe');
    await t2.p.click('[data-acao="escolherEquipe"][data-prefixo="CPL-DOU-B211"]');
    await t2.p.waitForFunction(function () { return /Ana Teste · 99901/.test(document.getElementById('corpo').textContent); }, null, { timeout: 15000 });
    var q = S2.operacao.filter(function (c) { return c.acao === 'sessaoDoNucleo'; });
    afirmar(q.length === 2 && q[1].prefixo === 'CPL-DOU-B211' && q[1].aparelho === undefined, 'a escolha vai no pedido, ainda sem `aparelho`: ' + JSON.stringify(q[1]));
    await t2.a.ctx.close();
    // 3) Não é encarregado: a frase do servidor aparece e o código continua à mão.
    var S3 = novoServidor();
    S3.responderOperacao = function (c) { return c.acao === 'sessaoDoNucleo' ? { ok: false, semEquipe: true, erro: 'Você não é encarregado de nenhuma equipe neste mês.' } : { ok: true }; };
    var t3 = await abrirTela(S3);
    await t3.p.click('[data-acao="ligarApp"]'); await esperarTexto(t3.p, 'Você não é encarregado de nenhuma equipe neste mês.');
    afirmar(!!(await t3.p.$('#ligCodigo')) && !!(await t3.p.$('[data-acao="ligar"]')), 'o código do supervisor continua disponível');
    await t3.a.ctx.close();
  },
  /* O gestor no celular da equipe (Operação 7v.1-app3, carta nº 23 da Operação, 23/11/2026): a escolha da equipe traz a
     base e ela volta no pedido; a entrada com `gestor` lança sem o "sou substituto" e mostra o aviso fixo. */
  T70_gestor_no_celular_da_equipe: async function () {
    var OP = { modulo: 'OPERACAO', nome: 'Operação', url: SERVIDOR_OPERACAO, perfil: 'ADMIN', liberado: true };
    var S = novoServidor();
    S.responderOperacao = function (c) {
      if (c.acao === 'sessaoDoNucleo' && !c.prefixo && !c.aparelho) return { ok: false, escolherEquipe: true, gestor: true, equipes: [{ base: 'NAN', prefixo: 'B203' }, { base: 'DOU', prefixo: 'B203' }] };
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'sop-g', valeAte: Date.now() + 864e5, mat: '99901', nome: 'Ana Teste', gestor: true, funcoes: ['ENCARREGADO', 'CAMPO'], prefixos: ['B203'],
        ligacao: c.aparelho ? undefined : { token: 'chave-g', prefixo: c.prefixo, base: c.base, aparelho: 'Celular G', login: true } };
      return { ok: false, erro: 'Sem pacote na bateria.' };
    };
    var x = loginComAna({ modulos: [OP] }), a = await abrir(x.L, { servidor: S }), p = a.page;
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    await p.click('#atalhos [data-atalho="diario"]'); await p.waitForSelector('#ligCodigo');
    await p.click('[data-acao="ligarApp"]'); await p.waitForSelector('[data-acao="escolherEquipe"]');
    await esperarTexto(p, 'não desliga');
    var botoes = await p.$$eval('[data-acao="escolherEquipe"]', function (l) { return l.map(function (b) { return b.getAttribute('data-base'); }); });
    afirmar(botoes.join(',') === 'DOU,NAN', 'a lista do gestor vem em ordem de base, com a base no botão: ' + botoes);
    await p.click('[data-acao="escolherEquipe"][data-base="NAN"]');
    await p.waitForSelector('#avisoGestor', { timeout: 15000 });
    var q = S.operacao.filter(function (c) { return c.acao === 'sessaoDoNucleo'; });
    afirmar(q.length === 2 && q[1].prefixo === 'B203' && q[1].base === 'NAN' && q[1].aparelho === undefined, 'a escolha leva o prefixo E a base: ' + JSON.stringify(q[1]));
    // Com o encarregado do mês sendo outra pessoa, o gestor lança sem o "sou substituto"; sem `gestor`, não.
    var r = await p.evaluate(function () {
      pacoteDe = function () { return { encarregadoDaEquipe: { mat: '11111', nome: 'João' } }; };
      var com = podeLancar(hojeLocal()); E.pessoa.gestor = false; var sem = podeLancar(hojeLocal()); E.pessoa.gestor = true;
      return { com: com, sem: sem, guardado: E.pessoas['99901'] && E.pessoas['99901'].gestor };
    });
    afirmar(r.com === true && r.sem === false && r.guardado === true, 'o gestor lança sem declarar substituto, e o `gestor` fica guardado: ' + JSON.stringify(r));
    await a.ctx.close();
  },
  /* N/A no diário (Operação 7v.1-app4, carta nº 25 da Operação, 24/11/2026): o componente tem três escolhas; "na" não
     bloqueia o encerramento e não entra em `pessoas` nem em `faltaram` do que sobe ao servidor. */
  T72_componente_na_nao_conta_como_presente_nem_ausente: async function () {
    var OP = { modulo: 'OPERACAO', nome: 'Operação', url: SERVIDOR_OPERACAO, perfil: 'ADMIN', liberado: true };
    var S = novoServidor();
    S.responderOperacao = function (c) { return { ok: false, erro: 'Sem pacote na bateria.' }; };
    var x = loginComAna({ modulos: [OP] }), a = await abrir(x.L, { servidor: S }), p = a.page;
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    await p.click('#atalhos [data-atalho="diario"]'); await p.waitForSelector('#ligCodigo');
    var r = await p.evaluate(function () {
      function com(estados) {
        // Só a conferência dos componentes está em jogo: o pacote e as regras do servidor entram como dublês vazios.
        pacoteDe = function () { return { listas: {} }; };
        regrasDe = function () { return { validarDiaDoApp: function () { return []; }, validarLancamentoPS: function () { return { v: {}, erros: [] }; } }; };
        aplicarDia = function () {}; contextoDe = function () { return {}; }; retratoDoDia = function () { return {}; }; diaDaEquipe = function () { return {}; };
        var d = { id: 'd1', dia: '2026-11-25', estado: 'rascunho', form: { prefixo: 'B203', tipoDia: 'OBRA', pessoas: estados.map(function (e, i) { return { mat: '1000' + i, nome: 'P' + i, estado: e }; }) }, fotos: {} };
        var erros = (conferirDiario(d).erros || []).filter(function (e) { return e.campo === 'pessoas'; });
        return { erros: erros.length, pac: pacoteDoDiario(d) };
      }
      var tres = com(['foi', 'faltou', 'na']), vazio = com(['foi', '']);
      return { tresErros: tres.erros, pessoas: tres.pac.pessoas.map(function (q) { return q.mat; }), faltaram: tres.pac.faltaram, vazioErros: vazio.erros };
    });
    afirmar(r.tresErros === 0, 'foi, não foi e N/A fecham sem aviso de componentes: ' + JSON.stringify(r));
    afirmar(r.pessoas.join() === '10000' && r.faltaram.join() === '10001', 'o N/A fica fora de pessoas e de faltaram: ' + JSON.stringify(r));
    afirmar(r.vazioErros === 1, 'componente sem marca continua pedindo marca: ' + JSON.stringify(r));
    await a.ctx.close();
  },
  /* Localização de cada lançamento (casca 1.28.0, Dalton 26/11/2026): `Casca.posicao()` devolve a posição do instante, ou
     { semGps: true } quando a pessoa nega, o aparelho não tem GPS ou não responde; e `carimboComLocal` leva isso em `local`. */
  /* O interruptor da Operação (carta nº 3 do App, 27/11/2026): no modo de hoje (Apps Script) o encarregado tem o "Diário da
     equipe" no acesso rápido, que abre a tela do celular guardada no app, e nenhum cartão de sistema. No modo 'servidor'
     o acesso rápido da Operação some e o cartão passa a abrir o sistema da Operação no endereço do login, com o token do
     Núcleo, sem a pessoa digitar a senha de novo. O padrão do repositório é o de hoje. */
  T74_o_interruptor_da_operacao: async function () {
    var padrao = fs.readFileSync(path.join(RAIZ, 'config/modo.js'), 'utf8');
    afirmar(/var MODO_DA_OPERACAO = 'servidor';/.test(padrao), 'o padrão do repositório tem de ser servidor (versão da virada)');
    // No modo de hoje o login devolve o endereço que o resumo do bloco reconhece; no modo servidor, o endereço do sistema novo.
    var OP = { modulo: 'OPERACAO', nome: 'Operação', url: 'https://modulo.teste.invalid/operacao/entrar', perfil: 'ENCARREGADO', liberado: true };
    var x = loginComAna({ modulos: [Object.assign({}, OP, { url: SERVIDOR_OPERACAO })] }), a = await abrir(x.L), p = a.page;
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    afirmar(!!(await p.$('#atalhos [data-atalho="diario"]')), 'no modo de hoje o encarregado tem o Diário da equipe no acesso rápido');
    afirmar(!(await p.$('#modulos .n-modulo')), 'no modo de hoje o encarregado não tem cartão de sistema completo');
    await a.ctx.close();
    var y = loginComAna({ modulos: [OP] }), b = await abrir(y.L, { modoOperacao: 'servidor' }), q = b.page;
    await entrarCpf(q, formatado(y.cpf), 'senha-da-ana'); await esperarTexto(q, 'Olá, Ana');
    // Relato do Dalton (30/11, depois da virada do Financeiro): o acesso rápido da Operação sumia no modo servidor e a pessoa só
    // achava o sistema em Sistemas completos. O botão volta, com a mesma regra de perfil, e abre o app de campo.
    afirmar(!!(await q.$('#atalhos [data-atalho="diario"]')), 'no modo servidor o Diário da equipe segue no acesso rápido, para quem tem o perfil');
    afirmar(!!(await q.$('#modulos .n-modulo[data-i="0"]')), 'no modo servidor o cartão da Operação aparece');
    var aguardar = b.ctx.waitForEvent('page');
    await q.click('#modulos .n-modulo[data-i="0"]');
    var janela = await aguardar;
    await janela.waitForURL(/modulo\.teste\.invalid\/operacao\/entrar#t=tok-/);   // o módulo completo (carta Operação → App nº 1)
    afirmar(janela.url().indexOf('?t=') < 0, 'o token da Operação nova vai no fragmento (#t=), que não chega ao registro do servidor: ' + janela.url());
    afirmar(!/blocos/.test(q.url()), 'o app não podia abrir a tela guardada do bloco antigo: ' + q.url());
    var aguardar2 = b.ctx.waitForEvent('page');
    await q.click('#atalhos [data-atalho="diario"]');
    var janela2 = await aguardar2;
    await janela2.waitForURL(/modulo\.teste\.invalid\/operacao\/celular#t=tok-/);
    afirmar(!/blocos/.test(q.url()), 'o atalho no modo servidor também não abre a tela guardada do bloco antigo: ' + q.url());
    await b.ctx.close();
  },
  /* A fila presa da Operação (condição 2 da Revisão, 30/11/2026; decisão 39). No modo 'servidor', o celular que ainda tem
     diário encerrado esperando no bloco antigo NÃO muda de sistema: o diário é dado de campo, e o bloco antigo é o único
     que o sabe enviar. A casca mostra o aviso e só passa ao sistema novo quando a fila esvazia. */
  T75_fila_presa_da_operacao_segura_a_troca: async function () {
    var OP = { modulo: 'OPERACAO', nome: 'Operação', url: 'https://modulo.teste.invalid/operacao/entrar', perfil: 'ENCARREGADO', liberado: true };
    var x = loginComAna({ modulos: [OP] }), a = await abrir(x.L, { modoOperacao: 'servidor' }), p = a.page;
    // O celular que já entrou antes tem guardado o endereço antigo, que o resumo do bloco reconhece; o login novo traz outro.
    await p.evaluate(function (u) { return cascaGravar('enderecos', { OPERACAO: u }); }, SERVIDOR_OPERACAO);
    function mexerNaFila(acao, estado) {
      return p.evaluate(function (par) { var acao = par[0], estado = par[1];
        return new Promise(function (ok) {
          var r = indexedDB.open('operacao-campo', 1);
          r.onupgradeneeded = function () { ['config', 'diarios', 'fotos'].forEach(function (n) { if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n, { keyPath: n === 'config' ? 'chave' : 'id' }); }); };
          r.onsuccess = function () {
            var t = r.result.transaction('diarios', 'readwrite'), l = t.objectStore('diarios');
            if (acao === 'poe') l.put({ id: 'd-presa', dia: '2026-11-29', estado: estado }); else l.delete('d-presa');
            t.oncomplete = function () { r.result.close(); ok(); };
          };
        });
      }, [acao, estado]);
    }
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    afirmar(!!(await p.$('#modulos .n-modulo[data-i="0"]')), 'fila vazia: o cartão do sistema novo aparece');
    await mexerNaFila('poe', 'encerrado'); await p.reload(); await esperarTexto(p, 'Olá, Ana');
    /* A fila é lida depois da saudação: conferir antes da leitura falhava de vez em quando (23/12/2026). */
    await esperarTexto(p, 'esperando');
    afirmar(!!(await p.$('#atalhos [data-atalho="diario"]')), 'fila com diário esperando: o Diário do bloco antigo continua no acesso rápido');
    afirmar(!(await p.$('#modulos .n-modulo[data-i="0"]')), 'fila com diário esperando: o cartão do sistema novo não aparece');
    afirmar(/diário.*esperando/i.test(await p.textContent('#corpo')), 'fila com diário esperando: a pessoa é avisada com palavras claras');
    // O rascunho do dia também segura a troca, e a pessoa lê o que fazer; e nada disso apaga o rascunho (só leitura).
    await mexerNaFila('tira'); await mexerNaFila('poe', 'rascunho'); await p.reload(); await esperarTexto(p, 'Olá, Ana');
    await esperarTexto(p, 'ermine e encerre');
    afirmar(!!(await p.$('#atalhos [data-atalho="diario"]')) && !(await p.$('#modulos .n-modulo[data-i="0"]')), 'rascunho aberto: o celular continua no bloco antigo');
    afirmar(/termine e encerre/i.test(await p.textContent('#corpo')), 'rascunho aberto: o aviso manda terminar e encerrar o diário');
    var restou = await p.evaluate(function () { return new Promise(function (ok) { var r = indexedDB.open('operacao-campo'); r.onsuccess = function () { var g = r.result.transaction('diarios').objectStore('diarios').get('d-presa'); g.onsuccess = function () { ok(g.result && g.result.estado); r.result.close(); }; }; }); });
    afirmar(restou === 'rascunho', 'a casca só lê: o rascunho continua guardado depois de abrir e reabrir o app (' + restou + ')');
    await mexerNaFila('tira'); await p.reload(); await esperarTexto(p, 'Olá, Ana');
    await p.waitForSelector('#modulos .n-modulo[data-i="0"]');
    afirmar(!!(await p.$('#modulos .n-modulo[data-i="0"]')) && !!(await p.$('#atalhos [data-atalho="diario"]')), 'fila esvaziada: o celular passa ao sistema novo sozinho (o cartão aparece; o atalho segue, agora para o sistema novo)');
    await a.ctx.close();
    // Fila que não dá para ler: na dúvida, fica no bloco antigo e avisa.
    var y = loginComAna({ modulos: [OP] }), b = await abrir(y.L, { modoOperacao: 'servidor' }), q = b.page;
    await q.evaluate(function (u) { return cascaGravar('enderecos', { OPERACAO: u }); }, SERVIDOR_OPERACAO);
    await b.ctx.addInitScript(function () { indexedDB.databases = function () { return Promise.reject(new Error('sem leitura')); }; });
    await q.reload(); await q.waitForSelector('#cpf');
    await entrarCpf(q, formatado(y.cpf), 'senha-da-ana'); await esperarTexto(q, 'Olá, Ana');
    afirmar(!!(await q.$('#atalhos [data-atalho="diario"]')) && !(await q.$('#modulos .n-modulo[data-i="0"]')), 'fila ilegível: o celular fica no bloco antigo');
    afirmar(/Não consegui conferir/.test(await q.textContent('#corpo')), 'fila ilegível: a pessoa é avisada');
    await b.ctx.close();
  },
  /* A regra geral por bloco (30/11/2026, pedido da Linha; versão 1.29.3): o endereço do login pode ir para o servidor novo antes
     de o bloco ir. (a) Celular que já tinha o endereço antigo: ele FICA guardado, o bloco continua abrindo e mandando para o
     servidor de sempre, e a fila não fica presa. (b) Celular que nunca entrou: não há endereço que o bloco reconheça; a tela do
     bloco some e o cartão abre o sistema (sem "funciona sem sinal"); a aba Dúvidas também some. */
  T76_endereco_novo_do_login_nao_derruba_o_bloco: async function () {
    var S = novoServidor(), x = anaComExemplo(SERVIDOR_OUTRO), a = await abrir(x.L, { servidor: S });
    await a.page.evaluate(function (u) { return cascaGravar('enderecos', { EXEMPLO: u }); }, SERVIDOR_EXEMPLO);
    await entrarNoExemplo(a, x);
    await anotar(a, 'com o endereço antigo guardado');
    for (var i = 0; i < 50 && !S.pedidos.length; i++) await a.page.waitForTimeout(100);
    afirmar(S.pedidos.length === 1 && S.noOutro.length === 0, 'celular que já entrou: o registro devia ir ao servidor de sempre e nada ao novo (' + S.pedidos.length + '/' + S.noOutro.length + ')');
    var guardado = await a.page.evaluate(function () { return cascaLer('enderecos').then(function (e) { return e.EXEMPLO; }); });
    afirmar(guardado === SERVIDOR_EXEMPLO, 'o endereço antigo devia continuar guardado; ficou ' + guardado);
    await a.ctx.close();
    var SUP = { modulo: 'SUPORTE', nome: 'Dúvidas', url: 'https://suporte.teste.invalid/novo', perfil: 'COLABORADOR', liberado: true };
    var y = loginComAna({ modulos: MODULOS_DA_ANA.concat([Object.assign({}, MODULO_EXEMPLO, { url: SERVIDOR_OUTRO }), SUP]) });
    var b = await abrir(y.L), q = b.page;
    await entrarCpf(q, y.cpf, 'senha-da-ana'); await esperarTexto(q, 'Olá, Ana');
    await q.waitForTimeout(500);
    afirmar(!(await q.isVisible('#abaDuvidas')), 'celular que nunca entrou: a aba Dúvidas não pode aparecer com o endereço que o bloco não reconhece');
    var cartao = await q.textContent('#modulos .n-modulo[data-i="5"]');
    afirmar(cartao.indexOf('funciona sem sinal') < 0, 'celular que nunca entrou: o cartão não pode prometer "funciona sem sinal": ' + cartao);
    await b.ctx.close();
  },
  /* Descartar diário (decisão 85 do Dalton, 30/11/2026): no aviso "há diário aberto", a pessoa escolhe UM diário da lista, e ele sai
     do aparelho depois de confirmação em dois passos que diz o que se perde (encerrado esperando envio: primeiro "Enviar agora", e
     uma confirmação a mais). As fotos saem junto, menos a que outra folha usa. Fica um registro do descarte no celular. O "já
     lançado por outro" aparece na lista mas NÃO segura a troca de sistema. */
  T77_descartar_diario_da_fila_presa: async function () {
    var OP = { modulo: 'OPERACAO', nome: 'Operação', url: 'https://modulo.teste.invalid/operacao/entrar', perfil: 'ENCARREGADO', liberado: true };
    var x = loginComAna({ modulos: [OP] }), a = await abrir(x.L, { modoOperacao: 'servidor' }), p = a.page;
    await p.evaluate(function (u) { return cascaGravar('enderecos', { OPERACAO: u }); }, SERVIDOR_OPERACAO);
    await p.evaluate(function () {
      function d(id, estado, extra) { return Object.assign({ id: id, dia: '2026-11-29', estado: estado, form: { prefixo: 'CPL-TST-A1', pessoas: [{}, {}], codigos: [{}] }, fotos: {} }, extra || {}); }
      return Promise.all([guardarFoto({ id: 'f-frente', blob: null }), guardarFoto({ id: 'f-rosto', blob: null }), guardarFoto({ id: 'f-outra', blob: null })]).then(function () {
        return Promise.all([guardarDiario(d('d-rasc', 'rascunho', { fotos: { FRENTE: 'f-frente' }, rosto: 'f-rosto' })),
          guardarDiario(d('d-ja', 'jaLancado', { rosto: 'f-rosto' })),
          guardarDiario(d('d-enc', 'encerrado', { fotos: { FRENTE: 'f-outra' } }))]);
      });
    });
    await p.reload(); await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    function nosDiarios() { return p.evaluate(function () { return listarDiarios().then(function (l) { return l.map(function (d) { return d.id; }).sort(); }); }); }
    function nasFotos() { return p.evaluate(function () { return new Promise(function (ok) { var r = indexedDB.open('operacao-campo'); r.onsuccess = function () { var q = r.result.transaction('fotos').objectStore('fotos').getAllKeys(); q.onsuccess = function () { ok(q.result.sort()); r.result.close(); }; }; }); }); }
    afirmar(/Descartar diário/.test(await p.textContent('#avisoFilaPresa')), 'o aviso da fila presa devia ter o botão "Descartar diário"');
    await p.click('[data-acao="abrirDescarte"]');
    var lista = await p.textContent('#descarte');
    afirmar(/29\/11\/2026/.test(lista) && /CPL-TST-A1/.test(lista) && /Rascunho/.test(lista) && /2 pessoas/.test(lista) && /1 código/.test(lista), 'a lista devia dizer dia, equipe, estado e o que tem dentro: ' + lista);
    afirmar(/Já lançado/i.test(lista) && /Encerrado/.test(lista), 'a lista devia trazer também o já lançado e o encerrado: ' + lista);
    // Passo 1: diz o que se perde; cancelar não apaga nada.
    await p.click('[data-acao="descartarEscolher"][data-id="d-rasc"]');
    afirmar(/perde/i.test(await p.textContent('#descarte')), 'o primeiro passo devia dizer o que se perde');
    await p.click('[data-acao="descartarCancelar"]');
    afirmar((await nosDiarios()).indexOf('d-rasc') >= 0, 'cancelar não pode apagar nada');
    // Passo 2: a segunda confirmação apaga SÓ o escolhido, as fotos dele, e a foto que outra folha usa fica.
    var pausa = function () { return p.waitForTimeout(700); };   // cada passo só aceita toque depois de uma pausa (toque duplo)
    await p.click('[data-acao="descartarEscolher"][data-id="d-rasc"]'); await pausa(); await p.click('[data-acao="descartarPasso2"]');
    afirmar((await nosDiarios()).indexOf('d-rasc') >= 0, 'depois do primeiro "continuar" o diário ainda existe');
    await pausa(); await p.click('[data-acao="descartarDeVez"]');
    for (var i = 0; i < 30 && (await nosDiarios()).indexOf('d-rasc') >= 0; i++) await p.waitForTimeout(100);
    afirmar(JSON.stringify(await nosDiarios()) === JSON.stringify(['d-enc', 'd-ja']), 'só o escolhido devia sair: ' + JSON.stringify(await nosDiarios()));
    afirmar(JSON.stringify(await nasFotos()) === JSON.stringify(['f-outra', 'f-rosto']), 'a foto dele sai, a que outra folha usa fica: ' + JSON.stringify(await nasFotos()));
    var reg = await p.evaluate(function () { return cascaLer('descartes'); });
    afirmar(reg && reg.length === 1 && reg[0].dia === '2026-11-29' && reg[0].equipe === 'CPL-TST-A1' && reg[0].estado === 'rascunho' && reg[0].em && reg[0].quem === '99901', 'devia ficar o registro do descarte (dia, equipe, hora, quem): ' + JSON.stringify(reg));
    // Encerrado esperando envio: aparece o "Enviar agora" e o descarte pede um passo a mais.
    afirmar(!!(await p.$('#descarte [data-acao="enviarBloco"]')), 'o encerrado devia oferecer "Enviar agora" antes de descartar');
    await p.click('[data-acao="descartarEscolher"][data-id="d-enc"]'); await pausa(); await p.click('[data-acao="descartarPasso2"]'); await pausa(); await p.click('[data-acao="descartarPasso3"]');
    afirmar((await nosDiarios()).indexOf('d-enc') >= 0, 'o encerrado não sai com duas confirmações só');
    await pausa(); await p.click('[data-acao="descartarDeVez"]');
    for (var j = 0; j < 30 && (await nosDiarios()).indexOf('d-enc') >= 0; j++) await p.waitForTimeout(100);
    afirmar(JSON.stringify(await nosDiarios()) === JSON.stringify(['d-ja']), 'com a terceira confirmação o encerrado sai: ' + JSON.stringify(await nosDiarios()));
    // O "já lançado por outro" não segura a troca: sobrou só ele, e o celular passa ao sistema novo.
    await p.waitForFunction(function () { return !!document.querySelector('#modulos .n-modulo[data-i="0"]'); }, null, { timeout: 15000 });
    afirmar(!!(await p.$('#modulos .n-modulo[data-i="0"]')), 'só o já lançado sobrou: o celular devia passar ao sistema novo (o cartão aparece)');
    await a.ctx.close();
  },
  /* O descarte contra toque duplo, envio andando e falha no meio (Revisão → App nº 6, 30/11/2026). */
  T78_descartar_diario_resiste_a_toque_duplo_e_a_envio_andando: async function () {
    var OP = { modulo: 'OPERACAO', nome: 'Operação', url: 'https://modulo.teste.invalid/operacao/entrar', perfil: 'ENCARREGADO', liberado: true };
    var x = loginComAna({ modulos: [OP] }), a = await abrir(x.L, { modoOperacao: 'servidor' }), p = a.page;
    await p.evaluate(function (u) { return cascaGravar('enderecos', { OPERACAO: u }); }, SERVIDOR_OPERACAO);
    await p.evaluate(function () {
      function d(id, estado, extra) { return Object.assign({ id: id, dia: '2026-11-29', estado: estado, form: { prefixo: 'CPL-TST-A1', pessoas: [{}], codigos: [{}] }, fotos: {} }, extra || {}); }
      return Promise.all([guardarFoto({ id: 'g1', blob: null }), guardarFoto({ id: 'g2', blob: null })]).then(function () {
        return Promise.all([guardarDiario(d('d-a', 'rascunho', { fotos: { FRENTE: 'g1', VERSO: 'g2' } })), guardarDiario(d('d-b', 'rascunho')), guardarDiario(d('d-c', 'encerrado'))]);
      });
    });
    await p.reload(); await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    function nosDiarios() { return p.evaluate(function () { return listarDiarios().then(function (l) { return l.map(function (d) { return d.id; }).sort(); }); }); }
    await p.click('[data-acao="abrirDescarte"]');
    // 1. Toque duplo: dois cliques seguidos no "Continuar" não passam por duas confirmações.
    await p.click('[data-acao="descartarEscolher"][data-id="d-b"]'); await p.waitForTimeout(700);
    await p.evaluate(function () { var b = document.querySelector('[data-acao="descartarPasso2"]'); b.click(); b.click(); document.querySelector('[data-acao="descartarDeVez"]') && document.querySelector('[data-acao="descartarDeVez"]').click(); });
    await p.waitForTimeout(300);
    afirmar((await nosDiarios()).indexOf('d-b') >= 0, 'toque duplo: o diário não podia sair antes da última confirmação');
    afirmar(!!(await p.$('[data-acao="descartarDeVez"]')), 'toque duplo: a tela devia estar na última confirmação');
    // O botão final fica em outro lugar: o primeiro botão do passo 1 ("Continuar") e o final não ocupam o mesmo ponto de toque.
    await p.waitForTimeout(700); await p.click('[data-acao="descartarCancelar"]');
    afirmar((await nosDiarios()).indexOf('d-b') >= 0, 'cancelar na última confirmação não apaga');
    // 2. Envio andando: o descarte espera a trava do envio e nada é apagado.
    await p.evaluate(function () { window.__soltar = null; navigator.locks.request('app-compel-enviar-operacao', function () { return new Promise(function (ok) { window.__soltar = ok; }); }); });
    await p.waitForFunction(function () { return !!window.__soltar; });
    await p.click('[data-acao="descartarEscolher"][data-id="d-a"]'); await p.waitForTimeout(700); await p.click('[data-acao="descartarPasso2"]'); await p.waitForTimeout(700); await p.click('[data-acao="descartarDeVez"]');
    await p.waitForFunction(function () { return /envio está andando/i.test(document.body.textContent); }, null, { timeout: 10000 });
    afirmar((await nosDiarios()).indexOf('d-a') >= 0, 'com o envio andando, o diário não pode ser apagado');
    await p.evaluate(function () { window.__soltar(); });
    // 3. Diário mudou de estado no meio dos passos: recomeça.
    await p.click('[data-acao="abrirDescarte"]').catch(function () { });
    await p.click('[data-acao="descartarEscolher"][data-id="d-b"]'); await p.waitForTimeout(700);
    await p.evaluate(function () { return lerDiario('d-b').then(function (d) { d.estado = 'encerrado'; return guardarDiario(d); }).then(function () { return lerFilaDaOperacao(); }); });
    await p.click('[data-acao="descartarPasso2"]');
    afirmar(/mudou enquanto/i.test(await p.textContent('#descarte')), 'estado mudou entre os passos: a tela devia recomeçar');
    // 4. Foto que falha no meio: o diário já saiu primeiro; sobra foto órfã, nunca diário pela metade.
    await p.evaluate(function () { window.__apagarFotoOriginal = apagarFoto; apagarFoto = function (id) { return id === 'g2' ? Promise.reject(new Error('falhou')) : window.__apagarFotoOriginal(id); }; });
    await p.click('[data-acao="descartarEscolher"][data-id="d-a"]'); await p.waitForTimeout(700); await p.click('[data-acao="descartarPasso2"]'); await p.waitForTimeout(700); await p.click('[data-acao="descartarDeVez"]');
    for (var i = 0; i < 30 && (await nosDiarios()).indexOf('d-a') >= 0; i++) await p.waitForTimeout(100);
    afirmar((await nosDiarios()).indexOf('d-a') < 0, 'a falha numa foto não pode deixar o diário vivo: ' + JSON.stringify(await nosDiarios()));
    var reg = await p.evaluate(function () { return cascaLer('descartes'); });
    afirmar(reg && reg.length === 1, 'um descarte, um registro (' + JSON.stringify(reg) + ')');
    // 5. "Tirar meus dados deste celular" leva o registro junto.
    // Há o que enviar: a casca avisa antes (24/12/2026), e aqui a pessoa confirma.
    var aviso = ''; p.once('dialog', function (d) { aviso = d.message(); d.accept(); });
    await p.evaluate(function () { return esquecerNesteCelular(); });
    await p.waitForTimeout(300);
    afirmar(/por enviar/.test(aviso), 'com lançamento parado, devia avisar antes de tirar os dados: ' + aviso);
    afirmar(((await p.evaluate(function () { return cascaLer('descartes'); })) || []).length === 0, 'tirar os dados do celular devia limpar o registro dos descartes');
    await a.ctx.close();
  },
  /* O resumo em lista (casca 1.29.5, decisão da Linha, 30/11/2026): o bloco publicado na transição reconhece o servidor de hoje E o
     novo, e o T0 é só o login trocar o endereço do módulo. Um terceiro endereço continua recusado, e a lista só vale até dois. */
  T79_resumo_em_lista_antigo_e_novo: async function () {
    function suporte(url) { return { modulo: 'SUPORTE', nome: 'Dúvidas', url: url, perfil: 'COLABORADOR', liberado: true }; }
    // (a) antes do T0: o login ainda traz o servidor de hoje; a aba Dúvidas aparece.
    var x = loginComAna({ modulos: [suporte(SERVIDOR_OUTRO)] }), a = await abrir(x.L), p = a.page;
    await entrarCpf(p, x.cpf, 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana'); await p.waitForTimeout(400);
    afirmar(await p.isVisible('#abaDuvidas'), 'antes do T0 (endereço de hoje): a aba Dúvidas devia aparecer');
    await a.ctx.close();
    // (b) depois do T0: o login traz o servidor novo; guarda o novo, e a aba continua.
    var y = loginComAna({ modulos: [suporte(SERVIDOR_SUPORTE_NOVO)] }), b = await abrir(y.L), q = b.page;
    await q.evaluate(function (u) { return cascaGravar('enderecos', { SUPORTE: u }); }, SERVIDOR_OUTRO);
    await entrarCpf(q, y.cpf, 'senha-da-ana'); await esperarTexto(q, 'Olá, Ana'); await q.waitForTimeout(400);
    afirmar(await q.isVisible('#abaDuvidas'), 'depois do T0 (endereço novo): a aba Dúvidas devia continuar');
    var guardado = await q.evaluate(function () { return cascaLer('enderecos').then(function (e) { return e.SUPORTE; }); });
    afirmar(guardado === SERVIDOR_SUPORTE_NOVO, 'depois do T0 o endereço novo devia ficar guardado; ficou ' + guardado);
    await b.ctx.close();
    // (c) um terceiro endereço continua recusado: o bloco some, como qualquer endereço que o resumo não reconhece.
    var z = loginComAna({ modulos: [suporte('https://terceiro.teste.invalid/exec')] }), c = await abrir(z.L), r = c.page;
    await entrarCpf(r, z.cpf, 'senha-da-ana'); await esperarTexto(r, 'Olá, Ana'); await r.waitForTimeout(400);
    afirmar(!(await r.isVisible('#abaDuvidas')), 'um terceiro endereço devia continuar recusado (a aba some)');
    // (d) a lista só vale até dois: a terceira linha, se chegasse, seria ignorada.
    var n = await r.evaluate(function () { return cascaResumosDoBloco({ resumos: ['a', 'b', 'c'] }).length; });
    afirmar(n === 2, 'a casca só devia reconhecer até dois resumos; reconheceu ' + n);
    await c.ctx.close();
  },
  /* O endereço antigo de um sistema que mudou de lugar (30/11/2026, pedido da Linha para a virada do Financeiro): quem estava com o app
     aberto e logado segue no endereço antigo até a próxima entrada. Quando o antigo some, o erro tem de dizer o que fazer ("entre
     de novo", que é o que traz o endereço novo), em vez de "vai de novo", que nunca resolve. Sem sinal, a frase continua a de sempre. */
  T80_endereco_antigo_morto_diz_para_entrar_de_novo: async function () {
    var x = loginComAna({ modulos: MODULOS_DA_ANA }), a = await abrir(x.L), p = a.page;
    var r = await p.evaluate(async function () {
      var out = {};
      async function tenta(f, onLine) {
        window.fetch = f; Object.defineProperty(Navigator.prototype, 'onLine', { configurable: true, get: function () { return onLine; } });
        try { await cascaPostar('https://antigo.teste.invalid/exec', {}, { app: 'x', versao: '1' }); return 'sem erro'; } catch (e) { return e && e.msg || String(e); }
      }
      out.naoJson = await tenta(function () { return Promise.resolve({ text: function () { return Promise.resolve('<html>Não foi possível abrir o arquivo</html>'); } }); }, true);
      out.caiu = await tenta(function () { return Promise.reject(new TypeError('Failed to fetch')); }, true);
      out.semSinal = await tenta(function () { return Promise.reject(new TypeError('Failed to fetch')); }, false);
      return out;
    });
    afirmar(/entre de novo/i.test(r.naoJson), 'resposta que não é JSON: devia mandar entrar de novo; veio: ' + r.naoJson);
    afirmar(/entre de novo/i.test(r.caiu), 'resposta que não chega, com sinal: devia mandar entrar de novo; veio: ' + r.caiu);
    afirmar(r.semSinal === 'Sem sinal.', 'sem sinal a frase não muda; veio: ' + r.semSinal);
    await a.ctx.close();
  },
  /* Um url só por módulo na grade (30/11/2026, Financeiro na virada): no servidor novo o módulo tem dois endereços, a porta do bloco
     (/financeiro/api/app) e o sistema (/financeiro/entrar), e a grade tem uma célula só. O bloco declara os dois CAMINHOS (nunca o
     servidor): se o url do login termina na porta dele, o cartão abre a origem + o caminho do sistema, com o token no fragmento;
     qualquer outro url (o do Apps Script) abre como sempre. */
  /* O atalho com "tela" (Financeiro, 05/12/2026: a FIN-24 "Gastei do meu bolso" no acesso rápido): no servidor novo ele abre o sistema
     inteiro, com o token, JÁ NA TELA pedida (&tela= no fragmento), e não a tela do bloco. Com o url antigo (Apps Script) não há
     sistema novo para abrir, e o atalho segue para a tela do bloco, como os outros. */
  T89_atalho_com_tela_abre_o_sistema_novo_na_tela: async function () {
    var NOVO = { modulo: 'TERCEIRO', nome: 'Financeiro', url: 'https://modulo.teste.invalid/terceiro/api/app', perfil: 'SUPERVISOR', liberado: true };
    var x = loginComAna({ modulos: [NOVO] }), a = await abrir(x.L), p = a.page;
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    var aguardar = a.ctx.waitForEvent('page');
    await p.click('#atalhos [data-atalho="gastei"]');
    var janela = await aguardar;
    await janela.waitForURL(/modulo\.teste\.invalid\/terceiro\/entrar#t=tok-[^&]+&tela=TER-24$/);
    afirmar(!/\/blocos\//.test(p.url()), 'o app não podia ir para a tela do bloco: ' + p.url());
    await janela.close(); await a.ctx.close();
    var ANTIGO = Object.assign({}, NOVO, { url: 'https://modulo.teste.invalid/terceiro' });
    var y = loginComAna({ modulos: [ANTIGO] }), b = await abrir(y.L), q = b.page;
    await entrarCpf(q, formatado(y.cpf), 'senha-da-ana'); await esperarTexto(q, 'Acesso rápido');
    await q.click('#atalhos [data-atalho="gastei"]');
    await q.waitForURL(/\/blocos\/terceiro\/index\.html#ctx=/);
    await b.ctx.close();
  },
  /* O formato do código de tela (Revisão → Linha nº 352, leve 3): o T89 só prova o código certo. Aqui, o que NÃO pode virar pedaço do
     endereço: com "&", "#", "/", espaço, minúscula, sem hífen ou longo demais, o atalho abre o sistema sem a tela (o fragmento não ganha
     parâmetro a mais). */
  T90_codigo_de_tela_fora_do_formato_nao_entra_no_endereco: async function () {
    var x = loginComAna({}), a = await abrir(x.L), p = a.page;
    var r = await p.evaluate(function () {
      var bons = ['FIN-24', 'TER-24', 'OP-1', 'NUCLEO-999'], maus = ['', 'FIN-24&x=1', 'FIN-24#a', '../FIN-24', 'FIN 24', 'fin-24', 'FIN24', 'FIN-1234', 'FINANCE-24', 'FIN-24' + String.fromCharCode(10)];
      return { bons: bons.filter(function (t) { return !CASCA_CODIGO_DE_TELA.test(t); }), maus: maus.filter(function (t) { return CASCA_CODIGO_DE_TELA.test(t); }) };
    });
    afirmar(r.bons.length === 0, 'códigos certos recusados: ' + JSON.stringify(r.bons));
    afirmar(r.maus.length === 0, 'códigos fora do formato aceitos: ' + JSON.stringify(r.maus));
    await a.ctx.close();
  },
  T81_cartao_abre_o_sistema_quando_o_url_e_a_porta_do_bloco: async function () {
    var NOVO = { modulo: 'TERCEIRO', nome: 'Financeiro', url: 'https://modulo.teste.invalid/terceiro/api/app', perfil: 'SUPERVISOR', liberado: true };
    var x = loginComAna({ modulos: [NOVO] }), a = await abrir(x.L), p = a.page;
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    var aguardar = a.ctx.waitForEvent('page');
    await p.click('#modulos .n-modulo[data-i="0"]');
    var janela = await aguardar;
    await janela.waitForURL(/modulo\.teste\.invalid\/terceiro\/entrar#t=tok-/);
    afirmar(janela.url().indexOf('?t=') < 0 && janela.url().indexOf('/api/app') < 0, 'no servidor novo o cartão abre o sistema, sem a porta e sem ?t=: ' + janela.url());
    await janela.close(); await a.ctx.close();
    // Com o url antigo (Apps Script) o cartão abre como sempre: o url com ?t=.
    var ANTIGO = Object.assign({}, NOVO, { url: 'https://modulo.teste.invalid/terceiro' });
    var y = loginComAna({ modulos: [ANTIGO] }), b = await abrir(y.L), q = b.page;
    await entrarCpf(q, formatado(y.cpf), 'senha-da-ana'); await esperarTexto(q, 'Acesso rápido');
    var aguardar2 = b.ctx.waitForEvent('page');
    await q.click('#modulos .n-modulo[data-i="0"]');
    var janela2 = await aguardar2;
    await janela2.waitForURL(/modulo\.teste\.invalid\/terceiro\?t=tok-/);
    await b.ctx.close();
  },
  /* O Financeiro no servidor novo (30/11/2026): a foto do comprovante CONTINUA obrigatória (decisão da Linha). Com a rota da foto ainda
     não ligada, a tela mostra a frase do servidor e não deixa salvar; com a rota ligada, o link que ela devolve (o endereço próprio do
     servidor novo) é o que vai no lançamento, em \`links\`. */
  T82_financeiro_foto_obrigatoria_e_link_proprio_no_lancamento: async function () {
    var FIN = { modulo: 'FINANCEIRO', nome: 'Prestar contas', url: SERVIDOR_EXEMPLO, perfil: 'COLABORADOR', liberado: true };
    var caixa = { id: 'CX-1', tipo: 'Viagem', mes: '2026-11', aprovado: '100,00', prestado: '0,00', saldo: '100,00', prazo: '', atrasado: false, status: 'A', statusTexto: 'Aberto', podePrestar: true };
    var LINK = 'https://servidor.teste.invalid/financeiro/api/comprovante/abc123';
    async function rodar(fotoLigada) {
      var S = novoServidor(), x = loginComAna({ modulos: [FIN] }), a = await abrir(x.L, { servidor: S }), p = a.page;
      S.responder = function (c) {
        if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'sf-1', valeAte: Date.now() + 6 * 36e5 };
        if (c.acao === 'meusCaixas') return { ok: true, itens: [caixa] };
        if (c.acao === 'caixa') return { ok: true, caixa: caixa, linhas: [], foraDoPrevisto: null };
        if (c.acao === 'classificacoes') return { ok: true, itens: [{ id: 'CXC001', nome: 'Combustível', grupo: '', dica: '' }] };
        if (c.acao === 'guardarFoto') return fotoLigada ? { ok: true, link: LINK, nome: 'foto.jpg' } : { ok: false, naoLigado: true, erro: 'O envio da foto do comprovante ainda não está ligado neste servidor.' };
        if (c.acao === 'lancarItem') return { ok: true, id: 'L1', foraDoPrevisto: true, jaLancado: '10,00', faltaPrestar: '90,00', sugereEnviar: false };
        return { ok: true };
      };
      await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
      await p.click('#atalhos [data-atalho="prestar"]'); await p.waitForURL(/\/blocos\/financeiro\/index\.html#ctx=/); await esperarTexto(p, 'Nova despesa');
      await p.fill('[data-campo="valor"]', '10,00'); await p.fill('[data-campo="fornecedor"]', 'Posto Teste'); await p.selectOption('[data-campo="idClassificacao"]', 'CXC001');
      await p.evaluate(function () {
        var c = document.createElement('canvas'); c.width = 20; c.height = 20; c.getContext('2d').fillRect(0, 0, 20, 20);
        return new Promise(function (ok) { c.toBlob(function (b) { tirarFoto(new File([b], 'f.jpg', { type: 'image/jpeg' })); ok(); }, 'image/jpeg'); });
      });
      return { S: S, a: a, p: p };
    }
    var r1 = await rodar(false);
    await esperarTexto(r1.p, 'ainda não está ligado');
    afirmar(await r1.p.isDisabled('[data-acao="salvar"]'), 'com a foto não ligada, a foto continua obrigatória: o salvar fica apagado');
    await r1.a.ctx.close();
    var r2 = await rodar(true);
    await r2.p.waitForFunction(function () { var b = document.querySelector('[data-acao="salvar"]'); return b && !b.disabled; }, null, { timeout: 10000 });
    await r2.p.click('[data-acao="salvar"]'); await esperarTexto(r2.p, 'Despesa salva');
    var f = r2.S.pedidos.filter(function (c) { return c.acao === 'guardarFoto'; })[0], q = r2.S.pedidos.filter(function (c) { return c.acao === 'lancarItem'; })[0];
    afirmar(f && f.tipo === 'image/jpeg' && f.nome === 'foto.jpg' && f.idCaixa === 'CX-1' && /^[A-Za-z0-9+\/=]+$/.test(f.dados) && /^[A-Za-z0-9_-]{1,64}$/.test(f.chave), 'a foto devia ir no formato da rota: JPEG, base64 sem prefixo, chave válida: ' + JSON.stringify(f && { tipo: f.tipo, nome: f.nome, idCaixa: f.idCaixa, chave: f.chave }));
    afirmar(q && q.links.length === 1 && q.links[0] === LINK, 'o lançamento devia levar o link próprio devolvido pela rota: ' + JSON.stringify(q && q.links));
    await r2.a.ctx.close();
  },
  /* Revisão App 10: "1.500" virava R$ 1,50 (o ponto lido como decimal). Em dinheiro o erro é silencioso, então o ponto sem vírgula
     que não é centavo (3 dígitos depois dele, ou mais de um ponto) é recusado com a frase que ensina a vírgula. "12.50" segue valendo. */
  T83_financeiro_valor_com_ponto_ambiguo_e_recusado: async function () {
    var FIN = { modulo: 'FINANCEIRO', nome: 'Prestar contas', url: SERVIDOR_EXEMPLO, perfil: 'COLABORADOR', liberado: true };
    var caixa = { id: 'CX-1', tipo: 'Viagem', mes: '2026-11', aprovado: '100,00', prestado: '0,00', saldo: '100,00', prazo: '', atrasado: false, status: 'A', statusTexto: 'Aberto', podePrestar: true };
    var S = novoServidor(), x = loginComAna({ modulos: [FIN] }), a = await abrir(x.L, { servidor: S }), p = a.page;
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'sf-1', valeAte: Date.now() + 6 * 36e5 };
      if (c.acao === 'meusCaixas') return { ok: true, itens: [caixa] };
      if (c.acao === 'caixa') return { ok: true, caixa: caixa, linhas: [], foraDoPrevisto: null };
      if (c.acao === 'classificacoes') return { ok: true, itens: [{ id: 'CXC001', nome: 'Combustível', grupo: '', dica: '' }] };
      if (c.acao === 'guardarFoto') return { ok: true, link: 'https://servidor.teste.invalid/financeiro/api/comprovante/abc123', nome: 'foto.jpg' };
      if (c.acao === 'lancarItem') return { ok: true, id: 'L1', foraDoPrevisto: false, jaLancado: '10,00', faltaPrestar: '90,00', sugereEnviar: false };
      return { ok: true };
    };
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    await p.click('#atalhos [data-atalho="prestar"]'); await p.waitForURL(/\/blocos\/financeiro\/index\.html#ctx=/); await esperarTexto(p, 'Nova despesa');
    await p.fill('[data-campo="fornecedor"]', 'Posto Teste'); await p.selectOption('[data-campo="idClassificacao"]', 'CXC001');
    await p.evaluate(function () {
      var c = document.createElement('canvas'); c.width = 20; c.height = 20; c.getContext('2d').fillRect(0, 0, 20, 20);
      return new Promise(function (ok) { c.toBlob(function (b) { tirarFoto(new File([b], 'f.jpg', { type: 'image/jpeg' })); ok(); }, 'image/jpeg'); });
    });
    /* A foto redesenha o formulário quando chega: digitar antes disso perdia o valor no campo trocado (23/12/2026). */
    await p.waitForFunction(function () { return F.fotos.length === 1 && !S.ocupado; }, null, { timeout: 10000 });
    async function salvarLiberado() { return !(await p.isDisabled('[data-acao="salvar"]')); }
    var ambiguos = ['1.500', '12.345', '1.234.567', '.500'];
    for (var i = 0; i < ambiguos.length; i++) {
      await p.fill('[data-campo="valor"]', ambiguos[i]);
      await p.waitForFunction(function () { return /Use vírgula para os centavos/.test(document.body.innerText); }, null, { timeout: 10000 });
      afirmar(!(await salvarLiberado()), '"' + ambiguos[i] + '" devia ser recusado, não lido como centavos');
    }
    var validos = [['1.500,00', 1500], ['12.50', 12.5], ['12,5', 12.5], ['1500', 1500]];
    for (var j = 0; j < validos.length; j++) {
      await p.fill('[data-campo="valor"]', validos[j][0]);
      await p.waitForFunction(function () { var b = document.querySelector('[data-acao="salvar"]'); return b && !b.disabled; }, null, { timeout: 10000 });
      afirmar(!/Use vírgula para os centavos/.test(await p.evaluate(function () { return document.body.innerText; })), '"' + validos[j][0] + '" é valor claro: sem a frase de recusa');
    }
    await p.fill('[data-campo="valor"]', '1.500,00');
    await p.click('[data-acao="salvar"]'); await esperarTexto(p, 'Despesa salva');
    var q = S.pedidos.filter(function (c) { return c.acao === 'lancarItem'; })[0];
    afirmar(q && q.valor === 1500, 'o valor enviado devia ser 1500: ' + JSON.stringify(q && q.valor));
    await a.ctx.close();
  },
  /* Médio leve da Revisão App 10: "1,234,56" virava 1,23 sem aviso (só a primeira vírgula virava decimal). Mais de uma vírgula, ou
     mais de 2 dígitos depois da vírgula, é recusado como o ponto ambíguo do T83. */
  T84_financeiro_valor_com_virgulas_demais_e_recusado: async function () {
    var FIN = { modulo: 'FINANCEIRO', nome: 'Prestar contas', url: SERVIDOR_EXEMPLO, perfil: 'COLABORADOR', liberado: true };
    var caixa = { id: 'CX-1', tipo: 'Viagem', mes: '2026-11', aprovado: '100,00', prestado: '0,00', saldo: '100,00', prazo: '', atrasado: false, status: 'A', statusTexto: 'Aberto', podePrestar: true };
    var S = novoServidor(), x = loginComAna({ modulos: [FIN] }), a = await abrir(x.L, { servidor: S }), p = a.page;
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'sf-1', valeAte: Date.now() + 6 * 36e5 };
      if (c.acao === 'meusCaixas') return { ok: true, itens: [caixa] };
      if (c.acao === 'caixa') return { ok: true, caixa: caixa, linhas: [], foraDoPrevisto: null };
      if (c.acao === 'classificacoes') return { ok: true, itens: [{ id: 'CXC001', nome: 'Combustível', grupo: '', dica: '' }] };
      if (c.acao === 'guardarFoto') return { ok: true, link: 'https://servidor.teste.invalid/financeiro/api/comprovante/abc123', nome: 'foto.jpg' };
      if (c.acao === 'lancarItem') return { ok: true, id: 'L1', foraDoPrevisto: false, jaLancado: '10,00', faltaPrestar: '90,00', sugereEnviar: false };
      return { ok: true };
    };
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    await p.click('#atalhos [data-atalho="prestar"]'); await p.waitForURL(/\/blocos\/financeiro\/index\.html#ctx=/); await esperarTexto(p, 'Nova despesa');
    await p.fill('[data-campo="fornecedor"]', 'Posto Teste'); await p.selectOption('[data-campo="idClassificacao"]', 'CXC001');
    await p.evaluate(function () {
      var c = document.createElement('canvas'); c.width = 20; c.height = 20; c.getContext('2d').fillRect(0, 0, 20, 20);
      return new Promise(function (ok) { c.toBlob(function (b) { tirarFoto(new File([b], 'f.jpg', { type: 'image/jpeg' })); ok(); }, 'image/jpeg'); });
    });
    /* A foto redesenha o formulário quando chega: digitar antes disso perdia o valor no campo trocado (23/12/2026). */
    await p.waitForFunction(function () { return F.fotos.length === 1 && !S.ocupado; }, null, { timeout: 10000 });
    async function salvarLiberado() { return !(await p.isDisabled('[data-acao="salvar"]')); }
    var ambiguos = ['1,234,56', '1,234', '12,345,678', '1.234,567'];
    for (var i = 0; i < ambiguos.length; i++) {
      await p.fill('[data-campo="valor"]', ambiguos[i]);
      await p.waitForFunction(function () { return /Use vírgula só uma vez/.test(document.body.innerText); }, null, { timeout: 10000 });
      afirmar(await p.isDisabled('[data-acao="salvar"]'), '"' + ambiguos[i] + '" devia ser recusado, não lido como 1,23');
    }
    var validos = ['1.234,56', '12,5', '12,50', '1500,00', '0,99'];
    for (var j = 0; j < validos.length; j++) {
      await p.fill('[data-campo="valor"]', validos[j]);
      await p.waitForFunction(function () { var b = document.querySelector('[data-acao="salvar"]'); return b && !b.disabled; }, null, { timeout: 10000 });
      afirmar(!/Use vírgula só uma vez/.test(await p.evaluate(function () { return document.body.innerText; })), '"' + validos[j] + '" é valor claro: sem a frase de recusa');
    }
    await a.ctx.close();
  },
  /* Portaria 0.2.0 (Dalton, 30/11/2026; contrato da Frota, docs/frota/CARTA_FROTA_PARA_APP_1.md): o vigia registra entrada e saída de
     veículo pelo celular. O registro nasce no aparelho e sobe pela fila com a MESMA chaveAparelho a cada tentativa; a recusa de
     regra da Frota (com `codigo`) sai da fila e é avisada ao vigia, e nunca é reenviada; o "não" sem código tem teto. A rota da
     Frota é imitada: ela ainda não está no ar. */
  T85_portaria_no_contrato_da_frota_fila_recusa_e_teto: async function () {
    var POR = { modulo: 'FROTA', nome: 'Frota', url: SERVIDOR_EXEMPLO, perfil: 'VIGIA', liberado: true };
    var S = novoServidor(), x = loginComAna({ modulos: [POR] }), a = await abrir(x.L, { servidor: S }), p = a.page, falhou = false;
    function movimentos() { return S.pedidos.filter(function (c) { return c.acao === 'frota_registrar_portaria'; }); }
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'sp-1', valeAte: Date.now() + 6 * 36e5, matricula: '99901' };
      if (c.acao === 'frota_listar_placas_ativas') return { ok: true, total: 2, placas: [{ placa: 'ABC1D23', tipo: 'Carro', base: 'DOU', modelo: 'X', status: 'ATIVA' }, { placa: 'XYZ9876', tipo: 'Carro', base: 'DOU', modelo: 'Y', status: 'ATIVA' }] };
      if (c.acao === 'frota_registrar_portaria') {
        if (c.placa === 'QQQ0A00') return { ok: false, codigo: 'PLACA_FORA_DO_CADASTRO', mensagem: 'Não achei a placa QQQ0A00 na frota da sua base.' };
        if (c.placa === 'TTT1B11') return { ok: false, erro: 'Servidor ocupado.' };
        if (!falhou) { falhou = true; return { ok: false, erro: 'Servidor ocupado.' }; }
        return { ok: true, id: 7, repetido: false };
      }
      return { ok: true };
    };
    async function esperarEnvio() { for (var k = 0; k < 20; k++) { var r = await p.evaluate(function () { return Casca.pedirEnvio(); }); if (!(r && r.ocupado)) return r; await new Promise(function (ok) { setTimeout(ok, 250); }); } }
    async function registrarCarro(tipo, placa) { await p.click('[data-tipo="' + tipo + '"]'); await p.fill('[data-campo="placa"]', placa); await p.click('[data-acao="registrar"]'); await esperarTexto(p, 'guardada'); }
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    afirmar(!!(await p.$('#atalhos [data-atalho="movimento"]')), 'o vigia tem a Entrada e saída de veículos no acesso rápido');
    await p.click('#atalhos [data-atalho="movimento"]'); await p.waitForURL(/\/blocos\/portaria\/index\.html/); await esperarTexto(p, 'Entrada e saída');
    await p.waitForFunction(function () { return document.querySelectorAll('#placas option').length === 2; }, null, { timeout: 10000 });
    // O que o servidor não recebe: base, data, hora, quem registrou (a Frota ignora; vem do cadastro, do relógio e da sessão).
    await p.click('[data-tipo="Saída"]'); await p.fill('[data-campo="placa"]', 'abc-1d23'); await p.fill('[data-campo="km"]', '12345'); await p.selectOption('[data-campo="combustivel"]', 'Cheio');
    await p.check('[data-campo="saiuMaterial"]'); await p.click('[data-acao="registrar"]');
    await esperarTexto(p, 'Diga quais materiais saíram.', '#msg');
    afirmar(movimentos().length === 0, 'a regra de material sem descrição vale antes de guardar: nada subiu');
    await p.fill('[data-campo="materiais"]', 'Duas caixas de ferramenta'); await p.click('[data-acao="registrar"]'); await esperarTexto(p, 'guardada');
    await esperarEnvio(); await esperarEnvio();
    await p.waitForFunction(function () { return /enviado/.test((document.getElementById('ultimos') || {}).textContent || ''); }, null, { timeout: 15000 });
    var m = movimentos();
    afirmar(m.length === 2 && m[0].chaveAparelho === m[1].chaveAparelho && /^[A-Za-z0-9_-]{8,80}$/.test(m[0].chaveAparelho), 'o servidor ocupado fez a fila tentar de novo com a MESMA chaveAparelho (8 a 80 caracteres): ' + m.map(function (c) { return c.chaveAparelho; }).join(' / '));
    var g = m[1];
    afirmar(g.sessao === 'sp-1' && g.tipo === 'Saída' && g.placa === 'ABC1D23' && g.km === 12345 && g.combustivel === 'Cheio' && g.saiuMaterial === true && g.materiais === 'Duas caixas de ferramenta', 'o corpo devia ter só os campos do contrato: ' + JSON.stringify(g));
    afirmar(g.base === undefined && g.data === undefined && g.hora === undefined && g.registro === undefined && g.id === undefined, 'base, data, hora e quem registrou não vão: ' + JSON.stringify(Object.keys(g)));
    // O mesmo carro, o mesmo sentido, minutos depois: pergunta antes de gravar de novo.
    var antes = movimentos().length;
    await p.click('[data-tipo="Saída"]'); await p.fill('[data-campo="placa"]', 'ABC1D23'); await p.click('[data-acao="registrar"]');
    await esperarTexto(p, 'Registrar de novo?');
    afirmar(movimentos().length === antes, 'a pergunta do carro repetido não pode mandar nada ao servidor');
    await p.click('[data-acao="cancelarRepetido"]');
    // Recusa de regra da Frota: sai da fila, vira aviso com a frase dela, e NUNCA é reenviada.
    await p.fill('[data-campo="placa"]', 'QQQ0A00'); await p.click('[data-tipo="Entrada"]'); await p.click('[data-acao="registrar"]'); await esperarTexto(p, 'guardada');
    await esperarEnvio(); await esperarEnvio(); await esperarEnvio();
    await esperarTexto(p, 'Não achei a placa QQQ0A00', '#corpo');
    afirmar(/foi recusado e não vai mais ser enviado/.test(await p.textContent('#corpo')), 'a recusa definitiva avisa o vigia');
    afirmar(movimentos().filter(function (c) { return c.placa === 'QQQ0A00'; }).length === 1, 'a recusa com código não pode ser reenviada: ' + movimentos().filter(function (c) { return c.placa === 'QQQ0A00'; }).length);
    await p.click('[data-acao="entendi"]'); await p.waitForFunction(function () { return !document.querySelector('[data-recusado]'); }, null, { timeout: 10000 });
    // O "não" sem código tem teto: para de subir e avisa.
    await p.fill('[data-campo="placa"]', 'TTT1B11'); await p.click('[data-tipo="Entrada"]'); await p.click('[data-acao="registrar"]'); await esperarTexto(p, 'guardada');
    for (var k = 0; k < 14; k++) await esperarEnvio();
    var teto = movimentos().filter(function (c) { return c.placa === 'TTT1B11'; }).length;
    afirmar(teto === 12, 'o servidor que só diz "não" sem código recebe no máximo 12 tentativas, e recebeu ' + teto);
    await esperarTexto(p, 'não aceitou depois de 12 tentativas', '#corpo');
    await a.ctx.close();
    // Quem tem a Frota mas não o perfil VIGIA não vê o botão, e o cartão da Frota segue abrindo o sistema (não a tela da portaria).
    var y = loginComAna({ modulos: [Object.assign({}, POR, { perfil: 'FROTA_CENTRAL' })] }), b = await abrir(y.L, { servidor: novoServidor() }), q = b.page;
    await entrarCpf(q, formatado(y.cpf), 'senha-da-ana'); await esperarTexto(q, 'Olá, Ana');
    afirmar(!(await q.$('#atalhos [data-atalho="movimento"]')), 'quem não é vigia não vê o atalho da portaria');
    var ab = b.ctx.waitForEvent('page'); await q.click('#modulos .n-modulo[data-i="0"]'); var jan = await ab; await jan.waitForURL(/exemplo\.teste\.invalid\/exec\?t=tok-/);
    afirmar(!/blocos/.test(q.url()), 'o cartão da Frota abre o sistema, e não a tela da portaria: ' + q.url());
    await b.ctx.close();
  },
  T73_posicao_do_lancamento_no_carimbo: async function () {
    var OP = { modulo: 'OPERACAO', nome: 'Operação', url: SERVIDOR_OPERACAO, perfil: 'ADMIN', liberado: true };
    var S = novoServidor();
    S.responderOperacao = function (c) { return { ok: false, erro: 'Sem pacote na bateria.' }; };
    var x = loginComAna({ modulos: [OP] }), a = await abrir(x.L, { servidor: S }), p = a.page;
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    await p.click('#atalhos [data-atalho="diario"]'); await p.waitForSelector('#ligCodigo');
    var r = await p.evaluate(async function () {
      function geo(modo) {
        Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: function (ok, erro) {
          if (modo === 'ok') ok({ coords: { latitude: -22.9, longitude: -43.2, accuracy: 12.4 } });
          else if (modo === 'nega') erro({ code: 1 });
          /* 'mudo': nunca responde; a casca tem de desistir sozinha. */
        } } });
      }
      var out = {};
      geo('ok'); out.ok = await Casca.posicao();
      geo('nega'); out.nega = await Casca.posicao();
      geo('mudo'); var t0 = Date.now(); out.mudo = await Casca.posicao(); out.mudoMs = Date.now() - t0;
      geo('ok'); out.carimbo = await Casca.carimboComLocal();
      return out;
    });
    afirmar(r.ok.lat === -22.9 && r.ok.lon === -43.2 && r.ok.precisao === 12 && r.ok.emMs > 0 && !r.ok.semGps, 'com GPS: lat, lon, precisão e hora: ' + JSON.stringify(r.ok));
    afirmar(r.nega.semGps === true && r.nega.lat === undefined && r.nega.emMs > 0, 'negou a permissão: semGps com a hora: ' + JSON.stringify(r.nega));
    afirmar(r.mudo.semGps === true && r.mudoMs >= 3500 && r.mudoMs < 6500, 'GPS mudo: desiste em ~4 s, não em 8: ' + r.mudoMs + ' ' + JSON.stringify(r.mudo));
    afirmar(r.carimbo.local && r.carimbo.local.lat === -22.9 && r.carimbo.feitoPor && r.carimbo.feitoEm, 'o carimbo continua completo e leva o local: ' + JSON.stringify(r.carimbo));
    await a.ctx.close();
  },
  /* Caso do Bruno (19/11/2026, app 1.26.0): entrou pelo nome, o login não reconheceu o celular (pedirCpf) e a tela passou ao
     CPF; com a matrícula pedida desde o começo, o campo novo aparecia sem aviso, a pessoa entrava só com CPF e senha e o login
     recusava com a frase de senha errada. Agora a frase avisa dos três campos e, com a matrícula em branco, diz que foi ela. */
  T67_pedirCpf_com_matricula_avisa_dos_tres_campos: async function () {
    var x = loginComAna(); x.L.verificarAcesso = true; x.L.pedeNovo = true;
    var a = await abrir(x.L), p = a.page;
    await p.waitForSelector('#matricula');
    await p.fill('#cpf', x.cpf); await p.fill('#senha', 'senha-da-ana'); await p.fill('#matricula', '99901'); await p.click('[data-acao="entrarCpf"]');
    await esperarTexto(p, 'Olá, Ana');
    await p.click('[data-aba="perfil"]'); await p.click('[data-acao="sair"]');
    await esperarTexto(p, 'Já entraram neste celular');
    // O login esquece o celular: a sessão guardada não vale mais.
    x.L.sessoes = {};
    await p.click('[data-acao="escolher"][data-chave]:not([data-chave=""])');
    await p.fill('#senha', 'senha-da-ana'); await p.click('[data-acao="entrarEscolhida"]');
    await esperarTexto(p, 'Digite o CPF, a matrícula e a senha.', '#erro');
    afirmar(!!(await p.$('#cpf')) && !!(await p.$('#matricula')), 'a tela devia ter passado ao CPF, já com o campo da matrícula');
    // A senha já digitada passa junto para a tela do CPF: só o armar do campo ANTES do desenho a preserva.
    afirmar((await p.$eval('#senha', function (c) { return c.value; })) === 'senha-da-ana', 'a senha digitada devia continuar no campo');
    // Sem a matrícula, o login recusa com a frase comum: o app diz que foi a matrícula em branco.
    await p.fill('#cpf', x.cpf); await p.fill('#senha', 'senha-da-ana'); await p.click('[data-acao="entrarCpf"]');
    await esperarTexto(p, 'A matrícula ficou em branco', '#erro');
    // Com ela, entra.
    await p.fill('#matricula', '99901'); await p.fill('#senha', 'senha-da-ana'); await p.click('[data-acao="entrarCpf"]');
    await esperarTexto(p, 'Olá, Ana');
    await a.ctx.close();
    // Sem a matrícula pedida desde o começo, a frase do login fica como veio (nada de aviso de matrícula).
    var y = loginComAna(); y.L.pedeNovo = false;
    var b = await abrir(y.L), q = b.page;
    await q.fill('#cpf', y.cpf); await q.fill('#senha', 'errada'); await q.click('[data-acao="entrarCpf"]');
    await q.waitForSelector('#erro');
    afirmar((await texto(q, '#erro')).indexOf('matrícula') < 0, 'sem matrícula pedida, o erro não fala de matrícula: ' + await texto(q, '#erro'));
    await b.ctx.close();
  },
  /* O cartão com a sessão morta (casca 1.26.2; vídeo do Bruno de 19/11/2026, 06h26): o login responde pedirCpf a quem entra
     pelo nome, e a pessoa toca de novo no próprio nome. O cartão tem de passar a pedir o CPF, continuar assim depois de
     fechar e abrir o app, e voltar a ser só a senha depois de uma entrada pelo CPF. */
  T68_cartao_com_sessao_morta_pede_o_cpf: async function () {
    var x = loginComAna(), a = await abrir(x.L), p = a.page;
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    await p.click('[data-aba="perfil"]'); await p.click('[data-acao="sair"]');
    await esperarTexto(p, 'Já entraram neste celular');
    x.L.sessoes = {};
    var cartao = '[data-acao="escolher"][data-chave]:not([data-chave=""])';
    await p.click(cartao); await p.fill('#senha', 'senha-da-ana'); await p.click('[data-acao="entrarEscolhida"]');
    await p.waitForSelector('#erro');
    afirmar(!!(await p.$(cartao + '.ativo')), 'o cartão da pessoa devia continuar escolhido');
    afirmar(!!(await p.$('#cpf')) && !!(await p.$('[data-acao="entrarCpf"]')), 'o cartão escolhido devia pedir o CPF');
    // Tocar de novo no próprio nome: continua pedindo o CPF (antes voltava a mandar a sessão morta).
    await p.click(cartao);
    afirmar(!!(await p.$('#cpf')) && !(await p.$('[data-acao="entrarEscolhida"]')), 'tocar no nome de novo devia continuar pedindo o CPF');
    // Fechar e abrir o app: a marca está gravada no aparelho.
    await p.reload(); await esperarTexto(p, 'Já entraram neste celular');
    await p.click(cartao);
    afirmar(!!(await p.$('#cpf')), 'depois de abrir de novo, o cartão devia continuar pedindo o CPF');
    await p.fill('#cpf', formatado(x.cpf)); await p.fill('#senha', 'senha-da-ana'); await p.click('[data-acao="entrarCpf"]');
    await esperarTexto(p, 'Olá, Ana');
    await p.click('[data-aba="perfil"]'); await p.click('[data-acao="sair"]');
    await esperarTexto(p, 'Já entraram neste celular');
    await p.click(cartao);
    afirmar(!(await p.$('#cpf')) && !!(await p.$('[data-acao="entrarEscolhida"]')), 'depois da entrada pelo CPF, o cartão volta a ser só a senha');
    afirmar(Object.keys(await p.evaluate(function () { return E.pessoas; })).length === 1, 'continua uma pessoa só no celular');
    await a.ctx.close();
  },
  /* O "!" da barra centrado (casca 1.26.3; foto do Dalton de 23/11/2026, "está torto"): o botão Relatar do Início usava a
     mesma classe e o "!" herdava o flex, a borda e o texto à esquerda. Confere o centro do "!" contra o centro do botão. */
  T69_o_ponto_de_exclamacao_fica_centrado: async function () {
    var x = loginComAna(), a = await abrir(x.L), p = a.page;
    x.L.avisosDaPessoa = [];
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    await p.waitForFunction(function () { return !document.getElementById('botaoRelato').classList.contains('oculto'); });
    var m = await p.evaluate(function () {
      var b = document.getElementById('botaoRelato'), r = document.createRange(); r.selectNodeContents(b);
      var t = r.getBoundingClientRect(), q = b.getBoundingClientRect(), cs = getComputedStyle(b);
      return { dx: Math.abs((t.left + t.width / 2) - (q.left + q.width / 2)), larg: q.width, borda: cs.borderTopWidth, fundo: cs.backgroundColor };
    });
    afirmar(m.dx <= 2, 'o "!" devia ficar no meio do botão: ' + JSON.stringify(m));
    afirmar(m.larg <= 48, 'o botão do "!" é pequeno (44 px), não a largura do Relatar do Início: ' + JSON.stringify(m));
    afirmar(m.fundo !== 'rgb(255, 245, 245)', 'o "!" não pode herdar o fundo rosa do Relatar do Início: ' + JSON.stringify(m));
    await a.ctx.close();
  },
  /* Os atalhos ditos pelo bloco (casca 1.12.1, proposta da Operação nº 12): com a permissão de verdade vinda do servidor
     dele, o bloco diz quais dos atalhos declarados a pessoa usa, e o Início segue essa lista, e não o padrão do bloco.json.
     Id que o bloco.json não declara não vira botão. */
  T47_os_atalhos_ditos_pelo_bloco: async function () {
    var OUTRO = { modulo: 'OUTRO', nome: 'Segurança', url: SERVIDOR_OUTRO, perfil: 'ELETRICISTA', liberado: true };
    var x = loginComAna({ modulos: [OUTRO] }), a = await abrir(x.L), p = a.page;
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    await p.click('#atalhos [data-atalho="epi"]'); await p.waitForSelector('#pronto');
    var r = await p.evaluate(function () { return Casca.atalhosDaPessoa(['sqp', 'nao-existe', 'sqp']); });
    afirmar(r.ok && r.atalhos.join('|') === 'sqp', 'só o atalho declarado entra, uma vez: ' + JSON.stringify(r));
    await p.click('#voltar'); await esperarTexto(p, 'Acesso rápido');
    var nomes = await p.$$eval('#atalhos .app-atalho-nome', function (bs) { return bs.map(function (e) { return e.textContent; }); });
    afirmar(nomes.join('|') === 'Inspeção SQP', 'o Início devia seguir a lista do bloco para esta pessoa, e mostrou ' + nomes.join('|'));
    await a.ctx.close();
  },
  /* O botão de ver a senha (pedido do Dalton, 26/10/2026). Todo campo de senha das telas de entrada tem o seu botão, o
     botão mostra e esconde com o rótulo acompanhando, e a senha não fica à vista quando a tela é refeita. */
  /* As comunicações fixas (casca 1.13.0; cartas nº 24 e 25 do Núcleo/App, 01/11/2026): arte permanente, sem data. Vêm
     depois das datadas, na ordem em que o Núcleo mandou, sem data na tela e fora do "novo" e do contador do "!". */
  /* O "!" lembrado e a faixa padrão nas telas dos blocos (casca 1.13.1, 04/11/2026). Sem sinal, a chamada de avisos não
     volta; o "!" tem de aparecer só pelo que o aparelho guardou. */
  T49_o_ponto_de_exclamacao_lembrado_e_a_faixa_nos_blocos: async function () {
    var x = anaComExemplo(); x.L.avisosDaPessoa = [];
    var a = await abrir(x.L, { servidor: novoServidor() }), p = a.page;
    await entrarNoExemplo(a, x);
    await a.page.waitForSelector('#casca-barra');
    afirmar((await texto(p, '#casca-barra .cb-voltar')).indexOf('Voltar') >= 0, 'a faixa devia ter o Voltar');
    await p.waitForFunction(function () { return document.querySelector('#casca-barra .cb-rel').style.display !== 'none'; });
    await p.click('#casca-barra .cb-rel');
    await p.waitForSelector('#relatoTexto');
    // Voltando ao app e sem sinal: o "!" tem de estar lá sem esperar o servidor.
    await p.goto(base + '/'); await p.waitForSelector('#botaoRelato');
    x.L.avisosFalham = true;
    await p.reload(); await esperarTexto(p, 'Olá, Ana');
    afirmar(!(await p.$eval('#botaoRelato', function (b) { return b.classList.contains('oculto'); })), 'sem sinal, o "!" devia aparecer pelo que o aparelho guardou');
    await a.ctx.close();
  },
  /* A matrícula na mesma tela da entrada (casca 1.15.0, 06/11/2026; antes, 1.14.x, era uma tela à parte): com a chave do
     Núcleo ligada, o primeiro "Entrar" volta pedirMatricula; o campo aparece embaixo da senha, CPF e senha continuam
     à vista, e o mesmo pedido segue com a matrícula. Sem laço se o login pedir de novo. */
  T50_a_matricula_na_mesma_tela: async function () {
    var x = loginComAna(); x.L.exigeMatricula = true;
    var a = await abrir(x.L), p = a.page;
    afirmar(!(await p.$('#matricula')), 'antes do primeiro Entrar o campo da matrícula não existe');
    await entrarCpf(p, x.cpf, 'senha-da-ana');
    await p.waitForSelector('#matricula');
    afirmar((await texto(p, '#codigo')) !== 'APP-11', 'não existe mais tela à parte para a matrícula');
    afirmar(!!(await p.$('#senha')) && !!(await p.$('#cpf')), 'CPF e senha continuam na tela');
    afirmar((await p.$eval('#senha', function (c) { return c.value; })) === 'senha-da-ana', 'a senha digitada fica no campo');
    afirmar((await p.$eval('#cpf', function (c) { return c.value.replace(/\D/g, ''); })) === x.cpf, 'o CPF fica no campo');
    // Matrícula errada: a frase do login como veio, e o campo continua com a senha.
    await p.fill('#matricula', '11111'); await p.click('[data-acao="entrarCpf"]');
    await esperarTexto(p, 'A matrícula não confere');
    afirmar(!!(await p.$('#matricula')) && (await p.$eval('#senha', function (c) { return c.value; })) === 'senha-da-ana', 'errando a matrícula, o campo e a senha continuam');
    await p.fill('#matricula', ' 99901 '); await p.click('[data-acao="entrarCpf"]');
    await esperarTexto(p, 'Olá, Ana');
    var ped = x.L.pedidos.filter(function (q) { return q.acao === 'entrar'; });
    afirmar(ped.length === 3 && !ped[0].matricula && ped[2].matricula === '99901' && ped[2].senha === 'senha-da-ana' && ped[2].cpf === x.cpf,
      'o 1º pedido sem matrícula e o último com ela, a senha e o CPF: ' + JSON.stringify(ped.map(function (q) { return !!q.matricula; })));
    afirmar((await p.evaluate(function () { return E.matricula; })) === null, 'o campo da matrícula não fica armado depois de entrar');
    await a.ctx.close();
    // Mexer no CPF derruba a matrícula e a senha (a matrícula de um CPF não pode seguir para outro).
    var w = loginComAna(); w.L.exigeMatricula = true;
    var d = await abrir(w.L);
    await entrarCpf(d.page, w.cpf, 'senha-da-ana'); await d.page.waitForSelector('#matricula');
    await d.page.fill('#cpf', '1'); await d.page.dispatchEvent('#cpf', 'input');
    afirmar(!(await d.page.$('#matricula')), 'mexer no CPF tira o campo da matrícula');
    afirmar((await d.page.$eval('#senha', function (c) { return c.value; })) === '', 'mexer no CPF limpa a senha');
    await d.ctx.close();
    // Se o login pedir a matrícula de novo depois de recebê-la, o app para com um erro em vez de girar.
    var y = loginComAna(); y.L.exigeMatricula = true; y.L.laco = true;
    var b = await abrir(y.L);
    await entrarCpf(b.page, y.cpf, 'senha-da-ana'); await b.page.waitForSelector('#matricula');
    await b.page.fill('#matricula', '99901'); await b.page.click('[data-acao="entrarCpf"]');
    await esperarTexto(b.page, 'A matrícula não confere');
    afirmar(y.L.pedidos.filter(function (q) { return q.acao === 'entrar'; }).length === 2, 'sem laço: só dois pedidos');
    await b.ctx.close();
    // Chave desligada: nada muda, entra direto e o login nem vê a matrícula.
    var z = loginComAna(), c = await abrir(z.L);
    await entrarCpf(c.page, z.cpf, 'senha-da-ana'); await esperarTexto(c.page, 'Olá, Ana');
    afirmar(z.L.pedidos.every(function (q) { return !('matricula' in q); }), 'com a chave desligada o pedido não leva matrícula');
    await c.ctx.close();
  },
  /* Quem tem matrícula e ainda não tem senha (carta nº 26 do Núcleo): a matrícula certa volta semSenha + pedirMatricula;
     o app leva para criar a senha, com o CPF e a matrícula já nos campos, e manda a matrícula no criarSenha. A forma
     antiga (etapa MATRICULA) continua aceita. */
  /* O primeiro acesso com a segunda confirmação (decisão 273): o campo aparece na mesma tela, o que foi digitado fica, e o
     pedido diz `comProva` para o login saber que este app tem onde digitar. */
  T105_primeiro_acesso_com_codigo_ou_data: async function () {
    var casos = [['CODIGO', '#codigoEmail', '12a3456', '123456', '000000'], ['NASCIMENTO', '#nascimento', '31051990', '31/05/1990', '01/01/1990']];
    for (var i = 0; i < casos.length; i++) {
      var caso = casos[i], x = loginComAna(); x.L.pessoas[x.cpf].senha = ''; x.L.prova = caso[0];
      var a = await abrir(x.L, { largura: 360 }), p = a.page;
      await p.click('[data-acao="irPrimeiro"]'); await p.waitForSelector('#senha2');
      await p.fill('#cpf', x.cpf); await p.fill('#email', 'ana@exemplo.com');
      await p.fill('#senha', 'senha-nova-1'); await p.fill('#senha2', 'senha-nova-1');
      afirmar(!(await p.$(caso[1])), 'sem pedido do login, o campo não aparece');
      await p.click('[data-acao="criarSenha"]'); await p.waitForSelector(caso[1]);
      afirmar(!!(await p.$('#ok')) && !(await p.$('#erro')), 'o primeiro pedido é aviso, não erro');
      afirmar((await p.$eval('#senha2', function (c) { return c.value; })) === 'senha-nova-1', 'a senha digitada fica');
      await p.fill(caso[1], caso[4]); await p.click('[data-acao="criarSenha"]'); await esperarTexto(p, 'Não foi possível confirmar');
      afirmar((await p.$eval(caso[1], function (c) { return c.value; })) === caso[4], 'o digitado continua no campo');
      if (caso[0] === 'CODIGO') {
        await p.click('[data-acao="semCodigo"]'); await p.waitForSelector('#ok');
        afirmar(x.L.pedidos[x.L.pedidos.length - 1].semCodigo === true, '"Não recebi" vai como semCodigo');
      }
      // Trocar o CPF larga a prova da outra pessoa: campo, aviso e o que foi digitado (carta 2339, L1).
      await p.fill('#cpf', '111');
      afirmar(!(await p.$(caso[1])) && !(await p.$('#erro')) && !(await p.$('#ok')), 'outro CPF: sem campo nem aviso da pessoa anterior');
      afirmar((await p.$eval('#senha2', function (c) { return c.value; })) === 'senha-nova-1', 'a senha digitada fica ao trocar o CPF');
      // O login demora e a pessoa troca o CPF no meio: a resposta da anterior não aparece (carta 2358, L1).
      x.L.demora = 800;
      await p.fill('#cpf', x.cpf); await p.click('[data-acao="criarSenha"]'); await p.fill('#cpf', '111');
      await p.waitForTimeout(1500);
      afirmar(!(await p.$(caso[1])) && !(await p.$('#erro')) && !(await p.$('#ok')), 'resposta atrasada de outro CPF é ignorada');
      afirmar((await p.evaluate(function () { return document.activeElement && document.activeElement.id; })) === 'cpf', 'o cursor continua no CPF depois da resposta ignorada');
      afirmar((await p.$eval('#senha2', function (c) { return c.value; })) === 'senha-nova-1', 'a senha digitada fica depois da resposta ignorada');
      // A resposta velha chega com a pessoa já no e-mail: ela continua escrevendo ali (carta 2366, L1).
      await p.fill('#cpf', x.cpf); await p.click('[data-acao="criarSenha"]'); await p.fill('#cpf', '111');
      await p.fill('#email', ''); await p.type('#email', 'bia@');
      await p.waitForTimeout(1500);
      await p.keyboard.type('exemplo.com');
      afirmar((await p.$eval('#email', function (c) { return c.value; })) === 'bia@exemplo.com', 'o e-mail que estava sendo digitado não é cortado');
      await p.fill('#email', 'ana@exemplo.com');
      x.L.demora = 0;
      await p.fill('#cpf', x.cpf); await p.click('[data-acao="criarSenha"]'); await p.waitForSelector(caso[1]);
      afirmar((await p.$eval(caso[1], function (c) { return c.value; })) === '', 'o campo volta vazio');
      await p.fill(caso[1], ''); await p.type(caso[1], caso[2]);
      if (caso[0] === 'CODIGO') await p.fill(caso[1], caso[3]);
      await p.click('[data-acao="criarSenha"]'); await esperarTexto(p, 'Olá, Ana');
      var cr = x.L.pedidos.filter(function (q) { return q.acao === 'criarSenha'; });
      afirmar(cr.every(function (q) { return q.comProva === true; }), 'todo criarSenha diz comProva');
      var ultimo = cr[cr.length - 1];
      afirmar((ultimo.codigo || ultimo.nascimento) === caso[3], 'o valor vai ao login: ' + caso[0]);
      afirmar((await p.evaluate(function () { return E.prova; })) === null, 'o campo não fica armado depois');
      await a.ctx.close();
    }
  },
  /* 823: "Este e-mail está certo?" no primeiro acesso, com os dois caminhos. A resposta segue junto em todo passo. */
  T141_primeiro_acesso_confirma_o_email: async function () {
    var x = loginComAna(); x.L.pessoas[x.cpf].senha = ''; x.L.confirmaEmail = true; x.L.pedeNovo = false;
    var a = await abrir(x.L, { largura: 360 }), p = a.page;
    var ultimo = function () { return x.L.pedidos.filter(function (q) { return q.acao === 'criarSenha'; }).pop(); };
    var valor = function (s) { return p.$eval(s, function (c) { return c.value; }); };
    // O aviso vem antes do primeiro campo novo, é anunciado e está à vista sem a pessoa rolar.
    var avisoAcima = function (aviso, campoNovo) {
      return p.evaluate(function (q) { var a = document.querySelector(q[0]), c = document.querySelector(q[1]); if (!a || !c) return false; var r = a.getBoundingClientRect();
        return !!(a.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING) && a.getAttribute('role') === 'alert' && r.top >= 0 && r.bottom <= innerHeight; }, [aviso, campoNovo]);
    };
    var foto = async function (n) { if (!process.env.CAPTURAS) return; await p.setViewportSize({ width: 375, height: 812 }); await p.evaluate(function () { window.scrollTo(0, 0); }); await p.screenshot({ path: path.join(process.env.CAPTURAS, n + '_375.png'), fullPage: true }); await p.setViewportSize({ width: 360, height: 740 }); };
    await p.click('[data-acao="irPrimeiro"]'); await p.waitForSelector('#senha2');
    await p.waitForTimeout(600);
    await foto('1_primeiro_acesso');
    afirmar(!(await p.$('#email')), 'com a confirmação ligada, o e-mail não é pedido');
    await p.fill('#cpf', x.cpf); await p.fill('#senha', 'senha-nova-1'); await p.fill('#senha2', 'senha-nova-1');
    await p.click('[data-acao="criarSenha"]'); await p.waitForSelector('[data-acao="emailSim"]');
    await esperarTexto(p, 'an***@exemplo.com');
    await foto('2_este_email_esta_certo');
    afirmar(!(await p.$('[data-acao="criarSenha"]')) && !(await p.$('#ok')) && !(await p.$('#erro')), 'na pergunta só há Sim e Não, sem faixa repetindo a frase');
    var antes = x.L.pedidos.length;
    await p.press('#senha2', 'Enter'); await p.waitForTimeout(300);
    afirmar(x.L.pedidos.length === antes, 'o Enter não responde a pergunta do e-mail');
    await p.click('[data-acao="emailSim"]'); await p.waitForSelector('#codigoEmail');
    afirmar(ultimo().emailCerto === 'SIM' && ultimo().comConfirmacao === true && !(await p.$('[data-acao="corrigirEmail"]')), 'Sim vai ao login');
    afirmar(!!(await p.$('#ok')) && !(await p.$('#erro')), 'mandar o código é aviso, não erro');
    // Trocar o CPF larga a resposta sobre o e-mail da outra pessoa.
    await p.fill('#cpf', '111'); await p.fill('#cpf', x.cpf);
    await p.click('[data-acao="criarSenha"]'); await p.waitForSelector('[data-acao="emailSim"]');
    afirmar(ultimo().emailCerto === undefined, 'outro CPF não herda a resposta');
    await p.click('[data-acao="emailNao"]'); await p.waitForSelector('#emailNovo');
    afirmar(await avisoAcima('#ok', '#nascimento'), 'na troca, o aviso vem acima da data de nascimento');
    await foto('3_trocar_o_email');
    await p.fill('#nascimento', '31051990'); await p.fill('#conta', '432X'); await p.fill('#emailNovo', 'nova@exemplo.com'); await p.fill('#emailNovo2', 'nova@exemplo.com');
    await foto('4_trocar_preenchido');
    await p.fill('#nascimento', ''); await p.fill('#conta', ''); await p.fill('#emailNovo', ''); await p.fill('#emailNovo2', '');
    antes = x.L.pedidos.length;
    await p.click('[data-acao="criarSenha"]'); await esperarTexto(p, 'Preencha os quatro campos.');
    afirmar(await avisoAcima('#erro', '#nascimento'), 'o erro vem acima e fica à vista');
    await p.fill('#nascimento', '31051990'); await p.type('#conta', '43a2x9'); await p.fill('#emailNovo', 'nova@exemplo.com'); await p.fill('#emailNovo2', 'outra@exemplo.com');
    afirmar((await valor('#conta')) === '432x9', 'a conta aceita só números e X, até 5');
    await p.fill('#emailNovo2', 'nova@exemplo.com'); await p.fill('#conta', '432X'); await p.fill('#conta', '432x9'); await p.fill('#emailNovo2', 'outra@exemplo.com');
    await p.click('[data-acao="criarSenha"]'); await esperarTexto(p, 'não são iguais');
    afirmar(x.L.pedidos.length === antes, 'campo faltando ou e-mails diferentes não vão ao login');
    await p.fill('#conta', '432X'); await p.fill('#emailNovo2', 'nova@exemplo.com');
    await p.click('[data-acao="criarSenha"]'); await p.waitForSelector('#codigoEmail');
    afirmar(await avisoAcima('#ok', '#codigoEmail'), 'no código, o aviso vem acima do campo');
    await foto('5_codigo');
    await p.click('[data-acao="corrigirEmail"]'); await p.waitForSelector('#emailNovo');
    afirmar((await valor('#emailNovo')) === 'nova@exemplo.com' && (await valor('#conta')) === '432X' && (await valor('#senha2')) === 'senha-nova-1', 'o digitado volta para consertar');
    await p.click('[data-acao="criarSenha"]'); await p.waitForSelector('#codigoEmail');
    await p.fill('#codigoEmail', '123456'); await p.click('[data-acao="criarSenha"]'); await esperarTexto(p, 'Olá, Ana');
    var f = ultimo();
    afirmar(f.emailCerto === 'NAO' && f.codigo === '123456' && f.emailNovo === 'nova@exemplo.com' && f.conta === '432X' && f.nascimento === '31/05/1990' && f.email === '', 'o código vai com a troca inteira: ' + JSON.stringify(Object.keys(f)));
    afirmar(x.L.pessoas[x.cpf].email === 'nova@exemplo.com', 'o e-mail novo é o que fica');
    await a.ctx.close();
  },
  T51_matricula_de_quem_nao_tem_senha: async function () {
    var x = loginComAna(); x.L.exigeMatricula = true; x.L.pessoas[x.cpf].senha = '';
    var a = await abrir(x.L), p = a.page;
    await entrarCpf(p, x.cpf, 'qualquer');
    await p.waitForSelector('#matricula');
    await p.fill('#matricula', '99901'); await p.click('[data-acao="entrarCpf"]');
    await esperarTexto(p, 'ainda não tem senha');
    afirmar(!!(await p.$('#senha2')), 'sem senha, a tela de criar a senha');
    afirmar((await p.$eval('#matricula', function (c) { return c.value; })) === '99901', 'a matrícula vem preenchida na tela de criar a senha');
    afirmar((await p.$eval('#cpf', function (c) { return c.value.replace(/\D/g, ''); })) === x.cpf, 'o CPF vem preenchido');
    await p.fill('#email', 'ana@exemplo.com');
    await p.fill('#senha', 'senha-nova-1'); await p.fill('#senha2', 'senha-nova-1');
    await p.click('[data-acao="criarSenha"]'); await esperarTexto(p, 'Olá, Ana');
    var cr = x.L.pedidos.filter(function (q) { return q.acao === 'criarSenha'; });
    afirmar(cr.length === 1 && cr[0].matricula === '99901', 'o criarSenha leva a matrícula: ' + JSON.stringify(cr.map(function (q) { return q.matricula; })));
    afirmar((await p.evaluate(function () { return E.matricula; })) === null, 'a matrícula não fica armada depois');
    await a.ctx.close();
    // Criar a senha direto, sem passar pela entrada: o servidor pede a matrícula e o campo aparece na mesma tela.
    var w = loginComAna(); w.L.exigeMatricula = true; w.L.pessoas[w.cpf].senha = '';
    var d = await abrir(w.L), q = d.page;
    await q.click('[data-acao="irPrimeiro"]'); await q.waitForSelector('#senha2');
    await q.fill('#cpf', w.cpf); await q.fill('#email', 'ana@exemplo.com');
    await q.fill('#senha', 'senha-nova-1'); await q.fill('#senha2', 'senha-nova-1');
    await q.click('[data-acao="criarSenha"]'); await q.waitForSelector('#matricula');
    afirmar((await q.$eval('#senha2', function (c) { return c.value; })) === 'senha-nova-1', 'a senha repetida fica ao pedir a matrícula');
    await q.fill('#matricula', '99901'); await q.click('[data-acao="criarSenha"]'); await esperarTexto(q, 'Olá, Ana');
    await d.ctx.close();
    // A forma antiga da resposta continua aceita.
    var y = loginComAna(); y.L.exigeMatricula = true; y.L.formaAntiga = true;
    var b = await abrir(y.L);
    await entrarCpf(b.page, y.cpf, 'senha-da-ana'); await b.page.waitForSelector('#matricula');
    await b.page.fill('#matricula', '99901'); await b.page.click('[data-acao="entrarCpf"]');
    await esperarTexto(b.page, 'Olá, Ana');
    await b.ctx.close();
  },
  /* A matrícula na entrada pelo nome (teste de 06/11/2026): quem já usou o celular entra tocando no nome e digitando a
     senha, e o pedido leva a sessão, não o CPF. É o caminho de todo dia. */
  /* A agenda (casca 1.16.0, 07/11/2026): o 5º item da barra. Sempre com sinal e sempre pela sessão: o corpo nunca leva CPF
     nem dono. Dia fixo (quinta, 05/11/2026): a semana pedida é de domingo a sábado, 01 a 07. */
  T53_a_agenda_carrega_a_semana_e_mostra_o_dia: async function () {
    var x = loginComAna(), a = await abrir(x.L, { relogio: '2026-11-05T12:00:00-03:00' }), p = a.page;
    x.L.hojeAgenda = '2026-11-05';
    x.L.agendaItens = [
      { id: 'T1', data: '2026-11-05', hora: '', horaFim: '', tipo: 'TAREFA', titulo: 'Revisar a cabine', repete: 'SEMANAL', feita: false, editavel: false, ordem: 1, procCodigo: 'POP-7', procNome: 'Cabine', procLink: 'javascript:alert(1)' },
      { id: 'C1', data: '2026-11-05', hora: '09:00', horaFim: '10:00', tipo: 'PESSOAL', titulo: 'Dentista', tipoLivre: 'Dentista', repete: 'NAO', feita: false, editavel: true, ordem: 0 },
      { id: 'T9', data: '2026-11-20', hora: '', tipo: 'TAREFA', titulo: 'Fora da semana', feita: false }
    ];
    await entrarCpf(p, x.cpf, 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    afirmar(!!(await p.$('#abas [data-aba="agenda"]')), 'a barra devia ter o item Agenda');
    await p.click('[data-aba="agenda"]'); await p.waitForSelector('.n-ag-faixa');
    await esperarTexto(p, 'Revisar a cabine');
    var ped = x.L.pedidos.filter(function (q) { return q.acao === 'agenda'; }).pop();
    afirmar(ped.de === '2026-11-01' && ped.ate === '2026-11-07' && ped.ver === 'eu' && ped.sessao && !ped.cpf && !ped.dono, 'o pedido da semana: ' + JSON.stringify(ped));
    var txt = await texto(p);
    afirmar(txt.indexOf('Dentista') >= 0 && txt.indexOf('Fora da semana') < 0, 'só os itens da semana aparecem');
    afirmar((await p.$$('.n-ag-fdia')).length === 7 && (await p.$eval('.n-ag-fdia.n-ag-aqui .n-ag-fnum', function (e) { return e.textContent; })) === '5', 'sete dias, o 5 selecionado');
    // O link perigoso do procedimento não vira link.
    await p.click('.n-ag-chip[data-chave="T1|2026-11-05"]'); await p.waitForSelector('#agLado');
    afirmar(!(await p.$('#agLado a')), 'link javascript: não pode virar âncora');
    afirmar((await texto(p, '#agLado')).indexOf('POP-7') >= 0, 'o procedimento aparece como texto');
    // Semana seguinte: novo pedido, de 08 a 14.
    await p.click('[data-acao="agProx"]'); await esperarTexto(p, '8 a 14 de novembro');
    var q2 = x.L.pedidos.filter(function (q) { return q.acao === 'agenda'; }).pop();
    afirmar(q2.de === '2026-11-08' && q2.ate === '2026-11-14', 'a semana seguinte pede 08 a 14: ' + q2.de);
    await a.ctx.close();
  },
  T54_marcar_tarefa_feita_e_desfazer: async function () {
    var x = loginComAna(), a = await abrir(x.L, { relogio: '2026-11-05T12:00:00-03:00' }), p = a.page;
    x.L.hojeAgenda = '2026-11-05';
    x.L.agendaItens = [
      { id: 'T1', data: '2026-11-05', hora: '', tipo: 'TAREFA', titulo: 'Revisar a cabine', feita: false, editavel: false, ordem: 1 },
      { id: 'T2', data: '2026-11-06', hora: '', tipo: 'TAREFA', titulo: 'Amanhã', feita: false, editavel: false, ordem: 1 }
    ];
    await entrarCpf(p, x.cpf, 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    await p.click('[data-aba="agenda"]'); await esperarTexto(p, 'Revisar a cabine');
    await p.click('.n-ag-chip[data-chave="T1|2026-11-05"]'); await p.click('[data-acao="agMarcar"]');
    await esperarTexto(p, 'Desfazer'); await esperarTexto(p, 'Feita em 05/11/2026 às 10:30');
    var m = x.L.pedidos.filter(function (q) { return q.acao === 'marcarTarefa'; }).pop();
    afirmar(m.id === 'T1' && m.data === '2026-11-05' && m.feita === true && typeof m.feita === 'boolean' && !m.cpf, 'o pedido de marcar: ' + JSON.stringify(m));
    afirmar(await p.$eval('.n-ag-chip.n-ag-feita', function (e) { return e.textContent.indexOf('✓') >= 0; }), 'o item feito leva o ✓');
    await p.click('[data-acao="agMarcar"]'); await esperarTexto(p, 'Marcar como feita');
    afirmar(x.L.pedidos.filter(function (q) { return q.acao === 'marcarTarefa'; }).pop().feita === false, 'o desfazer manda feita:false');
    // Dia que não chegou: a frase do servidor aparece como veio.
    await p.click('.n-ag-fdia[data-iso="2026-11-06"]'); await p.click('.n-ag-chip[data-chave="T2|2026-11-06"]'); await p.click('[data-acao="agMarcar"]');
    await esperarTexto(p, 'Nao da para marcar um dia que ainda nao chegou.');
    await a.ctx.close();
  },
  T55_compromisso_novo_recusa_do_servidor_e_exclusao: async function () {
    var x = loginComAna(), a = await abrir(x.L, { relogio: '2026-11-05T12:00:00-03:00' }), p = a.page;
    x.L.hojeAgenda = '2026-11-05'; x.L.agendaItens = [];
    await entrarCpf(p, x.cpf, 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    await p.click('[data-aba="agenda"]'); await esperarTexto(p, 'Nada marcado para este dia');
    await p.click('#agNovo'); await p.waitForSelector('#agfTitulo');
    // Vazio: a validação é do aparelho e nada vai ao servidor.
    var antes = x.L.pedidos.length;
    await p.click('[data-acao="agSalvar"]'); await esperarTexto(p, 'Escreva o que é o compromisso.', '#agAviso');
    afirmar(x.L.pedidos.length === antes, 'formulário inválido não pode ir ao servidor');
    await p.fill('#agfTitulo', 'Consulta'); await p.fill('#agfHoraFim', '11:00');
    await p.click('[data-acao="agSalvar"]'); await esperarTexto(p, 'Para marcar o término, informe também a hora de início.', '#agAviso');
    // Recusa do servidor: a frase aparece como veio e o que foi digitado fica.
    await p.fill('#agfHoraFim', ''); x.L.recusarCompromisso = 'O limite de compromissos foi atingido.';
    await p.click('[data-acao="agSalvar"]'); await esperarTexto(p, 'O limite de compromissos foi atingido.', '#agAviso');
    afirmar((await p.$eval('#agfTitulo', function (c) { return c.value; })) === 'Consulta', 'o texto digitado fica depois da recusa');
    x.L.recusarCompromisso = '';
    await p.click('[data-acao="agSalvar"]'); await esperarTexto(p, 'Consulta', '.n-ag-dia');
    var s = x.L.pedidos.filter(function (q) { return q.acao === 'salvarCompromisso'; }).pop();
    afirmar(s.compromisso.titulo === 'Consulta' && s.compromisso.inicio === '2026-11-05' && !s.cpf && !s.compromisso.cpf && !s.compromisso.dono, 'o pedido de salvar: ' + JSON.stringify(s));
    // Excluir pede confirmação; "Não" não exclui, "Sim" exclui.
    await p.click('.n-ag-chip'); await p.waitForSelector('[data-acao="agExcluirPedir"]');
    afirmar(!(await p.$('.n-ag-confirma')), 'a confirmação só aparece depois de tocar em Excluir');
    await p.click('[data-acao="agExcluirPedir"]'); await p.click('[data-acao="agExcluirNao"]');
    afirmar(!x.L.pedidos.some(function (q) { return q.acao === 'excluirCompromisso'; }), 'o Não não pode excluir');
    await p.click('[data-acao="agExcluirPedir"]'); await p.click('[data-acao="agExcluirSim"]');
    await esperarTexto(p, 'Nada marcado para este dia');
    afirmar(x.L.pedidos.filter(function (q) { return q.acao === 'excluirCompromisso'; }).length === 1, 'uma exclusão');
    await a.ctx.close();
  },
  T56_agenda_sem_acesso_sem_sinal_e_sessao_vencida: async function () {
    // Sem acesso (afastado): só a frase exata esconde a aba e leva ao Início.
    var x = loginComAna(), a = await abrir(x.L, { relogio: '2026-11-05T12:00:00-03:00' }), p = a.page;
    x.L.agendaSemAcesso = true;
    await entrarCpf(p, x.cpf, 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    await p.click('[data-aba="agenda"]'); await esperarTexto(p, 'Olá, Ana');
    await p.waitForFunction(function () { return document.getElementById('abaAgenda').classList.contains('oculto'); });
    await a.ctx.close();
    // Sem sinal: a frase, e nenhum pedido de agenda sai.
    var y = loginComAna(), b = await abrir(y.L, { relogio: '2026-11-05T12:00:00-03:00' });
    await entrarCpf(b.page, y.cpf, 'senha-da-ana'); await esperarTexto(b.page, 'Olá, Ana');
    await b.ctx.setOffline(true);
    await b.page.click('[data-aba="agenda"]'); await esperarTexto(b.page, 'A agenda precisa de sinal');
    afirmar(!y.L.pedidos.some(function (q) { return q.acao === 'agenda'; }), 'sem sinal não pode haver pedido');
    await b.ctx.close();
    // Sessão cortada: volta para a entrada, sem erro solto.
    var z = loginComAna(), c = await abrir(z.L, { relogio: '2026-11-05T12:00:00-03:00' });
    await entrarCpf(c.page, z.cpf, 'senha-da-ana'); await esperarTexto(c.page, 'Olá, Ana');
    Object.keys(z.L.sessoes).forEach(function (s) { z.L.cortadas[s] = true; });
    await c.page.click('[data-aba="agenda"]'); await c.page.waitForSelector('#cpf');
    await c.ctx.close();
  },
  /* A prova de 07/11/2026 no celular do Dalton: a Agenda mostrou "Falha de conexão" em 5 s, com sinal. A frase valia para
     qualquer falha e escondia a causa. Agora o login fora do ar diz que está fora do ar; e a falta de rede de verdade
     continua dizendo "Falha de conexão". */
  T57_agenda_diz_o_motivo_da_falha: async function () {
    var x = loginComAna(), a = await abrir(x.L, { relogio: '2026-11-05T12:00:00-03:00' }), p = a.page;
    await entrarCpf(p, x.cpf, 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    x.L.fora = true;
    await p.click('[data-aba="agenda"]'); await esperarTexto(p, 'O cadastro está fora do ar agora.', '#agErro');
    afirmar((await texto(p, '#agErro')).indexOf('Falha de conexão') < 0, 'login fora do ar não pode virar "Falha de conexão"');
    x.L.fora = false;
    await p.click('[data-acao="agProx"]'); await p.waitForFunction(function () { return !document.getElementById('agErro') && document.getElementById('agTitulo').textContent.indexOf('8 a 14') >= 0; });
    // Rede que cai de verdade: o pedido nem chega ao login.
    await a.ctx.route('**/exec*', function (r) { r.abort('failed'); }); await a.ctx.route(LOGIN + '*', function (r) { r.abort('failed'); });
    await p.click('[data-acao="agProx"]'); await esperarTexto(p, 'Falha de conexão. Tente de novo.', '#agErro');
    await a.ctx.close();
  },
  /* Tarefa da agenda de um módulo com formulário no celular abre o formulário direto (Dalton, 09/11/2026, pedido da Segurança,
     carta nº 19). `tela.id` é o id do atalho. Atalho que a pessoa não enxerga (o SQP do eletricista) não abre nada por
     aí: fica o botão do sistema, como era. */
  T58_a_agenda_abre_o_atalho_do_bloco: async function () {
    var OUTRO = { modulo: 'OUTRO', nome: 'Segurança', url: SERVIDOR_OUTRO, perfil: 'ELETRICISTA', liberado: true };
    var x = loginComAna({ modulos: [OUTRO] }), a = await abrir(x.L, { relogio: '2026-11-05T12:00:00-03:00' }), p = a.page;
    x.L.hojeAgenda = '2026-11-05';
    x.L.agendaItens = [
      { id: 'T1', data: '2026-11-05', hora: '', tipo: 'TAREFA', titulo: 'Checklist do dia', feita: false, editavel: false, ordem: 1, tela: { modulo: 'OUTRO', id: 'epi', rotulo: 'Checklist EPI/EPC' } },
      { id: 'T2', data: '2026-11-05', hora: '', tipo: 'TAREFA', titulo: 'Inspeção', feita: false, editavel: false, ordem: 2, tela: { modulo: 'OUTRO', id: 'sqp', rotulo: 'Inspeção SQP' } },
      { id: 'T3', data: '2026-11-05', hora: '', tipo: 'TAREFA', titulo: 'De outro módulo', feita: false, editavel: false, ordem: 3, tela: { modulo: 'OUTRO2', id: 'epi', rotulo: 'Outro' } }
    ];
    await entrarCpf(p, x.cpf, 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    await p.click('[data-aba="agenda"]'); await esperarTexto(p, 'Checklist do dia');
    // O SQP não é do eletricista: nenhum atalho, só o botão do sistema.
    await p.click('.n-ag-chip[data-chave="T2|2026-11-05"]'); await p.waitForSelector('#agLado');
    afirmar(!(await p.$('[data-acao="agAbrirAtalho"]')) && !!(await p.$('[data-acao="agAbrirTela"]')), 'atalho que a pessoa não vê não pode abrir o formulário');
    // O mesmo id de atalho em outro módulo: não é o atalho desta pessoa.
    await p.click('.n-ag-chip[data-chave="T3|2026-11-05"]'); await p.waitForSelector('#agLado');
    afirmar(!(await p.$('[data-acao="agAbrirAtalho"]')), 'o id do atalho só vale no módulo dele');
    await p.click('.n-ag-chip[data-chave="T1|2026-11-05"]'); await p.waitForSelector('[data-acao="agAbrirAtalho"]');
    afirmar(!(await p.$('[data-acao="agAbrirTela"]')), 'com o atalho, não há o botão do sistema');
    await p.click('[data-acao="agAbrirAtalho"]');
    await p.waitForURL(/\/blocos\/outro\/index\.html#ctx=/); await p.waitForSelector('#pronto');
    var r = await p.evaluate(function () { return window.INICIO_DO_BLOCO; });
    afirmar(r.contexto && r.contexto.abrir === 'epi', 'o bloco devia abrir no formulário epi: ' + JSON.stringify(r && r.contexto));
    await a.ctx.close();
  },
  /* A matrícula junto do CPF desde o começo (casca 1.18.0): o app pergunta ao login se a chave está ligada, mostra o
     campo antes do primeiro "Entrar", aceita em branco (PJ, estágio) e guarda a resposta para a tela sair igual sem sinal.
     Login antigo (sem a ação) ou chave desligada: tudo como na 1.15.0. */
  T59_matricula_desde_o_comeco: async function () {
    var x = loginComAna(); x.L.verificarAcesso = true; x.L.pedeNovo = true;
    var a = await abrir(x.L), p = a.page;
    await p.waitForSelector('#matricula');
    afirmar(!!(await p.$('#cpf')) && !!(await p.$('#senha')), 'CPF, senha e matrícula na mesma tela, antes de tocar em Entrar');
    afirmar(x.L.pedidos.some(function (q) { return q.acao === 'loginPedeMatricula' && !q.cpf && !q.sessao; }), 'a pergunta vai sem CPF e sem sessão');
    // Matrícula errada: a frase do login, uma recusa só, e os campos ficam.
    await p.fill('#cpf', x.cpf); await p.fill('#senha', 'senha-da-ana'); await p.fill('#matricula', '11111');
    await p.click('[data-acao="entrarCpf"]');
    await esperarTexto(p, 'CPF, matrícula ou senha não conferem');
    afirmar((await p.$eval('#senha', function (c) { return c.value; })) === 'senha-da-ana', 'a senha fica no campo depois da recusa');
    await p.fill('#matricula', '99901'); await p.click('[data-acao="entrarCpf"]');
    await esperarTexto(p, 'Olá, Ana');
    var ped = x.L.pedidos.filter(function (q) { return q.acao === 'entrar'; });
    afirmar(ped.length === 2 && ped[1].matricula === '99901', 'dois pedidos de entrar, o último com a matrícula: ' + ped.length);
    afirmar((await p.evaluate(function () { return cascaLer('pedeMatricula'); })) === true, 'a resposta ficou guardada no celular');
    await a.ctx.close();
    // Quem não tem matrícula deixa em branco e entra; o pedido não leva o campo vazio.
    var w = loginComAna({ matricula: '' }); w.L.verificarAcesso = true; w.L.pedeNovo = true;
    var b = await abrir(w.L);
    await b.page.waitForSelector('#matricula');
    await entrarCpf(b.page, w.cpf, 'senha-da-ana');
    await esperarTexto(b.page, 'Olá, Ana');
    afirmar(w.L.pedidos.filter(function (q) { return q.acao === 'entrar'; }).every(function (q) { return !('matricula' in q); }), 'matrícula em branco não vai no pedido');
    await b.ctx.close();
    // Login antigo (não conhece a ação): o campo não aparece antes, e a chave antiga ainda o pede depois (como na 1.15.0).
    var y = loginComAna(); y.L.exigeMatricula = true;
    var c = await abrir(y.L);
    await c.page.waitForSelector('#cpf'); await c.page.waitForTimeout(300);
    afirmar(!(await c.page.$('#matricula')), 'com o login antigo o campo não aparece antes do primeiro Entrar');
    await entrarCpf(c.page, y.cpf, 'senha-da-ana'); await c.page.waitForSelector('#matricula');
    await c.ctx.close();
    // Chave desligada (pede:false): sem campo, entra direto.
    var z = loginComAna(); z.L.pedeNovo = false;
    var d = await abrir(z.L);
    await d.page.waitForSelector('#cpf'); await d.page.waitForTimeout(300);
    afirmar(!(await d.page.$('#matricula')), 'com a chave desligada não há campo de matrícula');
    await entrarCpf(d.page, z.cpf, 'senha-da-ana'); await esperarTexto(d.page, 'Olá, Ana');
    await d.ctx.close();
  },
  /* O pedido da tela COM a sessão (Casca.postarComSessao, casca 1.20.0; o chat do Suporte): a sessão entra na casca e não
     passa pela tela; sem sessão, ou com sessaoExpirada, a casca pede outra e repete UMA vez; sem sinal, nada sai. E o
     bloco que só conversa (`posta`, sem fila) fala com o servidor dele pela mesma conferência de endereço. */
  T60_postar_com_sessao_e_o_bloco_sem_fila: async function () {
    var S = novoServidor(), x = anaComExemplo(), a = await abrir(x.L, { servidor: S }), n = 0;
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') { n++; return { ok: true, sessao: 'sb-' + n, valeAte: Date.now() + 6 * 36e5 }; }
      if (c.acao === 'perguntar') return S.expira && S.expira(c) ? { ok: false, sessaoExpirada: true, erro: 'Sessão vencida.' } : { ok: true, texto: 'resposta para ' + c.texto, sessao: 'nao-devia-voltar' };
      return { ok: true };
    };
    await entrarNoExemplo(a, x);
    // Sem sessão guardada: entra primeiro, depois pergunta com a sessão que o servidor deu, e não com a que a tela mandou.
    var r = await a.page.evaluate(function () { return Casca.postarComSessao({ acao: 'perguntar', texto: 'oi', sessao: 'falsa', token: 'falso' }); });
    var perg = S.pedidos.filter(function (p) { return p.acao === 'perguntar'; }), ses = S.pedidos.filter(function (p) { return p.acao === 'sessaoDoNucleo'; });
    afirmar(ses.length === 1 && perg.length === 1 && perg[0].sessao === 'sb-1' && perg[0].token === undefined, 'sem sessão: entra e pergunta com a sessão do servidor: ' + JSON.stringify(S.pedidos.map(function (p) { return [p.acao, p.sessao]; })));
    afirmar(perg[0].app === 'exemplo' && perg[0].texto === 'oi', 'o pedido leva o app do bloco e o que a tela mandou');
    afirmar(r.ok === true && r.texto === 'resposta para oi' && r.sessao === undefined, 'a tela recebe a resposta sem a sessão: ' + JSON.stringify(r));
    // Com sessão guardada: não gasta token.
    S.pedidos.length = 0;
    await a.page.evaluate(function () { return Casca.postarComSessao({ acao: 'perguntar', texto: 'dois' }); });
    afirmar(S.pedidos.length === 1 && S.pedidos[0].sessao === 'sb-1', 'com a sessão guardada, um pedido só: ' + JSON.stringify(S.pedidos.map(function (p) { return p.acao; })));
    // A sessão venceu no servidor: renova uma vez e repete.
    S.pedidos.length = 0; S.expira = function (c) { return c.sessao === 'sb-1'; };
    r = await a.page.evaluate(function () { return Casca.postarComSessao({ acao: 'perguntar', texto: 'tres' }); });
    afirmar(S.pedidos.map(function (p) { return p.acao + ':' + (p.sessao || ''); }).join(',') === 'perguntar:sb-1,sessaoDoNucleo:,perguntar:sb-2' && r.ok === true,
      'sessão vencida: renova e repete: ' + JSON.stringify(S.pedidos.map(function (p) { return p.acao + ':' + (p.sessao || ''); })));
    // O servidor recusa sempre: uma renovação só, e a recusa volta para a tela.
    S.pedidos.length = 0; S.expira = function () { return true; };
    r = await a.page.evaluate(function () { return Casca.postarComSessao({ acao: 'perguntar', texto: 'quatro' }); });
    afirmar(S.pedidos.filter(function (p) { return p.acao === 'sessaoDoNucleo'; }).length === 1 && S.pedidos.filter(function (p) { return p.acao === 'perguntar'; }).length === 2 && r.sessaoExpirada === true,
      'recusa sem fim: uma renovação só: ' + JSON.stringify(S.pedidos.map(function (p) { return p.acao; })));
    // Sem sinal: nada sai.
    S.pedidos.length = 0; await a.ctx.setOffline(true);
    r = await a.page.evaluate(function () { return Casca.postarComSessao({ acao: 'perguntar', texto: 'cinco' }); });
    afirmar(r.ok === false && r.semSinal === true && S.pedidos.length === 0, 'sem sinal: nada sai: ' + JSON.stringify(r));
    await a.ctx.close();
    // O bloco que só conversa (posta): o mesmo caminho, com o app dele, sem fila.
    var S2 = novoServidor(), y = loginComAna({ modulos: MODULOS_DA_ANA.concat([{ modulo: 'CONVERSA', nome: 'Conversa', url: SERVIDOR_CONVERSA, perfil: 'COLABORADOR', liberado: true }]) });
    S2.responderConversa = function (c) { return c.acao === 'sessaoDoNucleo' ? { ok: true, sessao: 'sc-1', valeAte: Date.now() + 6 * 36e5 } : { ok: true, texto: 'olá' }; };
    var b = await abrir(y.L, { servidor: S2 });
    await entrarCpf(b.page, y.cpf, 'senha-da-ana'); await esperarTexto(b.page, 'Olá, Ana');
    await b.page.goto(base + '/blocos/conversa/index.html'); await b.page.waitForSelector('#pronto');
    r = await b.page.evaluate(function () { return Casca.postarComSessao({ acao: 'perguntar', texto: 'oi' }); });
    var cv = S2.conversa || [];
    afirmar(cv.map(function (p) { return p.acao; }).join(',') === 'sessaoDoNucleo,perguntar' && cv[1].sessao === 'sc-1' && cv[1].app === 'conversa' && r.texto === 'olá',
      'o bloco sem fila conversa com o servidor dele: ' + JSON.stringify(cv.map(function (p) { return [p.acao, p.app, p.sessao]; })));
    await b.ctx.close();
  },
  /* O "Relatar" no topo e o resumo de cada cartão (casca 1.22.0; desenho §2 e §11 de 12/11/2026): o atalho "relato" sai da
     grade e vira o botão largo do alto; o bloco manda número, linha e barrinha por Casca.resumoDosAtalhos, só para ids que
     ele declarou, e o Início mostra o que ficou guardado. */
  T71_a_ajuda_fica_no_ponto_de_interrogacao_de_cima: async function () {
    // Pedido do Dalton, 24/11/2026: o "?" mora na barra de cima, ao lado do "!", em toda tela; o link de baixo não existe mais.
    var OUTRO = { modulo: 'OUTRO', nome: 'Segurança', url: SERVIDOR_OUTRO, perfil: 'ELETRICISTA', liberado: true };
    var x = loginComAna({ modulos: [OUTRO] }), a = await abrir(x.L), p = a.page;
    afirmar(await p.isVisible('.app-ajuda-entrada'), 'a tela de entrada devia ter o "?" no canto de cima');
    await entrarCpf(p, x.cpf, 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    afirmar(await p.isVisible('#botaoAjuda'), 'o Início devia ter o "?" na barra de cima');
    afirmar(!(await p.evaluate(function () { return document.body.innerText.indexOf('Como funciona esta tela') >= 0; })), 'o link "Como funciona esta tela" não devia existir mais');
    await p.click('#botaoAjuda');
    var emCima = await p.evaluate(function () { var t = document.getElementById('textoAjuda'), c = document.querySelector('#corpo .conteudo'); return !!t && t.parentNode === c && c.firstChild === t; });
    afirmar(emCima, 'o texto da ajuda devia abrir no alto da tela');
    await p.click('#botaoAjuda');
    afirmar(!(await p.$('#textoAjuda')), 'o segundo toque no "?" devia fechar a ajuda');
    // Dentro do bloco: o "?" da faixa do bloco abre o texto que ele registrou com Casca.ajuda.
    await p.click('#relatarTopo'); await p.waitForSelector('#pronto');
    afirmar(await p.isVisible('#casca-barra .cb-aj'), 'a faixa do bloco devia ter o "?"');
    afirmar(!(await p.$('[data-casca-ajuda]')), 'o link de baixo do bloco não devia existir mais');
    await p.click('#casca-barra .cb-aj');
    var t = await p.textContent('#casca-ajuda').catch(function () { return ''; });
    afirmar(/A tela do outro bloco/.test(t || ''), 'o "?" do bloco devia abrir o texto registrado: "' + t + '"');
    await p.click('#casca-barra .cb-aj');
    afirmar(!(await p.$('#casca-ajuda')), 'o segundo toque devia fechar a ajuda do bloco');
    await a.ctx.close();
  },
  T61_relatar_no_topo_e_o_resumo_dos_atalhos: async function () {
    var OUTRO = { modulo: 'OUTRO', nome: 'Segurança', url: SERVIDOR_OUTRO, perfil: 'ELETRICISTA', liberado: true };
    var x = loginComAna({ modulos: [OUTRO] }), a = await abrir(x.L), p = a.page;
    await entrarCpf(p, x.cpf, 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    afirmar(!!(await p.$('#relatarTopo[data-atalho="relato"]')) && !(await p.$('#atalhos [data-atalho="relato"]')), 'o relato fica no topo, fora da grade');
    var ordem = await p.evaluate(function () { var r = document.getElementById('relatarTopo'), g = document.getElementById('atalhos'); return !!(r.compareDocumentPosition(g) & Node.DOCUMENT_POSITION_FOLLOWING); });
    afirmar(ordem, 'o botão de relatar vem antes da grade');
    await p.click('#relatarTopo'); await p.waitForURL(/\/blocos\/outro\/index\.html#ctx=/); await p.waitForSelector('#pronto');
    var ctx = await p.evaluate(function () { return window.INICIO_DO_BLOCO.contexto; });
    afirmar(ctx && ctx.abrir === 'relato', 'o toque abre o bloco no relato: ' + JSON.stringify(ctx));
    // O bloco manda o resumo: o id que ele não declarou some, e o texto comprido é cortado.
    var r = await p.evaluate(function () { return Casca.resumoDosAtalhos({ epi: { numero: 3, linha: '1 de 3 hoje', progresso: 0.33 }, inventado: { numero: 9 }, sqp: { linha: 'x'.repeat(100) } }); });
    afirmar(r.ok === true && r.atalhos.join(',') === 'epi,sqp', 'só os ids declarados entram: ' + JSON.stringify(r));
    await p.click('#voltar'); await esperarTexto(p, 'Acesso rápido');
    var cartao = await p.$eval('#atalhos [data-atalho="epi"]', function (b) { return { n: (b.querySelector('.app-atalho-numero') || {}).textContent, linha: b.querySelector('.app-atalho-de').textContent, barra: (b.querySelector('.app-atalho-barra i') || { style: {} }).style.width }; });
    afirmar(cartao.n === '3' && cartao.linha === '1 de 3 hoje' && cartao.barra === '33%', 'o cartão mostra o número, a linha e a barra que o bloco mandou: ' + JSON.stringify(cartao));
    afirmar(!(await p.$('#atalhos [data-atalho="sqp"]')), 'o sqp não aparece para o eletricista, com ou sem resumo');
    // Outra pessoa no mesmo celular não vê o resumo da Ana.
    var guardado = await p.evaluate(function () { return cascaLer('resumos'); });
    afirmar(Object.keys(guardado.outro).join(',') === '99901' && guardado.outro['99901'].itens.sqp.linha.length === 60, 'guardado por bloco e matrícula, com o texto cortado em 60: ' + JSON.stringify(Object.keys(guardado.outro)));
    await a.ctx.close();
  },
  T52_matricula_na_entrada_pelo_nome: async function () {
    var x = loginComAna(), a = await abrir(x.L), p = a.page;
    await entrarCpf(p, x.cpf, 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    x.L.exigeMatricula = true;
    Object.keys(x.L.sessoes).forEach(function (s) { x.L.senhaMudou[s] = true; });
    await p.click('#modulos .n-modulo[data-i="0"]');
    await esperarTexto(p, 'Sua senha mudou');
    await p.fill('#senha', 'senha-da-ana'); await p.click('[data-acao="entrarEscolhida"]');
    await p.waitForSelector('#matricula');
    afirmar((await p.$eval('#senha', function (c) { return c.value; })) === 'senha-da-ana', 'a senha continua no campo ao pedir a matrícula');
    await p.fill('#matricula', '99901'); await p.click('[data-acao="entrarEscolhida"]');
    await esperarTexto(p, 'Olá, Ana');
    var ped = x.L.pedidos.filter(function (q) { return q.acao === 'entrar' && q.sessao; });
    afirmar(ped.length === 2 && !ped[0].matricula && ped[1].matricula === '99901' && ped[1].senha === 'senha-da-ana' && !ped[1].cpf,
      'o pedido pelo nome leva a sessão e a matrícula, sem CPF: ' + JSON.stringify(ped.map(function (q) { return [!!q.matricula, !!q.cpf]; })));
    await a.ctx.close();
  },
  T48_as_comunicacoes_fixas: async function () {
    var x = loginComAna({ fuso: 'America/Sao_Paulo' });
    x.L.comunicacoes = [
      { id: 'f2', titulo: 'Fixa Z', data: '', fixa: true, categoria: 'Fixa', arte: '' },
      { id: 'a', titulo: 'Aviso de hoje', data: '2026-10-21', fixa: false },
      { id: 'f1', titulo: 'Fixa A', data: '', fixa: true, arte: '' },
      { id: 'sem', titulo: '', data: '', fixa: true },
      // Se um dia a fixa vier com data, ela continua fixa: não entra no "!" nem na lista com data.
      { id: 'fd', titulo: 'Fixa com data', data: '2026-10-20', fixa: true }
    ];
    var a = await abrir(x.L, { relogio: '2026-10-21T10:00:00-03:00' });
    await entrarCpf(a.page, x.cpf, 'senha-da-ana'); await esperarTexto(a.page, 'Olá, Ana');
    await esperarTexto(a.page, 'Há 1 aviso novo');
    afirmar((await texto(a.page, '#bolinha')) === '1', 'a fixa não conta no "!"; só o aviso com data');
    await a.page.click('[data-aba="avisos"]'); await a.page.waitForSelector('#listaFixas');
    var datados = await a.page.$$eval('#listaAvisos .app-titulo', function (l) { return l.map(function (b) { return b.textContent; }); });
    afirmar(datados.join('|') === 'Aviso de hoje', 'a fixa não podia entrar na lista com data; veio ' + datados.join('|'));
    var fixas = await a.page.$$eval('#listaFixas .app-titulo', function (l) { return l.map(function (b) { return b.textContent; }); });
    afirmar(fixas.join('|') === 'Fixa Z|Fixa A|Fixa com data', 'as fixas na ordem que o Núcleo mandou, e a sem título ignorada; veio ' + fixas.join('|'));
    afirmar((await a.page.$$('#listaFixas .app-data, #listaFixas .app-novo')).length === 0, 'a fixa não leva data nem selo "novo"');
    var depois = await a.page.evaluate(function () { return !!(document.querySelector('#listaAvisos').compareDocumentPosition(document.querySelector('#listaFixas')) & 4); });
    afirmar(depois, 'as fixas ficam depois das comunicações com data');
    await a.page.click('[data-aba="inicio"]');
    afirmar(await a.page.isHidden('#bolinha'), 'depois de ver, a bolinha some; a fixa não a acende de novo');
    await a.ctx.close();
    // Só fixas: a tela mostra as fixas, e não a frase de que não há avisos.
    var y = loginComAna({ fuso: 'America/Sao_Paulo' });
    y.L.comunicacoes = [{ id: 'f1', titulo: 'Fixa A', data: '', fixa: true, arte: '' }];
    var b = await abrir(y.L, { relogio: '2026-10-21T10:00:00-03:00' });
    await entrarCpf(b.page, y.cpf, 'senha-da-ana'); await esperarTexto(b.page, 'Olá, Ana');
    await b.page.click('[data-aba="avisos"]'); await b.page.waitForSelector('#listaFixas');
    afirmar(!(await b.page.$('#semAvisos')), 'com fixa a frase "Nenhum aviso" seria falsa');
    afirmar(await b.page.isHidden('#bolinha'), 'só com fixa não há "!"');
    await b.ctx.close();
  },
  T39_ver_a_senha_e_ela_nao_fica_a_vista: async function () {
    var x = loginComAna(), a = await abrir(x.L), p = a.page;
    async function todoCampoTemBotao(tela) {
      var faltam = await p.$$eval('input[type="password"]', function (cs) {
        return cs.filter(function (c) { var b = document.getElementById('ver_' + c.id); return !b || b.type !== 'button' || b.parentNode !== c.parentNode; })
          .map(function (c) { return c.id; });
      });
      var quantos = await p.$$eval('input[type="password"]', function (cs) { return cs.length; });
      afirmar(quantos > 0, 'a tela ' + tela + ' devia ter campo de senha');
      afirmar(!faltam.length, 'campo de senha sem o botão ao lado na tela ' + tela + ': ' + faltam.join(', '));
    }
    async function estado(id) {
      return p.evaluate(function (id) { var c = document.getElementById(id), b = document.getElementById('ver_' + id);
        return { tipo: c.type, valor: c.value, olho: b.getAttribute('data-a-vista'), nome: b.getAttribute('aria-label'),
          cortado: b.querySelectorAll('svg path').length === 2, texto: b.textContent.trim() }; }, id);
    }
    await p.waitForSelector('#senha');
    await todoCampoTemBotao('de entrada');
    var e0 = await estado('senha');
    afirmar(e0.tipo === 'password' && e0.olho === 'nao' && !e0.cortado && e0.nome === 'Mostrar senha', 'a tela devia abrir com a senha escondida e o olho aberto');
    afirmar(e0.texto === '', 'o botão é só o ícone do olho, sem palavra escrita (decisão do Dalton, 26/10), e abriu com "' + e0.texto + '"');
    await p.fill('#senha', 'segredo-123');
    await p.click('#ver_senha');
    var e = await estado('senha');
    afirmar(e.tipo === 'text' && e.valor === 'segredo-123', 'o toque devia mostrar a senha sem apagá-la (tipo ' + e.tipo + ')');
    afirmar(e.olho === 'sim' && e.cortado && e.nome === 'Esconder senha', 'o olho devia ficar cortado e o nome dizer Esconder, e veio ' + e.olho + ' / ' + e.cortado + ' / ' + e.nome);
    afirmar(e.texto === '', 'o botão é só o ícone do olho, sem palavra escrita (decisão do Dalton, 26/10), e veio "' + e.texto + '"');
    await p.click('#ver_senha');
    e = await estado('senha');
    afirmar(e.tipo === 'password' && e.olho === 'nao' && !e.cortado && e.nome === 'Mostrar senha', 'o segundo toque devia esconder de novo, com o olho aberto');
    // Mostrada e a tela refeita (a ajuda redesenha): volta escondida.
    await p.click('#ver_senha');
    await p.click('[data-acao="ajuda"]:visible');
    e = await estado('senha');
    afirmar(e.tipo === 'password' && e.olho === 'nao', 'a senha ficou à vista depois de a tela ser refeita');
    // Outra tela, com senha e confirmação: cada uma tem o seu botão, e um não mexe no outro.
    await p.click('[data-acao="irPrimeiro"]');
    await p.waitForSelector('#senha2');
    await todoCampoTemBotao('do primeiro acesso');
    await p.fill('#senha2', 'outra-456');
    await p.click('#ver_senha2');
    afirmar((await estado('senha2')).tipo === 'text' && (await estado('senha')).tipo === 'password', 'o botão da confirmação devia mostrar só a confirmação');
    // Voltando para a entrada, nada fica à vista.
    await p.click('[data-acao="irEntrar"]');
    await p.waitForSelector('#senha');
    afirmar((await estado('senha')).tipo === 'password', 'a senha apareceu à vista ao voltar para a entrada');
    await a.ctx.close();
  },
  /* "Como está este celular" no Perfil (casca 1.23.0, proposta na carta nº 5 à Linha, 13/11/2026): a versão do app, a de
     cada bloco da pessoa, o servidor que confere ou mudou e o bloco guardado para sem sinal; o endereço nunca aparece.
     E a faixa dos blocos com rótulo comprido continua com uma linha só (achado de 13/11/2026). */
  T62_como_esta_este_celular_e_a_faixa_com_rotulo_comprido: async function () {
    var x = anaComExemplo(), a = await abrir(x.L, { comServiceWorker: true }), p = a.page;
    await p.evaluate(function () { return navigator.serviceWorker.ready; });
    await entrarCpf(p, x.cpf, 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    await p.click('[data-aba="perfil"]');
    await p.waitForFunction(function () { var s = document.getElementById('saude'); return s && s.textContent.indexOf('Exemplo') >= 0; });
    var t = await texto(p, '#saude'), versao = await p.evaluate(function () { return VERSAO_APP; });
    afirmar(t.indexOf(versao) >= 0, 'a versão do app devia estar no quadro; veio: ' + t);
    afirmar(t.indexOf('versão 1 · servidor confere · abre sem sinal') >= 0, 'o bloco Exemplo devia dizer versão, servidor que confere e guardado; veio: ' + t);
    afirmar(t.indexOf('https://') < 0 && t.indexOf('teste.invalid') < 0, 'o endereço do servidor não pode aparecer na tela');
    afirmar(t.indexOf('Treinamentos') < 0, 'módulo sem tela no celular não entra no quadro');
    // A hora da guarda no fuso da pessoa (o da base dela, que fecha o dia da entrada), e não em UTC (o service worker grava em UTC).
    var esperada = await p.evaluate(function () { var f = fusoDe(pessoaAtual()); return cascaLer('instalacao').then(function (i) { return new Date(i.quando).toLocaleString('pt-BR', { timeZone: f, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ''); }); });
    afirmar(t.indexOf('Guardado' + esperada) >= 0, 'a hora da guarda devia estar no fuso da pessoa (' + esperada + '); veio: ' + t);
    await a.ctx.close();
    // O login manda outro endereço para o módulo: o quadro diz "mudou", em destaque; sem service worker, nada guardado.
    var y = anaComExemplo(SERVIDOR_OUTRO), b = await abrir(y.L, { largura: 360 }), q = b.page;
    await entrarCpf(q, y.cpf, 'senha-da-ana'); await esperarTexto(q, 'Olá, Ana');
    await q.click('[data-aba="perfil"]');
    await q.waitForFunction(function () { var s = document.getElementById('saude'); return s && s.textContent.indexOf('Exemplo') >= 0; });
    t = await texto(q, '#saude');
    afirmar(t.indexOf('servidor mudou · ainda não guardado') >= 0, 'com o endereço que não bate, devia dizer "mudou"; veio: ' + t);
    afirmar(!!(await q.$('#saude .app-saude-ruim')), 'o servidor que mudou devia ficar em destaque');
    await b.ctx.close();
    // A faixa do bloco, num celular estreito, com o rótulo mais comprido que a casca aceita (40 letras).
    var y2 = anaComExemplo(), b2 = await abrir(y2.L, { largura: 360 }); q = b2.page; b = b2;
    await entrarCpf(q, y2.cpf, 'senha-da-ana'); await esperarTexto(q, 'Olá, Ana');
    await q.click('#modulos .n-modulo[data-i="5"]'); await q.waitForURL(/\/blocos\/exemplo\/index\.html$/); await q.waitForSelector('#casca-barra');
    var antes = await q.$eval('#casca-barra', function (e) { return e.offsetHeight; });
    await q.evaluate(function () { Casca.barra({ rotulo: 'Voltar à lista de irregularidades da base' }); });
    var depois = await q.$eval('#casca-barra', function (e) { return e.offsetHeight; });
    afirmar(depois === antes, 'o rótulo comprido mudou a altura da faixa de ' + antes + ' para ' + depois + ' px');
    await b.ctx.close();
  },
  /* A aba "Dúvidas" (casca 1.24.0; Dalton, 14/11/2026): só para quem tem o módulo SUPORTE liberado; abre o bloco dele. */
  /* A grade de endereços sem pedir senha (1/12/2026, pedido da Linha, virada da Segurança): ao abrir o app, com a entrada de hoje e
     sinal, a casca pergunta ao login a grade e guarda os endereços novos. Nada disso pode apagar endereço nem derrubar a entrada. */
  T87_grade_de_enderecos_ao_abrir_sem_pedir_senha: async function () {
    var x = loginComAna(), a = await abrir(x.L), p = a.page;
    function pedidosDaGrade() { return x.L.pedidos.filter(function (q) { return q.acao === 'modulos'; }); }
    async function ate(cond, ms) { var fim = Date.now() + (ms || 4000); while (Date.now() < fim) { if (cond()) return true; await new Promise(function (r) { setTimeout(r, 100); }); } return false; }
    function estado() { return p.evaluate(function () { return Promise.all([cascaLer('pessoas'), cascaLer('enderecos')]).then(function (v) { var m = {}; Object.keys(v[0] || {}).forEach(function (k) { (v[0][k].modulos || []).forEach(function (o) { m[o.modulo] = o.url; }); }); return { modulos: m, enderecos: v[1] || {} }; }); }); }
    async function reabrir(zerar) { if (zerar) await p.evaluate(function () { return cascaGravar('gradeEm', 0); }); await p.reload(); await esperarTexto(p, 'Olá, Ana'); }
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    var antes = await estado();
    // (1) o login antigo não conhece a ação: nada muda e a pessoa continua entrada
    await reabrir(true);
    afirmar(await ate(function () { return pedidosDaGrade().length >= 1; }), 'ao abrir, a casca pergunta a grade ao login');
    afirmar(pedidosDaGrade()[0].sessao && !pedidosDaGrade()[0].cpf && !pedidosDaGrade()[0].senha, 'a pergunta leva a sessão do aparelho, nunca CPF nem senha: ' + JSON.stringify(pedidosDaGrade()[0]));
    var d1 = await estado();
    afirmar(JSON.stringify(d1) === JSON.stringify(antes), 'ação desconhecida: nenhum endereço muda');
    // (2) uma grade com um endereço bom e três que não podem ser aceitos
    x.L.gradeModulos = [
      { modulo: 'TREINAMENTO', nome: 'Treinamentos', url: 'https://sgi.grupocompel.com.br/treino/api/app', perfil: 'ALUNO', liberado: true },
      { modulo: 'PRODUCAO', nome: 'Operação', url: 'https://evil.teste.invalid/x', perfil: 'ENCARREGADO', liberado: true },
      { modulo: 'FINANCEIRO', nome: 'Financeiro', url: 'http://script.google.com/macros/s/x/exec', perfil: 'CONSULTA', liberado: true },
      { modulo: 'BENEFICIOS', nome: 'Benefícios', url: 'https://script.google.com@evil.teste.invalid/x', perfil: 'CONSULTA', liberado: true }
    ];
    await reabrir(true);
    await ate(function () { return pedidosDaGrade().length >= 2; });
    var d2; await ate(function () { return true; }, 1);
    for (var i = 0; i < 30; i++) { d2 = await estado(); if (d2.modulos.TREINAMENTO === 'https://sgi.grupocompel.com.br/treino/api/app' && d2.enderecos.TREINAMENTO === d2.modulos.TREINAMENTO) break; await new Promise(function (r) { setTimeout(r, 100); }); }
    afirmar(d2.modulos.TREINAMENTO === 'https://sgi.grupocompel.com.br/treino/api/app' && d2.enderecos.TREINAMENTO === 'https://sgi.grupocompel.com.br/treino/api/app', 'o endereço aceito entra no cartão e na lista guardada: ' + JSON.stringify(d2) + ' pedidos=' + pedidosDaGrade().length);
    afirmar(d2.modulos.PRODUCAO === antes.modulos.PRODUCAO && d2.modulos.FINANCEIRO === antes.modulos.FINANCEIRO && d2.modulos.BENEFICIOS === antes.modulos.BENEFICIOS, 'servidor fora da lista, http e usuário@servidor não entram: ' + JSON.stringify(d2.modulos));
    afirmar(d2.enderecos.PRODUCAO === antes.enderecos.PRODUCAO && !/evil/.test(JSON.stringify(d2.enderecos)), 'nenhum endereço recusado foi guardado na lista');
    // (3) no máximo uma vez a cada 10 minutos
    var n = pedidosDaGrade().length; await reabrir(false); await new Promise(function (r) { setTimeout(r, 800); });
    afirmar(pedidosDaGrade().length === n, 'dentro de 10 minutos a casca não pergunta de novo');
    // (4) resposta que não é JSON (página do Google): nada muda, e a pessoa continua entrada
    var guardado = JSON.stringify(await estado());
    x.L.paginaNoLugarDaGrade = true; var m = pedidosDaGrade().length; await reabrir(true); await ate(function () { return pedidosDaGrade().length > m; }); await new Promise(function (r) { setTimeout(r, 500); });
    afirmar(JSON.stringify(await estado()) === guardado, 'resposta que não é JSON não apaga nem muda endereço');
    x.L.paginaNoLugarDaGrade = false;
    // (5) sessão recusada (pedirCpf): a pessoa NÃO é deslogada por causa da grade
    // Só a grade recusa a sessão (as outras ações do app seguem normais): o que se prova é que a grade sozinha não desloga.
    x.L.gradeCortada = true;
    m = pedidosDaGrade().length; await reabrir(true); await ate(function () { return pedidosDaGrade().length > m; }); await new Promise(function (r) { setTimeout(r, 500); });
    afirmar(/Olá, Ana/.test(await p.textContent('#corpo')) && JSON.stringify(await estado()) === guardado, 'sessão recusada na grade: nada muda e a pessoa continua no Início');
    afirmar(!!(await p.evaluate(function () { return cascaLer('atual'); })), 'sessão recusada na grade: a entrada guardada da pessoa continua lá (a grade não desloga)');
    await a.ctx.close();
  },
  /* A sessão do bloco renovada sem a tela do bloco (1/12/2026): pela sessão do aparelho, que está guardada no celular. */
  T88_renovar_sessao_do_bloco_sem_a_tela: async function () {
    var S = novoServidor(), x = anaComExemplo(), a = await abrir(x.L, { servidor: S });
    S.responder = function (c) { return c.acao === 'sessaoDoNucleo' ? { ok: true, sessao: 'sb-renovada', valeAte: Date.now() + 864e5, matricula: '099901' } : { ok: true }; };
    await entrarNoExemplo(a, x);
    var mat = await a.page.evaluate(function () { return cascaLer('pessoas').then(function (t) { return cascaMatricula(t[Object.keys(t)[0]].matricula); }); });
    var r = await a.page.evaluate(function (m) { return cascaRenovarSessaoSemTela(cascaBloco('exemplo'), m); }, mat);
    afirmar(r.ok === true && r.sessao === undefined, 'a sessão nova nasce pela sessão do aparelho, sem segredo na resposta: ' + JSON.stringify(r));
    afirmar(S.pedidos.filter(function (p) { return p.acao === 'sessaoDoNucleo'; }).length === 1 && x.L.pedidos.filter(function (p) { return p.acao === 'token'; }).length === 1, 'um token, um pedido ao servidor do bloco');
    afirmar((await a.page.evaluate(function (m) { return cascaSessaoDoBloco('exemplo', m); }, mat)) === 'sb-renovada', 'a sessão fica guardada pela matrícula');
    // quem não entrou neste celular não tem sessão do aparelho aqui: não se gasta token nem se fala com o servidor
    var antes = x.L.pedidos.length;
    var r2 = await a.page.evaluate(function () { return cascaRenovarSessaoSemTela(cascaBloco('exemplo'), '777777'); });
    afirmar(r2.ok === false && x.L.pedidos.length === antes, 'matrícula que não entrou neste celular: nada é pedido');
    await a.ctx.close();
  },
  T63_aba_duvidas_so_para_quem_tem_o_suporte: async function () {
    var SUP = { modulo: 'SUPORTE', nome: 'Dúvidas', url: SERVIDOR_OUTRO, perfil: 'COLABORADOR', liberado: true };
    var x = loginComAna({ modulos: [SUP] }), a = await abrir(x.L, { largura: 360 }), p = a.page;
    await entrarCpf(p, x.cpf, 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    // As seis abas (com o Envio, que aparece quando algum bloco envia) cabem num celular estreito, sem cortar nem rolar.
    await p.evaluate(function () { document.getElementById('abaEnvio').classList.remove('oculto'); });
    afirmar(await p.$eval('#abas', function (n) { return n.scrollWidth <= n.clientWidth && Array.prototype.every.call(n.querySelectorAll('button'), function (b) { return b.scrollWidth <= b.clientWidth; }); }), 'seis abas num celular de 360 px: alguma estourou a largura');
    await p.evaluate(function () { document.getElementById('abaEnvio').classList.add('oculto'); });
    afirmar(await p.isVisible('#abaDuvidas'), 'com o módulo SUPORTE liberado, a aba Dúvidas devia aparecer');
    await p.click('#abaDuvidas'); await p.waitForURL(/\/blocos\/suporte\/index\.html$/);
    await a.ctx.close();
    var y = loginComAna({ modulos: [Object.assign({}, SUP, { liberado: false, motivo: 'Complete o cadastro' })] }), b = await abrir(y.L);
    await entrarCpf(b.page, y.cpf, 'senha-da-ana'); await esperarTexto(b.page, 'Olá, Ana');
    afirmar(!(await b.page.isVisible('#abaDuvidas')), 'módulo não liberado: a aba não pode aparecer');
    await b.ctx.close();
    var z = anaComExemplo(), c = await abrir(z.L);
    await entrarCpf(c.page, z.cpf, 'senha-da-ana'); await esperarTexto(c.page, 'Olá, Ana');
    afirmar(!(await c.page.isVisible('#abaDuvidas')), 'sem o módulo SUPORTE: a aba não pode aparecer');
    await c.ctx.close();
  },
  T64_toque_no_cartao_muda_a_cada_toque_e_sobrevive_a_recarga: async function () {
    // Cada toque no cartão leva um `toque` novo; recarregar a página do bloco mantém o mesmo endereço e, com ele, o mesmo número.
    var x = loginComAna({ modulos: [{ modulo: 'OUTRO', nome: 'Segurança', url: SERVIDOR_OUTRO, perfil: 'ELETRICISTA', liberado: true }] }), a = await abrir(x.L), p = a.page;
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    var lerToque = function () { return p.evaluate(function () { var c = window.INICIO_DO_BLOCO && window.INICIO_DO_BLOCO.contexto; return c ? c.toque : null; }); };
    await p.click('#atalhos [data-atalho="epi"]'); await p.waitForURL(/\/blocos\/outro\/index\.html#ctx=/); await p.waitForSelector('#pronto');
    var t1 = await lerToque();
    afirmar(typeof t1 === 'number' && t1 > 1700000000000, 'o contexto devia levar o toque (um número de tempo), e levou ' + t1);
    await p.reload(); await p.waitForSelector('#pronto');
    afirmar((await lerToque()) === t1, 'recarregar a página do bloco devia manter o mesmo toque');
    await p.click('#voltar'); await esperarTexto(p, 'Acesso rápido'); await p.waitForTimeout(5);
    await p.click('#atalhos [data-atalho="epi"]'); await p.waitForURL(/\/blocos\/outro\/index\.html#ctx=/); await p.waitForSelector('#pronto');
    afirmar((await lerToque()) > t1, 'um novo toque no cartão devia trazer um toque maior que o anterior');
    await a.ctx.close();
  },
  T65_versao_nova_cobre_a_tela_e_so_sai_pela_atualizacao: async function () {
    // 18/11/2026 (casca 1.26.0): a versão nova vira um aviso que cobre a tela, com um caminho só, e as notas atrás de um botão.
    var ctx = await navegador.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: 'allow' });
    var page = await ctx.newPage(), swArq = path.join(RAIZ, 'sw.js'), original = fs.readFileSync(swArq, 'utf8');
    try {
      await page.goto(base + '/index.html');
      await page.evaluate(function () { return navigator.serviceWorker.ready; });
      // A primeira instalação também assume a página (controllerchange): ali não há versão para trocar.
      await page.waitForFunction(function () { return !!navigator.serviceWorker.controller; }); await page.waitForTimeout(600);
      afirmar((await page.$('#casca-versao')) === null, 'na primeira instalação o aviso não devia aparecer');
      await page.reload();
      afirmar(await page.evaluate(function () { return !!navigator.serviceWorker.controller; }), 'o service worker não assumiu a página');
      await page.waitForTimeout(600);
      afirmar((await page.$('#casca-versao')) === null, 'sem versão nova, o aviso não devia aparecer');
      // Sai uma versão nova: o sw.js muda de conteúdo, e o navegador a instala e a põe no lugar da velha.
      fs.writeFileSync(swArq, original.replace(/app-compel-casca-[0-9.]+/, 'app-compel-casca-9.9.9-teste65'));
      await page.evaluate(function () { return navigator.serviceWorker.getRegistration().then(function (r) { return r.update(); }); });
      await page.waitForSelector('#casca-versao', { timeout: 15000 });
      var v = await page.evaluate(function () {
        var el = document.getElementById('casca-versao'), r = el.getBoundingClientRect(), b = el.querySelector('.cv-atualizar');
        var fundo = document.querySelector('main');
        return { cobre: r.width >= innerWidth && r.height >= innerHeight, botao: b.textContent, foco: document.activeElement === b,
                 inerte: !!fundo && fundo.hasAttribute('inert'), semFechar: !el.querySelector('[aria-label="Fechar"], .cv-fechar'),
                 alvo: Math.round(b.getBoundingClientRect().height) };
      });
      afirmar(v.cobre, 'o aviso devia cobrir a tela inteira: ' + JSON.stringify(v));
      afirmar(v.botao === 'Atualizar agora' && v.foco, 'o botão devia ser "Atualizar agora" e estar em foco: ' + JSON.stringify(v));
      afirmar(v.inerte, 'o resto da tela devia ficar inerte atrás do aviso');
      afirmar(v.semFechar && v.alvo >= 48, 'não devia haver como fechar, e o botão devia ter alvo de toque grande: ' + JSON.stringify(v));
      // Esc e toque no fundo não fecham.
      await page.keyboard.press('Escape'); await page.mouse.click(5, 5);
      afirmar((await page.$('#casca-versao')) !== null, 'Esc ou toque no fundo não podem fechar o aviso');
      // O que mudou: abre o painel com as notas do repositório, sem sair do aviso.
      // A nota mais nova do notas.json (antes era uma versão fixa, e a quarta publicação a tirou das três mostradas).
      var primeiraNota = JSON.parse(fs.readFileSync(path.join(RAIZ, 'notas.json'), 'utf8')).versoes[0].titulo;
      await page.click('.cv-notas'); await page.waitForFunction(function (t) { return document.querySelector('.cv-painel').textContent.indexOf(t) >= 0; }, primeiraNota);
      afirmar((await page.$('#casca-versao')) !== null, 'abrir as notas não devia fechar o aviso');
      // Atualizar: a página avisa quem guarda rascunho e recarrega; o aviso sai porque a versão agora é a nova.
      await page.evaluate(function () { window.__avisou = false; window.addEventListener('app-compel:vai-atualizar', function () { window.__avisou = true; }); });
      var recarregou = page.waitForEvent('load'); recarregou.catch(function () { });
      await page.click('.cv-atualizar');
      afirmar(await page.evaluate(function () { return window.__avisou; }), 'a casca devia avisar a página antes de recarregar (app-compel:vai-atualizar)');
      await recarregou; await page.waitForSelector('#corpo');
      afirmar((await page.$('#casca-versao')) === null, 'depois de atualizar, o aviso devia sair');
    } finally { fs.writeFileSync(swArq, original); await ctx.close(); }
  },
  /* Pedido 234 (carta nº 4 do Financeiro): várias fotos na mesma despesa, até 20, e o título avisa que cabem várias. */
  T91_financeiro_ate_vinte_fotos_por_despesa: async function () {
    var FIN = { modulo: 'FINANCEIRO', nome: 'Prestar contas', url: SERVIDOR_EXEMPLO, perfil: 'COLABORADOR', liberado: true };
    var caixa = { id: 'CX-1', tipo: 'Viagem', mes: '2026-11', aprovado: '100,00', prestado: '0,00', saldo: '100,00', prazo: '', atrasado: false, status: 'A', statusTexto: 'Aberto', podePrestar: true };
    var S = novoServidor(), x = loginComAna({ modulos: [FIN] }), a = await abrir(x.L, { servidor: S }), p = a.page, n = 0;
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'sf-1', valeAte: Date.now() + 6 * 36e5 };
      if (c.acao === 'meusCaixas') return { ok: true, itens: [caixa] };
      if (c.acao === 'caixa') return { ok: true, caixa: caixa, linhas: [], foraDoPrevisto: null };
      if (c.acao === 'classificacoes') return { ok: true, itens: [] };
      if (c.acao === 'guardarFoto') return { ok: true, link: 'https://servidor.teste.invalid/financeiro/api/comprovante/f' + (++n), nome: 'foto.jpg' };
      return { ok: true };
    };
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    await p.click('#atalhos [data-atalho="prestar"]'); await p.waitForURL(/\/blocos\/financeiro\/index\.html#ctx=/); await esperarTexto(p, 'pode tirar várias');
    for (var i = 1; i <= 20; i++) {
      afirmar(!(await p.isDisabled('[data-acao="foto"]')), 'o botão de foto apagou antes das 20, com ' + (i - 1));
      await p.evaluate(function () {
        var c = document.createElement('canvas'); c.width = 20; c.height = 20; c.getContext('2d').fillRect(0, 0, 20, 20);
        return new Promise(function (ok) { c.toBlob(function (b) { tirarFoto(new File([b], 'f.jpg', { type: 'image/jpeg' })); ok(); }, 'image/jpeg'); });
      });
      await p.waitForFunction(function (q) { return document.querySelectorAll('.fin-foto').length === q; }, i, { timeout: 10000 });
    }
    afirmar(await p.isDisabled('[data-acao="foto"]'), 'com 20 fotos o botão devia apagar');
    await a.ctx.close();
  },
  T95_financeiro_a_foto_chegando_nao_atrapalha_a_digitacao: async function () {
    var FIN = { modulo: 'FINANCEIRO', nome: 'Prestar contas', url: SERVIDOR_EXEMPLO, perfil: 'COLABORADOR', liberado: true };
    var caixa = { id: 'CX-1', tipo: 'Viagem', mes: '2026-11', aprovado: '100,00', prestado: '0,00', saldo: '100,00', prazo: '', atrasado: false, status: 'A', statusTexto: 'Aberto', podePrestar: true };
    var S = novoServidor(), x = loginComAna({ modulos: [FIN] }), a = await abrir(x.L, { servidor: S }), p = a.page, fotos = 0;
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'sf-1', valeAte: Date.now() + 6 * 36e5 };
      if (c.acao === 'meusCaixas') return { ok: true, itens: [caixa] };
      if (c.acao === 'caixa') return { ok: true, caixa: caixa, linhas: [], foraDoPrevisto: null };
      if (c.acao === 'classificacoes') return { ok: true, itens: [{ id: 'CXC001', nome: 'Combustível', grupo: '', dica: '' }] };
      if (c.acao === 'guardarFoto') return { ok: true, link: 'https://servidor.teste.invalid/financeiro/api/comprovante/abc' + (++fotos), nome: 'foto.jpg' };
      return { ok: true };
    };
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    await p.click('#atalhos [data-atalho="prestar"]'); await p.waitForURL(/\/blocos\/financeiro\/index\.html#ctx=/); await esperarTexto(p, 'Nova despesa');
    await p.evaluate(function () {
      var deVerdade = window.pedir; window.presas = [];
      window.pedir = function (c, prazo) {
        if (c.acao !== 'guardarFoto') return deVerdade(c, prazo);
        return new Promise(function (ok) { window.presas.push(function () { deVerdade(c, prazo).then(ok); }); });
      };
    });
    async function mandarFoto() {
      await p.evaluate(function () {
        var c = document.createElement('canvas'); c.width = 20; c.height = 20; c.getContext('2d').fillRect(0, 0, 20, 20);
        return new Promise(function (ok) { c.toBlob(function (b) { tirarFoto(new File([b], 'f.jpg', { type: 'image/jpeg' })); ok(); }, 'image/jpeg'); });
      });
      await p.waitForFunction(function () { return window.presas.length === 1; });
    }
    async function chegaAFoto(quantas) {
      await p.evaluate(function () { window.presas.shift()(); });
      await p.waitForFunction(function (n) { return F.fotos.length === n && !S.ocupado && document.querySelectorAll('.fin-foto').length === n; }, quantas);
    }
    function ondeEstou() { return p.evaluate(function () { var e = document.activeElement; return [e.getAttribute('data-campo'), e.selectionStart, e.selectionEnd, e.value].join('|'); }); }

    await mandarFoto();
    await p.click('[data-campo="valor"]'); await p.keyboard.type('12');
    await chegaAFoto(1);
    await p.keyboard.type(',50');
    afirmar((await p.inputValue('[data-campo="valor"]')) === '12,50', 'o que se digitava continua: ' + (await ondeEstou()));

    await mandarFoto();
    await p.fill('[data-campo="fornecedor"]', 'Posto Teste');
    await p.evaluate(function () { var c = document.querySelector('[data-campo="fornecedor"]'); c.focus(); c.setSelectionRange(2, 5); });
    await chegaAFoto(2);
    afirmar((await ondeEstou()) === 'fornecedor|2|5|Posto Teste', 'cursor e seleção ficam: ' + (await ondeEstou()));
    await p.selectOption('[data-campo="idClassificacao"]', 'CXC001');
    afirmar(!(await p.isDisabled('[data-acao="salvar"]')), 'com duas fotos e os campos, dá para salvar');
    await a.ctx.close();
  },
  T97_financeiro_corrigir_item_reprovado: async function () {
    var FIN = { modulo: 'FINANCEIRO', nome: 'Prestar contas', url: SERVIDOR_EXEMPLO, perfil: 'COLABORADOR', liberado: true };
    var caixa = { id: 'CX-1', tipo: 'Viagem', mes: '2026-11', aprovado: '100,00', prestado: '0,00', saldo: '100,00', prazo: '', atrasado: false, status: 'A', statusTexto: 'Aberto', podePrestar: true };
    var item = { idItem: 'PRI-1', dataDespesa: '2026-11-10', fornecedor: 'Posto Exemplo', idClassificacao: 'CXC001', descricao: 'Abastecimento', tipoDocumento: 'RECIBO', numDocumento: '45',
      valor: 1234.5, valorTexto: '1.234,50', motivo: 'Comprovante ilegível', links: ['https://servidor.teste.invalid/financeiro/api/comprovante/velho'] };
    var S = novoServidor(), x = loginComAna({ modulos: [FIN] }), a = await abrir(x.L, { servidor: S }), p = a.page, pedidos = [], corrigido = false, semCaixa = false;
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'sf-1', valeAte: Date.now() + 6 * 36e5 };
      if (c.acao === 'meusCaixas') return { ok: true, itens: [caixa] };
      if (c.acao === 'caixa') return semCaixa ? { ok: false, erro: 'Servidor ocupado.' } : { ok: true, caixa: caixa, linhas: [], foraDoPrevisto: null, paraCorrigir: corrigido ? [] : [item] };
      if (c.acao === 'classificacoes') return { ok: true, itens: [{ id: 'CXC001', nome: 'Combustível', grupo: '', dica: '' }] };
      if (c.acao === 'guardarFoto') return { ok: true, link: 'https://servidor.teste.invalid/financeiro/api/comprovante/novo', nome: 'foto.jpg' };
      if (c.acao === 'corrigirItem') { pedidos.push(c); corrigido = true; return { ok: true, id: 'PRI-1' }; }
      return { ok: true };
    };
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    await p.click('#atalhos [data-atalho="prestar"]'); await p.waitForURL(/\/blocos\/financeiro\/index\.html#ctx=/); await esperarTexto(p, 'Comprovante ilegível');
    await p.fill('[data-campo="fornecedor"]', 'Despesa pela metade');

    // Voltar sem corrigir: a despesa nova volta como estava.
    await p.click('[data-acao="corrigir"]'); await esperarTexto(p, 'Corrigir despesa');
    await p.evaluate(function () { voltar(); }); await esperarTexto(p, 'Nova despesa');
    afirmar((await p.inputValue('[data-campo="fornecedor"]')) === 'Despesa pela metade', 'o que estava na despesa nova fica');

    await p.click('[data-acao="corrigir"]'); await esperarTexto(p, 'Corrigir despesa');
    var preso = await p.evaluate(function () { S.ocupado = true; voltar(); S.ocupado = false; return F.idItem; });
    afirmar(preso === 'PRI-1', 'com envio em curso o voltar não troca de despesa');
    var campos = await p.evaluate(function () { return ['valor', 'data', 'fornecedor', 'idClassificacao', 'descricao', 'tipoDocumento', 'numDocumento'].map(function (k) { return document.querySelector('[data-campo="' + k + '"]').value; }).join('|'); });
    afirmar(campos === '1234,50|2026-11-10|Posto Exemplo|CXC001|Abastecimento|RECIBO|45', 'vem preenchido: ' + campos);
    afirmar(!(await p.$('[data-campo="idLinha"]')), 'a linha do caixa não muda na correção');
    await p.evaluate(function () {
      var c = document.createElement('canvas'); c.width = 20; c.height = 20; c.getContext('2d').fillRect(0, 0, 20, 20);
      return new Promise(function (ok) { c.toBlob(function (b) { tirarFoto(new File([b], 'f.jpg', { type: 'image/jpeg' })); ok(); }, 'image/jpeg'); });
    });
    await p.waitForFunction(function () { return F.fotos.length === 2 && !S.ocupado; });
    if (process.env.CAPTURA) {
      for (var larg of [375, 1280]) { await p.setViewportSize({ width: larg, height: 900 }); await p.screenshot({ path: process.env.CAPTURA + '_' + larg + '.png', fullPage: true }); }
    }
    await p.click('[data-acao="salvar"]');
    await esperarTexto(p, 'Despesa corrigida: voltou para análise.');
    var c = pedidos[0];
    afirmar(pedidos.length === 1 && c.idItem === 'PRI-1' && c.idCaixa === 'CX-1' && c.valor === 1234.5 && !('idLinha' in c) && !!c.chave, 'o pedido: ' + JSON.stringify(c));
    afirmar(c.links.length === 2 && /velho$/.test(c.links[0]) && /novo$/.test(c.links[1]), 'vão os anexos que ficam mais os novos: ' + c.links);
    afirmar(!(await p.$('[data-acao="corrigir"]')), 'o item corrigido sai da lista');
    afirmar((await p.inputValue('[data-campo="fornecedor"]')) === 'Despesa pela metade', 'e a despesa nova continua lá');

    // O servidor grava a correção e a releitura do caixa falha: diz que gravou e não perde a despesa nova.
    corrigido = false; await p.reload(); await esperarTexto(p, 'Comprovante ilegível');
    await p.click('[data-acao="corrigir"]'); await esperarTexto(p, 'Corrigir despesa');
    semCaixa = true; await p.click('[data-acao="salvar"]');
    await esperarTexto(p, 'Despesa corrigida: voltou para análise. Servidor ocupado.');
    var guardado = await p.evaluate(function () { return lerRascunho().f; });
    afirmar(!guardado.idItem && guardado.fornecedor === 'Despesa pela metade', 'a despesa nova é guardada antes de reler o caixa: ' + JSON.stringify(guardado));
    semCaixa = false; await p.reload(); await esperarTexto(p, 'Nova despesa');
    afirmar((await p.inputValue('[data-campo="fornecedor"]')) === 'Despesa pela metade', 'a despesa nova sobrevive à falha');

    // Correção pela metade e o site corrige antes: ao reabrir, o rascunho da correção é deixado e volta a despesa nova.
    corrigido = false; await p.reload(); await esperarTexto(p, 'Comprovante ilegível');
    await p.click('[data-acao="corrigir"]'); await esperarTexto(p, 'Corrigir despesa');
    corrigido = true; await p.reload(); await esperarTexto(p, 'Nova despesa');
    afirmar((await p.evaluate(function () { return F.idItem; })) === '' && (await p.inputValue('[data-campo="fornecedor"]')) === 'Despesa pela metade', 'rascunho já corrigido pelo site é abandonado');
    await a.ctx.close();
  },
  /* Decisão 30 (carta nº 4 da Segurança): no SQP, a irregularidade leva a área; de frota com condutor, a culpa é
     obrigatória (sem ela o servidor recusa a inspeção, e o registro ficaria preso na fila). */
  T92_seguranca_area_da_irregularidade_e_culpa_do_condutor: async function () {
    var SEG = { modulo: 'SEGURANCA', nome: 'Segurança', url: SERVIDOR_EXEMPLO, perfil: 'INSPETOR', liberado: true };
    var S = novoServidor(), x = loginComAna({ modulos: [SEG] }), a = await abrir(x.L, { servidor: S }), p = a.page;
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'ss-1', valeAte: new Date(Date.now() + 6 * 36e5).toISOString(), perfil: 'INSPETOR' };
      if (c.acao === 'pacote') return { ok: true, versao: 'v1', perfil: 'INSPETOR', desvios: [{ id: 'D-1', desvio: 'Sem cone', area: '', nivel: 'leve', palavras: [] }], exigencias: { epi: true, luvas: 'NAO', veicular: false } };
      return { ok: true };
    };
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    await p.goto(base + '/blocos/seguranca/index.html'); await p.waitForFunction(function () { return typeof S !== 'undefined' && !!S.pacote; }, null, { timeout: 15000 });
    await p.evaluate(function () {
      S.tela = 'sqp'; S.form = { id: 'sqp-1', tipo: 'sqp', etapa: 2, equipe: 'B203', obra: '', local: '', placa: 'ABC1D23', condutor: '12345', integrantesTxt: '', irr: [], anterior: {}, fotos: [], busca: '', nova: null };
      desenhar();
    });
    await p.click('[data-acao="novaIrr"]');
    await p.evaluate(function () { S.form.nova.desvio = 'D-1'; S.form.nova.foto = 'f1'; desenhar(); });
    await p.click('[data-acao="areaIrr"][data-v="FROTA"]');
    afirmar(await p.isDisabled('[data-acao="addIrr"]'), 'frota com condutor sem a culpa não pode ser acrescentada');
    await p.click('[data-acao="culpaNova"][data-v="SIM"]');
    await p.click('[data-acao="addIrr"]');
    var irr = await p.evaluate(function () { return S.form.irr[0]; });
    afirmar(irr && irr.categoria === 'FROTA' && irr.culpaDoCondutor === 'SIM', 'a área e a culpa vão no item: ' + JSON.stringify(irr));
    await a.ctx.close();
  },
  /* Pedido 292: marcou problema no último checklist e hoje marca OK, responde antes de salvar; sem sinal também. */
  T112_seguranca_epi_ja_foi_corrigido: async function () {
    var SEG = { modulo: 'SEGURANCA', nome: 'Segurança', url: SERVIDOR_EXEMPLO, perfil: 'COLABORADOR', liberado: true };
    var S = novoServidor(), x = loginComAna({ modulos: [SEG] }), a = await abrir(x.L, { servidor: S }), p = a.page;
    var d = new Date(Date.now() - 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Campo_Grande' });
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'ss-1', valeAte: new Date(Date.now() + 6 * 36e5).toISOString(), perfil: 'COLABORADOR' };
      if (c.acao === 'pacote') return { ok: true, versao: 'v1', perfil: 'COLABORADOR', pessoa: { funcao: 'Eletricista' }, itensEpi: [{ item: 'Luva de vaqueta', funcoes: [] }, { item: 'Botina', funcoes: [] }], exigencias: { epi: true, luvas: 'NAO', veicular: false }, problemasDeEpi: { '99901': { d: d, itens: ['Luva de vaqueta', 'Botina'], estados: { Botina: 'falta' } } } };
      return { ok: true };
    };
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    await p.setViewportSize({ width: 375, height: 812 });
    await p.goto(base + '/blocos/seguranca/index.html'); await p.waitForFunction(function () { return typeof S !== 'undefined' && !!S.pacote; }, null, { timeout: 15000 });
    await p.evaluate(function () { S.tela = 'epi'; S.form = null; desenhar(); });
    await a.ctx.setOffline(true);
    await p.click('[data-acao="todosOk"]');
    await esperarTexto(p, 'Ontem você marcou problema em: Luva de vaqueta. Já foi corrigido?');
    await esperarTexto(p, 'Ontem você marcou que faltava: Botina.');
    afirmar(await p.isDisabled('[data-acao="salvarEpi"]'), 'sem responder não salva');
    if (process.env.CAPTURAS292) await p.screenshot({ path: process.env.CAPTURAS292 + '/pergunta_375.png', fullPage: true });
    await p.click('[data-acao="respOntem"][data-i="0"][data-v="sim"]');
    await p.click('[data-acao="respOntem"][data-i="1"][data-v="nao"]');
    afirmar(await p.evaluate(function () { return S.form.estados.Botina; }) === 'falta', '"Ainda não" devolve o item ao que era');
    if (process.env.CAPTURAS292) await p.screenshot({ path: process.env.CAPTURAS292 + '/respostas_375.png', fullPage: true });
    await p.click('[data-acao="salvarEpi"]'); await esperarTexto(p, 'Checklist de EPI/EPC salvo.');
    var r = await p.evaluate(function () { return SEG_BANCO.listar('registros').then(function (l) { return l.filter(function (x) { return x.tipo === 'epi'; })[0]; }); });
    afirmar(JSON.stringify(r.perguntaDeOntem) === JSON.stringify([{ item: 'Luva de vaqueta', corrigido: 'sim' }, { item: 'Botina', corrigido: 'nao' }]), 'as respostas vão no registro: ' + JSON.stringify(r.perguntaDeOntem));
    await a.ctx.close();
  },
  /* Linha, 24/12/2026: guarda no bloco, toca em "Tirar meus dados", lê o armazenamento e não acha nada da pessoa. */
  T114_seguranca_tirar_meus_dados_nao_deixa_nada_no_bloco: async function () {
    var SEG = { modulo: 'SEGURANCA', nome: 'Segurança', url: SERVIDOR_EXEMPLO, perfil: 'COLABORADOR', liberado: true };
    var S = novoServidor(), x = loginComAna({ modulos: [SEG] }), a = await abrir(x.L, { servidor: S }), p = a.page;
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'ss-1', valeAte: new Date(Date.now() + 6 * 36e5).toISOString(), perfil: 'COLABORADOR' };
      if (c.acao === 'pacote') return { ok: true, versao: 'v1', perfil: 'COLABORADOR', pessoa: { funcao: 'Eletricista' }, problemasDeEpi: { '99901': { d: '2026-12-23', itens: ['Luva de vaqueta'] } } };
      return { ok: true };
    };
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    await p.goto(base + '/blocos/seguranca/index.html'); await p.waitForFunction(function () { return typeof S !== 'undefined' && !!S.pacote; }, null, { timeout: 15000 });
    await p.evaluate(function () {
      return segGravarConfig('rascunho', { form: { id: 'r' } }).then(function () {
        return SEG_BANCO.gravar('registros', { id: 'ja-foi', estado: 'enviado', enviadoEm: new Date().toISOString(), tipo: 'epi', carimbo: { feitoPor: { matricula: '99901', nome: 'Ana Teste Exemplo' } }, itens: [{ item: 'Luva de vaqueta', estado: 'problema' }] });
      });
    });
    function guardado() {
      return p.evaluate(function () { return Promise.all([SEG_BANCO.listar('config'), SEG_BANCO.listar('registros'), SEG_BANCO.listar('fotos')]).then(function (v) { return JSON.stringify(v); }); });
    }
    afirmar(/99901/.test(await guardado()), 'antes do toque o bloco guarda coisa da pessoa');
    await p.goto(base + '/index.html'); await p.waitForFunction(function () { return !!CASCA_ENVIOS.seguranca; });
    await p.click('[data-aba="perfil"]'); await p.click('[data-acao="esquecer"]');
    await esperarTexto(p, 'Seus dados saíram deste celular');
    await p.goto(base + '/vazio.html'); await p.addScriptTag({ url: base + '/servicos.js' }); await p.addScriptTag({ url: base + '/blocos/seguranca/envio.js' });
    var resto = await guardado();
    afirmar(!/99901|Ana|Luva/.test(resto), 'não devia sobrar nada da pessoa no bloco: ' + resto);
    await a.ctx.close();
  },
  /* O SQP com todas as perguntas (pedido 715, carta 2453): as oito etapas em 375, sem sinal, até o registro na fila. O que este
     teste segura: o Continuar e o Enviar não passam com pergunta sem resposta, e as `respostas` vão no registro. */
  T121_seguranca_sqp_completo_as_oito_etapas_sem_sinal: async function () {
    var SEG = { modulo: 'SEGURANCA', nome: 'Segurança', url: SERVIDOR_EXEMPLO, perfil: 'INSPETOR', liberado: true };
    var SN = ['Sim', 'Não'];
    function um(k, sec, extra) { return Object.assign({ k: k, sec: sec, p: 'Pergunta ' + k, tipo: 'um', op: SN }, extra || {}); }
    var PERG = [
      um('P', 'Antes de começar', { tipo: 'texto' }), um('T', 'Antes de começar', { outro: 'Com irregularidade (escreva)' }),
      um('BO', 'Segurança no local'), um('BP', 'Segurança no local', { tipo: 'texto', quando: { k: 'BO', v: 'Não' } }), um('V', 'Segurança no local', { tipo: 'varios' }),
      um('X', '5 Regras de Ouro'), um('AO', 'Irregularidade'),
      um('AP', 'Irregularidade', { onde: 'irregularidade', tipo: 'varios', op: ['EPI', 'EPC'] }), um('AS', 'Irregularidade', { onde: 'irregularidade', op: ['Sim', 'Não - previsão em até 10 dias'] }),
      um('AU', 'Irregularidade', { onde: 'irregularidade' }), um('AX', 'Perdas e qualidade')
    ];
    var S = novoServidor(), x = loginComAna({ modulos: [SEG] }), a = await abrir(x.L, { servidor: S }), p = a.page;
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'ss-1', valeAte: new Date(Date.now() + 6 * 36e5).toISOString(), perfil: 'INSPETOR' };
      if (c.acao === 'pacote') return { ok: true, versao: 'v1', perfil: 'INSPETOR', pessoa: { matricula: '000001', nome: 'Pessoa Teste', funcao: 'INSPETOR', bases: ['DOU'] }, perguntasSqp: PERG, desvios: [{ id: 'D-1', desvio: 'Sem cone', area: '', nivel: 'leve', palavras: [] }], exigencias: { epi: true, luvas: 'NAO', veicular: false } };
      return { ok: true };
    };
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    await p.setViewportSize({ width: 375, height: 812 });
    await p.goto(base + '/blocos/seguranca/index.html'); await p.waitForFunction(function () { return typeof S !== 'undefined' && !!S.pacote; }, null, { timeout: 15000 });
    await p.evaluate(function () { S.tela = 'sqp'; S.form = null; desenhar(); });
    await a.ctx.setOffline(true);
    function onde() { return p.evaluate(function () { return S.form ? S.form.etapa : 0; }); }
    function sqpsGravados() { return p.evaluate(function () { return SEG_BANCO.listar('registros').then(function (l) { return l.filter(function (z) { return z.tipo === 'sqp'; }); }); }); }
    async function seguir(esperada) {
      await p.click('[data-acao="etapaSeguir"]'); await p.waitForTimeout(80);
      afirmar((await onde()) === esperada, 'devia estar na etapa ' + esperada + ' e está na ' + (await onde()));
      var larg = await p.evaluate(function () { return document.documentElement.scrollWidth; });
      afirmar(larg <= 375, 'etapa ' + esperada + ' passa da largura do celular: ' + larg);
    }
    async function marcar(k, v) { await p.click('[data-acao="respUm"][data-k="' + k + '"][data-v="' + v + '"]'); }
    async function foto(n) { if (!process.env.CAPTURA) return; await capturar(p, 'sqp-' + n); await p.setViewportSize({ width: 375, height: 812 }); }

    await p.evaluate(function () { S.form.equipe = 'B203'; S.form.local = 'Rua Inventada'; desenhar(); });
    await foto('1-equipe'); await seguir(2);
    await seguir(2); // sem responder, o Continuar não anda
    await p.fill('[data-resp="P"]', 'troca de poste'); await marcar('T', '__outro');
    await seguir(2); // "Outro" sem escrever também não
    await p.fill('[data-outro="T"]', 'laudo vencido'); await foto('2-antes'); await seguir(3);
    await marcar('BO', 'Não'); await p.click('[data-acao="respVarios"][data-k="V"][data-v="Sim"]');
    await seguir(3); // o motivo aparece com o "Não" e é obrigatório
    await p.fill('[data-resp="BP"]', 'motivo inventado'); await foto('3-local'); await seguir(4);
    await marcar('X', 'Não'); await foto('4-execucao'); await seguir(5);
    await marcar('AO', 'Sim');
    await p.click('[data-acao="novaIrr"]');
    await p.evaluate(function () { S.form.nova.desvio = 'D-1'; S.form.nova.foto = 'foto-x'; desenhar(); });
    await p.fill('[data-nova="obs"]', 'cone caido');
    await p.click('[data-acao="irrVarios"][data-v="EPI"]'); await p.click('[data-acao="irrUm"][data-k="AS"] >> nth=1');
    afirmar(await p.isDisabled('[data-acao="addIrr"]'), 'falta a penalização: não acrescenta');
    await p.click('[data-acao="irrUm"][data-k="AU"][data-v="Não"]'); await foto('5-irregularidade'); await p.click('[data-acao="addIrr"]');
    await seguir(6);
    await marcar('AX', 'Sim'); await foto('6-qualidade'); await seguir(7); await foto('7-fotos'); await seguir(8); await foto('8-revisar');

    // Uma resposta que some (rascunho antigo, pacote novo) segura o Enviar e diz a etapa.
    await p.evaluate(function () { delete S.form.r.P; desenhar(); });
    await p.click('[data-acao="salvarSqp"]'); await p.waitForTimeout(400);
    afirmar((await sqpsGravados()).length === 0, 'com pergunta sem resposta não grava');
    await esperarTexto(p, 'Etapa 2:');
    await p.evaluate(function () { S.form.r.P = 'troca de poste'; desenhar(); });
    await p.click('[data-acao="salvarSqp"]'); await p.waitForTimeout(400);
    var regs = await sqpsGravados();
    afirmar(regs.length === 1, 'uma inspeção na fila: ' + regs.length);
    var i = regs[0].inspecao || (regs[0].dados && regs[0].dados.inspecao) || {};
    var veio = JSON.stringify(i.respostas);
    var certo = JSON.stringify({ P: 'troca de poste', T: 'laudo vencido', BO: 'Não', BP: 'motivo inventado', V: ['Sim'], X: 'Não', AO: 'Sim', AX: 'Sim', irregularidades: [{ AP: ['EPI'], AS: 'Não - previsão em até 10 dias', AU: 'Não' }] });
    afirmar(veio === certo, 'as respostas vão no registro: ' + veio);
    afirmar(i.irregularidades.length === 1 && i.irregularidades[0].sqp === undefined, 'a irregularidade vai sem o rascunho das perguntas');
    await a.ctx.close();
  },
  /* Pedido 767 (decisão 30): o "mandar para a área decidir" não decide cobrança; o App diz o mesmo que o site. */
  T126_seguranca_vale_aparece_como_a_area_decidir: async function () {
    var a = await sqpAbrir(function () { return null; }), p = a.page;
    var rotulo = await p.evaluate(function () {
      S.pacote.irregularidades = [{ i: 'IRR-1', s: 'VALE', o: 'blitz', d: hoje(), b: 'DOU', v: 'Item inventado' }];
      S.tela = 'irregularidades'; S.form = null; desenhar();
      S.form.aberta = 'IRR-1'; desenhar();
      return document.querySelector('.seg-irr-ficha').textContent;
    });
    afirmar(/Com a área para decidir/.test(rotulo) && !/Fechada com vale/.test(rotulo), 'rótulo: ' + rotulo);
    await a.ctx.close();
  },
  T140_o_voltar_do_celular_na_tela_de_dentro_vai_ao_inicio: async function () {
    var x = loginComAna(), a = await abrir(x.L), p = a.page;
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
    for (var aba of ['avisos', 'perfil']) await p.click('[data-aba="' + aba + '"] >> visible=true');
    await p.evaluate(function () { history.back(); });
    await p.waitForFunction(function () { return E.tela === 'inicio'; }, null, { timeout: 5000 });
    afirmar(p.url().indexOf(base) === 0, 'o voltar saiu do App: ' + p.url());
    await a.ctx.close();
  },
  T141_o_cabecalho_com_o_relato_cabe_em_360_e_375: async function () {
    for (var w of [360, 375]) {
      var x = loginComAna(), a = await abrir(x.L, { largura: w }), p = a.page;
      await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
      var d = await p.evaluate(function () {
        document.getElementById('botaoRelato').classList.remove('oculto');   // com o login de verdade o "!" aparece
        return { sw: document.documentElement.scrollWidth, fim: document.getElementById('sinal').getBoundingClientRect().right };
      });
      afirmar(d.sw <= w && d.fim <= w, 'em ' + w + ' o cabeçalho passa: página ' + d.sw + ', "Com sinal" até ' + Math.round(d.fim));
      await a.ctx.close();
    }
  },
  /* O voltar do celular no meio de um preenchimento (25/12/2026): pergunta antes de sair, duas vezes seguidas não sai,
     e o que foi preenchido volta ao abrir de novo, inclusive pelo atalho Segurança do Início. */
  T142_voltar_no_meio_da_inspecao_pergunta_e_nada_se_perde: async function () {
    var a = await sqpAbrir(), p = a.page;
    var noSqp = function () { return p.evaluate(function () { return location.pathname.indexOf('/blocos/seguranca/') >= 0 && S.tela === 'sqp' ? S.form.equipe : ''; }); };
    var segurancaDoInicio = async function () {
      await p.waitForURL(/index\.html$/); await esperarTexto(p, 'Acesso rápido'); await p.click('#atalhos [data-atalho="inicio"]');
      await sqpEsperar(p, 'o bloco reabrir', function () { return typeof S !== 'undefined' && !!S.pacote && S.sessaoOk; });
    };
    await p.goto(base + '/index.html'); await segurancaDoInicio();
    await p.click('[data-acao="abrir"][data-tela="sqp"]');
    await p.fill('[data-campo="equipe"]', 'EQ-TESTE'); await p.fill('[data-campo="local"]', 'Rua de teste'); await p.waitForTimeout(600);
    await p.goBack(); await p.waitForSelector('#casca-sair');
    await p.goBack(); await p.waitForTimeout(500);
    afirmar(await noSqp() === 'EQ-TESTE' && await p.isVisible('#casca-sair'), 'duas voltas seguidas: segue na inspeção, com a pergunta');
    await p.click('[data-sair="nao"]');
    afirmar(!(await p.$('#casca-sair')) && await noSqp() === 'EQ-TESTE', 'continuar aqui fecha a pergunta');
    await p.goBack(); await p.click('[data-sair="sim"]');
    await segurancaDoInicio();
    afirmar(await noSqp() === 'EQ-TESTE', 'a inspeção volta pelo atalho Segurança');
    /* A inspeção inteira, com as fotos, e o sinal caindo antes do voltar. */
    await sqpPreencher(p, {}); await p.waitForTimeout(700);
    var retrato = function () { return p.evaluate(function () { return SEG_BANCO.listar('fotos').then(function (l) { return { form: JSON.stringify([S.form.id, S.form.etapa, S.form.equipe, S.form.r, S.form.o, S.form.irr, S.form.fotos]), fotos: l.map(function (x) { return x.id; }).sort().join() }; }); }); };
    var antes = await retrato();
    await a.ctx.setOffline(true);
    await p.goBack(); await p.click('[data-sair="sim"]');
    await p.waitForURL(/index\.html$/); await esperarTexto(p, 'Acesso rápido'); await p.click('#atalhos [data-atalho="inicio"]');
    await sqpEsperar(p, 'o rascunho voltar sem sinal', function () { return typeof S !== 'undefined' && S.tela === 'sqp' && !!S.form; });
    var depois = await retrato();
    afirmar(antes.fotos && depois.fotos === antes.fotos && depois.form === antes.form, 'respostas e fotos voltam iguais: ' + antes.fotos + ' x ' + depois.fotos);
  },
  T143_voltar_no_lancamento_do_financeiro_pergunta_e_sem_nada_preenchido_sai_direto: async function () {
    var FIN = { modulo: 'FINANCEIRO', nome: 'Prestar contas', url: SERVIDOR_EXEMPLO, perfil: 'COLABORADOR', liberado: true };
    var caixa = { id: 'CX-1', tipo: 'Viagem', mes: '2026-11', aprovado: '100,00', prestado: '0,00', saldo: '100,00', prazo: '', atrasado: false, status: 'A', statusTexto: 'Aberto', podePrestar: true };
    var S = novoServidor(), x = loginComAna({ modulos: [FIN] }), a = await abrir(x.L, { servidor: S }), p = a.page;
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'sf-1', valeAte: Date.now() + 6 * 36e5 };
      if (c.acao === 'meusCaixas') return { ok: true, itens: [caixa] };
      if (c.acao === 'caixa') return { ok: true, caixa: caixa, linhas: [], foraDoPrevisto: null };
      if (c.acao === 'classificacoes') return { ok: true, itens: [{ id: 'CXC001', nome: 'Combustível', grupo: '', dica: '' }] };
      if (c.acao === 'guardarFoto') return { ok: true, link: 'https://servidor.teste.invalid/financeiro/api/comprovante/abc1', nome: 'foto.jpg' };
      return { ok: true };
    };
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    var lancar = async function () { await p.click('#atalhos [data-atalho="prestar"]'); await p.waitForURL(/\/blocos\/financeiro\//); await esperarTexto(p, 'Nova despesa'); };
    await lancar();
    await p.click('[data-campo="valor"]'); await p.goBack(); await p.waitForURL(/index\.html$/);
    await lancar();
    await p.fill('[data-campo="valor"]', '10,00'); await p.fill('[data-campo="fornecedor"]', 'Posto Teste');
    await p.evaluate(function () {
      var c = document.createElement('canvas'); c.width = 20; c.height = 20; c.getContext('2d').fillRect(0, 0, 20, 20);
      return new Promise(function (ok) { c.toBlob(function (b) { tirarFoto(new File([b], 'f.jpg', { type: 'image/jpeg' })); ok(); }, 'image/jpeg'); });
    });
    await p.waitForFunction(function () { return F.fotos.length === 1 && !!F.fotos[0].link; });
    await p.goBack(); await p.waitForSelector('#casca-sair');
    await p.goBack(); await p.waitForTimeout(500);
    afirmar(await p.isVisible('#casca-sair') && /blocos\/financeiro/.test(p.url()), 'duas voltas seguidas: segue no lançamento');
    await p.click('[data-sair="sim"]'); await p.waitForURL(/index\.html$/);
    await lancar();
    afirmar(await p.inputValue('[data-campo="fornecedor"]') === 'Posto Teste' && await p.inputValue('[data-campo="valor"]') === '10,00', 'o lançamento volta ao abrir de novo');
    afirmar(await p.evaluate(function () { return F.fotos.length === 1 && /abc1$/.test(F.fotos[0].link); }), 'a foto do comprovante volta junto');
  },
  T96_seguranca_a_foto_pronta_nao_tira_o_cursor: async function () {
    var SEG = { modulo: 'SEGURANCA', nome: 'Segurança', url: SERVIDOR_EXEMPLO, perfil: 'INSPETOR', liberado: true };
    var S = novoServidor(), x = loginComAna({ modulos: [SEG] }), a = await abrir(x.L, { servidor: S }), p = a.page;
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'ss-1', valeAte: new Date(Date.now() + 6 * 36e5).toISOString(), perfil: 'INSPETOR' };
      if (c.acao === 'pacote') return { ok: true, versao: 'v1', perfil: 'INSPETOR', desvios: [{ id: 'D-1', desvio: 'Sem cone', area: '', nivel: 'leve', palavras: [] }], exigencias: { epi: true, luvas: 'NAO', veicular: false } };
      return { ok: true };
    };
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    await p.goto(base + '/blocos/seguranca/index.html'); await p.waitForFunction(function () { return typeof S !== 'undefined' && !!S.pacote; }, null, { timeout: 15000 });
    await p.evaluate(function () {
      S.tela = 'sqp'; S.form = { id: 'sqp-1', tipo: 'sqp', etapa: 2, equipe: 'B203', obra: '', local: '', placa: 'ABC1D23', condutor: '12345', integrantesTxt: '', irr: [], anterior: {}, fotos: [], busca: '', nova: { desvio: 'D-1', foto: '' } };
      desenhar();
      var c = document.querySelector('[data-nova="obs"]'); c.focus();
      var deVerdade = Casca.foto; Casca.foto = function () {
        var args = arguments; return new Promise(function (ok) { window.soltar = function () { deVerdade.apply(Casca, args).then(ok); }; });
      };
      var cv = document.createElement('canvas'); cv.width = 20; cv.height = 20; cv.getContext('2d').fillRect(0, 0, 20, 20);
      cv.toBlob(function (b) { fotoPendente = function (id) { S.form.nova.foto = id; }; aoEscolherFoto(new File([b], 'f.jpg', { type: 'image/jpeg' })); }, 'image/jpeg');
    });
    await p.waitForFunction(function () { return !!window.soltar; });
    await p.keyboard.type('cone caido');
    await p.evaluate(function () { document.querySelector('[data-nova="obs"]').setSelectionRange(5, 10); window.soltar(); });
    await p.waitForFunction(function () { return !!S.form.nova.foto; });
    await p.waitForTimeout(300);
    var onde = await p.evaluate(function () { var e = document.activeElement; return [e.getAttribute('data-nova'), e.selectionStart, e.selectionEnd, e.value].join('|'); });
    afirmar(onde === 'obs|5|10|cone caido', 'o campo, o cursor e a seleção ficam: ' + onde);
    await p.keyboard.type('no chao');
    afirmar((await p.evaluate(function () { return S.form.nova.obs; })) === 'cone no chao', 'a digitação segue no mesmo campo');
    await a.ctx.close();
  },
  /* "Gastei do meu bolso" (pedido 784). O servidor imitado guarda a lista de verdade: sem isso não se prova que a foto entra uma vez só. */
  T99_financeiro_bolso_a_foto_sem_sinal_nao_se_perde_nem_dobra: async function () {
    var b = await abrirOBolso(), p = b.p, M = b.M;
    await b.a.ctx.setOffline(true); await esperarTexto(p, 'Sem sinal.');
    await fotografar(p, 2);
    await p.waitForFunction(function () { return document.querySelectorAll('.fin-linha').length === 2; });
    await esperarTexto(p, 'Guardada neste celular, falta subir');
    await esperarTexto(p, 'O envio precisa de sinal e das 2 despesas preenchidas.');
    afirmar(await p.isDisabled('[data-acao="bolsoEnviar"]'), 'sem sinal não envia');
    if (process.env.CAPTURA) await capturar(p, 'sem-sinal');
    afirmar(M.itens.length === 0, 'nada subiu sem sinal');

    // A primeira tentativa grava no servidor e a resposta se perde; a segunda é a mesma foto.
    M.perderResposta = 1;
    await b.a.ctx.setOffline(false);
    await p.waitForFunction(function () { return B.enviando === false; });
    for (var i = 0; i < 10 && (await naFila(p)).length; i++) { await p.evaluate(function () { return subirFotos(); }); await p.waitForTimeout(200); }
    afirmar((await naFila(p)).length === 0, 'a fila esvaziou');
    afirmar(M.itens.length === 2, 'duas fotos, duas despesas: ' + M.itens.length);
    afirmar(M.perdidas === 1 && M.repetidasNaFila === 1, 'a foto da resposta perdida foi de novo e o servidor a reconheceu: ' + M.perdidas + '/' + M.repetidasNaFila);
    await esperarTexto(p, 'Em andamento · 2 despesas');

    // Sair no meio e voltar: a foto tirada sem sinal continua no celular depois de recarregar.
    M.recusarTudo = 'O Financeiro está ocupado.'; await fotografar(p, 1);
    await esperarTexto(p, 'O Financeiro está ocupado.'); M.recusarTudo = '';
    afirmar((await naFila(p)).length === 1, 'a recusa passageira não apaga a foto');
    await p.reload(); await esperarTexto(p, 'Em andamento · 3 despesas');
    afirmar((await naFila(p)).length === 0 && M.itens.length === 3, 'subiu ao voltar');

    // A foto que o servidor nunca vai aceitar fica à vista até a pessoa tirar, e não vai de novo sozinha.
    M.recusarFoto = 'Este arquivo não é uma foto.'; await fotografar(p, 1); await esperarTexto(p, 'Não entrou: Este arquivo não é uma foto.');
    var idas = b.S.pedidos.filter(function (c) { return c.acao === 'reembolsoFoto'; }).length;
    await p.evaluate(function () { return subirFotos(); });
    afirmar(b.S.pedidos.filter(function (c) { return c.acao === 'reembolsoFoto'; }).length === idas, 'a recusada não vai de novo');
    await p.click('[data-acao="bolsoTirarDaFila"]'); await p.waitForFunction(function () { return !document.querySelector('[data-acao="bolsoTirarDaFila"]'); });
    M.recusarFoto = '';

    // Uma foto por vez, com a pessoa tirando da lista a que estava subindo: ela não volta.
    b.S.demora = 600; M.recusarTudo = 'Ocupado.'; await fotografar(p, 1); await esperarTexto(p, 'Subindo…');
    await p.click('[data-acao="bolsoTirarDaFila"]'); await p.waitForFunction(function () { return !B.enviando; });
    afirmar((await naFila(p)).length === 0, 'o erro da foto tirada não a traz de volta');
    await b.a.ctx.close();
  },
  /* O mesmo celular com duas pessoas: a foto de uma não aparece para a outra, e sobe com a sessão de quem tirou. */
  T100_financeiro_bolso_a_foto_e_de_quem_tirou: async function () {
    var b = await abrirOBolso(), p = b.p;
    await p.evaluate(function () { return FIN_BANCO.gravar('fotos', { id: 'f-de-outra-pessoa', matricula: '77701', blob: new Blob(['x']), mini: '', ordem: 1, estado: 'guardada', erro: '', dia: '', recibo: '', papel: '' }); });
    await p.reload(); await esperarTexto(p, 'Tire a foto do primeiro comprovante.');
    await p.evaluate(function () { return subirFotos(); });
    afirmar(!(await p.$('.fin-linha')), 'a foto de outra pessoa não aparece');
    afirmar(!b.S.pedidos.some(function (c) { return c.acao === 'reembolsoFoto'; }) && (await naFila(p)).length === 1, 'nem sobe com a sessão desta');
    await b.a.ctx.close();
  },
  T101_financeiro_bolso_recibo_sem_sinal_e_soma_maior: async function () {
    var b = await abrirOBolso(), p = b.p, M = b.M;
    await b.a.ctx.setOffline(true); await esperarTexto(p, 'Sem sinal.');
    await p.click('[data-acao="bolsoNovoRecibo"]'); await esperarTexto(p, 'Comprovantes deste recibo');
    // Os comprovantes ANTES da foto do recibo: o servidor soltaria o comprovante de um recibo que ele não conhece.
    await p.evaluate(function () { B.alvo = { recibo: B.R.id }; }); await fotografar(p, 2);
    await p.evaluate(function () { B.alvo = { recibo: B.R.id, papel: 'recibo' }; }); await fotografar(p, 1);
    await p.waitForFunction(function () { return document.querySelectorAll('.fin-linha').length === 3; });
    await p.evaluate(function () { voltar(); }); await esperarTexto(p, '3 fotos guardadas neste celular, falta subir');
    await b.a.ctx.setOffline(false);
    for (var i = 0; i < 10 && (await naFila(p)).length; i++) { await p.evaluate(function () { return subirFotos(); }); await p.waitForTimeout(200); }
    afirmar(M.recibos.length === 1 && M.recibos[0].fotos.length === 1, 'um recibo, com a foto dele: ' + JSON.stringify(M.recibos));
    afirmar(M.itens.length === 2 && M.itens.every(function (d) { return d.recibo === M.recibos[0].id; }), 'os comprovantes entram dentro do recibo');
    afirmar(b.S.pedidos.filter(function (c) { return c.acao === 'reembolsoRecibo'; }).length === 1, 'o recibo é criado uma vez');

    // A soma passa do recibo: a tela diz e o envio fica fechado (decisão 241).
    M.itens.forEach(function (d) { preencher(d, '70,00'); }); M.recibos[0].valor = '120,00'; M.recibos[0].dataDespesa = '2026-12-20';
    await p.reload(); await esperarTexto(p, 'acertar R$ 20,00 que os comprovantes têm a mais');
    afirmar(await p.isDisabled('[data-acao="bolsoEnviar"]'), 'soma maior não envia');
    await p.click('[data-acao="bolsoRecibo"]'); await esperarTexto(p, 'O envio só abre quando a soma não passar do recibo.');
    // Menor: avisa e deixa.
    await p.fill('[data-recibo="valor"]', '150,00'); await p.click('[data-acao="bolsoSalvarRecibo"]');
    await esperarTexto(p, 'recibo de R$ 150,00 · diferença de R$ 10,00');
    afirmar(!(await p.isDisabled('[data-acao="bolsoEnviar"]')), 'soma menor envia');
    await p.click('[data-acao="bolsoEnviar"]'); await esperarTexto(p, 'o pedido vai com o valor dos comprovantes');
    await b.a.ctx.close();
  },
  T102_financeiro_bolso_preencher_voltar_e_enviar: async function () {
    var b = await abrirOBolso({ itens: 2 }), p = b.p, M = b.M;
    await esperarTexto(p, 'Falta preencher: valor, onde foi e classificação');
    await esperarTexto(p, 'A mesma foto está nas despesas 1 e 2');
    await p.click('[data-id="d-1"]'); await esperarTexto(p, 'Dados da despesa');
    await p.fill('[data-bolso="valor"]', '1.500'); await p.click('[data-acao="bolsoSalvarDespesa"]'); await esperarTexto(p, 'Use vírgula para os centavos');
    await p.fill('[data-bolso="valor"]', '1.250,5'); await p.fill('[data-bolso="fornecedor"]', 'Posto <b>Exemplo</b>');
    // A câmera derrubou a página: volta à mesma despesa, com o digitado.
    await p.reload(); await esperarTexto(p, 'Dados da despesa');
    afirmar((await p.inputValue('[data-bolso="fornecedor"]')) === 'Posto <b>Exemplo</b>', 'o digitado volta');
    // O computador mexeu em outro campo enquanto isso: só o que a pessoa tocou vai ao servidor.
    M.itens[0].descricao = 'escrito no computador';
    await p.selectOption('[data-bolso="idClassificacao"]', 'CXC001'); await p.click('[data-acao="bolsoSalvarDespesa"]'); await esperarTexto(p, 'Lançar recibo de reembolso');
    var c = b.S.pedidos.filter(function (x) { return x.acao === 'reembolsoMudar'; })[0];
    afirmar(c.valor === '1250,50' && !('descricao' in c) && !('dataDespesa' in c), 'vai só o que mexeu: ' + JSON.stringify(c));
    afirmar(M.itens[0].descricao === 'escrito no computador', 'o do computador fica');

    // Sem sinal, o voltar não joga fora o que foi digitado; o segundo toque sai.
    await p.click('[data-id="d-2"]'); await esperarTexto(p, 'Dados da despesa'); await p.fill('[data-bolso="valor"]', '10,00');
    await b.a.ctx.setOffline(true); await p.evaluate(function () { voltar(); }); await esperarTexto(p, 'toque em voltar de novo para sair sem salvar');
    afirmar((await p.inputValue('[data-bolso="valor"]')) === '10,00', 'o valor continua na tela');
    await b.a.ctx.setOffline(false); await p.evaluate(function () { B.D.avisou = false; voltar(); }); await esperarTexto(p, 'Lançar recibo de reembolso');
    afirmar(M.itens[1].valor === '10,00', 'com sinal, o voltar salva');

    // A despesa foi tirada em outra aba.
    await p.click('[data-id="d-2"]'); await esperarTexto(p, 'Dados da despesa'); await p.fill('[data-bolso="fornecedor"]', 'Mercado');
    M.itens.splice(1, 1); M.salvoEm++; await p.click('[data-acao="bolsoSalvarDespesa"]'); await esperarTexto(p, 'Esta despesa não está mais na lista.');
    await p.waitForFunction(function () { return !document.querySelector('[data-id="d-2"]'); });

    // Outra aba mexeu depois que a tela abriu: não envia o que a pessoa não viu.
    await p.click('[data-acao="bolsoEnviar"]'); await esperarTexto(p, 'Enviar o reembolso?'); await esperarTexto(p, 'Banco Exemplo, conta terminada em 21');
    M.itens[0].valor = '99,00'; M.salvoEm++;
    await p.click('[data-acao="bolsoMandar"]'); await esperarTexto(p, 'O reembolso mudou em outra tela.'); await esperarTexto(p, 'R$ 99,00');
    // A conta mudou (pedido 781): pergunta, e só vai com a confirmação.
    M.contaMudou = true; await p.click('[data-acao="bolsoEnviar"]'); await p.click('[data-acao="bolsoMandar"]'); await esperarTexto(p, 'A conta deste pedido é diferente');
    afirmar(M.enviados === 0, 'não enviou antes de confirmar');
    await p.click('[data-acao="bolsoContaCerta"]'); await esperarTexto(p, 'Reembolso enviado');
    afirmar(M.enviados === 1, 'enviou uma vez');
    await b.a.ctx.close();
  },
  /* Para os outros o atalho de hoje não muda; e com a tela fechada no servidor a pessoa tem por onde seguir. */
  T103_financeiro_bolso_so_para_o_administrador_e_tela_fechada: async function () {
    var x = loginComAna({ modulos: [Object.assign({}, FIN_ADMIN, { perfil: 'COLABORADOR' })] }), a = await abrir(x.L, { servidor: novoServidor() });
    await entrarCpf(a.page, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(a.page, 'Acesso rápido');
    afirmar(!(await a.page.$('[data-atalho="reembolso-app"]')) && !!(await a.page.$('[data-atalho="reembolso"]')), 'só o ADMIN vê a tela nova');
    await a.ctx.close();
    var b = await abrirOBolso({ fechada: true });
    await esperarTexto(b.p, 'Esta parte abre pelo Financeiro.');
    afirmar(!!(await b.p.$('[data-acao="bolsoSistema"]')) && !(await b.p.$('[data-acao="bolsoCamera"]')), 'mostra o caminho, sem câmera');
    await b.a.ctx.close();
  },
  /* A imagem aprovada, com a lista cheia: serve para as capturas de 375 e 1280. */
  T104_financeiro_bolso_a_tela_aprovada: async function () {
    var b = await abrirOBolso({ aprovada: true }), p = b.p;
    await esperarTexto(p, 'Em andamento · 7 despesas'); await esperarTexto(p, 'R$ 309,40'); await esperarTexto(p, 'Alimentação · 20/12');
    await esperarTexto(p, '3 comprovantes somam R$ 112,00 · recibo de R$ 120,00 · diferença de R$ 8,00'); await esperarTexto(p, 'Faltam 2 despesas para preencher.');
    for (var larg of [375, 1280]) {
      await p.setViewportSize({ width: larg, height: 800 });
      afirmar(await p.evaluate(function () { return document.documentElement.scrollWidth <= window.innerWidth; }), 'sem rolagem para o lado em ' + larg);
    }
    var ruins = await p.$$eval('#corpo button', function (l) { return l.filter(function (x) { return x.getBoundingClientRect().height < 44; }).map(function (x) { return x.textContent; }); });
    afirmar(!ruins.length, 'botão pequeno demais: ' + ruins);
    if (process.env.CAPTURA) {
      await capturar(p, 'lista'); await p.click('[data-id="d-4"]'); await esperarTexto(p, 'Dados da despesa'); await capturar(p, 'despesa');
      await p.evaluate(function () { voltar(); }); await p.click('[data-acao="bolsoRecibo"]'); await esperarTexto(p, 'Comprovantes deste recibo'); await capturar(p, 'recibo');
      b.M.itens.forEach(function (d) { if (!d.valor) preencher(d, '5,00'); if (!d.idClassificacao) d.idClassificacao = 'CXC001'; }); await p.evaluate(function () { voltar(); return relerLista(); }); await p.click('[data-acao="bolsoEnviar"]'); await esperarTexto(p, 'Enviar o reembolso?'); await capturar(p, 'envio');
      await p.click('[data-acao="bolsoConta"]'); await capturar(p, 'conta');
    }
    await b.a.ctx.close();
  }
};

/* OS TESTES QUE ESPERAM UM CONSERTO DE OUTRA FRENTE. Rodam sempre, e a falha deles não para a publicação; mas se um
   deles PASSAR, a bateria falha, para ele sair desta lista e passar a valer. Assim a espera não vira esquecimento.
   - T19 espera o Núcleo pôr o texto vermelho da folha em --vermelho-forte. A folha de 81.150 bytes (carta nº 13 do
     Núcleo; trocada no app em 22/10/2026) ainda pinta com o #ED1C24 o .aviso.erro, o .link-texto e o
     .btn.secundario, entre outros: a mudança é visual e espera o Dalton (revisão diária de 21/10). Medido em
     22/10/2026: falha nos mesmos sete lugares da cópia de 18/10. */
/* ---------- a notificação no aparelho ---------- */
/* O navegador sem tela não inscreve em serviço de push: o teste imita o service worker e a permissão. O que ficou
   "inscrito" mora no sessionStorage, para sobreviver a um recarregamento. */
function aparelhoComPush(permissao, instalado) {
  return function (ctx) {
    return ctx.addInitScript(function (cfg) {
      var sub = function () { return { endpoint: 'https://push.teste.invalid/abc', toJSON: function () { return { endpoint: 'https://push.teste.invalid/abc', keys: {} }; }, unsubscribe: function () { sessionStorage.removeItem('sub'); return Promise.resolve(true); } }; };
      var reg = { pushManager: { getSubscription: function () { return Promise.resolve(sessionStorage.getItem('sub') ? sub() : null); }, subscribe: function () { sessionStorage.setItem('sub', '1'); return Promise.resolve(sub()); } } };
      var sw = { register: function () { return Promise.resolve(reg); }, getRegistration: function () { return Promise.resolve(reg); }, ready: Promise.resolve(reg), addEventListener: function () { }, controller: null };
      Object.defineProperty(navigator, 'serviceWorker', { get: function () { return sw; } });
      var N = function () { }; N.permission = sessionStorage.getItem('perm') || 'default';
      N.requestPermission = function () { N.permission = cfg.permissao; sessionStorage.setItem('perm', N.permission); return Promise.resolve(N.permission); };
      window.Notification = N; window.PushManager = function () { };
      if (cfg.instalado) Object.defineProperty(navigator, 'standalone', { get: function () { return true; } });
    }, { permissao: permissao, instalado: !!instalado });
  };
}
async function entrarComAviso(op, dados) {
  var L = novoLogin(); L.push = op.push !== false; op.largura = 375;
  var cpf = L.criar('Maria Inventada', Object.assign({ senha: 'segredo123', modulos: [] }, dados));
  var a = await abrir(L, op);
  await entrarCpf(a.page, cpf, 'segredo123');
  await a.page.waitForSelector('.n-saudacao');
  return { L: L, a: a, cpf: cpf };
}
function pedidosDe(L, acao) { return L.pedidos.filter(function (p) { return p.acao === acao; }); }
async function capturaDe(page, nome) { if (process.env.CAPTURAS) await page.screenshot({ path: path.join(process.env.CAPTURAS, nome + '.png') }); }
TESTES.T106_notificacao_desligada_no_login_nao_convida = async function () {
  var x = await entrarComAviso({ push: false, antes: aparelhoComPush('granted') });
  await x.a.page.waitForFunction(function () { return NOTIF.de !== null; });
  afirmar(await x.a.page.locator('#cartaoNotificacao').count() === 0, 'esperava ' + 0);
  await x.a.ctx.close();
};
TESTES.T107_ativar_inscreve_o_aparelho_e_sair_cancela = async function () {
  var x = await entrarComAviso({ antes: aparelhoComPush('granted') }), page = x.a.page;
  await page.waitForSelector('#cartaoNotificacao');
  await capturaDe(page, 'convite-375');
  await page.click('[data-acao="ativarNotificacoes"]');
  await page.waitForSelector('#cartaoNotificacao', { state: 'detached' });
  afirmar(pedidosDe(x.L, 'inscreverNotificacao')[0].inscricao.endpoint === 'https://push.teste.invalid/abc', 'esperava ' + 'https://push.teste.invalid/abc');
  await page.click('#abas [data-aba="perfil"]').catch(function () { });
  await page.evaluate(function () { return sair(); });
  for (var i = 0; i < 50 && !pedidosDe(x.L, 'cancelarNotificacao').length; i++) await page.waitForTimeout(100);
  afirmar(pedidosDe(x.L, 'cancelarNotificacao')[0].endpoint === 'https://push.teste.invalid/abc', 'esperava ' + 'https://push.teste.invalid/abc');
  await x.a.ctx.close();
};
TESTES.T108_agora_nao_volta_depois_de_uma_semana = async function () {
  var x = await entrarComAviso({ antes: aparelhoComPush('granted') }), page = x.a.page;
  await page.waitForSelector('#cartaoNotificacao');
  await page.click('[data-acao="adiarConvite"]');
  afirmar(await page.locator('#cartaoNotificacao').count() === 0, 'esperava ' + 0);
  await page.evaluate(function () { irPara('avisos'); });
  await page.waitForSelector('#cartaoNotificacao');
  afirmar((await page.textContent('#cartaoNotificacao')).indexOf('Notificações desligadas') >= 0, 'não conferiu');
  await capturaDe(page, 'avisos-desligadas-375');
  // Oito dias depois do "Agora não", o convite está no Início de novo.
  await page.evaluate(function () { Object.keys(NOTIF.guardado.adiado).forEach(function (k) { NOTIF.guardado.adiado[k] -= 8 * 86400000; }); return gravarNotif().then(function () { irPara('inicio'); }); });
  await page.waitForSelector('#cartaoNotificacao');
  await x.a.ctx.close();
};
TESTES.T109_permissao_negada_explica_como_ligar = async function () {
  var x = await entrarComAviso({ antes: aparelhoComPush('denied') }), page = x.a.page;
  await page.waitForSelector('#cartaoNotificacao');
  await page.click('[data-acao="ativarNotificacoes"]');
  await page.waitForFunction(function () { var c = document.getElementById('cartaoNotificacao'); return c && c.textContent.indexOf('bloqueadas') >= 0; });
  await capturaDe(page, 'bloqueadas-375');
  afirmar(pedidosDe(x.L, 'inscreverNotificacao').length === 0, 'esperava ' + 0);
  await x.a.ctx.close();
};
TESTES.T110_sem_o_app_instalado_mostra_como_instalar = async function () {
  var casos = [['iphone', 'No iPhone, um passo antes', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'],
    ['android', 'Instale o App no celular', 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36']];
  for (var c of casos) {
    var x = await entrarComAviso({ ua: c[2], antes: aparelhoComPush('granted') });
    await x.a.page.waitForSelector('#cartaoNotificacao');
    afirmar((await x.a.page.textContent('#cartaoNotificacao')).indexOf(c[1]) >= 0, 'não conferiu');
    afirmar(await x.a.page.locator('[data-acao="ativarNotificacoes"]').count() === 0, 'esperava ' + 0);
    await capturaDe(x.a.page, c[0] + '-375');
    await x.a.ctx.close();
  }
};
TESTES.T111_tocar_na_notificacao_abre_o_modulo_ou_os_avisos = async function () {
  var mods = [{ modulo: 'MEUDP', nome: 'Meu DP', url: 'https://modulo.teste.invalid/meudp/entrar' }];
  var x = await entrarComAviso({ antes: aparelhoComPush('granted') }, { modulos: mods }), page = x.a.page;
  await page.evaluate(function () { receberAviso({ modulo: '', caminho: '' }); });
  await page.waitForFunction(function () { return E.tela === 'avisos'; });
  await page.evaluate(function () { receberAviso({ modulo: 'MEUDP', caminho: '//outro.teste.invalid/x' }); });
  afirmar(page.url().indexOf('outro.teste.invalid') < 0, 'não conferiu');
  await x.a.ctx.close();
  x = await entrarComAviso({ antes: aparelhoComPush('granted') }, { modulos: mods }); page = x.a.page;
  await page.evaluate(function () { receberAviso({ modulo: 'MEUDP', caminho: '/meudp/ferias' }); });
  await page.waitForURL(/modulo\.teste\.invalid\/meudp\/ferias#t=tok-/);
  await x.a.ctx.close();
};

/* Carta 2446 L1: ir e voltar entre Início e Avisos não inscreve o aparelho de novo. */
TESTES.T117_notificacao_ligada_inscreve_uma_vez = async function () {
  var x = await entrarComAviso({ antes: aparelhoComPush('granted') }), page = x.a.page;
  await page.waitForSelector('#cartaoNotificacao');
  await page.click('[data-acao="ativarNotificacoes"]');
  await page.waitForSelector('#cartaoNotificacao', { state: 'detached' });
  for (var i = 0; i < 5; i++) {
    await page.click('#abas [data-aba="avisos"]'); await page.waitForTimeout(150);
    await page.click('#abas [data-aba="inicio"]'); await page.waitForTimeout(150);
  }
  afirmar(pedidosDe(x.L, 'inscreverNotificacao').length === 1, 'devia inscrever uma vez só; foram ' + pedidosDe(x.L, 'inscreverNotificacao').length);
  await x.a.ctx.close();
};
/* Carta 2446 L2: o caminho do aviso não leva o token para outro servidor ("@outro" trocaria o dono do endereço). */
TESTES.T118_caminho_do_aviso_nao_sai_do_servidor_do_modulo = async function () {
  var mods = [{ modulo: 'MEUDP', nome: 'Meu DP', url: 'https://modulo.teste.invalid/meudp/entrar' }], fora = [];
  var x = await entrarComAviso({ antes: aparelhoComPush('granted') }, { modulos: mods });
  x.a.ctx.on('request', function (q) { if (q.url().indexOf('outro.teste.invalid') >= 0) fora.push(q.url()); });
  await x.a.page.evaluate(function () { receberAviso({ modulo: 'MEUDP', caminho: '@outro.teste.invalid/x' }); });
  await x.a.page.waitForTimeout(1500);
  afirmar(!fora.length, 'o aviso levou a outro servidor');
  await x.a.ctx.close();
};
/* Carta 2446 L2: quem entra depois não herda a inscrição de quem não chegou a desfazê-la (o dia virou, sem sinal). */
TESTES.T119_inscricao_de_outra_pessoa_e_desfeita = async function () {
  var x = await entrarComAviso({ antes: aparelhoComPush('granted') }), page = x.a.page;
  await page.waitForSelector('#cartaoNotificacao');
  await page.click('[data-acao="ativarNotificacoes"]');
  await page.waitForSelector('#cartaoNotificacao', { state: 'detached' });
  var outro = x.L.criar('Jose Inventado', { senha: 'segredo456', modulos: [] });
  await page.evaluate(function () { E.atual = null; E.escolhida = null; return gravarAtual().then(function () { irPara('entrar'); }); });
  await page.click('[data-acao="escolher"][data-chave=""]');
  await entrarCpf(page, outro, 'segredo456');
  await page.waitForSelector('#cartaoNotificacao');
  afirmar((await page.evaluate(function () { return sessionStorage.getItem('sub'); })) === null, 'a inscrição de quem saiu devia ter sido desfeita');
  await x.a.ctx.close();
};
/* Carta 2446 L2: o toque na notificação, no service worker, com o App aberto e fechado. */
TESTES.T120_toque_na_notificacao_no_service_worker = async function () {
  var vm = require('vm'), ouve = {}, abertas = [], mensagens = [], janelas = [];
  var self = { addEventListener: function (n, f) { ouve[n] = f; }, registration: { scope: 'https://app.teste.invalid/app/' },
    clients: { matchAll: function () { return Promise.resolve(janelas); }, openWindow: function (u) { abertas.push(u); return Promise.resolve(); } } };
  var mundo = { self: self, importScripts: function () { }, BLOCOS: [], cascaBlocos: function () { return []; }, console: console, caches: {}, fetch: function () { } };
  vm.runInNewContext(fs.readFileSync(path.join(REPOSITORIO, 'sw.js'), 'utf8'), mundo);
  async function tocar(dados) {
    var espera; ouve.notificationclick({ notification: { close: function () { }, data: dados }, waitUntil: function (p) { espera = p; } }); await espera;
  }
  await tocar({ modulo: 'MEUDP', caminho: '/meudp/ferias' });
  afirmar(abertas.length === 1 && abertas[0].indexOf('https://app.teste.invalid/app/index.html#aviso=') === 0, 'fechado, abre o App com o aviso: ' + abertas.join());
  janelas = [{ url: 'https://app.teste.invalid/app/blocos/x/index.html', postMessage: function () { mensagens.push('bloco'); }, focus: function () { } },
    { url: 'https://app.teste.invalid/app/', postMessage: function (m) { mensagens.push(m.aviso.caminho); }, focus: function () { return Promise.resolve(); } }];
  await tocar({ modulo: 'MEUDP', caminho: '/meudp/ferias' });
  afirmar(abertas.length === 1 && mensagens.join() === '/meudp/ferias', 'aberto, avisa a tela da casca e não a de um bloco: ' + mensagens.join());
};
/* ---------- o SQP completo (715) ---------- */
var SQP_INVENTADAS = [
  { k: 'X', sec: 'Antes de começar', p: 'As regras de ouro se aplicam aqui?', tipo: 'um', op: ['Sim', 'Não'] },
  { k: 'Z1', sec: 'Segurança no local', p: 'O que havia no local?', tipo: 'varios', op: ['Cone', 'Fita'], outro: 'Qual?' },
  { k: 'Z2', sec: 'Segurança no local', p: 'Foto da sinalização', tipo: 'arquivo' },
  { k: 'Z3', sec: '5 Regras de Ouro', p: 'Desligou?', tipo: 'um', op: ['Sim', 'Não'], obs: 'Z3o', quando: { k: 'X', v: 'Sim' } },
  { k: 'Z4', sec: 'Execução', p: 'Como foi a execução?', tipo: 'texto' },
  { k: 'AO', sec: 'Irregularidade', p: 'Houve irregularidade?', tipo: 'um', op: ['Sim', 'Não'] },
  { k: 'AP', sec: 'Irregularidade', p: 'Classificação da irregularidade', tipo: 'varios', op: ['Atitude', 'Condição'], onde: 'irregularidade' },
  { k: 'AS', sec: 'Irregularidade', p: 'Foi solucionada?', tipo: 'um', op: ['Sim', 'Não'], onde: 'irregularidade' },
  { k: 'AU', sec: 'Irregularidade', p: 'É passível de penalização?', tipo: 'um', op: ['Sim', 'Não'], onde: 'irregularidade' },
  { k: 'AV', sec: 'Perdas e qualidade', p: 'Houve perda?', tipo: 'um', op: ['Sim', 'Não'] }
];
var PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
async function sqpAbrir(responder, noPacote, antesDoBloco) {
  var perguntas = process.env.SQP_PERGUNTAS ? JSON.parse(require('fs').readFileSync(process.env.SQP_PERGUNTAS, 'utf8')) : SQP_INVENTADAS;
  var SEG = { modulo: 'SEGURANCA', nome: 'Segurança', url: SERVIDOR_EXEMPLO, perfil: 'INSPETOR', liberado: true };
  var S = novoServidor(), x = loginComAna({ modulos: [SEG] });
  S.responder = function (c) {
    var r = responder && responder(c);
    if (r) return r;
    if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'ss-1', valeAte: new Date(Date.now() + 6 * 36e5).toISOString(), perfil: 'INSPETOR' };
    if (c.acao === 'pacote') return Object.assign({ ok: true, versao: 'v1', perfil: 'INSPETOR', pessoa: { matricula: '99901', nome: 'Ana Teste Exemplo', funcao: 'Inspetor', perfil: 'INSPETOR' }, exigencias: { epi: true, luvas: 'NAO', veicular: false }, itensEpi: [], perguntasSqp: perguntas,
      desvios: [{ id: 'D-01', desvio: 'Desvio inventado de sinalização', area: 'Teste', nivel: 'Leve', palavras: ['cone'] }] }, noPacote);
    return { ok: true };
  };
  var a = await abrir(x.L, { servidor: S, comServiceWorker: true }), p = a.page;
  await p.evaluate(function () { return navigator.serviceWorker.ready; });
  await p.reload(); await p.waitForSelector('#corpo .cartao');
  await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
  await p.setViewportSize({ width: 375, height: 812 });
  if (antesDoBloco) await antesDoBloco(a);
  await p.goto(base + '/blocos/seguranca/index.html'); await sqpEsperar(p, 'o bloco abrir com pacote e sessão', function () { return typeof S !== 'undefined' && !!S.pacote && S.sessaoOk; });
  a.S = S; a.perguntas = perguntas;
  return a;
}
/* A espera que diz em que passo parou, e o que a tela mostrava. */
async function sqpEsperar(p, passo, funcao, arg) {
  try { await p.waitForFunction(funcao, arg, { timeout: 15000 }); } catch (e) {
    var tela = await p.evaluate(function () { return location.pathname + ' | ' + (typeof S === 'undefined' ? '' : JSON.stringify([S.tela, !!S.pacote, !!S.sessaoOk, S.msg, S.form && S.form.etapa])) + ' | ' + document.body.innerText.slice(0, 300); });
    throw new Error('parou em: ' + passo + ' · ' + tela);
  }
}
function sqpRegistro(p) { return p.evaluate(function () { return SEG_BANCO.listar('registros').then(function (l) { return l.filter(function (x) { return x.tipo === 'sqp'; })[0]; }); }); }
async function sqpFoto(p, botao) {
  await p.click(botao);
  await p.setInputFiles('#arquivoFoto', { name: 'foto.png', mimeType: 'image/png', buffer: PIXEL });
}
/* Pedido 218: a foto com a equipe. As datas são inventadas: `trava` no passado trava, no futuro só avisa. */
var SQP_FOTO_TRAVADA = { fotoDaEquipeSqp: { desde: '2020-01-01', trava: '2020-01-15' } };
var SQP_FOTO_AVISANDO = { fotoDaEquipeSqp: { desde: '2020-01-01', trava: '2999-02-15' } };
async function sqpEnviou(p) { await p.click('[data-acao="salvarSqp"]'); await esperarTexto(p, 'Inspeção SQP salva'); return (await sqpRegistro(p)).inspecao; }
/* Responde, pela tela, a primeira obrigatória em branco até não sobrar nenhuma na etapa. */
async function sqpResponder(p) {
  for (var i = 0; i < 80; i++) {
    var q = await p.evaluate(function () { return sqpPrimeiraSemResposta(sqpDaEtapa(S.pacote.perguntasSqp, etapaDoSqp(S.form)), S.form.r, S.form.o); });
    if (!q) return;
    var k = '[data-k="' + q.k + '"]';
    if (q.tipo === 'texto') await p.fill('[data-resp="' + q.k + '"]', 'resposta de teste');
    else if (q.tipo === 'arquivo') { await sqpFoto(p, '[data-acao="respFoto"]' + k); await sqpEsperar(p, 'a foto da pergunta ' + q.k, function (c) { return !!S.form.r[c]; }, q.k); }
    else if (await p.$('input[data-outro="' + q.k + '"]')) await p.fill('input[data-outro="' + q.k + '"]', 'outro de teste');
    else if (q.outro && q.tipo === 'varios') await p.click('.chip' + k + '[data-v="__outro"]');
    else await p.click('.chip' + k + (q.op.indexOf('Sim') >= 0 ? '[data-v="Sim"]' : '') + ' >> nth=0');
  }
  throw new Error('a etapa não fecha');
}
async function sqpPreencher(p, op) {
  await p.evaluate(function () { S.tela = 'sqp'; S.form = null; desenhar(); });
  for (var n = 0; n < 8; n++) {
    var etapa = await p.evaluate(function () { return etapaDoSqp(S.form).id; });
    if (etapa === 'revisar') return;
    if (etapa === 'equipe') {
      await p.fill('[data-campo="equipe"]', 'EQ-TESTE'); await p.fill('[data-campo="local"]', 'Rua de teste');
    }
    await sqpResponder(p);
    if (etapa === 'irr') {
      await p.click('[data-acao="novaIrr"]'); await p.fill('[data-campo="busca"]', 'cone');
      await p.click('[data-acao="escolherDesvio"][data-v="D-01"]'); await p.fill('[data-nova="obs"]', 'cone fora do lugar');
      await p.click('[data-acao="irrVarios"][data-k="AP"] >> nth=0');
      await p.click('[data-acao="irrUm"][data-k="AS"][data-v="Sim"]');
      await p.click('[data-acao="irrUm"][data-k="AU"] >> nth=0');
      await sqpFoto(p, '[data-acao="fotoNova"]'); await esperarTexto(p, 'Foto tirada');
      await p.click('[data-acao="addIrr"]');
    }
    if (etapa === 'fotos') { await sqpFoto(p, '[data-acao="fotoAdicionar"]'); await esperarTexto(p, 'Foto 1'); }
    if (op.recarregarEm === etapa) {
      var antes = await p.evaluate(function () { return JSON.stringify([S.form.id, S.form.etapa, S.form.equipe, S.form.local, S.form.r, S.form.o]); });
      await p.waitForTimeout(700); await p.reload();
      await sqpEsperar(p, 'o rascunho voltar', function () { return typeof S !== 'undefined' && !!S.form; });
      var depois = await p.evaluate(function () { return JSON.stringify([S.form.id, S.form.etapa, S.form.equipe, S.form.local, S.form.r, S.form.o]); });
      afirmar(depois === antes, 'o rascunho volta como estava: ' + antes + ' x ' + depois);
    }
    await p.click('[data-acao="etapaSeguir"]');
    await sqpEsperar(p, 'sair da etapa ' + etapa, function (e) { return etapaDoSqp(S.form).id !== e; }, etapa);
  }
  throw new Error('não chegou à revisão');
}
  /* Pedido 715: o SQP com todas as perguntas, pela tela, sem sinal. O rascunho volta depois de a página recarregar, e o
     registro sai pelo segundo plano, com as fotos antes, uma vez só. A lista abaixo é inventada; para rodar com a lista
     do servidor, SQP_PERGUNTAS aponta um .json dela, e SQP_SAIDA guarda o registro que saiu, para o servidor conferir. */
TESTES.T124_seguranca_sqp_completo_sem_sinal_e_segundo_plano = async function () {
    var a = await sqpAbrir(), p = a.page, S = a.S;
    await a.ctx.setOffline(true);
    await sqpPreencher(p, { recarregarEm: 'local' });
    await p.click('[data-acao="salvarSqp"]'); await esperarTexto(p, 'Inspeção SQP salva (1 irregularidade(s))');
    var saiu = function (acao) { return S.pedidos.filter(function (c) { return c.acao === acao; }); };
    afirmar(!saiu('registro').length && !saiu('foto').length, 'sem sinal nada podia sair');
    var guardado = await sqpRegistro(p);
    afirmar(guardado.estado === 'guardado', 'a inspeção fica guardada: ' + guardado.estado);
    // O sinal volta com o app fechado: só o segundo plano pode mandar.
    await p.close();
    var vazia = await a.ctx.newPage();
    await a.ctx.setOffline(false);
    var cdp = await a.ctx.newCDPSession(vazia), reg = null;
    cdp.on('ServiceWorker.workerRegistrationUpdated', function (ev) { (ev.registrations || []).forEach(function (r) { if (!r.isDeleted) reg = r.registrationId; }); });
    await cdp.send('ServiceWorker.enable');
    for (var i = 0; i < 30 && !reg; i++) await vazia.waitForTimeout(100);
    afirmar(reg, 'o Chromium não mostrou o registro do service worker');
    await cdp.send('ServiceWorker.dispatchSyncEvent', { origin: base, registrationId: reg, tag: 'enviar-seguranca', lastChance: false });
    for (i = 0; i < 100 && !saiu('registro').length; i++) await vazia.waitForTimeout(100);
    afirmar(saiu('registro').length === 1 && saiu('registro')[0].enviadoPor === 'segundo plano', 'o segundo plano manda o registro: ' + JSON.stringify(S.pedidos.map(function (c) { return c.acao + ' ' + (c.enviadoPor || ''); })));
    var r = saiu('registro')[0].registro, q = r.inspecao.respostas, fotos = saiu('foto').map(function (c) { return c.foto.id; });
    var ordem = S.pedidos.map(function (c) { return c.acao; });
    afirmar(ordem.lastIndexOf('foto') < ordem.indexOf('registro'), 'as fotos vão antes do registro: ' + ordem.join(','));
    afirmar(fotos.length === new Set(fotos).size && fotos.indexOf(r.inspecao.irregularidades[0].foto) >= 0, 'cada foto uma vez, e a da irregularidade entre elas');
    var daPergunta = a.perguntas.filter(function (x) { return !x.onde && x.tipo === 'arquivo' && q[x.k]; });
    afirmar(daPergunta.length && daPergunta.every(function (x) { return fotos.indexOf(q[x.k]) >= 0; }), 'a foto pedida numa pergunta também subiu');
    afirmar(q.irregularidades.length === 1 && q.irregularidades[0].AP.length && q.irregularidades[0].AS === 'Sim' && q.irregularidades[0].AU, 'as três respostas da irregularidade: ' + JSON.stringify(q.irregularidades));
    afirmar(r.inspecao.irregularidades[0].solucionadaNaHora === true && !('sqp' in r.inspecao.irregularidades[0]), 'solucionada na hora vai no campo de sempre');
    if (process.env.SQP_SAIDA) require('fs').writeFileSync(process.env.SQP_SAIDA, JSON.stringify(r));
    // Abrir o app de novo não manda outra vez.
    p = await a.ctx.newPage();
    await p.goto(base + '/blocos/seguranca/index.html'); await p.waitForFunction(function () { return typeof S !== 'undefined' && !!S.pacote; }, null, { timeout: 15000 });
    await p.evaluate(function () { return Casca.pedirEnvio(); }); await p.waitForTimeout(500);
    afirmar(saiu('registro').length === 1 && saiu('foto').length === fotos.length, 'nada sai duas vezes');
    afirmar((await sqpRegistro(p)).estado === 'enviado', 'fica como enviado');
    await a.ctx.close();
};
  /* 715, o lado da recusa: com o app aberto, o servidor recusa por resposta faltando; a frase aparece, o registro fica
     no celular como recusado e não é reenviado sozinho. */
TESTES.T135_sqp_foto_da_equipe_so_aparece_quando_o_servidor_liga = async function () {
    var a = await sqpAbrir(), p = a.page;
    await sqpPreencher(p, {});
    afirmar(!(await p.$('#segFotoEquipe')), 'sem o campo no pacote o bloco não aparece');
    var i = await sqpEnviou(p);
    afirmar(!('fotoEquipe' in i) && !('semFotoMotivo' in i), 'e o registro sai como antes');
    await a.ctx.close();
};
TESTES.T136_sqp_foto_da_equipe_avisa_antes_e_trava_depois = async function () {
    var a = await sqpAbrir(null, SQP_FOTO_AVISANDO), p = a.page;
    await sqpPreencher(p, {});
    await esperarTexto(p, 'A partir de 15/02/2999 a inspeção SQP só salva');
    var i = await sqpEnviou(p);
    afirmar(!('fotoEquipe' in i) && !('semFotoMotivo' in i), 'avisando, a inspeção sai sem a foto');
    await a.ctx.close();
    a = await sqpAbrir(null, SQP_FOTO_TRAVADA); p = a.page;
    await sqpPreencher(p, {});
    await p.click('[data-acao="salvarSqp"]'); await esperarTexto(p, 'Falta a foto com a equipe');
    await p.click('[data-acao="semFotoEquipe"]'); await p.fill('[data-campo="semFotoMotivo"]', 'não');
    // O servidor guarda 200 letras: o campo não pode deixar escrever mais (carta 3255).
    afirmar(await p.getAttribute('[data-campo="semFotoMotivo"]', 'maxlength') === '200', 'o motivo para em 200 letras');
    await p.click('[data-acao="salvarSqp"]'); await esperarTexto(p, 'pelo menos 5 letras');
    afirmar(!(await sqpRegistro(p)), 'nada é gravado enquanto falta');
    await p.fill('[data-campo="semFotoMotivo"]', 'câmera quebrada');
    i = await sqpEnviou(p);
    afirmar(i.semFotoMotivo === 'câmera quebrada' && !('fotoEquipe' in i), 'sai com o motivo: ' + JSON.stringify(i.semFotoMotivo));
    await a.ctx.close();
};
/* O envio já em curso (o do Início, ou o do segundo plano) quando o bloco abre: a tela tem de pedir o pacote de novo
   quando a trava soltar, e não ficar no "Início do app" sem nada. */
TESTES.T138_seguranca_abre_com_envio_ocupado_e_busca_o_pacote_depois = async function () {
    var outra;
    var a = await sqpAbrir(null, {}, async function (x) {
      outra = await x.ctx.newPage(); await outra.goto(base + '/manifest.webmanifest');
      await outra.evaluate(function () {
        return new Promise(function (pegou) {
          navigator.locks.request('app-compel-enviar-seguranca', function () { pegou(); return new Promise(function (solta) { setTimeout(solta, 4000); }); });
        });
      });
    });
    afirmar(await a.page.evaluate(function () { return !!S.pacote; }), 'o pacote chegou');
    await a.ctx.close();
};
/* DDS com lista de presença: a participação do cliente vai como 'sim' ou 'nao'; sem resposta vai vazio, nunca 'nao'. */
TESTES.T139_dds_com_lista_pergunta_se_o_cliente_participou = async function () {
    var lista = { id: 'DDS-TESTE-1', base: 'Base Teste', dia: new Date().toISOString().slice(0, 10), cab: { tema: 'Tema inventado' }, pessoas: [{ mat: '99901', nome: 'Ana Teste Exemplo' }] };
    var a = await sqpAbrir(null, { listasDds: [lista] }), p = a.page;
    var casos = [['', ''], ['sim', 'sim'], ['nao', 'nao']];
    for (var i = 0; i < casos.length; i++) {
      var toque = casos[i][0], esperado = casos[i][1];
      await p.evaluate(function () { S.form = null; ir('dds'); });
      await p.click('[data-c="lista"][data-v="DDS-TESTE-1"]');
      await esperarTexto(p, 'Houve participação do cliente?');
      if (toque) await p.click('[data-c="cliente"][data-v="' + toque + '"]');
      await p.evaluate(function () { S.form.tema = 'Tema inventado'; S.form.fotoLista = 'foto-inventada'; S.form.paginas = { 1: { linhas: [{ mat: '99901', estado: 'presente' }] } }; desenhar(); });
      var antes = await p.evaluate(function () { return SEG_BANCO.listar('registros').then(function (l) { return l.map(function (x) { return x.id; }); }); });
      await p.click('[data-acao="salvarDds"]');
      await sqpEsperar(p, 'o DDS guardado', function (n) { return SEG_BANCO.listar('registros').then(function (l) { return l.length > n; }); }, antes.length);
      await sqpEsperar(p, 'a volta ao início', function () { return S.tela === 'inicio'; });
      var novoReg = await p.evaluate(function (ja) { return SEG_BANCO.listar('registros').then(function (l) { return l.filter(function (x) { return ja.indexOf(x.id) < 0; })[0]; }); }, antes);
      afirmar(novoReg.dds.cliente === esperado, 'resposta "' + toque + '" foi como ' + JSON.stringify(novoReg.dds.cliente));
    }
    await a.ctx.close();
};
TESTES.T137_sqp_foto_da_equipe_sem_sinal_e_sem_local_sobe_antes_do_registro = async function () {
    var a = await sqpAbrir(null, SQP_FOTO_TRAVADA), p = a.page, S = a.S;
    await a.ctx.setOffline(true);
    await sqpPreencher(p, {});
    // Arquivo velho (galeria) não entra.
    await p.evaluate(function () { tirarFotoDaEquipe(new File(['x'], 'velha.jpg', { type: 'image/jpeg', lastModified: 0 }), S.form); });
    await esperarTexto(p, 'não é de agora');
    await sqpFoto(p, '[data-acao="fotoEquipe"]'); await esperarTexto(p, 'Guardada no celular');
    afirmar(await p.getAttribute('#arquivoFoto', 'capture') === 'environment', 'só câmera');
    var primeira = await p.evaluate(function () { return S.form.fotoEquipe.id; });
    await sqpFoto(p, '[data-acao="fotoEquipe"]');
    await sqpEsperar(p, 'a segunda foto', function (id) { return S.form.fotoEquipe.id !== id; }, primeira);
    await p.fill('[data-campo="semLocalMotivo"]', 'sem GPS no local');
    if (process.env.CAPTURA) await capturar(p, 'foto-equipe');
    await p.setViewportSize({ width: 375, height: 812 });
    var i = await sqpEnviou(p);
    afirmar(i.fotoEquipe && i.fotoEquipe.id !== primeira && i.fotoEquipe.tiradaEm && i.semLocalMotivo === 'sem GPS no local', 'o registro leva a foto e o motivo: ' + JSON.stringify([i.fotoEquipe, i.semLocalMotivo]));
    afirmar(i.fotos.indexOf(i.fotoEquipe.id) < 0, 'fora das fotos da inspeção');
    await a.ctx.setOffline(false);
    await p.evaluate(function () { return Casca.pedirEnvio(); });
    for (var n = 0; n < 100 && !S.pedidos.some(function (c) { return c.acao === 'registro'; }); n++) await p.waitForTimeout(100);
    var ordem = S.pedidos.filter(function (c) { return c.acao === 'foto' || c.acao === 'registro'; }).map(function (c) { return c.acao === 'foto' ? c.foto.id : 'registro'; });
    afirmar(ordem.indexOf(i.fotoEquipe.id) >= 0 && ordem.indexOf(i.fotoEquipe.id) < ordem.indexOf('registro'), 'a foto sobe antes do registro: ' + ordem.join(','));
    afirmar(ordem.indexOf(primeira) < 0, 'a foto trocada não sobe');
    var foto = S.pedidos.filter(function (c) { return c.acao === 'foto' && c.foto.id === i.fotoEquipe.id; })[0].foto;
    afirmar(foto.idRegistro === (await sqpRegistro(p)).id && foto.meta.tiradaEm === i.fotoEquipe.tiradaEm, 'a foto é do registro e leva a hora dela');
    await a.ctx.close();
};
TESTES.T125_seguranca_sqp_recusado_mostra_a_frase = async function () {
    var frase = 'Falta responder: pergunta que só o servidor conhece';
    var a = await sqpAbrir(function (c) { if (c.acao === 'registro') return { ok: false, recusa: true, erro: frase }; }), p = a.page, S = a.S;
    await sqpPreencher(p, {});
    await p.click('[data-acao="salvarSqp"]'); await esperarTexto(p, 'Inspeção SQP salva');
    var reg;
    for (var i = 0; i < 100; i++) { reg = await sqpRegistro(p); if (reg.estado === 'recusado') break; await p.waitForTimeout(100); }
    afirmar(reg.estado === 'recusado' && reg.ultimoErro === frase, 'fica recusado com a frase: ' + reg.estado + ' ' + reg.ultimoErro);
    afirmar(S.pedidos.some(function (c) { return c.acao === 'foto'; }), 'as fotos subiram com o app aberto');
    await p.goto(base + '/blocos/seguranca/index.html'); await p.waitForFunction(function () { return typeof S !== 'undefined' && !!S.pacote; }, null, { timeout: 15000 });
    await p.click('[data-acao="fila"]'); await esperarTexto(p, frase);
    await p.evaluate(function () { return Casca.pedirEnvio(); }); await p.waitForTimeout(500);
    afirmar(S.pedidos.filter(function (c) { return c.acao === 'registro'; }).length === 1, 'o recusado não é reenviado sozinho');
    await a.ctx.close();
};

/* ---------- 569: a localização de uso ----------
   Quem liga e desliga é o servidor (`localizacaoLigada`): sem resposta, fica desligado. Coordenadas inventadas. */
async function abrirComUso(ligada, permissao) {
  var x = loginComAna(), L = x.L, cpf = x.cpf, atender = L.atender;
  L.posicoes = [];
  L.ligada = ligada;
  L.atender = function (p) {
    if (p.acao === 'localizacaoLigada') return L.ligada === null ? { ok: false, erro: 'Ação desconhecida.' } : { ok: true, ligada: L.ligada };
    if (p.acao !== 'enviarPosicoes') return atender(p);
    L.posicoes.push(p);
    return { ok: true, gravadas: p.posicoes.length, repetidas: 0, descartadas: 0 };
  };
  var a = await abrir(L, { antes: async function (ctx) {
    if (permissao) { await ctx.grantPermissions(['geolocation']); await ctx.setGeolocation({ latitude: -10.5, longitude: -20.25, accuracy: 7 }); }
    await ctx.addInitScript(function () {
      window.__leituras = 0;
      var g = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
      navigator.geolocation.getCurrentPosition = function (a, b, c) { window.__leituras++; return g(a, b, c); };
    });
  } });
  await entrarCpf(a.page, cpf, 'senha-da-ana');
  await a.page.waitForSelector('[data-aba="perfil"]', { state: 'visible' });
  a.L = L;
  return a;
}
async function tocarNasAbas(page) { await page.click('[data-aba="perfil"]'); await page.click('[data-aba="inicio"]'); await page.waitForTimeout(600); }
async function filaDeUso(page) { return page.evaluate(function () { return cascaLer('uso').then(function (l) { return l || []; }); }); }

TESTES.T127_localizacao_de_uso_desligada_nao_faz_nada = async function () {
  var a = await abrirComUso(false, true);
  await tocarNasAbas(a.page);
  afirmar((await texto(a.page)).indexOf('registra onde você está') < 0, 'o aviso apareceu com a captura desligada');
  afirmar((await a.page.evaluate('window.__leituras')) === 0 && !a.L.posicoes.length, 'leu ou mandou posição com a captura desligada');
  await a.ctx.close();
};
TESTES.T128_localizacao_so_depois_do_entendi_e_envia = async function () {
  var a = await abrirComUso(true, true), p = a.page;
  await esperarTexto(p, 'Este aplicativo registra onde você está quando usa.');
  await tocarNasAbas(p);
  afirmar((await p.evaluate('window.__leituras')) === 0 && !a.L.posicoes.length, 'capturou antes do Entendi');
  await p.click('[data-acao="entendiLocalizacao"]');
  await p.waitForTimeout(300);
  await tocarNasAbas(p);
  await p.evaluate(function () { return cascaEnviarUso(); });
  afirmar(a.L.posicoes.length >= 1, 'nada foi enviado');
  var envio = a.L.posicoes[0], ponto = envio.posicoes[0];
  afirmar(envio.aceite === true && envio.sessao && !('cpf' in envio), 'o envio sai com a sessão e o aceite, sem CPF');
  afirmar(ponto.lat === -10.5 && ponto.lng === -20.25 && ponto.precisao === 7 && /Z$/.test(ponto.quando) && Object.keys(ponto).sort().join() === 'lat,lng,precisao,quando', 'ponto: ' + JSON.stringify(ponto));
  afirmar((await filaDeUso(p)).length === 0, 'o que o servidor confirmou sai da fila');
  afirmar((await texto(p)).indexOf('registra onde você está') < 0, 'o aviso não volta');
  await a.ctx.close();
};
TESTES.T129_localizacao_pede_no_entendi_e_sem_permissao_o_app_segue = async function () {
  var a = await abrirComUso(true, false), p = a.page;
  await p.click('[data-acao="entendiLocalizacao"]');
  await tocarNasAbas(p);
  // O Entendi pede a permissão uma vez; os toques seguintes, sem ela, não pedem nada.
  afirmar((await p.evaluate('window.__leituras')) === 1, 'o pedido sai só no Entendi: ' + await p.evaluate('window.__leituras'));
  afirmar((await filaDeUso(p)).length === 0 && !a.L.posicoes.length, 'guardou sem permissão');
  await esperarTexto(p, 'Olá');
  await a.ctx.close();
};
TESTES.T130_localizacao_sem_sinal_guarda_com_limite_e_manda_depois = async function () {
  var a = await abrirComUso(true, true), p = a.page;
  await p.click('[data-acao="entendiLocalizacao"]');
  await p.waitForTimeout(300);
  await a.ctx.setOffline(true);
  await tocarNasAbas(p);
  afirmar((await filaDeUso(p)).length >= 1 && !a.L.posicoes.length, 'sem sinal, fica na fila');
  // 1.200 pontos antigos (um deles com mais de 30 dias): a fila fica em 1.000, sem o vencido
  await p.evaluate(function () {
    return cascaLer('uso').then(function (l) {
      var chave = l[0].chave, muitos = [{ chave: chave, lat: 1, lng: 1, quando: new Date(Date.now() - 31 * 864e5).toISOString() }];
      for (var i = 1200; i > 0; i--) muitos.push({ chave: chave, lat: 1, lng: 1, quando: new Date(Date.now() - i * 60000).toISOString() });
      return cascaGravar('uso', muitos.concat(l));
    });
  });
  await tocarNasAbas(p);
  var fila = await filaDeUso(p);
  afirmar(fila.length === 1000 && fila[0].quando > new Date(Date.now() - 30 * 864e5).toISOString(), 'limite da fila: ' + fila.length);
  await a.ctx.setOffline(false);
  await p.evaluate(function () { return cascaEnviarUso(); });
  await p.waitForFunction(function () { return cascaLer('uso').then(function (l) { return !(l || []).length; }); });
  afirmar(a.L.posicoes.every(function (e) { return e.posicoes.length <= 500; }), 'lotes de até 500');
  afirmar(a.L.posicoes.reduce(function (n, e) { return n + e.posicoes.length; }, 0) >= 1000, 'mandou a fila toda');
  await a.ctx.close();
};

/* Celular dividido (carta 3082 da Revisão): duas pessoas, uma com a sessão encerrada. Dados inventados. */
TESTES.T131_localizacao_sessao_encerrada_de_um_nao_trava_o_outro = async function () {
  var a = await abrirComUso(true, true), p = a.page, atender = a.L.atender;
  a.L.atender = function (c) { return c.acao === 'enviarPosicoes' && c.sessao === 'sess-encerrada' ? { ok: false, erro: 'Sessão encerrada.' } : atender(c); };
  await p.evaluate(function () {
    return cascaLer('pessoas').then(function (ps) {
      ps.outra = { nome: 'Bia', sessao: 'sess-encerrada' };
      var quando = new Date(Date.now() - 60000).toISOString();
      return cascaGravar('pessoas', ps).then(function () { return cascaLer('atual'); }).then(function (atual) {
        return cascaGravar('uso', [{ chave: 'outra', lat: 1, lng: 1, quando: quando }, { chave: atual.chave, lat: 2, lng: 2, quando: quando }]);
      });
    });
  });
  await p.evaluate(function () { return cascaEnviarUso(); });
  var fila = await filaDeUso(p);
  afirmar(a.L.posicoes.length === 1 && fila.length === 1 && fila[0].chave === 'outra', 'o envio parou na recusa: ' + JSON.stringify(fila.map(function (x) { return x.chave; })));
  // o limite é de cada pessoa: a fila cheia de uma não empurra a da outra
  await p.evaluate(function () {
    var muitos = []; for (var i = 1000; i > 0; i--) muitos.push({ chave: 'terceira', lat: 1, lng: 1, quando: new Date(Date.now() - i * 1000).toISOString() });
    return cascaMudarUso(function (f) { return f.concat(muitos); });
  });
  afirmar((await filaDeUso(p)).some(function (x) { return x.chave === 'outra'; }), 'a fila de uma pessoa apagou a da outra');
  await a.ctx.close();
};
TESTES.T132_localizacao_tirar_os_dados_apaga_o_entendi_de_vez = async function () {
  var a = await abrirComUso(true, true), p = a.page;
  await p.click('[data-acao="entendiLocalizacao"]');
  await p.waitForTimeout(300);
  var chave = await p.evaluate(function () { return E.atual.chave; });
  await p.evaluate(function () { window.confirm = function () { return true; }; return esquecerNesteCelular(); });
  await p.waitForTimeout(300);
  // outra pessoa aceita depois, sem recarregar o app: o "Entendi" de quem saiu não pode voltar
  var viu = await p.evaluate(function () { E.atual = { chave: 'outra' }; E.usoViu.outra = true; var v = Object.keys(E.usoViu); E.atual = null; return v; });
  afirmar(viu.indexOf(chave) < 0, 'o "Entendi" de quem tirou os dados continuou na memória');
  await a.ctx.close();
};

TESTES.T133_localizacao_quem_liga_e_desliga_e_o_servidor = async function () {
  var a = await abrirComUso(null, true), p = a.page;                       // servidor que ainda não sabe responder
  await tocarNasAbas(p);
  afirmar((await texto(p)).indexOf('registra onde você está') < 0 && (await p.evaluate('window.__leituras')) === 0, 'sem resposta, fica desligado');
  a.L.ligada = true;
  await p.evaluate(function () { return cascaPerguntarUso(true); });
  await p.click('[data-acao="entendiLocalizacao"]');
  await p.waitForTimeout(300);
  await a.ctx.setOffline(true);                                            // sem sinal vale a última resposta
  await tocarNasAbas(p);
  afirmar((await filaDeUso(p)).length >= 1, 'sem sinal continua registrando');
  a.L.ligada = false;
  await a.ctx.setOffline(false);
  await p.evaluate(function () { return cascaPerguntarUso(true); });
  var leituras = await p.evaluate('window.__leituras'), enviados = a.L.posicoes.length;
  await tocarNasAbas(p);
  await p.evaluate(function () { return cascaEnviarUso(); });
  afirmar((await p.evaluate('window.__leituras')) === leituras && a.L.posicoes.length === enviados, 'desligado no servidor, continuou');
  await a.ctx.close();
};

TESTES.T134_localizacao_pergunta_antes_de_enviar_e_erro_desliga = async function () {
  var a = await abrirComUso(true, true), p = a.page;
  await p.click('[data-acao="entendiLocalizacao"]');
  await p.waitForTimeout(300);
  function porPonto() { return p.evaluate(function () { return cascaMudarUso(function (f) { return f.concat([{ chave: E.atual.chave, lat: 3, lng: 3, quando: new Date().toISOString() }]); }); }); }
  await porPonto();
  a.L.ligada = false;                                   // desligou no servidor e o app ainda não perguntou
  var antes = a.L.posicoes.length;
  await p.evaluate(function () { return cascaEnviarUso(); });
  afirmar(a.L.posicoes.length === antes && (await filaDeUso(p)).length >= 1, 'enviou sem perguntar antes');
  a.L.ligada = true;
  await p.evaluate(function () { return cascaPerguntarUso(true); });
  a.L.ligada = null;                                    // servidor antigo, ou erro: não captura
  await p.evaluate(function () { return cascaPerguntarUso(true); });
  afirmar((await p.evaluate('cascaUsoLigado()')) === false, 'com erro do servidor continuou ligada');
  await a.ctx.close();
};

/* Veículo retido (231): aviso ao abrir, atalho, lista, caso e as duas escolhas. Placas e nomes inventados. */
TESTES.T144_veiculo_retido_avisa_libera_e_mantem = async function () {
    var SEG = { modulo: 'SEGURANCA', nome: 'Segurança', url: SERVIDOR_EXEMPLO, perfil: 'INSPETOR', liberado: true };
    var S = novoServidor(), x = loginComAna({ modulos: [SEG] }), a = await abrir(x.L, { servidor: S }), p = a.page, decisoes = [];
    var itens = [
      { id: 'r1', placa: 'ABC1D23', base: 'Base Exemplo', itens: 'Pneu dianteiro sem condição de uso', retidaEm: '2026-12-23T11:40:00.000Z', quem: 'Pessoa Inventada', rodouRetida: { fonte: 'PORTARIA', em: '2026-12-24' }, temFoto: true },
      { id: 'r2', placa: 'XYZ4E56', base: 'Base Exemplo', itens: 'Freio de estacionamento sem segurar', retidaEm: '2026-12-24T10:55:00.000Z', quem: '', rodouRetida: null, temFoto: false }];
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'sg-ana', valeAte: new Date(Date.now() + 864e5).toISOString(), perfil: 'INSPETOR' };
      if (c.acao === 'retidos') return { ok: true, rodouConferido: true, itens: itens };
      if (c.acao === 'fotoRetido') return { ok: true, tipo: 'image/png', base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' };
      if (c.acao === 'liberarRetido' || c.acao === 'manterRetido') {
        decisoes.push({ acao: c.acao, id: c.idRetencao, motivo: c.motivo, ciencia: c.ciencia, sessao: c.sessao });
        // Como o servidor da Segurança: o liberado sai da lista, o mantido continua nela.
        if (c.acao === 'liberarRetido') itens = itens.filter(function (i) { return i.id !== c.idRetencao; });
        else itens = itens.map(function (i) { return i.id === c.idRetencao ? Object.assign({}, i, { mantido: { quem: 'Outra Pessoa Inventada', em: '2026-12-25T12:10:00.000Z' } }) : i; });
        return { ok: true };
      }
      return { ok: true };
    };
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Você tem 2 veículos retidos', '#janelaRetidos');
    await p.click('[data-acao="retidosAgoraNao"]');
    afirmar((await p.$('#janelaRetidos')) === null, 'o "Agora não" fecha a janela');
    afirmar((await p.textContent('#atalhoRetidos')).indexOf('2') === 0, 'o atalho traz o número');
    await p.click('[data-aba="avisos"]'); await esperarTexto(p, 'Precisa de você');
    afirmar((await p.$('#janelaRetidos')) === null, 'a janela não volta na mesma abertura');
    await p.click('#retidosNosAvisos'); await esperarTexto(p, 'Veículos retidos (2)'); await esperarTexto(p, 'Rodou retido em 24/12 (portaria).');
    await p.click('[data-acao="verRetido"][data-id="r1"]'); await p.waitForSelector('#retidoFoto');
    await p.click('[data-acao="liberarRetido"]'); await esperarTexto(p, 'Marque a declaração');
    await p.check('#retidoCiencia'); await p.fill('#retidoMotivo', 'curto');
    await p.click('[data-acao="liberarRetido"]'); await esperarTexto(p, 'Escreva o motivo');
    afirmar(decisoes.length === 0, 'sem declaração e motivo nada sai');
    afirmar(await p.isChecked('#retidoCiencia') && (await p.inputValue('#retidoMotivo')) === 'curto', 'o erro não apaga o que foi marcado e escrito');
    await p.fill('#retidoMotivo', 'Pneu trocado na oficina da base.');
    await p.click('[data-acao="liberarRetido"]'); await esperarTexto(p, 'Veículo ABC1D23 liberado.'); await esperarTexto(p, 'Veículos retidos (1)');
    await p.click('[data-acao="verRetido"][data-id="r2"]');
    await p.fill('#retidoMotivo', 'Aguardando a peça do freio chegar.');
    await p.click('[data-acao="manterRetido"]'); await esperarTexto(p, 'continua retido'); await esperarTexto(p, 'Veículos retidos (1)');
    // Quem manteve e quando, na lista e no caso (campo "mantido" do servidor).
    await esperarTexto(p, 'Mantido retido por Outra Pessoa Inventada em 25/12');
    await p.click('[data-acao="verRetido"][data-id="r2"]'); await esperarTexto(p, 'Mantido retido por Outra Pessoa Inventada em 25/12'); await p.goBack(); await esperarTexto(p, 'Veículos retidos (1)');
    afirmar(decisoes.length === 2 && decisoes[0].acao === 'liberarRetido' && decisoes[0].id === 'r1' && decisoes[0].ciencia === true && decisoes[0].sessao === 'sg-ana', 'a liberação leva a declaração e a sessão: ' + JSON.stringify(decisoes));
    afirmar(decisoes[1].acao === 'manterRetido' && decisoes[1].id === 'r2' && decisoes[1].motivo.indexOf('peça') >= 0, 'o manter também é gravado, com o motivo');
    await p.click('[data-acao="verRetido"][data-id="r2"]'); await p.goBack(); await esperarTexto(p, 'Veículos retidos (1)');
    await p.goBack(); await esperarTexto(p, 'Acesso rápido');
  };

  /* Prova na baixa (840, Segurança 801): com provaNaBaixa=true, liberar pede foto ou OS e manter pede motivo da lista. */
TESTES.T145_veiculo_retido_pede_prova_na_baixa = async function () {
    var SEG = { modulo: 'SEGURANCA', nome: 'Segurança', url: SERVIDOR_EXEMPLO, perfil: 'INSPETOR', liberado: true };
    var S = novoServidor(), x = loginComAna({ modulos: [SEG] }), a = await abrir(x.L, { servidor: S }), p = a.page, decisoes = [], recusar = true;
    var itens = ['r1', 'r2', 'r3'].map(function (id, i) { return { id: id, placa: 'AAA0A0' + i, base: 'Base Exemplo', itens: 'Item inventado', retidaEm: '2026-12-23T11:40:00.000Z', quem: '', rodouRetida: null, temFoto: false }; });
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'sg-ana', valeAte: new Date(Date.now() + 864e5).toISOString(), perfil: 'INSPETOR' };
      if (c.acao === 'retidos') return { ok: true, rodouConferido: true, itens: itens, provaNaBaixa: true, motivosDeManter: ['Aguardando peça', 'Outro'] };
      if (c.acao === 'liberarRetido' || c.acao === 'manterRetido') {
        decisoes.push(c);
        if (recusar) { recusar = false; return { ok: false, recusa: true, faltaAProva: true, erro: 'Falta a prova do conserto (frase inventada).' }; }
        itens = itens.filter(function (i) { return i.id !== c.idRetencao; });
        return { ok: true };
      }
      return { ok: true };
    };
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Você tem 3 veículos retidos', '#janelaRetidos');
    await p.click('#janelaRetidos [data-acao="verRetidos"]'); await p.click('[data-acao="verRetido"][data-id="r1"]');
    await p.check('#retidoCiencia'); await p.fill('#retidoMotivo', 'Conserto feito na oficina da base.');
    await p.click('[data-acao="liberarRetido"]'); await esperarTexto(p, 'tire a foto do conserto');
    if (process.env.CAPTURA) await capturar(p, 'prova-falta');
    await p.click('[data-acao="manterRetido"]'); await esperarTexto(p, 'Escolha na lista');
    afirmar(decisoes.length === 0, 'sem prova e sem motivo da lista nada sai');
    await p.fill('#retidoOs', 'OM-123');
    await p.click('[data-acao="liberarRetido"]'); await esperarTexto(p, 'Falta a prova do conserto (frase inventada).');
    afirmar((await p.inputValue('#retidoOs')) === 'OM-123', 'a recusa não apaga o que foi escrito');
    await p.click('[data-acao="liberarRetido"]'); await esperarTexto(p, 'liberado.');
    afirmar(decisoes[1].prova && decisoes[1].prova.os === 'OM-123' && !decisoes[1].prova.arquivo, 'vai o número da OS: ' + JSON.stringify(decisoes[1]));
    await p.click('[data-acao="verRetido"][data-id="r2"]');
    await p.check('#retidoCiencia'); await p.fill('#retidoMotivo', 'Conserto feito, com foto.');
    var escolha = p.waitForEvent('filechooser'); await p.click('[data-acao="fotoDaProva"]');
    await (await escolha).setFiles({ name: 'conserto.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
    await p.waitForSelector('#retidoProvaVai');
    if (process.env.CAPTURA) await capturar(p, 'prova-foto');
    /* Celular pequeno (375x667) e com o teclado aberto (metade da altura): rolando, os dois botões ficam à vista, sem a barra por cima. */
    for (var alto of [667, 360]) {
      await p.setViewportSize({ width: 375, height: alto }); if (alto === 360) await p.focus('#retidoMotivo');
      await p.evaluate(function () { window.scrollTo(0, document.documentElement.scrollHeight); });
      for (var qual of ['liberarRetido', 'manterRetido']) {
        afirmar(await p.evaluate(function (q) { var el = document.querySelector('[data-acao="' + q + '"]'), r = el.getBoundingClientRect(); return [r.top + 2, r.top + r.height / 2, r.bottom - 2].every(function (y) { return document.elementFromPoint(r.left + r.width / 2, y) === el; }); }, qual), qual + ' coberto ou fora da tela em 375x' + alto);
      }
      if (process.env.CAPTURA) await p.screenshot({ path: process.env.CAPTURA + 'botoes_375x' + alto + '.png' });
    }
    await p.click('[data-acao="liberarRetido"]'); await esperarTexto(p, 'liberado.');
    afirmar(decisoes[2].prova.arquivo.tipo === 'image/jpeg' && decisoes[2].prova.arquivo.base64.indexOf('data:') < 0, 'a foto vai em jpeg, sem o prefixo');
    await p.click('[data-acao="verRetido"][data-id="r3"]');
    await p.selectOption('#retidoRazao', 'Aguardando peça'); await p.fill('#retidoMotivo', 'Peça pedida ao fornecedor.');
    await p.click('[data-acao="manterRetido"]'); await esperarTexto(p, 'continua retido');
    afirmar(decisoes[3].razao === 'Aguardando peça' && !decisoes[3].prova, 'manter leva o motivo da lista, sem prova');
  };

  /* A chave ligada com a lista já aberta: a recusa "falta a prova" faz os campos aparecerem, sem apagar o escrito (840). */
TESTES.T145_veiculo_retido_chave_ligada_depois_da_lista = async function () {
    var SEG = { modulo: 'SEGURANCA', nome: 'Segurança', url: SERVIDOR_EXEMPLO, perfil: 'INSPETOR', liberado: true };
    var S = novoServidor(), x = loginComAna({ modulos: [SEG] }), a = await abrir(x.L, { servidor: S }), p = a.page, ligada = false;
    var itens = [{ id: 'r1', placa: 'AAA0A00', base: 'Base Exemplo', itens: 'Item inventado', retidaEm: '2026-12-23T11:40:00.000Z', quem: '', rodouRetida: null, temFoto: false }];
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'sg-ana', valeAte: new Date(Date.now() + 864e5).toISOString(), perfil: 'INSPETOR' };
      if (c.acao === 'retidos') return { ok: true, rodouConferido: true, itens: itens, provaNaBaixa: ligada, motivosDeManter: ligada ? ['Aguardando peça'] : [] };
      if (c.acao === 'liberarRetido') { ligada = true; return { ok: false, recusa: true, faltaAProva: true, erro: 'Falta a prova do conserto (frase inventada).' }; }
      return { ok: true };
    };
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Você tem 1', '#janelaRetidos');
    await p.click('#janelaRetidos [data-acao="verRetidos"]'); await p.click('[data-acao="verRetido"][data-id="r1"]');
    afirmar(!(await p.$('#retidoOs')), 'com a chave desligada os campos não aparecem');
    await p.check('#retidoCiencia'); await p.fill('#retidoMotivo', 'Conserto feito na oficina da base.');
    await p.click('[data-acao="liberarRetido"]'); await esperarTexto(p, 'Falta a prova do conserto');
    await p.waitForSelector('#retidoOs'); await p.waitForSelector('#retidoRazao option:nth-child(2)', { state: 'attached' });
    afirmar((await p.inputValue('#retidoMotivo')) === 'Conserto feito na oficina da base.', 'o motivo escrito continua');
    await p.hover('[data-acao="fotoDaProva"]');
    afirmar(await p.evaluate(function () { return getComputedStyle(document.querySelector('[data-acao="fotoDaProva"]')).backgroundColor === 'rgba(0, 0, 0, 0)'; }), 'o botão da foto continua legível com o dedo em cima');
    if (process.env.CAPTURA) await capturar(p, 'chave-ligada-depois');
  };

  /* Sem sinal (840): a decisão com a foto fica no celular, sobrevive ao App fechado e só vale quando o servidor confirma. */
TESTES.T145_veiculo_retido_sem_sinal_guarda_e_sobe = async function () {
    var SEG = { modulo: 'SEGURANCA', nome: 'Segurança', url: SERVIDOR_EXEMPLO, perfil: 'INSPETOR', liberado: true };
    var S = novoServidor(), x = loginComAna({ modulos: [SEG] }), a = await abrir(x.L, { servidor: S }), p = a.page, decisoes = [], modo = 'fora';
    var itens = ['r1', 'r2'].map(function (id, i) { return { id: id, placa: 'AAA0A0' + i, base: 'Base Exemplo', itens: 'Item inventado', retidaEm: '2026-12-23T11:40:00.000Z', quem: '', rodouRetida: null, temFoto: false }; });
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'sg-ana', valeAte: new Date(Date.now() + 864e5).toISOString(), perfil: 'INSPETOR' };
      if (c.acao === 'retidos') return { ok: true, rodouConferido: true, itens: itens, provaNaBaixa: true, motivosDeManter: ['Outro'] };
      if (c.acao !== 'liberarRetido' && c.acao !== 'manterRetido') return { ok: true };
      decisoes.push(c);
      if (modo === 'fora') return { ok: false, erro: 'Sistema ocupado (frase inventada).' };
      if (c.idRetencao === 'r2') return { ok: false, recusa: true, erro: 'Este veículo já foi liberado.' };
      itens = itens.filter(function (i) { return i.id !== c.idRetencao; });
      return { ok: true };
    };
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Você tem 2', '#janelaRetidos');
    await p.click('#janelaRetidos [data-acao="verRetidos"]'); await p.click('[data-acao="verRetido"][data-id="r1"]');
    await p.check('#retidoCiencia'); await p.fill('#retidoMotivo', 'Conserto feito, com foto.');
    var escolha = p.waitForEvent('filechooser'); await p.click('[data-acao="fotoDaProva"]');
    await (await escolha).setFiles({ name: 'conserto.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
    await p.waitForSelector('#retidoProvaVai');
    await a.ctx.setOffline(true); await p.waitForSelector('#retidoSemSinal');
    await p.click('[data-acao="liberarRetido"]'); await p.waitForSelector('.ret-esperando');
    await esperarTexto(p, 'continua retido. Sobe sozinha');
    afirmar(decisoes.length === 0, 'sem sinal nada sai');
    if (process.env.CAPTURA) await capturar(p, 'fila-sem-sinal');
    await p.click('[data-acao="verRetido"][data-id="r1"]'); await p.waitForSelector('.ret-esperando');
    await a.ctx.setOffline(false); await esperarTexto(p, 'Sistema ocupado (frase inventada).');
    await p.reload(); await p.waitForSelector('.ret-esperando');
    afirmar(decisoes.length >= 1 && itens.length === 2, 'falha passageira: continua guardada depois de fechar o App');
    modo = 'ok'; await p.reload(); await p.waitForSelector('.ret-enviada'); await esperarTexto(p, 'Veículo AAA0A00 liberado.');
    var ultima = decisoes[decisoes.length - 1];
    afirmar(ultima.idRetencao === 'r1' && ultima.ciencia === true && ultima.prova.arquivo.base64.length > 20, 'a foto e a decisão sobem inteiras');
    await p.click('#janelaRetidos [data-acao="retidosAgoraNao"]'); // o App reaberto pergunta de novo pelo que ainda está retido
    await p.click('.ret-enviada [data-acao="apagarDecisao"]'); await p.waitForSelector('.ret-enviada', { state: 'detached' });
    await p.click('[data-acao="verRetidos"]'); await p.click('[data-acao="verRetido"][data-id="r2"]');
    await a.ctx.setOffline(true); await p.selectOption('#retidoRazao', 'Outro'); await p.fill('#retidoMotivo', 'Peça pedida ao fornecedor.');
    await p.click('[data-acao="manterRetido"]'); await p.waitForSelector('.ret-esperando');
    await a.ctx.setOffline(false); await p.waitForSelector('.ret-recusada'); await esperarTexto(p, 'não foi aceita: Este veículo já foi liberado.');
    await p.click('.ret-recusada [data-acao="apagarDecisao"]'); await p.waitForSelector('.ret-recusada', { state: 'detached' });
  };

  /* As travas da fila de decisões (840; Revisão 2 nº 4093 e Linha, 01/01/2027). */
async function comFilaDeRetidos() {
    var SEG = { modulo: 'SEGURANCA', nome: 'Segurança', url: SERVIDOR_EXEMPLO, perfil: 'INSPETOR', liberado: true };
    var S = novoServidor(), x = loginComAna({ modulos: [SEG] }), a = await abrir(x.L, { servidor: S }), p = a.page, decisoes = [];
    var itens = ['r1', 'r2'].map(function (id, i) { return { id: id, placa: 'AAA0A0' + i, base: 'Base Exemplo', itens: 'Item inventado', retidaEm: '2026-12-23T11:40:00.000Z', quem: '', rodouRetida: null, temFoto: false }; });
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'sg-' + x.L.pedidos.length, valeAte: new Date(Date.now() + 864e5).toISOString(), perfil: 'INSPETOR' };
      if (c.acao === 'retidos') return { ok: true, rodouConferido: true, itens: itens };
      if (c.acao === 'liberarRetido' || c.acao === 'manterRetido') decisoes.push(c.acao + ' ' + c.idRetencao);
      return { ok: true };
    };
    p.on('dialog', function (d) { d.accept(); });
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Você tem 2', '#janelaRetidos');
    await p.click('#janelaRetidos [data-acao="verRetidos"]');
    return { S: S, x: x, a: a, p: p, decisoes: decisoes,
      decidir: async function (id, acao) {
        await p.click('[data-acao="verRetido"][data-id="' + id + '"]');
        if (acao === 'liberarRetido') await p.check('#retidoCiencia');
        await p.fill('#retidoMotivo', 'Conserto conferido na oficina.'); await p.click('[data-acao="' + acao + '"]'); await p.waitForSelector('.ret-esperando');
      } };
  }
  function pausa(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }

TESTES.T145_veiculo_retido_fila_apagada_nao_sobe = async function () {
    var f = await comFilaDeRetidos(), p = f.p;
    await f.a.ctx.setOffline(true); await f.decidir('r1', 'liberarRetido'); await f.decidir('r2', 'liberarRetido');
    f.S.demora = 2500; await f.a.ctx.setOffline(false); await pausa(700);
    await p.click('.ret-esperando:has-text("AAA0A01") [data-acao="apagarDecisao"]', { timeout: 5000 });
    await pausa(6000);
    afirmar(f.decisoes.join() === 'liberarRetido r1', 'o que foi apagado não sobe: ' + f.decisoes.join());
  };

TESTES.T145_veiculo_retido_fila_saindo_nao_se_desfaz = async function () {
    var f = await comFilaDeRetidos(), p = f.p;
    await f.a.ctx.setOffline(true); await f.decidir('r1', 'liberarRetido');
    f.S.demora = 3000; await f.a.ctx.setOffline(false); await pausa(800);
    afirmar((await texto(p, '#corpo')).indexOf('não dá mais para desfazer') >= 0, 'a tela diz que já saiu: ' + (await texto(p, '#corpo')));
    afirmar(!(await p.$('[data-acao="apagarDecisao"]')), 'sem botão de apagar no que está indo');
  };

TESTES.T145_veiculo_retido_fila_trocar_substitui = async function () {
    var f = await comFilaDeRetidos(), p = f.p;
    await f.a.ctx.setOffline(true); await f.decidir('r1', 'liberarRetido');
    await p.click('[data-acao="verRetido"][data-id="r1"]'); await p.waitForSelector('.ret-esperando');
    afirmar(!!(await p.$('[data-acao="manterRetido"]')), 'dá para trocar a decisão que ainda não saiu');
    await p.fill('#retidoMotivo', 'Peça pedida ao fornecedor.'); await p.click('[data-acao="manterRetido"]'); await p.waitForSelector('.ret-esperando');
    await f.a.ctx.setOffline(false); await p.waitForSelector('.ret-enviada'); await pausa(500);
    afirmar(f.decisoes.join() === 'manterRetido r1', 'sobe só a última: ' + f.decisoes.join());
  };

TESTES.T145_veiculo_retido_fila_so_sobe_com_quem_decidiu = async function () {
    var f = await comFilaDeRetidos(), p = f.p;
    var bruno = f.x.L.criar('Bruno Teste Exemplo', { senha: 'senha-do-bruno', fuso: 'America/Campo_Grande', matricula: '99902', modulos: [] });
    await f.a.ctx.setOffline(true); await f.decidir('r1', 'liberarRetido');
    await p.click('[data-aba="perfil"]'); await p.click('[data-acao="sair"]');
    await f.a.ctx.setOffline(false);
    await entrarCpf(p, formatado(bruno), 'senha-do-bruno'); await esperarTexto(p, 'Olá, Bruno'); await pausa(1500);
    afirmar(!f.decisoes.length, 'com outra pessoa conectada a decisão espera: ' + f.decisoes.join());
    await p.click('[data-aba="perfil"]'); await p.click('[data-acao="sair"]');
    await entrarCpf(p, formatado(f.x.cpf), 'senha-da-ana'); await pausa(2000);
    afirmar(f.decisoes.join() === 'liberarRetido r1', 'com quem decidiu conectado, sobe: ' + f.decisoes.join());
  };

TESTES.T145_veiculo_retido_fila_velha_pede_confirmacao = async function () {
    var f = await comFilaDeRetidos(), p = f.p;
    await f.a.ctx.setOffline(true); await f.decidir('r1', 'liberarRetido');
    await p.evaluate(function () { return retBanco.listar('envios').then(function (l) { l[0].quando = new Date(Date.now() - 25 * 36e5).toISOString(); return retBanco.gravar('envios', l[0]); }); });
    await f.a.ctx.setOffline(false); await pausa(2000);
    afirmar(!f.decisoes.length, 'com mais de 24 horas não sobe sozinha: ' + f.decisoes.join());
    await p.click('[data-acao="confirmarDecisao"]', { timeout: 5000 }); await p.waitForSelector('.ret-enviada');
    afirmar(f.decisoes.join() === 'liberarRetido r1', 'depois de confirmar, sobe');
  };

TESTES.T145_veiculo_retido_fila_recusa_do_servidor_nao_repete = async function () {
    var f = await comFilaDeRetidos(), p = f.p, base2 = f.S.responder, corpos = [], listas = 0, recusa = 'Depois da sua decisão este veículo foi mantido retido por outra pessoa.';
    f.S.responder = function (c) {
      if (c.acao === 'retidos') listas++;
      if (c.acao === 'liberarRetido') { corpos.push(c); return { ok: false, recusa: true, erro: recusa }; }
      return base2(c);
    };
    await f.a.ctx.setOffline(true); await f.decidir('r1', 'liberarRetido');
    var antes = new Date().toISOString(), listasAntes = listas;
    await pausa(1100); await f.a.ctx.setOffline(false); await p.waitForSelector('.ret-recusada'); await pausa(800);
    afirmar((await texto(p, '#corpo')).indexOf(recusa) >= 0, 'mostra a frase do servidor');
    afirmar(corpos[0].decididoEm <= antes && corpos[0].enviadoEm > antes && corpos[0].idRetencao === 'r1', 'vão a hora da decisão, a do envio e a retenção: ' + corpos[0].decididoEm + ' ' + corpos[0].enviadoEm);
    afirmar(listas > listasAntes, 'a lista é buscada de novo');
    await f.a.ctx.setOffline(true); await f.a.ctx.setOffline(false); await p.evaluate(function () { return retEnviar(); }); await pausa(800);
    afirmar(corpos.length === 1, 'não tenta de novo: ' + corpos.length);
    var guardado = await p.evaluate(function () { return retBanco.listar('envios').then(function (l) { return JSON.stringify(l); }); });
    afirmar(guardado.indexOf('base64') < 0, 'a recusada sai da fila sem levar a foto');
  };

TESTES.T145_veiculo_retido_fila_tirar_os_dados_com_envio_a_caminho = async function () {
    var f = await comFilaDeRetidos(), p = f.p, base2 = f.S.responder, avisos = [];
    p.on('dialog', function (d) { avisos.push(d.message()); });
    f.S.responder = function (c) { if (c.acao === 'liberarRetido') { f.decisoes.push(c.acao + ' ' + c.idRetencao); return { ok: false, erro: 'depois' }; } return base2(c); };
    await f.a.ctx.setOffline(true); await f.decidir('r1', 'liberarRetido'); await f.decidir('r2', 'liberarRetido');
    f.S.demora = 2500; await f.a.ctx.setOffline(false); await pausa(700);
    await p.click('[data-aba="perfil"]'); await p.click('[data-acao="esquecer"]');
    await esperarTexto(p, 'Seus dados saíram deste celular'); await pausa(4000);
    afirmar(/a outra.*apagada/.test(avisos.join(' ')), 'o aviso diz que a que espera é apagada: ' + avisos.join(' | '));
    var n = await p.evaluate(function () { return retBanco.listar('envios').then(function (l) { return (l || []).length; }); });
    afirmar(n === 0, 'a resposta que chegou depois não regrava a decisão: ' + n);
    f.S.demora = 0; await entrarCpf(p, formatado(f.x.cpf), 'senha-da-ana'); await pausa(2000);
    afirmar(f.decisoes.join() === 'liberarRetido r1', 'nada sobe quando a pessoa volta: ' + f.decisoes.join());
  };

TESTES.T145_veiculo_retido_fila_cada_tentativa_com_a_sua_hora = async function () {
    var f = await comFilaDeRetidos(), p = f.p, base2 = f.S.responder, corpos = [];
    f.S.responder = function (c) { if (c.acao === 'liberarRetido') { corpos.push(c); return corpos.length === 1 ? { ok: false, erro: 'depois' } : { ok: true }; } return base2(c); };
    await f.a.ctx.setOffline(true); await f.decidir('r1', 'liberarRetido');
    await pausa(1100); await f.a.ctx.setOffline(false); await pausa(1500);
    var entre = new Date().toISOString(); await pausa(1100);
    await p.evaluate(function () { return retEnviar(); }); await pausa(1500);
    afirmar(corpos.length === 2, 'duas tentativas: ' + corpos.length);
    afirmar(corpos[0].decididoEm === corpos[1].decididoEm && corpos[0].decididoEm < corpos[0].enviadoEm, 'a hora da decisão não muda: ' + corpos[0].decididoEm + ' ' + corpos[1].decididoEm);
    afirmar(corpos[0].enviadoEm < entre && corpos[1].enviadoEm > entre, 'cada tentativa leva a hora em que saiu: ' + corpos[0].enviadoEm + ' ' + corpos[1].enviadoEm);
  };

  /* Baixa das pendências (840): marca o que foi consertado; o que sobra avisa antes; sem lista, o campo nem vai. */
TESTES.T145_veiculo_retido_baixa_das_pendencias = async function () {
    var SEG = { modulo: 'SEGURANCA', nome: 'Segurança', url: SERVIDOR_EXEMPLO, perfil: 'INSPETOR', liberado: true };
    var S = novoServidor(), x = loginComAna({ modulos: [SEG] }), a = await abrir(x.L, { servidor: S }), p = a.page, decisoes = [], perguntas = [], aceita = false;
    var base = { base: 'Base Exemplo', itens: 'Item inventado', retidaEm: '2026-12-23T11:40:00.000Z', quem: '', rodouRetida: null, temFoto: false };
    var itens = [Object.assign({ id: 'r1', placa: 'AAA0A00', pendencias: [{ id: 'p1', item: 'Farol inventado' }, { id: 'p2', item: 'Extintor inventado' }] }, base), Object.assign({ id: 'r2', placa: 'AAA0A01' }, base)];
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'sg-ana', valeAte: new Date(Date.now() + 864e5).toISOString(), perfil: 'INSPETOR' };
      if (c.acao === 'retidos') return { ok: true, rodouConferido: true, itens: itens, provaNaBaixa: true, motivosDeManter: ['Outro'] };
      if (c.acao === 'liberarRetido') { decisoes.push(c); itens = itens.filter(function (i) { return i.id !== c.idRetencao; }); return { ok: true, recado: decisoes.length === 1 ? 'Recado inventado.' : '' }; }
      return { ok: true };
    };
    p.on('dialog', function (d) { perguntas.push(d.message()); return aceita ? d.accept() : d.dismiss(); });
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Você tem 2', '#janelaRetidos');
    await p.click('#janelaRetidos [data-acao="verRetidos"]'); await p.click('[data-acao="verRetido"][data-id="r1"]');
    await p.check('#retidoCiencia'); await p.fill('#retidoOs', 'OM-123'); await p.fill('#retidoMotivo', 'Conserto feito na oficina da base.');
    await p.check('[data-pendencia="p1"]');
    afirmar(await p.evaluate(function () { var l = document.querySelector('.app-pendencias .app-ciencia'), i = l.querySelector('input').getBoundingClientRect(), t = l.querySelector('span').getBoundingClientRect(); return t.left >= i.right && t.top < i.bottom; }), 'a caixa fica ao lado do nome do item');
    if (process.env.CAPTURA) await capturar(p, 'pendencias');
    await p.click('[data-acao="liberarRetido"]');
    afirmar(perguntas.length === 1 && /Extintor inventado/.test(perguntas[0]) && !/Farol/.test(perguntas[0]), 'avisa só o que ficou sem marcar: ' + perguntas);
    afirmar(decisoes.length === 0 && await p.isChecked('[data-pendencia="p1"]'), 'quem desiste não envia nada e não perde a marca');
    aceita = true; await p.click('[data-acao="liberarRetido"]'); await esperarTexto(p, 'liberado. Recado inventado.');
    afirmar(JSON.stringify(decisoes[0].pendenciasConsertadas) === '["p1"]', 'vão só os marcados: ' + JSON.stringify(decisoes[0]));
    await p.click('[data-acao="verRetido"][data-id="r2"]');
    afirmar(!(await p.$('.app-pendencias')), 'sem lista do servidor a tela fica como era');
    await p.check('#retidoCiencia'); await p.fill('#retidoOs', 'OM-124'); await p.fill('#retidoMotivo', 'Conserto feito na oficina da base.');
    await p.click('[data-acao="liberarRetido"]'); await esperarTexto(p, 'AAA0A01 liberado.');
    afirmar(!('pendenciasConsertadas' in decisoes[1]) && perguntas.length === 2, 'sem lista, o campo não vai e não há pergunta');
  };

  /* A lista pedida antes da decisão pode chegar depois dela (sinal fraco): não pode trazer de volta o veículo já liberado. */
TESTES.T145_veiculo_retido_lista_atrasada_nao_volta_com_o_liberado = async function () {
    var SEG = { modulo: 'SEGURANCA', nome: 'Segurança', url: SERVIDOR_EXEMPLO, perfil: 'INSPETOR', liberado: true };
    var S = novoServidor(), x = loginComAna({ modulos: [SEG] }), a = await abrir(x.L, { servidor: S }), p = a.page;
    var itens = [{ id: 'r1', placa: 'ABC1D23', base: 'Base Exemplo', itens: 'Pneu sem condição de uso', retidaEm: '2026-12-23T11:40:00.000Z', quem: '', rodouRetida: null, temFoto: false }];
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'sg-ana', valeAte: new Date(Date.now() + 864e5).toISOString(), perfil: 'INSPETOR' };
      if (c.acao === 'retidos') return { ok: true, rodouConferido: true, itens: itens };
      if (c.acao === 'liberarRetido') { itens = []; return { ok: true }; }
      return { ok: true };
    };
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Você tem 1 veículo retido', '#janelaRetidos');
    S.demora = 3000; // a busca que a lista faz ao abrir fica no caminho
    await p.click('#janelaRetidos [data-acao="verRetidos"]'); await esperarTexto(p, 'Veículos retidos (1)');
    await p.waitForTimeout(500); S.demora = 0;
    await p.click('[data-acao="verRetido"][data-id="r1"]');
    await p.check('#retidoCiencia'); await p.fill('#retidoMotivo', 'Pneu trocado na oficina da base.');
    await p.click('[data-acao="liberarRetido"]'); await esperarTexto(p, 'Veículo ABC1D23 liberado.');
    await p.waitForTimeout(3500);
    afirmar((await p.textContent('#corpo')).indexOf('Veículos retidos (0)') >= 0, 'o liberado não volta: ' + (await p.textContent('#corpo')));
  };

  /* Chave desligada no servidor: nada de janela, atalho nem título novo. E o colaborador sem a Frota nem pergunta. */
TESTES.T146_veiculo_retido_com_a_chave_desligada_nao_aparece = async function () {
    var SEG = { modulo: 'SEGURANCA', nome: 'Segurança', url: SERVIDOR_EXEMPLO, perfil: 'INSPETOR', liberado: true };
    var S = novoServidor(), x = loginComAna({ modulos: [SEG] }), a = await abrir(x.L, { servidor: S }), p = a.page, perguntas = 0;
    S.responder = function (c) {
      if (c.acao === 'sessaoDoNucleo') return { ok: true, sessao: 'sg-ana', valeAte: new Date(Date.now() + 864e5).toISOString(), perfil: 'INSPETOR' };
      if (c.acao === 'retidos') { perguntas++; return { ok: false, recusa: true, erro: 'A liberação de veículo pelo App ainda não está ligada.' }; }
      return { ok: true };
    };
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    await p.waitForTimeout(800);
    afirmar(perguntas === 1, 'perguntou uma vez: ' + perguntas);
    afirmar((await p.$('#janelaRetidos')) === null && (await p.$('#atalhoRetidos')) === null, 'chave desligada não aparece');
    await p.click('[data-aba="avisos"]'); await p.waitForTimeout(500);
    afirmar((await p.textContent('#corpo')).indexOf('Precisa de você') < 0, 'sem seção nova nos avisos');
    var S2 = novoServidor(), y = loginComAna({ modulos: [Object.assign({}, SEG, { perfil: 'COLABORADOR' })] }), b = await abrir(y.L, { servidor: S2 }), outras = 0;
    S2.responder = function (c) { if (c.acao === 'retidos') outras++; return { ok: true }; };
    await entrarCpf(b.page, formatado(y.cpf), 'senha-da-ana'); await esperarTexto(b.page, 'Acesso rápido'); await b.page.waitForTimeout(800);
    afirmar(outras === 0, 'o colaborador não pergunta pelos retidos');
  };

/* Carta 2627, leve 1: o voltar do celular no meio do relato não joga o texto fora. */
TESTES.T147_voltar_no_relato_nao_perde_o_texto = async function () {
    var x = loginComAna(), a = await abrir(x.L), p = a.page;
    x.L.relatoLigado = true;
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await p.waitForFunction(function () { return E.tela === 'inicio'; });
    await p.evaluate(function () { abrirRelato('inicio', {}); });
    await p.fill('#relatoTexto', 'A tela travou ao salvar.'); await p.click('[data-tipo="SUGESTAO"]');
    await p.goBack(); await p.waitForFunction(function () { return E.tela === 'inicio'; });
    await p.evaluate(function () { abrirRelato('inicio', {}); });
    afirmar(await p.inputValue('#relatoTexto') === 'A tela travou ao salvar.', 'o texto volta');
    afirmar(await p.getAttribute('[data-tipo="SUGESTAO"]', 'aria-pressed') === 'true', 'o tipo escolhido volta');
    // Quem sai e outra pessoa entra não herda o texto.
    await p.evaluate(function () { sair(); });
    afirmar(await p.evaluate(function () { return !E.relatoGuardado; }), 'ao sair o rascunho some');
  };

  /* Carta 2627, leve 2: escolha de lista, tipo marcado e foto também são preenchimento. */
TESTES.T148_voltar_com_so_escolha_ou_foto_pergunta = async function () {
    var POR = { modulo: 'FROTA', nome: 'Frota', url: SERVIDOR_EXEMPLO, perfil: 'VIGIA', liberado: true };
    var S = novoServidor(), x = loginComAna({ modulos: [POR] }), a = await abrir(x.L, { servidor: S }), p = a.page;
    S.responder = function (c) { return c.acao === 'sessaoDoNucleo' ? { ok: true, sessao: 'sp-1', valeAte: Date.now() + 6 * 36e5, matricula: '99901' } : { ok: true, total: 0, placas: [] }; };
    await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
    var casos = {
      'o tipo marcado': function () { return p.click('[data-tipo="Entrada"]'); },
      // O selectOption não gera toque "de gente": no celular a pessoa toca na lista antes.
      'a lista escolhida': async function () { await p.click('h1'); await p.selectOption('[data-campo="combustivel"]', 'Cheio'); },
      'a foto anexada': async function () {
        await p.click('h1'); await p.evaluate(function () { var i = document.createElement('img'); i.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='; document.getElementById('corpo').appendChild(i); });
      } };
    for (var nome of Object.keys(casos)) {
      await p.click('#atalhos [data-atalho="movimento"]'); await p.waitForURL(/\/blocos\/portaria\//); await esperarTexto(p, 'Entrada e saída');
      await casos[nome](); await p.goBack(); await p.waitForTimeout(500);
      afirmar(!!(await p.$('#casca-sair')), 'pergunta antes de sair: ' + nome);
      await p.click('[data-sair="sim"]'); await p.waitForURL(/index\.html$/); await esperarTexto(p, 'Acesso rápido');
    }
  };

/* 830: o documento e os laudos do carro. O servidor da Frota (mesmo endereço do login, /frota/api/app) é imitado; placas inventadas. */
var DOCS_830 = [
  { tipo: 'crlv', rotulo: 'CRLV 2026', validade: '2027-06-30', situacao: 'EM_DIA', versao: 'v1', temArquivo: true },
  { tipo: 'diel', rotulo: 'Laudo dielétrico', validade: '2027-03-15', situacao: 'EM_DIA', versao: 'v1', temArquivo: true },
  { tipo: 'mec', rotulo: 'Laudo mecânico', validade: null, situacao: 'SEM_REGISTRO', versao: 'v0', temArquivo: false },
  { tipo: 'acus', rotulo: 'Laudo acústico', validade: '2026-01-02', situacao: 'VENCIDO', versao: 'v1', temArquivo: true }];
function frota830(F) {
  return async function (ctx) {
    await ctx.route('https://login.teste.invalid/frota/api/app', function (r) {
      var c = JSON.parse(r.request().postData() || '{}'), resp;
      F.pedidos.push(c);
      if (F.desligado) resp = { ok: false, recusa: true, erro: 'Os documentos do carro não estão disponíveis no App.' };
      else if (c.acao === 'frota_listar_documentos_do_carro') resp = { ok: true, placa: c.placa || F.placa, origem: c.placa ? 'escolhido' : F.origem || 'hoje', conferidoEm: new Date().toISOString(), documentos: DOCS_830, carrosDaBase: [{ placa: 'TST1A23', tipo: 'Caminhonete' }, { placa: 'TST4B56', tipo: 'Caminhão cesto' }] };
      else resp = { ok: true, placa: c.placa, tipo: c.tipo, versao: 'v1', paginas: [c.tipo === 'diel' ? { mime: 'application/pdf', base64: Buffer.from('%PDF-1.4 inventado').toString('base64') } : { mime: 'image/png', base64: F.pagina }] };
      r.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(resp) }).catch(function () { });
    });
  };
}
async function paginaInventada830() {
  var ctx = await navegador.newContext({ viewport: { width: 600, height: 420 } }), p = await ctx.newPage();
  await p.setContent('<body style="font:22px monospace;padding:30px;background:#fff"><p>CERTIFICADO DE REGISTRO E<br>LICENCIAMENTO DE VEÍCULO</p><p>PLACA ...... TST1A23<br>EXERCÍCIO .. 2026<br>PROPRIETÁRIO EMPRESA DE EXEMPLO</p><p style="font:700 60px sans-serif;color:#c99">EXEMPLO</p></body>');
  var b = await p.screenshot(); await ctx.close(); return b.toString('base64');
}
async function foto830(p, nome) {
  if (!process.env.CAPTURAS) return;
  // Janela na altura da página: na captura de página inteira a barra de baixo, que é fixa, cobre o meio.
  await p.setViewportSize({ width: 375, height: 812 });
  var alto = await p.evaluate(function () { window.scrollTo(0, 0); return document.documentElement.scrollHeight; });
  await p.setViewportSize({ width: 375, height: Math.max(812, alto) });
  await p.screenshot({ path: path.join(process.env.CAPTURAS, '830_' + nome + '_375.png') });
  await p.setViewportSize({ width: 375, height: 812 });
}

TESTES.T149_documentos_do_carro_com_a_chave_desligada_nao_aparecem = async function () {
  var F = { pedidos: [], desligado: true }, x = loginComAna(), a = await abrir(x.L, { antes: frota830(F) }), p = a.page;
  await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await p.waitForFunction(function () { return E.tela === 'inicio' && DOC.conferidaEm === 0 && !DOC.fila; });
  await p.waitForTimeout(800);
  afirmar(F.pedidos.length >= 1, 'perguntou ao servidor');
  afirmar((await p.$('#cartaoCarro')) === null, 'chave desligada não aparece');
  await a.ctx.close();
};

TESTES.T150_documentos_do_carro_baixa_abre_sem_sinal_e_troca_de_carro = async function () {
  var F = { pedidos: [], placa: 'TST1A23', pagina: await paginaInventada830() }, x = loginComAna(), a = await abrir(x.L, { antes: frota830(F), largura: 375 }), p = a.page;
  await entrarCpf(p, formatado(x.cpf), 'senha-da-ana');
  await esperarTexto(p, 'No celular, abre sem internet');
  await foto830(p, '1_inicio');
  await p.click('#cartaoCarro'); await esperarTexto(p, 'Guardado neste celular');
  afirmar((await texto(p)).indexOf('baixado hoje às') >= 0, 'mostra a data em que baixou');
  var larga = await p.evaluate(function () { return document.documentElement.scrollWidth - document.documentElement.clientWidth; });
  afirmar(larga <= 0, 'passa da largura: ' + larga);
  await foto830(p, '2_lista');

  await a.ctx.setOffline(true); await p.evaluate(function () { window.dispatchEvent(new Event('offline')); });
  await p.click('[data-acao="abrirDocumento"][data-tipo="crlv"]'); await p.waitForSelector('img.app-documento-pagina');
  await p.waitForFunction(function () { var i = document.querySelector('img.app-documento-pagina'); return i.complete && i.naturalWidth > 0; });
  await foto830(p, '3_documento_sem_sinal');
  await p.goBack(); await esperarTexto(p, 'Guardado neste celular');
  await p.click('[data-acao="abrirDocumento"][data-tipo="diel"]'); await p.waitForSelector('#abrirPdf');
  afirmar((await p.getAttribute('#abrirPdf', 'href')).indexOf('blob:') === 0, 'o PDF abre do que está no celular');
  await p.click('[data-acao="fecharDocumento"]');
  await p.click('[data-acao="abrirDocumento"][data-tipo="acus"]'); await p.waitForSelector('img.app-documento-pagina');
  afirmar((await texto(p, '#tarja')).indexOf('VENCIDO em 02/01/2026') >= 0, 'o vencido abre com a tarja');
  await p.waitForFunction(function () { var i = document.querySelector('img.app-documento-pagina'); return i.complete && i.naturalWidth > 0; });
  await foto830(p, '6_vencido');
  await p.click('[data-acao="fecharDocumento"]');
  await p.click('[data-acao="outroCarro"]'); await p.fill('#placaDoCarro', 'TST4');
  await foto830(p, '4_outro_carro_sem_sinal');

  F.placa = 'TST4B56'; F.origem = 'ontem';
  await a.ctx.setOffline(false); await p.evaluate(function () { window.dispatchEvent(new Event('online')); });
  await esperarTexto(p, 'saíram deste celular');
  await p.waitForFunction(function () { return !Object.keys(DOC.baixando).length && Object.keys(DOC.rec.copias).length === 3; });
  afirmar(await p.evaluate(function () { return docBanco.listar('copias').then(function (l) { return l.length === 3 && l.every(function (c) { return c.id.indexOf('|TST4B56|') > 0; }); }); }), 'só ficam os do carro novo');
  await foto830(p, '5_trocou_de_carro');
  await p.click('[data-acao="outroCarro"]'); await p.fill('#placaDoCarro', 'TST1');
  await p.click('[data-acao="escolherCarro"][data-placa="TST1A23"]'); await esperarTexto(p, 'Você escolheu este carro às');
  await p.waitForFunction(function () { return !Object.keys(DOC.baixando).length && Object.keys(DOC.rec.copias).length === 3; });
  afirmar((await p.$('#carroDeOntem')) === null && (await p.$('#carroMudou')) === null, 'quem escolheu não vê carro de ontem');
  await foto830(p, '7_escolheu');

  await p.click('[data-aba="perfil"]'); p.on('dialog', function (d) { d.accept(); });
  await p.click('[data-acao="esquecer"]'); await esperarTexto(p, 'Seus dados saíram deste celular');
  afirmar(await p.evaluate(function () { return Promise.all([docBanco.listar('copias'), docBanco.listar('carros')]).then(function (v) { return v[0].length + v[1].length === 0; }); }), 'tirar os dados apaga os documentos');
  await a.ctx.close();
};

/* ---------- a virada do ano (31/12/2026 para 01/01/2027) ---------- */
TESTES.T151_virada_a_semana_da_agenda_que_comeca_em_dezembro = async function () {
  var x = loginComAna(); x.L.hoje = '2026-12-31';
  var a = await abrir(x.L, { largura: 360, relogio: '2026-12-31T12:00:00-03:00' }), p = a.page;
  x.L.hojeAgenda = '2026-12-31';
  x.L.agendaItens = [{ id: 'T1', data: '2027-01-01', hora: '', tipo: 'TAREFA', titulo: 'Tarefa de janeiro', feita: false }];
  await entrarCpf(p, x.cpf, 'senha-da-ana'); await esperarTexto(p, 'Olá, Ana');
  await p.click('[data-aba="agenda"]'); await p.waitForSelector('.n-ag-faixa');
  await p.click('.n-ag-fdia[data-iso="2027-01-01"]'); await esperarTexto(p, 'Tarefa de janeiro');
  var titulo = await texto(p, '#agTitulo');
  afirmar(titulo === '27 de dezembro de 2026 a 2 de janeiro de 2027', 'o título da semana que atravessa o ano: ' + titulo);
  afirmar(await p.evaluate(function () { return document.documentElement.scrollWidth; }) <= 360, 'o título passa da largura do celular');
  await p.click('[data-acao="agProx"]'); await esperarTexto(p, '3 a 9 de janeiro de 2027');
  await p.evaluate(function () { agIrPara('2027-01-31'); }); await esperarTexto(p, '31 de janeiro a 6 de fevereiro de 2027');
  await a.ctx.close();
};

TESTES.T152_virada_o_cartao_do_Inicio_nao_mostra_o_hoje_de_ontem = async function () {
  var SEG = { modulo: 'SEGURANCA', nome: 'Segurança', url: SERVIDOR_EXEMPLO, perfil: 'COLABORADOR', liberado: true };
  var x = loginComAna({ modulos: [SEG], fuso: 'America/Sao_Paulo' }); x.L.hoje = '2026-12-31';
  var a = await abrir(x.L, { relogio: '2026-12-31T22:00:00-03:00' }), p = a.page;
  await entrarCpf(p, x.cpf, 'senha-da-ana'); await esperarTexto(p, 'Acesso rápido');
  // O que o bloco mandou às 22h de 31/12 (em UTC já é 01/01).
  await p.evaluate(function () {
    E.resumos = { seguranca: { 99901: { itens: { inicio: { linha: '1 de 1 hoje · 2 vencida(s)', progresso: 1 } }, em: new Date().toISOString() } } };
    desenhar(); return cascaGravar('resumos', E.resumos);
  });
  var cartao = '[data-atalho="inicio"][data-bloco="seguranca"]';
  afirmar((await texto(p, cartao)).indexOf('1 de 1 hoje · 2 vencida(s)') >= 0, 'no mesmo dia o cartão mostra o que o bloco mandou: ' + await texto(p, cartao));
  await p.clock.setSystemTime(new Date('2027-01-01T07:00:00-03:00'));
  await p.reload(); await p.waitForSelector('#senha');
  if (await p.$('#cpf')) await p.fill('#cpf', x.cpf);
  await p.fill('#senha', 'senha-da-ana'); await p.keyboard.press('Enter');
  await p.waitForSelector(cartao);
  var texto1 = await texto(p, cartao);
  afirmar(texto1.indexOf('hoje') < 0 && !(await p.$(cartao + ' .app-atalho-barra')), 'o "1 de 1 hoje" é de ontem: ' + texto1);
  afirmar(texto1.indexOf('2 vencida(s)') >= 0, 'o que não é do dia continua: ' + texto1);
  await a.ctx.close();
};

/* ---------- 840: a foto da correção ----------
   O servidor das Notificações (mesmo endereço do login, /notificacoes/api/app) é imitado. Itens e veículos inventados. */
function itens840() {
  var item = function (id, titulo, situacao, prazo, o) { return Object.assign({ id: id, titulo: titulo, oQueFazer: 'Corrigir e fotografar.', prazo: prazo, situacao: situacao, motivoDaDevolucao: '', veiculo: 'Veículo 1234', fotosEnviadas: 0, podeEnviar: situacao !== 'concluido' }, o || {}); };
  return [item('it-1', 'Extintor sem lacre', 'aberto', '2020-01-05'), item('it-2', 'Cone quebrado', 'devolvido', '2099-01-05', { motivoDaDevolucao: 'a foto saiu escura' }),
    item('it-3', 'Placa de obra', 'para_conferir', '2020-01-05'), item('it-4', 'Fita zebrada', 'concluido', '2020-01-05')];
}
function notificacoes840(N) {
  return async function (ctx) {
    await ctx.route('https://login.teste.invalid/notificacoes/api/app', function (r) {
      var c = JSON.parse(r.request().postData() || '{}'), resp;
      N.pedidos.push(c);
      if (N.desligado) resp = { ok: false, recusa: true, erro: 'Os itens ainda não estão disponíveis no App.' };
      else if (c.acao === 'notificacoes_meus_itens') resp = c.item ? { ok: false, recusa: true, permanente: true, erro: 'Este item não está no seu nome.' } : { ok: true, conferidoEm: new Date().toISOString(), itens: N.itens };
      else if (N.recusar) resp = { ok: false, recusa: true, permanente: true, erro: 'Este item já foi encerrado e não recebe mais prova.' };
      else {
        if (c.ultima) N.itens.forEach(function (i) { if (i.id === c.item) i.situacao = 'para_conferir'; });
        resp = { ok: true, situacao: c.ultima ? 'para_conferir' : 'aberto' };
      }
      r.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(resp) }).catch(function () { });
    });
  };
}
async function foto840(p, nome) {
  if (!process.env.CAPTURAS) return;
  await p.setViewportSize({ width: 375, height: 812 });
  var alto = await p.evaluate(function () { window.scrollTo(0, 0); return document.documentElement.scrollHeight; });
  await p.setViewportSize({ width: 375, height: Math.max(812, alto) });
  await p.screenshot({ path: path.join(process.env.CAPTURAS, 'app_tela_' + nome + '_375.png') });
  await p.setViewportSize({ width: 375, height: 812 });
}
async function escolherFoto840(p) {
  var ctx = await navegador.newContext({ viewport: { width: 1800, height: 1300 } }), q = await ctx.newPage();
  await q.setContent('<body style="margin:0;font:90px sans-serif;background:linear-gradient(45deg,#789,#edc)"><p style="padding:60px">FOTO INVENTADA</p>');
  var b = await q.screenshot(); await ctx.close();
  await p.setInputFiles('#corFoto', { name: 'foto.png', mimeType: 'image/png', buffer: b });
  await p.waitForSelector('#corFotoVista');
}
function semLargura840(p) { return p.evaluate(function () { return document.documentElement.scrollWidth - document.documentElement.clientWidth; }); }
var enviosDe840 = function (N) { return N.pedidos.filter(function (c) { return c.acao === 'notificacoes_enviar_prova'; }); };

TESTES.T160_correcao_com_a_chave_desligada_nada_aparece = async function () {
  var N = { pedidos: [], desligado: true }, x = loginComAna(), a = await abrir(x.L, { antes: notificacoes840(N) }), p = a.page;
  await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await p.waitForFunction(function () { return E.tela === 'inicio' && COR.de && !COR.fila; });
  await p.waitForTimeout(800);
  afirmar(N.pedidos.length >= 1, 'perguntou ao servidor');
  afirmar((await p.$('#cartaoCorrecoes')) === null, 'chave desligada não aparece');
  await a.ctx.close();
};

TESTES.T161_correcao_lista_foto_sem_sinal_e_envio_depois = async function () {
  var N = { pedidos: [], itens: itens840() }, x = loginComAna(), a = await abrir(x.L, { antes: notificacoes840(N), largura: 375 }), p = a.page;
  await entrarCpf(p, formatado(x.cpf), 'senha-da-ana');
  await p.waitForSelector('#cartaoCorrecoes');
  var cartao = await texto(p, '#cartaoCorrecoes');
  afirmar(cartao.indexOf('2 itens') >= 0 && cartao.indexOf('1 vencido') >= 0, 'o cartão conta o que falta e o vencido: ' + cartao);
  await foto840(p, '1_inicio');
  await p.click('#cartaoCorrecoes'); await esperarTexto(p, 'Extintor sem lacre');
  var selos = await p.$$eval('.app-correcao .selo', function (l) { return l.map(function (s) { return s.textContent + ':' + s.className.replace('selo ', ''); }); });
  afirmar(selos.join(',') === 'Vencido:atraso,Aberto:app-azul,Devolvido:andando,Para conferir:andando,Concluído:feito', 'as situações com cor e nome: ' + selos.join(','));
  afirmar(await semLargura840(p) <= 0, 'a lista passa da largura');
  await foto840(p, '2_lista');

  await p.click('.app-correcao[data-id="it-1"]'); await p.waitForSelector('#corFoto', { state: 'attached' });
  afirmar(await p.isDisabled('[data-acao="corEnviar"]') && await p.isDisabled('[data-acao="corMaisUma"]'), 'sem foto, o botão não acende');
  await a.ctx.setOffline(true); await p.evaluate(function () { window.dispatchEvent(new Event('offline')); });
  await escolherFoto840(p);
  afirmar(!(await p.isDisabled('[data-acao="corEnviar"]')), 'com foto, o botão acende');
  await p.fill('#corObs', 'lacre novo');
  await foto840(p, '3_item');
  var antes = await p.evaluate(function () { return Date.now(); });
  await p.click('[data-acao="corEnviar"]'); await esperarTexto(p, 'guardada neste celular');
  afirmar((await p.$('#corFoto')) === null, 'com a última foto na fila, não há o que tirar de novo');
  afirmar(enviosDe840(N).length === 0, 'sem sinal nada sobe');
  afirmar((await p.textContent('#bolinhaEnvio')) === '1', 'o Envio conta a foto');
  await foto840(p, '4_sem_sinal');
  await p.click('[data-aba="envio"]'); await esperarTexto(p, 'Fotos de correção');
  await p.waitForTimeout(1500);
  var depois = await p.evaluate(function () { return Date.now(); });

  await a.ctx.setOffline(false); await p.evaluate(function () { window.dispatchEvent(new Event('online')); });
  await p.waitForFunction(function () { return COR.envios.length === 0 && !COR.enviando; });
  var e = enviosDe840(N);
  afirmar(e.length === 1, 'subiu uma vez: ' + e.length);
  afirmar(e[0].item === 'it-1' && e[0].ultima === true && e[0].observacao === 'lacre novo' && e[0].sessao && /^[0-9a-f-]{36}$/.test(e[0].envio), 'o pedido do contrato');
  var hora = Date.parse(e[0].horaDoAparelho);
  afirmar(hora >= antes - 1000 && hora < depois - 1000, 'vai a hora em que a foto foi guardada, e não a do envio');
  var bytes = Buffer.from(e[0].foto.base64, 'base64');
  afirmar(e[0].foto.mime === 'image/jpeg' && bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes.length <= 400 * 1024, 'JPEG de até 400 KB: ' + bytes.length);
  await p.click('[data-aba="inicio"]'); await p.waitForFunction(function () { var c = document.querySelector('#cartaoCorrecoes'); return c && c.textContent.indexOf('1 item') >= 0; });
  await a.ctx.close();
};

TESTES.T162_correcao_pelo_link_recusa_e_tirar_os_dados = async function () {
  var N = { pedidos: [], itens: itens840(), recusar: true }, x = loginComAna(), a = await abrir(x.L, { antes: notificacoes840(N), largura: 375 }), p = a.page;
  await p.goto(p.url().split('?')[0] + '?item=it-2&veiculo=abc'); await p.waitForSelector('#senha');
  afirmar(p.url().indexOf('item=') < 0 && p.url().indexOf('veiculo=') < 0, 'o endereço fica limpo: ' + p.url());
  await entrarCpf(p, formatado(x.cpf), 'senha-da-ana');
  await esperarTexto(p, 'Devolvido: a foto saiu escura');
  afirmar((await texto(p, 'h1')) === 'Cone quebrado', 'abre o item do link depois da entrada');
  await escolherFoto840(p);
  await p.click('[data-acao="corMaisUma"]'); await esperarTexto(p, 'não foi aceita: Este item já foi encerrado');
  await foto840(p, '5_recusada');
  var n = enviosDe840(N).length;
  await p.evaluate(function () { return prepararCorrecoes(true); });
  afirmar(enviosDe840(N).length === n, 'recusa definitiva não tenta de novo');

  var perguntas = [];
  p.on('dialog', function (d) { perguntas.push(d.message()); if (perguntas.length === 1) d.dismiss(); else d.accept(); });
  await p.click('[data-aba="perfil"]'); await p.click('[data-acao="esquecer"]');
  await p.waitForTimeout(500);
  afirmar(perguntas[0].indexOf('1 foto de correção') >= 0 && (await p.evaluate(function () { return !!E.atual; })), 'avisa da foto, e quem desiste fica');
  await p.click('[data-acao="esquecer"]'); await esperarTexto(p, 'Seus dados saíram deste celular');
  afirmar(await p.evaluate(function () { return Promise.all([corBanco.listar('envios'), corBanco.listar('listas')]).then(function (v) { return v[0].length + v[1].length === 0; }); }), 'tirar os dados apaga a lista e as fotos');

  await p.goto(p.url().split('?')[0] + '?item=de-outra-pessoa'); await p.waitForSelector('#senha');
  await entrarCpf(p, formatado(x.cpf), 'senha-da-ana');
  await esperarTexto(p, 'Este item não está no seu nome.');
  await a.ctx.close();
};

TESTES.T163_correcao_foto_recusada_segura_as_seguintes_e_envio_repete = async function () {
  var N = { pedidos: [], itens: itens840(), recusar: true }, x = loginComAna(), a = await abrir(x.L, { antes: notificacoes840(N), largura: 375 }), p = a.page;
  await entrarCpf(p, formatado(x.cpf), 'senha-da-ana'); await p.waitForSelector('#cartaoCorrecoes');
  await p.click('#cartaoCorrecoes'); await p.click('.app-correcao[data-id="it-2"]'); await p.waitForSelector('#corFoto', { state: 'attached' });
  await escolherFoto840(p); await p.click('[data-acao="corMaisUma"]'); await esperarTexto(p, 'não foi aceita');
  var n = enviosDe840(N).length;
  N.recusar = false;
  await escolherFoto840(p); await p.click('[data-acao="corEnviar"]'); await esperarTexto(p, 'Sobe depois que você apagar');
  await p.waitForTimeout(800);
  afirmar(enviosDe840(N).length === n, 'a última não sobe na frente da recusada');
  p.on('dialog', function (d) { d.accept(); });
  await p.click('[data-acao="apagarEnvio"]'); await p.waitForFunction(function () { return COR.envios.length === 0 && !COR.enviando; });
  afirmar(enviosDe840(N).length === n + 1, 'apagada a recusada, a última sobe');
  // Pedido de envio durante outro envio: roda de novo no fim.
  afirmar(await p.evaluate(function () { COR.enviando = Promise.resolve(); corEnviar(); var r = COR.repetir; COR.enviando = null; COR.repetir = false; return r; }), 'marca para repetir');
  await a.ctx.close();
};

var ESPERANDO = { T19_nenhum_texto_no_vermelho_da_marca: 'o texto vermelho da folha do Núcleo em --vermelho-forte' };

(async function () {
  var so = process.argv.indexOf('--so') >= 0 ? process.argv[process.argv.indexOf('--so') + 1] : null;
  site = await servir(); base = 'http://127.0.0.1:' + site.address().port;
  navegador = await pw.chromium.launch();
  var falhas = 0, nomes = Object.keys(TESTES).filter(function (n) { return !so || n.indexOf(so) === 0; });
  for (var n of nomes) {
    var t0 = Date.now();
    try {
      // Um teste que trava falha em 2 minutos, em vez de segurar a bateria.
      await Promise.race([TESTES[n](), new Promise(function (_, falha) { setTimeout(function () { falha(new Error('passou de 2 minutos')); }, 120000).unref(); })]);
      if (ESPERANDO[n]) { falhas++; console.log('  FALHA ' + n + ': passou, e está na lista de espera (' + ESPERANDO[n] + '). Tire da lista ESPERANDO.'); }
      else console.log('  ok    ' + n + ' (' + (Date.now() - t0) + ' ms)');
    } catch (e) {
      var msg = (e && e.message || String(e)).split('\n')[0];
      if (ESPERANDO[n]) console.log('  espera ' + n + ' (' + ESPERANDO[n] + '): ' + msg.slice(0, 160));
      else { falhas++; console.log('  FALHA ' + n + ': ' + msg); }
    }
  }
  await navegador.close();
  SERVIDORES.forEach(function (x) { try { x.closeAllConnections(); x.close(); } catch (e) { } });
  fs.rmSync(RAIZ, { recursive: true, force: true });
  console.log(falhas ? '\n' + falhas + ' de ' + nomes.length + ' falharam.' : '\nTodos os ' + nomes.length + ' passaram.');
  process.exitCode = falhas ? 1 : 0;
})();

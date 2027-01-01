/* app.js — a casca do App Compel (21/10/2026).
 *
 * O que a casca faz (FRONTEIRA_APP_COMPEL §2): a entrada (CPF e a senha do Portal, pelo login do Núcleo), o Início com
 * os módulos que a pessoa tem, os Avisos (as comunicações do Núcleo), o Envio (a fila dos blocos) e o Perfil, com o
 * "trocar de pessoa" do celular da equipe. As telas de cada bloco não são daqui; o que a casca dá a elas está em
 * servicos.js e casca.js.
 *
 * TRÊS REGRAS QUE ESTE ARQUIVO NÃO QUEBRA
 *  1. O CPF nunca fica guardado no celular nem aparece em tela. Ele é digitado, vai ao login e sai da memória. Quem já
 *     entrou neste celular é achado por um resumo do CPF (PBKDF2 com uma chave sorteada no próprio aparelho), que não
 *     volta a ser CPF sem uma conta de força bruta cara.
 *  2. O único endereço escrito no app é o do login, em config/login.js. Nenhuma resposta, link ou configuração troca
 *     esse endereço (carta nº 8 do Núcleo, 19/10/2026). O servidor de um bloco chega pelo login, com a senha conferida,
 *     e só recebe a fila depois de conferido pelo resumo que o bloco publicou (servicos.js).
 *  3. O token do Núcleo é pedido no toque e nunca guardado (FRONTEIRA §2.1, regra 2). O que fica guardado é a sessão
 *     do aparelho (30 dias), que só vale para pedir o token, os avisos e a entrada do dia.
 *
 * A ENTRADA DO DIA (decisão do Dalton, 19/10/2026, 19:52: "a pessoa entra no app todo dia")
 *  - com sinal: o login do Núcleo confere a senha e devolve a regra da entrada (até o fim do dia, no fuso da base);
 *  - sem sinal: entra quem já entrou com sinal neste celular, conferido pelo verificador da senha guardado aqui (a
 *    conta é PBKDF2; a senha nunca é guardada). A mesma regra do fim do dia vale com e sem sinal;
 *  - "o login não respondeu" (respondeu:false, ou falha de rede) é tratado como sem sinal: nunca vira "senha errada".
 */
'use strict';

// A versão, o banco da casca, o fuso e a conversa com o login moram em servicos.js e casca.js, que as telas dos blocos
// também carregam: a resposta para "a entrada de hoje vale?" tem de ser a mesma na casca e no bloco.
var DIAS_DOS_AVISOS = 30;                         // FRONTEIRA §2.1: os Avisos mostram 30 dias, pela data de cada um
var VOLTAS_DA_CHAVE_DO_CPF = 20000;               // o resumo do CPF: lento o bastante para não se adivinhar os 10^9 CPFs possíveis
// Só para o caso de a resposta do login vir sem os parâmetros: o valor que vale é o do Núcleo, que vem na resposta.
var PARAMETROS_DE_RESERVA = { errosAteTravar: 5, minutosDeTrava: 30, diasSemSinal: 7 };

var E = {
  tela: 'abrindo',
  aparelho: null,      // { id, chave }: sorteados uma vez neste celular
  pessoas: {},         // resumo do CPF -> o que fica guardado de quem já entrou aqui (sem CPF, sem senha)
  atual: null,         // { chave, dia }: quem está no celular e o dia (no fuso dela) em que entrou
  escolhida: null,     // na tela de entrada: a pessoa tocada na lista de "já entraram neste celular"
  erro: '', ok: '',
  matricula: null,     // { valor } enquanto o campo da matrícula está à vista na tela de entrada (tela única, 1.15.0)
  confirmaEmail: false, // 823: com a chave do login ligada, o primeiro acesso não pede o e-mail
  pedeMatricula: null, // true | false | null: a última resposta do loginPedeMatricula (guardada, vale sem sinal); null = não sei
  cpfLevar: '',        // o CPF que acompanha quem vai criar a senha (semSenha), para não digitar de novo
  memoria: null,       // { cpf?, chave?, senha }: só durante a troca de senha obrigatória; nunca vai ao disco
  avisos: null,        // { lista, quando } | { erro }
  ajuda: false,
  ocupado: false,
  envio: {},          // id do bloco -> { pendentes, estado, acordadas, enviando }: o que a tela de Envio mostra
  relato: null,        // { texto, foto, de, tipo }: o relato do "!" sendo escrito; só na memória, nunca vai ao disco
  relatoLigado: false  // o login já recebe relato (ver buscarAvisos)
};

/* ---------- os últimos erros, para o relato do "!" ----------
   O relato leva sozinho a tela, a versão, a hora e os últimos erros (decisão do Dalton e do Suporte, 25 e 26/10/2026).
   Guarda só a mensagem, curta, e o que tem forma de CPF sai antes: o relato vai para uma planilha que outras pessoas
   leem. Fica só na memória: some quando o app fecha. */
var ERROS_GUARDADOS = 5, ultimosErros = [];
function guardarErro(m) {
  var t = String(m || '').replace(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/g, '[cpf]').slice(0, 200);
  if (!t) return;
  ultimosErros.push(new Date().toISOString().slice(11, 19) + ' ' + t);
  if (ultimosErros.length > ERROS_GUARDADOS) ultimosErros.shift();
}
window.addEventListener('error', function (e) { guardarErro(e && (e.message || (e.error && e.error.message))); });
window.addEventListener('unhandledrejection', function (e) { var r = e && e.reason; guardarErro(r && (r.message || r.msg) || String(r)); });

/* ---------- utilidades ---------- */
function $(id) { return document.getElementById(id); }
function esc(t) { return String(t === null || t === undefined ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function sorteio(n) { return cascaHex(crypto.getRandomValues(new Uint8Array(n))); }
function soDigitos(t) { return String(t || '').replace(/\D/g, ''); }
function brDe(iso) { return iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : ''; }
function primeiroNome(n) { return String(n || '').trim().split(/\s+/)[0] || ''; }
function comSinal() { return navigator.onLine !== false; }

function cpfValido(onze) {
  if (!/^\d{11}$/.test(onze) || /^(\d)\1{10}$/.test(onze)) return false;
  var d = onze.split('').map(Number);
  for (var t = 9; t <= 10; t++) {
    var soma = 0;
    for (var i = 0; i < t; i++) soma += d[i] * (t + 1 - i);
    if ((soma * 10) % 11 % 10 !== d[t]) return false;
  }
  return true;
}
// A máscara do campo: só para ler melhor enquanto digita. O valor que vale é o de 11 algarismos.
function mascaraDoCpf(t) {
  var d = soDigitos(t).slice(0, 11);
  return d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1-$2');
}

function diasEntre(isoA, isoB) { return Math.round((Date.parse(isoB + 'T12:00:00Z') - Date.parse(isoA + 'T12:00:00Z')) / 86400000); }

/* ---------- o que fica guardado no celular (o banco da casca, em servicos.js) ---------- */
var lerKv = cascaLer, gravarKv = cascaGravar;
function gravarPessoas() { return gravarKv('pessoas', E.pessoas); }
function gravarAtual() { return gravarKv('atual', E.atual); }

/* ---------- as contas (WebCrypto) ---------- */
function pbkdf2(segredo, sal, voltas) {
  var t = new TextEncoder();
  return crypto.subtle.importKey('raw', t.encode(segredo), 'PBKDF2', false, ['deriveBits'])
    .then(function (k) { return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: t.encode(sal), iterations: voltas }, k, 256); })
    .then(cascaHex);
}
function chaveDoCpf(cpf) { return pbkdf2(cpf, E.aparelho.chave, VOLTAS_DA_CHAVE_DO_CPF); }
/* O verificador: o algoritmo e as voltas vêm do login (carta nº 9 do Núcleo: só "algo" e "rodadas"); o sal é sorteado
   aqui, por pessoa, e o sal da identidade nunca sai da CENTRAL. A casca só sabe fazer PBKDF2-SHA256: com outro
   algoritmo, ela não guarda nada, e a pessoa só entra com sinal até a casca aprender. */
function verificadorSuportado(v) { return !!(v && /pbkdf2/i.test(String(v.algo || '')) && /sha-?256/i.test(String(v.algo || '')) && +v.rodadas >= 1000); }

/* ---------- a conversa com o login do Núcleo (casca.js) ---------- */
var enderecoDoLogin = cascaEnderecoDoLogin, postarAoLogin = cascaPostarAoLogin;
function dadosDoAparelho() { return { id: E.aparelho.id, descricao: String(navigator.userAgent || '').slice(0, 160) }; }

/* ---------- quem já entrou neste celular ---------- */
function parametrosDe(p) { var r = {}; Object.keys(PARAMETROS_DE_RESERVA).forEach(function (k) { r[k] = p && p.parametros && +p.parametros[k] > 0 ? +p.parametros[k] : PARAMETROS_DE_RESERVA[k]; }); return r; }
function pessoaAtual() { return E.atual && E.pessoas[E.atual.chave] || null; }
function entradaValeHoje() { return cascaEntradaVale(E.atual, E.pessoas); }

/* A resposta boa do login vira o que fica guardado. Recebe a chave já calculada (pelo CPF ou pela pessoa escolhida). */
function guardarEntrada(chave, r, senha) {
  var antes = E.pessoas[chave] || {};
  var p = {
    nome: r.pessoa && r.pessoa.nome || antes.nome || '',
    nomeCompleto: r.pessoa && r.pessoa.nomeCompleto || '',
    matricula: r.pessoa && r.pessoa.matricula || '',
    funcao: r.pessoa && r.pessoa.funcao || '',
    lotacao: r.pessoa && r.pessoa.lotacao || '',
    bases: r.bases || [],
    modulos: r.modulos || [],
    sessao: r.aparelho && r.aparelho.sessao || '',
    sessaoAte: r.aparelho && r.aparelho.validaAte || '',
    entrada: r.entrada || { ate: 'fimDoDia', fuso: FUSO_PADRAO },
    parametros: r.parametros || null,
    ultimoContato: new Date().toISOString(),
    vistoAvisos: antes.vistoAvisos || '',
    erros: 0, travadoAte: ''
  };
  var feito = verificadorSuportado(r.verificador)
    ? (function () { var sal = sorteio(16); return pbkdf2(senha, sal, +r.verificador.rodadas).then(function (h) { p.verif = { algo: r.verificador.algo, rodadas: +r.verificador.rodadas, sal: sal, hash: h }; }); })()
    : Promise.resolve();
  return feito.then(function () {
    E.pessoas[chave] = p;
    E.atual = { chave: chave, dia: diaNoFuso(new Date(), fusoDe(p)) };
    // O endereço de cada módulo fica guardado para a fila dos blocos, que envia sem a pessoa na tela e sem sinal na
    // hora de guardar. Ele chegou com a senha conferida, e é conferido de novo pelo resumo antes de cada envio.
    return Promise.all([gravarPessoas(), gravarAtual(), cascaGuardarEnderecos(p.modulos), cascaMudarSaida(p.matricula, null)]).then(lerBlocosUsaveis);
  });
}

/* ---------- a entrada ---------- */
function mostrarErro(t) { guardarErro((CODIGOS[E.tela] || E.tela) + ': ' + t); E.erro = t; E.ok = ''; E.ocupado = false; desenhar(); }

/* Sem sinal (ou o login sem responder): só o verificador guardado decide. A trava conta os erros sem sinal, com o
   número e o tempo que o Núcleo mandou na última entrada com sinal. */
function entrarSemSinal(chave, senha, motivo) {
  var p = E.pessoas[chave];
  var aviso = motivo || 'Sem sinal.';
  if (!p || !p.verif) return mostrarErro(aviso + ' A primeira entrada de cada pessoa neste celular precisa de sinal.');
  var par = parametrosDe(p);
  if (p.travadoAte && Date.parse(p.travadoAte) > Date.now()) return mostrarErro('Muitas senhas erradas sem sinal. Espere até ' + new Date(p.travadoAte).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + ' ou entre com sinal.');
  var hoje = new Date().toISOString().slice(0, 10), ultimo = String(p.ultimoContato || '').slice(0, 10);
  if (!ultimo || diasEntre(ultimo, hoje) > par.diasSemSinal) return mostrarErro(aviso + ' Faz mais de ' + par.diasSemSinal + ' dias que este celular não fala com o login: entre com sinal uma vez.');
  return pbkdf2(senha, p.verif.sal, p.verif.rodadas).then(function (h) {
    if (h !== p.verif.hash) {
      p.erros = (p.erros || 0) + 1;
      if (p.erros >= par.errosAteTravar) { p.travadoAte = new Date(Date.now() + par.minutosDeTrava * 60000).toISOString(); p.erros = 0; }
      return gravarPessoas().then(function () { mostrarErro(p.travadoAte && Date.parse(p.travadoAte) > Date.now() ? 'Senha errada. Muitas tentativas sem sinal: espere ' + par.minutosDeTrava + ' minutos ou entre com sinal.' : 'Senha errada (' + p.erros + ' de ' + par.errosAteTravar + ', sem sinal).'); });
    }
    p.erros = 0; p.travadoAte = '';
    E.atual = { chave: chave, dia: diaNoFuso(new Date(), fusoDe(p)) };
    return Promise.all([gravarPessoas(), gravarAtual()]).then(function () { irPara('inicio', 'Entrou sem sinal, com a senha conferida neste celular.'); });
  });
}

/* O que fazer com a resposta do login, venha ela do "entrar", do primeiro acesso ou da troca de senha. */
function tratarResposta(r, chave, senha, credencial, corpo) {
  /* A matrícula na MESMA tela da entrada (casca 1.15.0, 06/11/2026; pedido do Dalton depois de ver o Portal: "o campo
     seguinte aparece embaixo e a janela cresce, em vez de trocar de tela"; Interface nº 4). O contrato é o do Núcleo
     (carta nº 26, 04/11): sem matrícula onde ela é exigida o login devolve { ok:false, pedirMatricula:true } SEM gastar
     tentativa; errada devolve { ok:false, erro, restantes } e gasta uma; certa de quem ainda não tem senha devolve
     { semSenha:true, pedirMatricula:true }. A forma antiga { etapa:'MATRICULA' } segue aceita, por tolerância.
     Diferença do Portal: o app não consulta o CPF antes (um pedido só), então o campo só aparece depois do primeiro
     "Entrar", porque só o servidor sabe se a pessoa tem matrícula. */
  var pede = r && corpo && (r.pedirMatricula === true || r.etapa === 'MATRICULA');
  if (pede && r.semSenha && corpo.matricula) {
    // Matrícula certa, mas a pessoa ainda não tem senha: vai criar a dela, com a matrícula já no campo e o mesmo CPF.
    E.matricula = { valor: corpo.matricula }; E.cpfLevar = corpo.cpf || '';
    E.tela = 'primeiro';
    return mostrarErro('Você ainda não tem senha. Crie a sua aqui.');
  }
  if (pede) {
    // Já tinha ido com a matrícula e o login pede de novo: ela não confere. Sem esse corte o app ficaria num laço.
    if (corpo.matricula) return mostrarErro('A matrícula não confere. Confira o número e tente de novo.');
    E.matricula = { valor: '' }; E.erro = ''; E.ocupado = false;
    desenhar();
    var c = $('matricula'); if (c) c.focus();
    return;
  }
  if (!r || r.ok !== true) {
    if (r && r.semSenha) { E.tela = 'primeiro'; return mostrarErro(r.erro || 'Você ainda não tem senha. Crie a sua aqui.'); }
    if (r && r.pedirCpf) {
      // Entrou pelo nome e o login não reconheceu o celular: a tela passa ao CPF. O campo da matrícula tem de estar armado
      // ANTES do desenho e a frase tem de dizer que agora são três campos (CPF, matrícula e senha); sem isso o campo novo
      // aparecia embaixo, sem aviso, e a pessoa entrava só com CPF e senha (hipótese de 19/11/2026 para o caso do Bruno).
      /* A sessão guardada deste nome morreu no login. O cartão da pessoa continua escolhido, mas passa a pedir o CPF
         (pedeCpf), até uma entrada pelo CPF guardar a sessão nova. Antes ele voltava a ser só "nome + senha", e quem
         tocava no próprio nome de novo mandava a mesma sessão morta para sempre: o vídeo do Bruno de 19/11/2026, 06h26,
         mostra três voltas assim, sem nunca digitar o CPF (1.26.1 publicada; a hipótese da matrícula não era). */
      var peloNome = !!(credencial && credencial.sessao && E.pessoas[chave]);
      E.escolhida = peloNome ? chave : null; armarMatriculaDesdeOInicio(null);
      return (peloNome ? marcarPedeCpf(chave) : Promise.resolve()).then(function () { mostrarErro(fraseDoCpf(r.erro || 'Digite o CPF de novo.')); });
    }
    /* Matrícula deixada em branco onde ela é pedida desde o começo: o login recusa com a MESMA frase de senha errada (entrega
       62 do Núcleo), e quem tem matrícula não sabe que foi ela. A dica do campo diz "quem não tem deixa em branco", e é
       fácil de ler como "é opcional". */
    var emBranco = corpo && corpo.cpf && !corpo.matricula && E.matricula && E.matricula.desdeOInicio;
    return mostrarErro(((r && r.erro) || 'O login recusou a entrada.') + (emBranco ? ' A matrícula ficou em branco: quem tem matrícula (crachá ou contracheque) precisa digitá-la no campo da matrícula.' : ''));
  }
  if (r.pessoa && r.pessoa.trocarSenha) {
    // Senha temporária (a do "esqueci a senha"): nada fica guardado até a pessoa criar a dela.
    E.memoria = { credencial: credencial, senha: senha, chave: chave };
    E.tela = 'trocar'; E.erro = ''; E.ocupado = false;
    return desenhar();
  }
  return guardarEntrada(chave, r, senha).then(function () { E.memoria = null; irPara('inicio', ''); });
}

/* O campo da matrícula só existe na tela quando o servidor o pediu (E.matricula). Espaços e quebras saem: a pessoa cola do
   contracheque e vem junto o que não é número. */
function lerMatricula() {
  if (!E.matricula) return { visivel: false, valor: '' };
  return { visivel: true, valor: String(($('matricula') || {}).value || '').replace(/\s+/g, '') };
}
function campoMatricula() {
  if (!E.matricula) return '';
  var ajuda = E.matricula.desdeOInicio ? 'O número do crachá ou do contracheque. Quem não tem matrícula (PJ, estágio) deixa em branco.'
    : 'O seu cadastro pede a matrícula para entrar: o número do crachá ou do contracheque.';
  return '<div id="blocoMatricula">' + campo('matricula', 'Sua matrícula', 'type="tel" inputmode="numeric" autocomplete="off" maxlength="12"' + (E.matricula.valor ? ' value="' + esc(E.matricula.valor) + '"' : ''),
    ajuda) + '</div>';
}
/* A matrícula junto do CPF desde o começo (casca 1.18.0, 13/11/2026; Núcleo → Interface/App/PESSOAS/Segurança nº 1, entrega
   62). Com a chave EXIGIR_MATRICULA_NO_LOGIN ligada, o login passa a conferir CPF, matrícula e senha de uma vez e recusa
   com a MESMA frase qualquer erro: não devolve mais o pedirMatricula que fazia o campo aparecer depois do primeiro
   "Entrar". Sem o campo à vista, quem tem matrícula nunca conseguiria entrar. Por isso o app pergunta ao abrir
   (loginPedeMatricula) e guarda a resposta, para a tela sair certa também sem sinal. Resposta que não entende (login
   antigo, sem a ação) não muda nada: fica o caminho da 1.15.0. */
function perguntarSePedeMatricula() {
  if (!comSinal() || !enderecoDoLogin()) return Promise.resolve();
  return postarAoLogin({ acao: 'loginPedeMatricula' }).then(function (r) {
    if (!r || r.ok !== true || typeof r.pede !== 'boolean') return;
    // 823: vale só enquanto o app está aberto; sem sinal não se cria senha.
    var confirma = r.confirmaEmail === true;
    if (confirma !== E.confirmaEmail) { E.confirmaEmail = confirma; if (E.tela === 'primeiro' && !E.ocupado) desenhar(); }
    if (r.pede === E.pedeMatricula) return;
    E.pedeMatricula = r.pede;
    gravarKv('pedeMatricula', r.pede);
    // Redesenha só a entrada com CPF e sem pedido andando; o que já foi digitado (inclusive a senha) é guardado pelo desenhar.
    // O campo é armado ANTES do desenho: o desenhar só guarda a senha digitada quando já vê o campo da matrícula armado.
    if (E.tela === 'entrar' && !E.ocupado) { var quem = E.escolhida && E.pessoas[E.escolhida]; armarMatriculaDesdeOInicio(quem && !cartaoPedeCpf(quem) ? quem : null); desenhar(); }
  }, function () { });
}
function armarMatriculaDesdeOInicio(comNome) {
  if (comNome) return;
  if (E.pedeMatricula === true && !E.matricula) E.matricula = { valor: '', desdeOInicio: true };
  if (E.pedeMatricula !== true && E.matricula && E.matricula.desdeOInicio) E.matricula = null;
}
function entrarComCpf() {
  var cpf = soDigitos(($('cpf') || {}).value), senha = String(($('senha') || {}).value || '');
  if (!cpfValido(cpf)) return mostrarErro('Confira o CPF: os 11 números não fecham.');
  if (!senha) return mostrarErro('Digite a senha.');
  var m = lerMatricula(), opcional = !!(E.matricula && E.matricula.desdeOInicio);
  if (m.visivel && !m.valor && !opcional) return mostrarErro('Digite a matrícula.');
  E.ocupado = true; E.erro = ''; desenhar();
  return chaveDoCpf(cpf).then(function (chave) {
    if (!comSinal()) return entrarSemSinal(chave, senha);
    var corpo = { acao: 'entrar', cpf: cpf, senha: senha, aparelho: dadosDoAparelho() };
    // Em branco não vai: é o caso de quem não tem matrícula, e o login trata a ausência, não o texto vazio.
    if (m.visivel && m.valor) corpo.matricula = m.valor;
    return postarAoLogin(corpo)
      .then(function (r) { return tratarResposta(r, chave, senha, { cpf: cpf }, corpo); },
            function (e) { return e && e.semEndereco ? mostrarErro('O app ainda não está ligado ao login.') : entrarSemSinal(chave, senha, e && e.msg); });
  });
}

/* Quem já entrou neste celular só toca no nome e digita a senha: o CPF não precisa ser digitado todo dia, e não fica
   guardado. Com sinal, o login reconhece a pessoa pela sessão do aparelho (carta nº 12 do App ao Núcleo). */
function entrarComoEscolhida() {
  var chave = E.escolhida, p = E.pessoas[chave], senha = String(($('senha') || {}).value || '');
  if (!p) return mostrarErro('Escolha quem vai entrar.');
  if (!senha) return mostrarErro('Digite a senha.');
  var m = lerMatricula(); if (m.visivel && !m.valor) return mostrarErro('Digite a matrícula.');
  E.ocupado = true; E.erro = ''; desenhar();
  if (!comSinal()) return entrarSemSinal(chave, senha);
  var corpo = { acao: 'entrar', sessao: p.sessao, senha: senha, aparelho: dadosDoAparelho() };
  if (m.visivel) corpo.matricula = m.valor;
  return postarAoLogin(corpo)
    .then(function (r) { return tratarResposta(r, chave, senha, { sessao: p.sessao }, corpo); },
          function (e) { return e && e.semEndereco ? mostrarErro('O app ainda não está ligado ao login.') : entrarSemSinal(chave, senha, e && e.msg); });
}

/* A segunda confirmação do primeiro acesso (decisão 273): o login pede o código mandado ao e-mail da ficha ou a data de
   nascimento. O campo aparece na mesma tela, com o que já foi digitado. O primeiro pedido é aviso; a recusa é erro. */
function pedirProva(r, soPedido, cpfPedido, resposta) {
  // O login demorou e a pessoa já trocou o CPF (carta 2358, L1): a resposta era de outra, não se mostra.
  if (soDigitos(($('cpf') || {}).value) !== cpfPedido) {
    var senha = ($('senha') || {}).value || '', senha2 = ($('senha2') || {}).value || '';
    var foco = document.activeElement || {}, onde = foco.id, ini = foco.selectionStart, fim = foco.selectionEnd;
    E.ocupado = false; desenhar();
    if ($('senha')) $('senha').value = senha; if ($('senha2')) $('senha2').value = senha2;
    // O redesenho não pode fechar o teclado nem levar a digitação para outro campo (cartas 2362 e 2366).
    var c0 = onde && $(onde);
    if (c0) {
      c0.focus();
      // Campo de e-mail não aceita posicionar o cursor: regravar o valor o deixa no fim.
      if (typeof ini === 'number') c0.setSelectionRange(ini, fim); else { var v = c0.value; c0.value = ''; c0.value = v; }
    }
    return;
  }
  var antes = E.prova || {}, novo = antes.tipo !== r.pedirProva;
  // "Troca" vem também direto (ficha sem e-mail ou com o domínio errado): vale como "Não".
  E.prova = { tipo: r.pedirProva, cpf: cpfPedido, onde: r.onde || antes.onde || '', emailCerto: r.pedirProva === 'TROCA' ? 'NAO' : resposta || antes.emailCerto || '', troca: antes.troca };
  if (r.pedirProva === 'EMAIL_CERTO' && soPedido) { E.ok = ''; E.erro = ''; E.ocupado = false; desenhar(); }   // a frase do login é a própria pergunta, já escrita abaixo
  else if (soPedido) { E.ok = r.erro || ''; E.erro = ''; E.ocupado = false; desenhar(); }
  else mostrarErro(r.erro || 'Não foi possível confirmar seus dados.');
  var alvo = { CODIGO: 'codigoEmail', NASCIMENTO: 'nascimento', TROCA: 'nascimento' }[r.pedirProva];
  var c = alvo && $(alvo); if (c && (novo || soPedido)) c.focus();
}
function campoDaProva() {
  var p = E.prova;
  if (!p) return '';
  if (p.tipo === 'CODIGO') return campo('codigoEmail', 'Código que chegou no e-mail', 'type="tel" inputmode="numeric" autocomplete="one-time-code" maxlength="6"', 'São 6 números e vale por 15 minutos.') +
    botao('semCodigo', 'Não recebi ou não uso mais esse e-mail', false, true, E.ocupado) +
    // 823, caminho da troca: volta aos quatro campos, com o que foi digitado, para consertar o e-mail novo.
    (p.emailCerto === 'NAO' ? botao('corrigirEmail', 'Corrigir o e-mail novo', false, true, E.ocupado) : '');
  // Pedido 823: a própria pessoa confirma o e-mail da ficha, com as mesmas telas do Portal.
  if (p.tipo === 'EMAIL_CERTO') return '<p class="app-sem-margem">Este e-mail está certo?</p><p><strong>' + esc(p.onde) + '</strong></p>' +
    botao('emailSim', 'Sim, está certo', false, false, E.ocupado) + botao('emailNao', 'Não', false, true, E.ocupado);
  var nasc = function (dica) { return campo('nascimento', 'Sua data de nascimento', 'type="tel" inputmode="numeric" autocomplete="bday" placeholder="dd/mm/aaaa" maxlength="10"', dica); };
  if (p.tipo === 'TROCA') return nasc('Dia, mês e ano.') +
    campo('conta', 'Últimos 4 números da sua conta do salário (com ou sem o dígito)', 'type="text" autocomplete="off" maxlength="5"', 'Está no contracheque. Se o dígito for X, pode digitar o X.') +
    campo('emailNovo', 'E-mail novo', 'type="email" inputmode="email" autocomplete="email" placeholder="nome@dominio.com"', '') +
    campo('emailNovo2', 'Repita o e-mail novo', 'type="email" inputmode="email" autocomplete="off"', '');
  return nasc('Dia, mês e ano. Se não conferir, fale com o RH da sua base.');
}
/* A prova pedida é de UM CPF (carta 2339, L1): trocou o CPF, somem o campo, o aviso e o que foi digitado nele. */
function largarProvaDeOutroCpf(campoDoCpf) {
  if (!E.prova || soDigitos(campoDoCpf.value) === E.prova.cpf) return;
  var senha = ($('senha') || {}).value || '', senha2 = ($('senha2') || {}).value || '';
  E.prova = null; E.ok = ''; E.erro = ''; desenhar();
  if ($('senha')) $('senha').value = senha; if ($('senha2')) $('senha2').value = senha2;
  var c = $('cpf'); if (c) { c.focus(); c.setSelectionRange(c.value.length, c.value.length); }
}
function comBarras(v) {
  var d = soDigitos(v).slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/');
}

function criarSenha(semCodigo, resposta) {
  var codigo = soDigitos(($('codigoEmail') || {}).value), nascimento = String(($('nascimento') || {}).value || '').trim();
  var cpf = soDigitos(($('cpf') || {}).value), email = String(($('email') || {}).value || '').trim();
  var passo = E.prova && E.prova.tipo, semEmail = E.confirmaEmail || !!(E.prova && E.prova.emailCerto) || passo === 'EMAIL_CERTO';
  var s1 = String(($('senha') || {}).value || ''), s2 = String(($('senha2') || {}).value || '');
  if (!cpfValido(cpf)) return mostrarErro('Confira o CPF: os 11 números não fecham.');
  if (!semEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return mostrarErro('Confira o e-mail. É para ele que vai a senha nova, no dia em que você esquecer a sua.');
  if (!s1) return mostrarErro('Crie a senha.');
  if (s1 !== s2) return mostrarErro('As duas senhas não são iguais.');
  if (!comSinal()) return mostrarErro('Sem sinal: criar a senha precisa de sinal (o Wi-Fi da base serve).');
  var m = lerMatricula(); if (m.visivel && !m.valor) return mostrarErro('Digite a matrícula.');
  var naoRecebi = semCodigo === true;
  if (passo === 'TROCA' && !naoRecebi) {
    var t = { nascimento: nascimento, conta: String(($('conta') || {}).value || '').trim(), emailNovo: String(($('emailNovo') || {}).value || '').trim(), emailNovo2: String(($('emailNovo2') || {}).value || '').trim() };
    if (!t.nascimento || !t.conta || !t.emailNovo || !t.emailNovo2) return mostrarErro('Preencha os quatro campos.');
    if (t.emailNovo.toLowerCase() !== t.emailNovo2.toLowerCase()) return mostrarErro('Os dois e-mails não são iguais.');
    E.prova.troca = t;
  }
  E.ocupado = true; E.erro = ''; desenhar();
  return chaveDoCpf(cpf).then(function (chave) {
    // `comProva` e `comConfirmacao` dizem ao login que este app tem os campos (sem eles o login pede para atualizar).
    var corpo = { acao: 'criarSenha', cpf: cpf, email: semEmail ? '' : email, senha: s1, aparelho: dadosDoAparelho(), comProva: true, comConfirmacao: true };
    if (m.visivel) corpo.matricula = m.valor;
    var p = E.prova || {};
    if (resposta) corpo.emailCerto = resposta;
    else {
      // A resposta sobre o e-mail (e, no "Não", os quatro campos) segue junto em todo passo seguinte, como no Portal.
      if (p.emailCerto) { corpo.emailCerto = p.emailCerto; if (p.emailCerto === 'NAO' && p.troca) Object.keys(p.troca).forEach(function (k) { corpo[k] = p.troca[k]; }); }
      if (naoRecebi) corpo.semCodigo = true;
      else if (passo !== 'TROCA') { if (codigo) corpo.codigo = codigo; else if (nascimento) corpo.nascimento = nascimento; }
    }
    return postarAoLogin(corpo)
      .then(function (r) {
        if (r && r.ok !== true && ['CODIGO', 'NASCIMENTO', 'EMAIL_CERTO', 'TROCA'].indexOf(r.pedirProva) >= 0) return pedirProva(r, !E.prova || E.prova.tipo !== r.pedirProva || naoRecebi, cpf, resposta);
        return tratarResposta(r, chave, s1, { cpf: cpf }, corpo);
      },
            function (e) { mostrarErro(e && e.semEndereco ? 'O app ainda não está ligado ao login.' : 'Não consegui falar com o login. Tente com sinal melhor.'); });
  });
}

function trocarSenha() {
  var m = E.memoria, s1 = String(($('senha') || {}).value || ''), s2 = String(($('senha2') || {}).value || '');
  if (!m) { E.tela = 'entrar'; return desenhar(); }
  if (!s1) return mostrarErro('Crie a senha nova.');
  if (s1 !== s2) return mostrarErro('As duas senhas não são iguais.');
  if (s1 === m.senha) return mostrarErro('A senha nova tem de ser diferente da que você usou para entrar.');
  E.ocupado = true; E.erro = ''; desenhar();
  var corpo = { acao: 'trocarSenha', senhaAtual: m.senha, senhaNova: s1, aparelho: dadosDoAparelho() };
  if (m.credencial.cpf) corpo.cpf = m.credencial.cpf; else corpo.sessao = m.credencial.sessao;
  return postarAoLogin(corpo).then(function (r) {
    if (r && r.ok === true && r.pessoa && r.pessoa.trocarSenha) return mostrarErro('O login ainda pede a troca da senha. Tente de novo.');
    return tratarResposta(r, m.chave, s1, m.credencial);
  }, function () { mostrarErro('Não consegui falar com o login. Tente com sinal melhor.'); });
}

function esqueciSenha() {
  var cpf = soDigitos(($('cpf') || {}).value);
  if (!cpfValido(cpf)) return mostrarErro('Confira o CPF: os 11 números não fecham.');
  if (!comSinal()) return mostrarErro('Sem sinal: pedir a senha nova precisa de sinal.');
  E.ocupado = true; E.erro = ''; desenhar();
  return postarAoLogin({ acao: 'esqueciSenha', cpf: cpf }).then(function (r) {
    E.ocupado = false;
    if (!r || r.ok !== true) return mostrarErro((r && r.erro) || 'O login não conseguiu mandar a senha nova.');
    E.tela = 'entrar'; E.erro = ''; E.ok = r.mensagem || 'Mandamos uma senha temporária para o seu e-mail. Entre com ela e crie a sua.'; desenhar();
  }, function (e) { mostrarErro(e && e.semEndereco ? 'O app ainda não está ligado ao login.' : 'Não consegui falar com o login. Tente com sinal melhor.'); });
}

/* Sair: a próxima pessoa entra. O que esta pessoa deixou guardado (o verificador, a sessão) continua, para ela entrar
   sem sinal amanhã e para a fila dos blocos subir com a sessão dela (FRONTEIRA §2.1). */
function sair() { desligarNotificacao(false); docEsquecerNaMemoria(); corEsquecerNaMemoria(); E.atual = null; E.escolhida = null; E.erro = ''; E.ok = ''; E.avisos = null; E.relato = null; E.relatoGuardado = null; return gravarAtual().then(function () { irPara('entrar'); }); }
/* Tirar a pessoa deste celular: o verificador e a sessão saem. Não desliga nada no Núcleo (a sessão vence sozinha em
   30 dias sem contato, ou é cortada pelo administrador). */
function esquecerNesteCelular() {
  if (!E.atual) return;
  var quem = E.atual.chave;
  return Promise.all([correcoesPorEnviar(quem), retLerFila().catch(function () { })]).then(function (antes) {
  var fotos = antes[0];
  if (!E.atual || E.atual.chave !== quem) return null;
  var decisoes = retEsperando().length;
  var indo = retEsperando().some(function (x) { return RET.indo === retMarca(x); });
  var outras = indo ? decisoes - 1 : 0;
  if (indo && !window.confirm('Uma decisão de veículo retido está sendo enviada agora e pode já ter chegado.' + (outras > 0 ? ' Há também ' + (outras === 1 ? 'a outra, que não foi enviada e é apagada' : outras + ' outras, que não foram enviadas e são apagadas') + ': o veículo continua retido.' : '') + ' Tirar os seus dados mesmo assim?')) return null;
  if (decisoes && !indo && !window.confirm((decisoes === 1 ? 'Há 1 decisão de veículo retido' : 'Há ' + decisoes + ' decisões de veículo retido') + ' que não foi enviada. Se tirar agora os seus dados, ela é apagada e o veículo continua retido. Tirar mesmo assim?')) return null;
  // A foto de correção não sobe depois: sai junto com os dados. Quem quer mandar desiste aqui.
  if (fotos && !window.confirm((fotos === 1 ? 'Há 1 foto de correção' : 'Há ' + fotos + ' fotos de correção') + ' que não foi enviada. Se tirar agora os seus dados, ela é apagada. Tirar mesmo assim?')) return null;
  // O que falta enviar não se perde calado: a pessoa é avisada antes e pode desistir para enviar primeiro.
  return Promise.all(blocosQueEnviam().map(function (b) { return cascaPendentes(b.id); })).then(function (v) {
    var n = v.reduce(function (t, x) { return t + (+x || 0); }, 0), semConta = v.some(function (x) { return x === null; });
    if (!E.atual || E.atual.chave !== quem) return null;
    var oQue = n ? 'Há ' + (n === 1 ? '1 lançamento' : n + ' lançamentos') + ' por enviar neste celular' : 'Não consegui conferir se falta enviar algo neste celular';
    if ((n || semConta) && !window.confirm(oQue + ': conecte e espere enviar. Se tirar agora, o que falta não é apagado: sobe sozinho quando houver sinal, por até 24 horas, e aí o resto dos seus dados sai. Tirar os seus dados mesmo assim?')) return null;
    // Sem a conta, a sessão de envio fica do mesmo jeito: na dúvida, há o que enviar.
    return tirarOsDados(n || (semConta ? 1 : 0));
  });
  });
}
function tirarOsDados(faltam) {
  desligarNotificacao(true);
  var chave = E.atual.chave, p = E.pessoas[chave], mat = p && p.matricula;
  delete E.pessoas[E.atual.chave]; E.atual = null; if (E.usoViu) delete E.usoViu[chave]; E.escolhida = null;
  // O que falta enviar continua no banco do bloco (FRONTEIRA §5.5, cuidado 2); a sessão que o envia fica presa à saída.
  // O registro dos descartes também é da pessoa e sai com os dados dela (Revisão → App nº 6).
  var sessoes = faltam ? cascaMudarSaida(mat, { ate: Date.now() + CASCA_PRAZO_DA_SAIDA }) : Promise.all([cascaEsquecerSessoes(mat), cascaMudarSaida(mat, null)]);
  return Promise.all([gravarPessoas(), gravarAtual(), sessoes, cascaEsquecerNosBlocos(mat), cascaEsquecerResumos(mat), cascaGravar('descartes', []), cascaEsquecerUso(chave), documentosEsquecer(chave), correcoesEsquecer(chave), retEsquecer(chave)]).then(function () {
    irPara('entrar', 'Seus dados saíram deste celular.' + (faltam ? ' O que falta enviar sobe quando houver sinal.' : ''));
    if (faltam) blocosQueEnviam().forEach(function (b) { cascaPedirSegundoPlano(b.envia.etiqueta); });
    if (faltam) lerEnvio().then(function () { return enviarOQueEspera('dados tirados'); });
  });
}

/* ---------- Início: os módulos ---------- */
function siglaDe(m) { return String(m.modulo || m.nome || '?').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase(); }
/* A ordem é a que veio do login: a casca não ordena nada (carta nº 9 do Núcleo). Desde 25/10 o Núcleo manda em ordem
   de nome (carta nº 18 dele); se a ordem mudar de novo, muda lá, e o app acompanha sem versão nova.
   O módulo que tem tela do celular neste app (um bloco de espécie celular ou ambas) abre a tela guardada no próprio
   celular, com ou sem sinal. O outro abre a tela do sistema, numa janela nova, com o token pedido no toque. */
/* O interruptor da virada da Operação (config/modo.js): em 'servidor', o módulo OPERACAO não tem tela do celular neste app, e
   por isso o cartão dele cai no caminho do "sistema completo" (janela com o token do Núcleo) e o acesso rápido dele some
   (atalhosDe usa esta mesma função). Qualquer outro valor, ou o arquivo ausente, deixa tudo como era. */
/* A FILA PRESA (condição 2 da Revisão, 30/11/2026): o diário encerrado que ainda espera no bloco antigo é dado de campo, e só
   o bloco antigo sabe enviá-lo (o IndexedDB é por endereço: a tela nova não o enxerga). Por isso o celular só passa ao
   sistema novo quando a fila do bloco antigo está contada e VAZIA. Fila ainda não contada, quebrada ou com diário: fica no
   bloco antigo e a tela avisa. Não depende de ninguém lembrar de esvaziar antes. */
/* O que conta como "fila": TODO diário que ainda não foi enviado, em qualquer estado (rascunho, encerrado, recusado). O
   rascunho do dia é dado de campo como o encerrado, e o `pendentes` do bloco só conta o encerrado (é o que o envio manda);
   por isso a casca lê o banco do bloco ela mesma, SÓ PARA LER: transação de leitura, sem versão (abre a que existe, nunca
   cria nem troca esquema) e sem apagar nada. Banco que não existe é celular sem diário. Se não der para ler, o resultado é
   "não sei" e o celular fica no bloco antigo, com aviso (30/11/2026, pedido da Linha). */
var BANCO_DO_BLOCO_DA_OPERACAO = 'operacao-campo';
function lerFilaDaOperacao() {
  var vazio = { ok: true, rascunho: 0, encerrado: 0, recusado: 0, jaLancado: 0, lista: [] };
  if (!window.indexedDB || typeof indexedDB.databases !== 'function') { E.filaOp = { ok: false }; return Promise.resolve(); }
  return indexedDB.databases().then(function (lista) {
    if (!lista.some(function (d) { return d.name === BANCO_DO_BLOCO_DA_OPERACAO; })) return vazio;
    return new Promise(function (res) {
      var r = indexedDB.open(BANCO_DO_BLOCO_DA_OPERACAO);
      r.onupgradeneeded = function () { try { r.transaction.abort(); } catch (e) { } };
      r.onerror = r.onblocked = function () { res({ ok: false }); };
      r.onsuccess = function () {
        var db = r.result;
        if (!db.objectStoreNames.contains('diarios')) { db.close(); return res(vazio); }
        var q = db.transaction('diarios', 'readonly').objectStore('diarios').getAll();
        q.onsuccess = function () {
          var o = { ok: true, rascunho: 0, encerrado: 0, recusado: 0, jaLancado: 0, lista: [] };
          (q.result || []).forEach(function (d) {
            if (!d || d.estado === 'enviado') return;
            /* "Já lançado por outro" NÃO segura a troca (o diário perdeu: outra pessoa lançou a folha), mas entra na lista, para poder
               ser descartado. Estado que a casca não conhece conta como rascunho: na dúvida, segura. */
            var tipo = d.estado === 'encerrado' ? 'encerrado' : d.estado === 'recusado' ? 'recusado' : d.estado === 'jaLancado' ? 'jaLancado' : 'rascunho';
            o[tipo]++;
            var f = d.form || {}, ft = d.fotos || {};
            o.lista.push({ id: d.id, dia: d.dia || '', equipe: String(f.prefixo || ''), estado: tipo, pessoas: (f.pessoas || []).length, codigos: (f.codigos || []).length,
              fotos: [ft.FRENTE, ft.VERSO, d.rosto, d.ddsLista].concat(idsDoBookDaOperacao(d)).filter(Boolean).length });
          });
          db.close(); res(o);
        };
        q.onerror = function () { db.close(); res({ ok: false }); };
      };
    });
  }).catch(function () { return { ok: false }; }).then(function (o) { if (o) E.filaOp = o; });
}
/* As fotos do "book" do diário: a mesma conta do `idsDoBook` do bloco (blocos/operacao/app.js), repetida aqui porque a casca não
   carrega a tela do bloco, só o arquivo de fila. Se o bloco mudar onde guarda as fotos, mude aqui junto. */
function idsDoBookDaOperacao(d) {
  var f = (d.book || {}).fotos || {};
  return Object.keys(f).map(function (k) { return f[k]; }).concat(((d.book || {}).trocadas || []).map(function (t) { return t.id; })).filter(Boolean);
}
/* DESCARTAR DIÁRIO (decisão 85 do Dalton, 30/11/2026). É a única coisa da casca que APAGA dado do bloco, e só apaga o diário que a
   pessoa escolheu, depois de duas confirmações (três, se ele estava encerrado esperando envio). Usa as funções do arquivo de fila do
   bloco (já carregado na casca) e segue o `apagarDiarioDoCelular` do bloco: as fotos saem junto, menos o rosto e a lista do DDS que
   outra folha ainda usa. O registro do descarte fica ANTES, no celular (dia, equipe, hora, quem); o envio dele ao LOG do Núcleo
   espera haver rota. */
function descartarDiarioDaOperacao(id) {
  if (['lerDiario', 'apagarDiario', 'listarDiarios', 'apagarFoto', 'lerConfig', 'gravarConfig'].some(function (n) { return typeof window[n] !== 'function'; })) return Promise.reject(new Error('sem acesso ao diário'));
  var p = pessoaAtual();
  /* Dentro da MESMA trava do envio (cascaEnviar): o envio regrava o diário que está mandando, e um descarte no meio o faria voltar
     como encerrado e sem fotos, preso para sempre (Revisão → App nº 6, médio 1). Com o envio andando, o descarte espera. */
  return cascaComTrava('app-compel-enviar-operacao', function () {
    return lerDiario(id).then(function (d) {
      if (!d) return { feito: false };
      return listarDiarios().then(function (todos) {
        var outros = todos.filter(function (o) { return o.id !== d.id; });
        var rostoEmUso = outros.some(function (o) { return o.rosto && o.rosto === d.rosto; }), ddsEmUso = outros.some(function (o) { return o.ddsLista && o.ddsLista === d.ddsLista; });
        var fotos = [(d.fotos || {}).FRENTE, (d.fotos || {}).VERSO, rostoEmUso ? null : d.rosto, ddsEmUso ? null : d.ddsLista].concat(idsDoBookDaOperacao(d));
        var registro = { dia: d.dia || '', equipe: String((d.form || {}).prefixo || ''), estado: d.estado, em: new Date().toISOString(), quem: p ? cascaMatricula(p.matricula) : '' };
        /* O DIÁRIO SAI PRIMEIRO, e as fotos depois: se algo falhar no meio, sobra foto órfã (erro seguro), nunca diário sem as fotos.
           O registro vai logo depois do diário, uma vez só: uma nova tentativa já não acha o diário e não grava outro. */
        return apagarDiario(d.id)
          .then(function () { return cascaLer('descartes').then(function (antes) { return cascaGravar('descartes', (antes || []).concat([registro]).slice(-50)); }); })
          .then(function () { return Promise.all(fotos.map(function (f) { return Promise.resolve(apagarFoto(f)).catch(function () { }); })); })
          .then(function () { return lerConfig('aberto'); })
          .then(function (aberto) { if (aberto && (aberto === d.id || aberto.id === d.id)) return gravarConfig('aberto', null); })
          .then(function () { return { feito: true }; });
      });
    });
  }).then(function (r) { if (r && r.ocupado) throw new Error('envio em andamento'); return r; });
}
function descreverDiarioDaFila(x) {
  var dia = /^(\d{4})-(\d{2})-(\d{2})/.exec(x.dia || ''), data = dia ? dia[3] + '/' + dia[2] + '/' + dia[1] : (x.dia || 'sem data');
  var nome = { rascunho: 'Rascunho', encerrado: 'Encerrado, esperando envio', recusado: 'Recusado pelo servidor', jaLancado: 'Já lançado por outro' }[x.estado] || x.estado;
  var dentro = x.pessoas + (x.pessoas === 1 ? ' pessoa' : ' pessoas') + ', ' + x.codigos + (x.codigos === 1 ? ' código' : ' códigos') + ', ' + x.fotos + (x.fotos === 1 ? ' foto' : ' fotos');
  return data + ' · equipe ' + (x.equipe || 'sem equipe') + ' · ' + nome + ' · ' + dentro;
}
function painelDeDescarte(f) {
  var ds = E.descarte || {}, lista = f.lista || [];
  var h = '<div class="cartao" id="descarte"><div class="etiqueta">Descartar diário</div>';
  var alvo = ds.alvo && lista.filter(function (x) { return x.id === ds.alvo; })[0];
  var cancelar = '<button type="button" class="btn secundario auto" data-acao="descartarCancelar">Cancelar</button>';
  if (alvo) {
    var enc = alvo.estado === 'encerrado', passo = ds.passo || 1, ultimo = enc ? 3 : 2;
    h += '<p>' + esc(descreverDiarioDaFila(alvo)) + '</p>';
    /* Cada passo tem a sua própria ação e o botão final fica em outro lugar da tela (Revisão → App nº 6, grave): dois toques no
       mesmo ponto não podem atravessar duas confirmações. */
    if (enc && passo === 1) {
      h += '<div class="aviso atencao">Este diário já está pronto para enviar. Envie antes: depois de enviado, ele não precisa ser descartado.</div>' +
        '<button type="button" class="btn" data-acao="enviarBloco" data-bloco="operacao">Enviar agora</button>' +
        '<button type="button" class="btn fantasma auto" data-acao="descartarPasso2">Descartar mesmo assim</button>' + cancelar;
    } else if (passo < ultimo) {
      h += '<div class="aviso atencao">Você perde, neste celular, tudo o que está neste diário: ' + esc(alvo.pessoas + ' pessoa(s), ' + alvo.codigos + ' código(s), ' + alvo.fotos + ' foto(s)') + '. Não volta.</div>' +
        '<button type="button" class="btn fantasma auto" data-acao="' + (passo === 1 ? 'descartarPasso2' : 'descartarPasso3') + '">Continuar</button>' + cancelar;
    } else {
      h += '<div class="aviso erro">Última confirmação: o diário sai deste celular agora e não dá para recuperar.</div>' +
        cancelar + '<button type="button" class="btn" data-acao="descartarDeVez">Descartar de vez</button>';
    }
  } else {
    h += lista.length ? '<ul class="lista">' + lista.map(function (x) {
      return '<li>' + esc(descreverDiarioDaFila(x)) + ' <button type="button" class="btn fantasma auto" data-acao="descartarEscolher" data-id="' + esc(x.id) + '">Descartar</button></li>';
    }).join('') + '</ul>' : '<p>Nenhum diário neste celular.</p>';
    if (lista.some(function (x) { return x.estado === 'encerrado'; })) h += '<button type="button" class="btn" data-acao="enviarBloco" data-bloco="operacao">Enviar agora</button>';
    if (ds.mensagem) h += '<div class="aviso atencao">' + esc(ds.mensagem) + '</div>';
    h += '<button type="button" class="btn secundario auto" data-acao="fecharDescarte">Fechar</button>';
  }
  return h + '</div>';
}
var ESPERA_ENTRE_PASSOS_DO_DESCARTE_MS = 600;
function acaoDeDescarte(a, b) {
  if (a === 'abrirDescarte') { E.descarte = { aberto: true }; desenhar(); return true; }
  if (a === 'fecharDescarte') { E.descarte = null; desenhar(); return true; }
  if (a === 'descartarEscolher') {
    var esc1 = ((E.filaOp || {}).lista || []).filter(function (y) { return y.id === b.getAttribute('data-id'); })[0];
    E.descarte = esc1 ? { aberto: true, alvo: esc1.id, passo: 1, estado: esc1.estado, desde: Date.now() } : { aberto: true }; desenhar(); return true;
  }
  if (a === 'descartarCancelar') { E.descarte = { aberto: true }; desenhar(); return true; }
  if (a === 'descartarPasso2' || a === 'descartarPasso3' || a === 'descartarDeVez') {
    var ds = E.descarte, x = ds && ds.alvo && ((E.filaOp || {}).lista || []).filter(function (y) { return y.id === ds.alvo; })[0];
    if (!x) return true;
    // O diário mudou de estado entre os passos (um rascunho que foi encerrado): recomeça, com os passos do estado novo.
    if (x.estado !== ds.estado) { E.descarte = { aberto: true, mensagem: 'O diário mudou enquanto você confirmava. Escolha de novo.' }; desenhar(); return true; }
    // Toque duplo: cada passo só aceita toque depois de uma pausa, e só a ação do passo em que a tela está.
    if (Date.now() - (ds.desde || 0) < ESPERA_ENTRE_PASSOS_DO_DESCARTE_MS) return true;
    var ultimo = x.estado === 'encerrado' ? 3 : 2, passo = ds.passo || 1;
    var certa = (a === 'descartarPasso2' && passo === 1) || (a === 'descartarPasso3' && passo === 2 && ultimo === 3) || (a === 'descartarDeVez' && passo === ultimo);
    if (!certa) return true;
    if (a !== 'descartarDeVez') { ds.passo = passo + 1; ds.desde = Date.now(); desenhar(); return true; }
    E.descarte = { aberto: true };
    descartarDiarioDaOperacao(ds.alvo).then(function (r) { E.erro = ''; E.ok = r && r.feito ? 'Diário descartado deste celular.' : ''; }, function (e) {
      E.ok = ''; E.erro = e && e.message === 'envio em andamento' ? 'O envio está andando agora. Espere terminar e tente de novo.' : 'Não consegui descartar o diário. Tente de novo; se continuar, avise a administração.'; })
      .then(lerFilaDaOperacao).then(function () { desenharSeLogado(); });
    return true;
  }
  return false;
}
function filaDaOperacao() { var f = E.filaOp; return f && f.ok ? f.rascunho + f.encerrado + f.recusado : null; }
function operacaoNoServidor(m) { return m.modulo === 'OPERACAO' && typeof MODO_DA_OPERACAO === 'string' && MODO_DA_OPERACAO === 'servidor' && filaDaOperacao() === 0; }
function avisoDaFilaPresa() {
  if (typeof MODO_DA_OPERACAO !== 'string' || MODO_DA_OPERACAO !== 'servidor' || !E.filaOp) return '';
  var f = E.filaOp, texto = '', pode = false;
  if (!f.ok) texto = 'Não consegui conferir se há diário da Operação neste celular esperando. Por segurança, o app continua no Diário de sempre. Feche e abra o app; se continuar assim, avise a administração.';
  else if (f.rascunho || f.encerrado || f.recusado) {
    var partes = [];
    if (f.rascunho) partes.push(f.rascunho + (f.rascunho === 1 ? ' diário ainda aberto: termine e encerre o diário' : ' diários ainda abertos: termine e encerre os diários'));
    if (f.encerrado) partes.push(f.encerrado + (f.encerrado === 1 ? ' diário encerrado esperando para enviar' : ' diários encerrados esperando para enviar') + ': abra com sinal até enviar');
    if (f.recusado) partes.push(f.recusado + (f.recusado === 1 ? ' diário recusado' : ' diários recusados') + ': avise a administração');
    texto = 'Neste celular da Operação há ' + partes.join('; ') + '. Depois que não sobrar nenhum, o app muda sozinho para o sistema novo. Se algum for de teste ou não vale mais, dá para descartá-lo.';
    pode = true;
  } else if (f.jaLancado) { texto = 'Há ' + f.jaLancado + (f.jaLancado === 1 ? ' diário já lançado por outra pessoa' : ' diários já lançados por outra pessoa') + ' neste celular. Eles não atrapalham a troca; se quiser, pode descartar.'; pode = true; }
  if (!texto) return '';
  var base = '<div class="aviso atencao" id="avisoFilaPresa">' + esc(texto) + (pode ? '<div><button type="button" class="btn fantasma auto" data-acao="abrirDescarte">Descartar diário</button></div>' : '') + '</div>';
  return base + (pode && E.descarte && E.descarte.aberto ? painelDeDescarte(f) : '');
}
/* O bloco só vale neste celular se o endereço guardado dele bate com o resumo (E.blocoUsavel, conferido na entrada e ao abrir).
   Sem isso (o módulo foi para o servidor novo e o celular nunca teve o endereço antigo, ou o bloco ainda não virou), a
   tela do celular some e o cartão abre o sistema, com o token. Enquanto ainda não conferiu, vale como antes. */
E.blocoUsavel = {};
var seqBlocosUsaveis = 0;
function lerBlocosUsaveis() {
  /* Duas conferências podem andar juntas (ao abrir e na entrada): só a mais nova grava, senão a velha, que viu o celular
     sem endereço, apagaria o que a nova acabou de achar. Sem endereço guardado = ainda não sei (continua como antes); só
     "o endereço guardado não bate com o resumo" esconde o bloco. */
  var minha = ++seqBlocosUsaveis, antes = JSON.stringify(E.blocoUsavel);
  return Promise.all(cascaBlocos().filter(function (b) { return b.servidor && cascaResumosDoBloco(b).length; }).map(function (b) {
    return cascaServidorDe(b).then(function (r) { if (minha === seqBlocosUsaveis) { if (r && r.ok) E.blocoUsavel[b.id] = true; else if (r && r.enderecoMudou) E.blocoUsavel[b.id] = false; else delete E.blocoUsavel[b.id]; } }, function () { });
  })).then(function () { if (minha === seqBlocosUsaveis && JSON.stringify(E.blocoUsavel) !== antes) desenharSeLogado(); });   // só redesenha se algo mudou: um redesenho à toa engole o toque da pessoa
}
function telaDoCelular(m) {
  if (operacaoNoServidor(m)) return null;
  var b = cascaBlocoDoModulo(m.modulo);
  if (!b || !b.entrada) return null;
  return E.blocoUsavel[b.id] === false ? null : b;
}
/* O CARTÃO DE BAIXO ABRE O QUÊ (casca 1.11, 27/10/2026). Num bloco das duas espécies que tem acesso rápido, a tela do
   celular já está nos botões de cima: o cartão de "Sistemas completos" é o sistema inteiro, o do Google, que é o que o
   Dalton chamou de "módulo completo". Sem acesso rápido, o cartão continua abrindo a tela do celular, como antes. */
function abreNoCelular(m) {
  var b = telaDoCelular(m);
  return b && !(b.especie === 'ambas' && Array.isArray(b.atalhos) && b.atalhos.length) ? b : null;
}
/* A ABA "DÚVIDAS" (casca 1.24.0; decisão do Dalton, 14/11/2026, 22h: o chat do Suporte numa aba da barra de baixo, e não num
   cartão). Só existe para quem tem o módulo SUPORTE liberado e o bloco dele neste app; a aba abre a tela do bloco (guardada no
   celular), como o cartão de "Sistemas completos" abriria. O bloco precisa de sinal e diz isso na própria tela. */
function blocoDeDuvidas() {
  var p = pessoaAtual(), ms = (p && p.modulos) || [];
  for (var i = 0; i < ms.length; i++) { if (ms[i].modulo === 'SUPORTE' && ms[i].liberado !== false && ms[i].url) { var b = telaDoCelular(ms[i]); if (b) return b; } }
  return null;
}
function abrirModulo(i, tela, completo) {
  var p = pessoaAtual(), m = p && p.modulos[i];
  if (!m || !m.url || m.liberado === false || !/^https:\/\/\S+$/.test(m.url)) return;
  var b = abreNoCelular(m);
  if (b) { location.href = b.entrada; return; }
  if (!comSinal()) return mostrarErro('Sem sinal: as telas do sistema só abrem com sinal.');
  var janela = cascaAbrirJanela();
  E.ocupado = true; E.erro = ''; desenhar();
  return cascaAbrirComToken(p, m.modulo, m.url, janela, tela, completo).then(function (r) {
    E.ocupado = false;
    if (r.termo) { E.termo = r.termo; return irPara('termo'); }
    if (r.pedirCpf) return exigirEntrada(true, r.erro, 'abrirModulo');
    if (r.entrarDeNovo) return exigirEntrada(false, senhaMudou(r.erro));
    // A frase é da casca, e não do login: a do login foi escrita para o Portal, e aqui a pessoa precisa saber onde
    // está a senha temporária e que a troca começa entrando com ela.
    if (r.precisaTrocar) return exigirEntrada(false, 'A administração pediu que você troque a sua senha. Entre com a senha de sempre e crie uma nova.');
    if (r.erro) return mostrarErro(r.erro);
    desenhar();
  });
}

/* O reset da senha (o "esqueci a senha" ou o da administração) chega ao app como `entrarDeNovo`, e não como
   `precisaTrocar` (carta nº 16 do Núcleo, 22/10/2026): a senha temporária muda a impressão da credencial e a sessão
   do aparelho cai. A frase do login só diz que a senha mudou, e quem não trocou nada não sabe qual senha digitar;
   a dica vale para os dois casos, e para o cadastro inativo (que também vem como `entrarDeNovo`) não engana. */
function senhaMudou(erro) {
  return (erro || 'Sua senha mudou. Entre de novo com a senha nova.') + ' Se não foi você quem trocou, veja no seu e-mail se chegou uma senha temporária.';
}

/* A sessão do aparelho deixou de valer no login (carta nº 14 do Núcleo): a entrada de hoje acaba aqui, e a pessoa
   entra de novo. Com `pedirCpf` (sessão cortada, vencida ou de outro aparelho), pelo CPF; com `entrarDeNovo` (a senha
   mudou em outro celular), pelo nome, com a senha nova — a sessão revive. Nada do que ela deixou guardado sai. */
function exigirEntrada(peloCpf, msg, de) {
  var chave = E.atual && E.atual.chave;
  /* O CPF pedido de novo logo depois de entrar (relato do Dalton, 30/11/2026) não pode voltar sem dizer por quê: a frase passa a
     dizer que o login recusou a sessão que acabou de dar, e a causa fica no registro de erros do celular (quem chamou, quantos
     segundos depois da entrada e o que o login disse), que o relato do "!" leva junto. A sessão cortada de verdade (outro
     celular, vencida) continua com a frase de sempre. */
  if (peloCpf) {
    var pe = chave && E.pessoas[chave], seg = pe && pe.ultimoContato ? Math.round((Date.now() - Date.parse(pe.ultimoContato)) / 1000) : null;
    guardarErro('pedirCpf' + (de ? ' em ' + de : '') + (seg !== null ? ' ' + seg + ' s depois do contato com o login' : '') + (msg ? ': ' + msg : ''));
    if (seg !== null && seg >= 0 && seg < 600) msg = (msg || 'Entre de novo com o seu CPF.') + ' Isso aconteceu logo depois de você entrar' + (de ? ' (' + de + ')' : '') + '. Se se repetir, avise a administração.';
  }
  corEsquecerNaMemoria(); E.atual = null; E.avisos = null; E.escolhida = chave && E.pessoas[chave] ? chave : null;
  if (peloCpf) armarMatriculaDesdeOInicio(null);
  return (peloCpf && chave ? marcarPedeCpf(chave) : Promise.resolve()).then(gravarAtual).then(function () { E.tela = 'entrar'; mostrarErro(peloCpf ? fraseDoCpf(msg) : msg); });
}
/* O cartão da pessoa passa a pedir o CPF (ver o pedirCpf no tratarResposta). Fica gravado no aparelho: fechar e abrir o
   app não pode devolver o cartão que só manda a sessão morta. A entrada pelo CPF regrava a pessoa inteira e limpa a marca. */
function marcarPedeCpf(chave) {
  var p = E.pessoas[chave]; if (!p) return Promise.resolve();
  p.pedeCpf = true;
  return gravarPessoas();
}
function cartaoPedeCpf(p) { return !!(p && p.pedeCpf); }
/* Quando a entrada volta para o CPF e o login pede a matrícula desde o começo, a frase avisa dos três campos. */
function fraseDoCpf(msg) {
  return E.pedeMatricula === true ? (msg || 'Entre de novo com o seu CPF.') + ' Digite o CPF, a matrícula e a senha.' : msg;
}

/* ---------- o termo (APP-09) ---------- */
function aceitarTermo() {
  var p = pessoaAtual(), t = E.termo;
  if (!p || !t) return irPara('inicio');
  if (!comSinal()) return mostrarErro('Sem sinal: aceitar o termo precisa de sinal.');
  E.ocupado = true; E.erro = ''; desenhar();
  return postarAoLogin({ acao: 'aceitarTermo', sessao: p.sessao, id: t.id, versao: t.versao }).then(function (r) {
    /* O aceite recebe as mesmas duas marcas do token e dos avisos (carta nº 15 do Núcleo, 22/10/2026): sem a
       segunda, quem teve a senha trocada em outro celular ficava preso na tela do termo, tocando num botão que
       nunca grava. */
    if (r && r.pedirCpf) return exigirEntrada(true, r.erro || 'Entre de novo com o seu CPF.', 'aceitarTermo');
    if (r && r.entrarDeNovo) return exigirEntrada(false, senhaMudou(r.erro));
    if (!r || r.ok !== true) return mostrarErro((r && r.erro) || 'O login não gravou o aceite. Tente de novo.');
    var faltam = (t.quantos || 1) - 1;
    E.termo = null;
    irPara('inicio', faltam > 0 ? 'Termo aceito. ' + (faltam === 1 ? 'Falta mais 1 termo' : 'Faltam mais ' + faltam + ' termos') + ': toque de novo no sistema para ver o próximo.'
                                : 'Termo aceito. Toque de novo no sistema que você queria abrir.');
  }, function () { mostrarErro('Não consegui falar com o login. Tente com sinal melhor.'); });
}

/* ---------- Envio: a fila dos blocos ----------
   A fila é da casca, e o que vai nela é de cada bloco (FRONTEIRA §5.5). A tela mostra, por bloco que envia, quantos
   registros esperam, o último envio e as últimas vezes que o Android acordou o app; o "Enviar agora" faz o mesmo que
   o segundo plano, porque é a mesma função (servicos.js). */
function blocosQueEnviam() { return cascaBlocos().filter(function (b) { return b.envia; }); }
function carregarEnvioDosBlocos() {
  // A tela da casca carrega o envio de cada bloco, para contar o que espera e para o "Enviar agora". É o mesmo arquivo
  // que o service worker importa.
  return Promise.all(blocosQueEnviam().map(function (b) {
    return new Promise(function (ok) {
      var s = document.createElement('script');
      s.src = b.envia.script; s.onload = function () { ok(); }; s.onerror = function () { E.envio[b.id] = { quebrado: true }; ok(); };
      document.head.appendChild(s);
    });
  }));
}
function lerEnvio() {
  return Promise.all(blocosQueEnviam().map(function (b) {
    return Promise.all([cascaPendentes(b.id), cascaLer('envio:' + b.id), cascaLer('acordadas:' + b.id)]).then(function (v) {
      var antes = E.envio[b.id] || {};
      E.envio[b.id] = { pendentes: v[0], estado: v[1] || null, acordadas: v[2] || [], enviando: antes.enviando, quebrado: antes.quebrado && v[0] === null };
    });
  })).then(lerSaidas).then(lerFilaDaOperacao).then(function () { return cascaLer('instalacao'); }).then(function (i) { E.instalacao = i || null; desenharSeLogado(); });
}
function totalPendente() { return Object.keys(E.envio).reduce(function (t, k) { return t + (+E.envio[k].pendentes || 0); }, 0); }
function enviarBloco(id, motivo) {
  var x = E.envio[id] = E.envio[id] || {};
  if (x.enviando) return Promise.resolve();
  x.enviando = true; desenharSeLogado();
  return cascaEnviar(id, motivo).then(function (r) {
    x.enviando = false;
    if (r && r.pendentes) { var b = cascaBloco(id); if (b) cascaPedirSegundoPlano(b.envia.etiqueta); }
  }, function () { x.enviando = false; }).then(lerEnvio);
}
/* Com sinal e com alguém entrado hoje, o app tenta mandar o que espera ao abrir e quando o sinal volta (o "envia
   quando o sinal volta" do app do campo). Com o endereço mudado não insiste: tentar de novo não conserta. */
function enviarOQueEspera(motivo) {
  if (!comSinal()) return Promise.resolve();
  return cascaConcluirSaidas().then(function (saidas) {
    // Sem ninguém entrado, só envia se houver quem tirou os dados e deixou lançamento (cada um sobe com a sessão de quem fez).
    if (!entradaValeHoje() && !Object.keys(saidas).length) return null;
    return Promise.all(blocosQueEnviam().map(function (b) {
      var x = E.envio[b.id] || {};
      if (!x.pendentes || (x.estado && x.estado.enderecoMudou)) return null;
      return enviarBloco(b.id, motivo);
    }));
  });
}
/* Quem tirou os dados e passou do prazo: a tela de entrada avisa que ficou lançamento, sem dizer de quem. Sete dias depois o
   aviso sai, para não ficar para sempre na frente de outras pessoas (carta 2455 L2; Linha, 24/12/2026). O lançamento fica.
   Os sete dias contam de quando o aviso aparece: celular parado por mais tempo ainda o mostra (carta 2475). */
var DIAS_DO_AVISO_DA_SAIDA = 7;
function saidaVencida() {
  return Object.keys(E.saida || {}).some(function (m) {
    var s = E.saida[m];
    return s.vencida && (!s.avisadoEm || Date.now() - s.avisadoEm < DIAS_DO_AVISO_DA_SAIDA * 864e5);
  });
}
function anotarAvisoDaSaida() {
  Object.keys(E.saida || {}).forEach(function (m) {
    var s = E.saida[m];
    if (s.vencida && !s.avisadoEm) { s.avisadoEm = Date.now(); cascaMudarSaida(m, s); }
  });
}
function lerSaidas() {
  return cascaConcluirSaidas().then(function (s) {
    var antes = saidaVencida(); E.saida = s;
    if (saidaVencida() !== antes && E.tela === 'entrar') desenhar();
  });
}
/* A grade de endereços de hoje, sem pedir senha (1/12/2026): ao abrir o app e ao voltar a ele, com a entrada de hoje e sinal,
   pergunta ao login (casca.js, cascaGradeDoLogin: no máximo a cada 10 minutos, só endereços aceitos, nada muda se a resposta
   não for uma grade). Assim um módulo que virou para o servidor novo chega a quem já estava entrado, sem sair e entrar.
   Entra por cima do que a pessoa tem: o que a grade não menciona fica. Se um endereço mudou, a fila que esperava tenta já. */
function atualizarGrade() {
  var chave = E.atual && E.atual.chave, p = pessoaAtual();
  if (!p || !p.sessao || !comSinal() || !entradaValeHoje()) return Promise.resolve(false);
  return Promise.all([cascaGradeDoLogin(p), cascaLer('enderecos')]).then(function (v) {
    var g = v[0], antes = v[1] || {};
    if (!g || !g.ok || !E.atual || E.atual.chave !== chave || !E.pessoas[chave]) return false;
    var q = E.pessoas[chave], lista = (q.modulos || []).slice(), mudou = false, endereco = false;
    g.modulos.forEach(function (m) {
      var i = -1; lista.forEach(function (x, k) { if (x && x.modulo === m.modulo) i = k; });
      var novo = i < 0 ? m : Object.assign({}, lista[i], m);
      if (i < 0 || JSON.stringify(novo) !== JSON.stringify(lista[i])) { if (i < 0) lista.push(novo); else lista[i] = novo; mudou = true; }
      if (antes[m.modulo] !== m.url) endereco = true;
    });
    q.modulos = lista;
    return Promise.all([mudou ? gravarPessoas() : null, cascaGuardarEnderecos(g.modulos)]).then(lerBlocosUsaveis).then(function () {
      if (mudou) desenharSeLogado();
      return endereco ? liberarEnderecosMudados().then(function () { return enviarOQueEspera('endereço novo'); }).then(function () { return true; }) : false;
    });
  }).catch(function () { return false; });
}
/* O "o endereço mudou" do último envio fica gravado e impedia o envio automático e o "Enviar agora" mesmo depois do endereço novo
   chegar: com o endereço agora conferido, a marca sai. */
function liberarEnderecosMudados() {
  return Promise.all(blocosQueEnviam().map(function (b) {
    var x = E.envio[b.id];
    if (!x || !x.estado || !x.estado.enderecoMudou) return null;
    return cascaServidorDe(b).then(function (r) {
      if (!r || !r.ok) return null;
      x.estado = Object.assign({}, x.estado, { enderecoMudou: false, erro: '' });
      return cascaGravar('envio:' + b.id, x.estado);
    });
  }));
}
function desenharSeLogado() { if (telaLogada()) desenhar(); }

/* ---------- Avisos ---------- */
function avisosDaJanela(lista, p) {
  var hoje = diaNoFuso(new Date(), fusoDe(p));
  return (lista || []).filter(function (a) { var d = String(a.data || '').slice(0, 10); return !(a && a.fixa === true) && /^\d{4}-\d{2}-\d{2}$/.test(d) && diasEntre(d, hoje) >= 0 && diasEntre(d, hoje) < DIAS_DOS_AVISOS; })
    .sort(function (a, b) { return String(b.data).localeCompare(String(a.data)); });
}
/* As comunicações FIXAS (casca 1.13.0; carta nº 24 do Núcleo e nossa nº 25, 01/11/2026): arte que fica o ano todo, sem
   data. O Núcleo manda `fixa: true` e `data: ''`; a ordem entre elas é a da lista que ele mandou (hoje, a ordem
   alfabética do id). Ficam fora do "novo", do contador do "!" e do corte de 30 dias: sem data não há o que comparar,
   e uma arte permanente que acendesse o "!" a cada abertura ensinaria a pessoa a ignorar o "!". Item sem título é
   ignorado, como no resto. */
function avisosFixas(lista) { return (lista || []).filter(function (a) { return a && a.fixa === true && a.titulo; }); }
/* Os avisos da pessoa (o relato corrigido, a pendência, o aviso geral), no campo avisosDaPessoa da ação avisos (cartas
   nº 18 e 19 com o Núcleo, 25/10/2026). O recorte dos 3 dias e o "já lido" são do Núcleo: o app mostra o que vier, e
   só põe "Marcar como lido" onde vier marcavel: true. Item sem id ou sem texto é ignorado. */
function avisosDaPessoa(l) { return (Array.isArray(l) ? l : []).filter(function (a) { return a && a.id && a.texto; }); }
function marcaveis() { return E.avisos && E.avisos.pessoais ? E.avisos.pessoais.filter(function (a) { return a.marcavel === true; }).length : 0; }
function quantosNovos() {
  var p = pessoaAtual();
  if (!p || !E.avisos || !E.avisos.lista) return 0;
  return E.avisos.lista.filter(function (a) { return String(a.data).slice(0, 10) > String(p.vistoAvisos || ''); }).length + marcaveis();
}
function buscarAvisos() {
  var p = pessoaAtual();
  buscarRetidos();
  if (!p || !p.sessao || !comSinal() || !enderecoDoLogin()) return Promise.resolve();
  return postarAoLogin({ acao: 'avisos', sessao: p.sessao }).then(function (r) {
    if (r && r.pedirCpf) return exigirEntrada(true, r.erro || 'Entre de novo com o seu CPF.', 'buscarAvisos');
    if (r && r.entrarDeNovo) return exigirEntrada(false, senhaMudou(r.erro));
    if (!r || r.ok !== true) { E.avisos = { erro: (r && r.erro) || 'O login não mandou os avisos.' }; return desenhar(); }
    E.avisos = { lista: avisosDaJanela(r.comunicacoes, p), fixas: avisosFixas(r.comunicacoes), pessoais: avisosDaPessoa(r.avisosDaPessoa) };
    /* O "!" acende quando o login passa a mandar os avisos da pessoa: o Núcleo os entrega junto com a RELATOS, onde o
       relato é gravado (carta nº 19 dele, 25/10/2026). Antes disso, o "!" levaria a uma ação que o login não tem. */
    E.relatoLigado = Array.isArray(r.avisosDaPessoa);
    // Lembrado no aparelho (04/11/2026): sem isso o "!" só voltava depois da chamada de avisos a cada atualização da página.
    gravarKv('relatoLigado', E.relatoLigado).catch(function () {});
    if (E.tela === 'avisos') marcarAvisosVistos();
    desenhar();
  }, function (e) { E.avisos = { erro: e && e.msg || 'Sem sinal agora.' }; desenhar(); });
}
function marcarAvisoLido(id) {
  var p = pessoaAtual();
  if (!p || !p.sessao || !id) return;
  if (!comSinal()) return mostrarErro('Sem sinal: marcar como lido precisa de sinal.');
  E.ocupado = true; desenhar();
  return postarAoLogin({ acao: 'marcarAvisoLido', sessao: p.sessao, id: id }).then(function (r) {
    E.ocupado = false;
    if (r && r.pedirCpf) return exigirEntrada(true, r.erro || 'Entre de novo com o seu CPF.', 'marcarAvisoLido');
    if (r && r.entrarDeNovo) return exigirEntrada(false, senhaMudou(r.erro));
    if (!r || r.ok !== true) return mostrarErro((r && r.erro) || 'O login não marcou o aviso como lido.');
    if (E.avisos && E.avisos.pessoais) E.avisos.pessoais = E.avisos.pessoais.filter(function (a) { return a.id !== id; });
    desenhar();
  }, function () { mostrarErro('Sem sinal agora. Tente de novo quando o sinal voltar.'); });
}

/* ---------- o relato do "!" ----------
   O "!" da casca, e não do kit da ajuda (carta nº 2 do Suporte, 25/10/2026). Pede sinal: sem sinal, diz isso, e o
   texto fica na memória enquanto o app estiver aberto. A foto da tela vai sozinha (pedido 256 do Dalton; carta nº 1 do
   Suporte ao App): é desenhada pela html2canvas antes de abrir o relato, para o relato ficar fora dela. O print anexado
   pela pessoa continua, opcional, e vai depois. */
var TETO_DO_PRINT = 900 * 1024;   // em base64 fica perto de 1,2 MB; o Núcleo recusa acima de 2 MB (carta nº 3 dele ao Suporte)
var RELATO_MINIMO = 10;            // uma frase: menos que isso não diz à triagem o que aconteceu
/* ERRO OU SUGESTÃO (pedido do Dalton, 27/10/2026, 15h33; forma fechada pelo Núcleo na carta nº 1 dele ao Suporte, ao
   Financeiro e ao App, 16h28). "Deu erro" nasce marcado porque o "!" foi feito para o erro, e quem abre com uma ideia
   troca com um toque. O Núcleo grava ERRO quando o tipo não vem, então o app manda sempre um dos dois, por extenso. */
var TIPOS_DE_RELATO = { ERRO: { botao: 'Deu erro', pergunta: 'O que aconteceu?', titulo: 'Relatar um problema', enviar: 'Enviar o relato', feito: 'Relato enviado' },
  SUGESTAO: { botao: 'Tenho uma sugestão', pergunta: 'O que poderia melhorar?', titulo: 'Dar uma sugestão', enviar: 'Enviar a sugestão', feito: 'Sugestão enviada' } };
function tipoDoRelato(r) { return r && r.tipo === 'SUGESTAO' ? 'SUGESTAO' : 'ERRO'; }
/* A CHAVE CONTRA RELATO REPETIDO (combinada com o Núcleo, carta nº 1 dele ao App, ao Suporte e ao Financeiro, 28/10/2026).
   Nasce uma vez por relato e vai igual em todo toque de "Enviar": se a resposta não voltar e a pessoa tocar de novo, o
   Núcleo devolve o mesmo número, sem linha nova. De 8 a 40 letras, números ou "-", como o Núcleo aceita. */
function novaChaveDeRelato() { return 'APP-' + Date.now().toString(36) + '-' + sorteio(6); }
var ESPERA_DO_RETRATO = 8000, TETO_DO_RETRATO = 1200000;   // letras em base64: perto de 900 KB, bem abaixo dos 2 MB do Núcleo
var carregandoHtml2canvas = null;
function carregarHtml2canvas() {
  if (window.html2canvas) return Promise.resolve(window.html2canvas);
  if (!carregandoHtml2canvas) carregandoHtml2canvas = new Promise(function (ok, falha) {
    var s = document.createElement('script'); s.src = './vendor/html2canvas.min.js';
    s.onload = function () { ok(window.html2canvas); };
    s.onerror = function () { carregandoHtml2canvas = null; s.remove(); falha(new Error('não carregou')); };
    document.head.appendChild(s);
  });
  return carregandoHtml2canvas;
}
/* Senha não vai na foto, escondida ou à vista (no "Mostrar senha" o campo vira texto). Tapa só na cópia que o fotógrafo
   desenha, sempre com o mesmo tanto de pontos, para nem o tamanho aparecer. */
function cobrirSenhas(copia) {
  Array.prototype.forEach.call(copia.querySelectorAll('input[data-senha], input[type="password"]'), function (i) {
    if (!i.value) return;
    i.value = '••••••••'; i.setAttribute('value', i.value);
  });
}
/* Nunca rejeita: sem a foto o relato vai do mesmo jeito, com o motivo no contexto. */
function tirarRetrato() {
  var captura = carregarHtml2canvas().then(function (h2c) {
    var L = window.innerWidth, A = window.innerHeight;
    return h2c(document.body, { x: window.scrollX, y: window.scrollY, width: L, height: A, windowWidth: L, windowHeight: A, scale: 1, logging: false,
      onclone: cobrirSenhas,
      ignoreElements: function (el) { return el.id === 'botaoRelato' || el.id === 'preparandoRelato'; } });
  }).then(function (c) {
    var url = c.toDataURL('image/jpeg', 0.7);
    if (url.length > TETO_DO_RETRATO) url = c.toDataURL('image/jpeg', 0.4);
    if (url.length > TETO_DO_RETRATO) return { motivo: 'ficou grande demais' };
    return { foto: { base64: url.slice(url.indexOf(',') + 1), tipo: 'image/jpeg', origem: 'TELA', largura: c.width, altura: c.height } };
  });
  var demora = new Promise(function (ok) { setTimeout(function () { ok({ motivo: 'demorou demais' }); }, ESPERA_DO_RETRATO); });
  return Promise.race([captura, demora]).catch(function (e) { return { motivo: String((e && e.message) || e).slice(0, 80) }; });
}
function abrirRelato(de, retrato) {
  // O que a pessoa escreveu e não enviou volta (25/12/2026): o voltar do celular sai da tela sem perguntar. Só para ela mesma.
  var g = E.relatoGuardado, a = g && E.atual && g.dono === E.atual.chave ? g.relato : {};
  E.relato = { texto: a.texto || '', foto: a.foto || '', de: de, tipo: a.tipo || 'ERRO', chave: novaChaveDeRelato(), retrato: retrato.foto || null, semRetrato: retrato.motivo || '' };
  E.relatoGuardado = E.atual && { dono: E.atual.chave, relato: E.relato };
  irPara('relato');
}
function irRelato() {
  if (E.retratando) return;
  var de = E.tela; E.retratando = true;
  // A foto pode levar até 8 segundos: a pessoa vê na hora que o toque pegou. O respiro deixa o aviso aparecer antes da foto.
  var aviso = document.createElement('div');
  aviso.id = 'preparandoRelato'; aviso.className = 'app-preparando'; aviso.setAttribute('role', 'status'); aviso.textContent = 'Preparando o relato…';
  document.body.appendChild(aviso);
  return new Promise(function (ok) { setTimeout(ok, 60); }).then(tirarRetrato).then(function (r) {
    E.retratando = false; aviso.remove();
    if (E.tela === de) abrirRelato(de, r);   // saiu da tela enquanto a foto saía: a pessoa mudou de ideia
  });
}
function anexarPrint(arquivo) {
  if (!arquivo || !E.relato) return;
  E.ocupado = true; desenhar();
  return cascaReduzirFoto(arquivo, [1600, 1200, 900], TETO_DO_PRINT, null).then(function (r) {
    return new Promise(function (ok, falha) { var fr = new FileReader(); fr.onload = function () { ok(fr.result); }; fr.onerror = falha; fr.readAsDataURL(r.blob); });
  }).then(function (url) { E.ocupado = false; if (E.relato) E.relato.foto = url; desenhar(); }, function () { mostrarErro('Não consegui ler esse print. Tente outra imagem.'); });
}
/* Com imagem (a foto da tela ou um print) o texto é opcional (25/12/2026): o Núcleo grava "Só a imagem". */
var FRASE_FALTA_NO_RELATO = 'Escreva pelo menos uma frase ou anexe um print para enviar.';
function faltaNoRelato(r) { return !r.foto && !r.retrato && String(r.texto || '').trim().length < RELATO_MINIMO; }
var PERGUNTA_SO_A_IMAGEM = 'Enviar só com a imagem da tela?';
function enviarRelato(soAImagem) {
  var p = pessoaAtual(), r = E.relato;
  if (!p || !p.sessao || !r) return;
  if (!comSinal()) return mostrarErro('Sem sinal: o relato precisa de sinal para ir.');
  var texto = String(r.texto || '').trim();
  if (faltaNoRelato(r)) return mostrarErro(FRASE_FALTA_NO_RELATO);
  /* Sem texto, o primeiro Enviar pergunta: ninguém abre chamado vazio por engano. */
  if (texto.length < RELATO_MINIMO && soAImagem !== true) { r.perguntando = true; return desenhar(); }
  r.perguntando = false;
  E.ocupado = true; desenhar();
  var tipo = tipoDoRelato(r);
  if (!r.chave) r.chave = novaChaveDeRelato();
  var corpo = { acao: 'enviarRelato', sessao: p.sessao, texto: texto, tipo: tipo, chave: r.chave,
    /* O `foto` do contexto diz se o app levou o print, e de que tamanho (28/10/2026): o APP#0001 chegou "sem foto" na
       RELATOS, e sem isto não havia como saber, olhando a linha, se o print ficou no celular ou no caminho. */
    contexto: { tela: CODIGOS[r.de] || r.de || '', versaoApp: VERSAO_APP, hora: new Date().toISOString(), fuso: fusoDe(p), erros: ultimosErros.slice(),
                foto: r.foto ? 'anexada, ' + Math.round(r.foto.length * 3 / 4 / 1024) + ' KB' : 'sem',
                retrato: r.retrato ? Math.round(r.retrato.base64.length * 3 / 4 / 1024) + ' KB' : r.semRetrato || 'sem' } };
  /* A foto da tela é a primeira (a ordem é a que o Núcleo numera); com ela, o print anexado passa para `fotos`. */
  if (r.retrato) { corpo.foto = r.retrato; if (r.foto) corpo.fotos = [r.foto]; }
  else if (r.foto) corpo.foto = r.foto;
  return postarAoLogin(corpo).then(function (x) {
    if (x && x.pedirCpf) return exigirEntrada(true, x.erro || 'Entre de novo com o seu CPF.', 'enviarRelato');
    if (x && x.entrarDeNovo) return exigirEntrada(false, senhaMudou(x.erro));
    if (!x || x.ok !== true) return mostrarErro((x && x.erro) || 'O login não recebeu o relato. Tente de novo.');
    var de = TELAS_DE_DENTRO.indexOf(r.de) >= 0 && r.de !== 'relato' ? r.de : 'inicio';
    E.relato = null; E.relatoGuardado = null;
    irPara(de, TIPOS_DE_RELATO[tipo].feito + (x.id ? ' (nº ' + x.id + ')' : '') + (tipo === 'SUGESTAO' ? '. Quando for avaliada' : '. Quando for corrigido') + ', o aviso aparece em Avisos.');
  }, function () {
    /* COM SINAL, A RESPOSTA QUE NÃO VOLTA NÃO QUER DIZER QUE O RELATO NÃO FOI (achado em 27/10/2026, pela pergunta da
       carta nº 2 do Núcleo): a espera da casca é de 30 segundos, e o login pode gravar a linha depois que o app desistiu
       de esperar. Dizer "não foi" leva a pessoa a tocar de novo, e o relato entra duas vezes, com dois números. */
    /* Desde a entrega 39 do Núcleo, salva pelo Dalton (31/10/2026), o relato leva a `chave` e o segundo toque devolve o
       mesmo número: tocar de novo passou a ser seguro, e a frase diz isso. */
    mostrarErro(comSinal() ? 'A resposta do login não chegou. Toque de novo em Enviar: se o relato já tinha chegado, ele não entra duas vezes.'
      : 'Sem sinal agora. O relato não foi. Tente de novo quando o sinal voltar.');
  });
}

/* O celular guarda só a data do aviso mais novo que a pessoa já viu (FRONTEIRA §2.1): nada do conteúdo fica. */
function marcarAvisosVistos() {
  var p = pessoaAtual();
  if (!p || !E.avisos || !E.avisos.lista || !E.avisos.lista.length) return;
  var maisNovo = String(E.avisos.lista[0].data).slice(0, 10);
  if (maisNovo > String(p.vistoAvisos || '')) { E.avisosNovosAntes = p.vistoAvisos || ''; p.vistoAvisos = maisNovo; gravarPessoas(); }
}

/* ---------- as telas ----------
   O VISUAL É O DO PORTAL (Dalton, 21/10/2026: "a estrutura visual não está adequada ao que temos hoje no portal").
   As telas usam as classes da folha do Núcleo (estilo/nucleo.css), as mesmas do App.html do Portal: a tela de
   entrada com a moldura vermelha e a marca quadrada, a barra grafite com a marca horizontal, a saudação, o rótulo
   "Seus sistemas" e os cartões .n-modulo. O que só o app tem leva o prefixo app- e mora no index.html. */
var CODIGOS = { entrar: 'APP-01', primeiro: 'APP-02', trocar: 'APP-03', esqueci: 'APP-04', inicio: 'APP-05', avisos: 'APP-06', perfil: 'APP-07', envio: 'APP-08', termo: 'APP-09', relato: 'APP-10', agenda: 'APP-12', retidos: 'APP-13', retido: 'APP-14' , carro: 'APP-15', correcoes: 'APP-16', correcao: 'APP-17' };
var TELAS_DE_DENTRO = ['inicio', 'avisos', 'envio', 'perfil', 'termo', 'relato', 'agenda', 'retidos', 'retido', 'carro', 'correcoes', 'correcao'];
var AJUDAS = {
  correcoes: 'Os itens de notificação que estão no seu nome para corrigir. Toque num item para ver o que fazer e mandar a foto. Item devolvido mostra o motivo; o concluído fica na lista por 30 dias.',
  correcao: 'Tire a foto da correção e toque em "Enviar para conferência". Para mandar mais de uma foto, use "Salvar e acrescentar outra foto" e envie a última pelo botão de conferência. Sem sinal, a foto fica neste celular e sobe quando houver internet, com o App aberto.',
  carro: 'O documento e os laudos do carro que você dirige. O App baixa com internet e eles abrem sem ela; a data mostra quando cada um foi baixado. Trocou de carro, os do anterior saem do celular na próxima vez com internet. Na fiscalização vale o documento impresso que está no carro.',
  retidos: 'Veículos que o checklist reteve e que você pode liberar. Toque em "Ver o caso" para decidir. A lista precisa de sinal. Se o sinal cair na hora de decidir, a decisão fica guardada no celular e sobe depois, com você conectado; até lá o veículo continua retido. Passadas 24 horas, o App pergunta antes de enviar.',
  retido: 'Liberar pede a declaração marcada e o motivo. Manter retido pede o motivo. Quando aparecerem os campos, liberar pede também a foto do conserto ou o número da ordem de serviço, e manter pede o motivo da lista. Se aparecer a lista do que o carro tem pendente, marque só o que foi consertado: o resto continua aberto. As duas escolhas ficam registradas com o seu nome, a data e a hora. Precisa de sinal.',
  entrar: 'Entre com o seu CPF e a mesma senha do Portal. Quem já entrou neste celular aparece na lista: toque no seu nome e digite só a senha. Sem sinal, só entra quem já entrou neste celular com sinal antes. A entrada vale até o fim do dia; amanhã o app pede a senha de novo. Se o seu cadastro pedir a matrícula, o campo aparece embaixo da senha depois do primeiro "Entrar": digite só o número, como está no crachá ou no contracheque. Errar gasta uma das tentativas.',
  primeiro: 'Primeira vez no app ou no Portal: digite o CPF e crie a senha. Se o app pedir o seu e-mail, é para ele que vai uma senha nova no dia em que você esquecer a sua. Depois do toque em criar, o app pode perguntar se o e-mail da sua ficha está certo, pedir o código que chegou nele ou a sua data de nascimento. Se o e-mail não estiver certo, informe a data de nascimento, os 4 últimos números da conta do salário e o e-mail novo. Precisa de sinal.',
  trocar: 'Você entrou com uma senha temporária. Crie agora a sua senha, que vale também para o Portal.',
  esqueci: 'Digite o CPF. O sistema manda uma senha temporária para o e-mail cadastrado. Entre com ela, e o app pede para você criar a sua.',
  inicio: 'Em cima, o Acesso rápido: os formulários que você faz no dia a dia (checklist, relato, diário…). Cada botão abre direto o formulário, no próprio celular, mesmo sem sinal; o que você preencher vai quando houver sinal. Embaixo, os sistemas completos que você pode abrir, já com você entrado, agrupados por área. Os que estão apagados dizem o motivo. Os marcados "funciona sem sinal" abrem no próprio celular; os outros precisam de sinal.',
  agenda: 'A sua agenda e as suas tarefas, as mesmas do Portal: toque num dia da faixa para ver a lista dele; toque num item para abrir. Tarefa da empresa você marca como feita; compromisso seu você cria, edita e exclui, e só você o vê. Precisa de sinal: o que você criar vai na hora e, se for recusado, a frase aparece no formulário.',
  termo: 'A Compel pede que você leia e aceite este termo antes de abrir os sistemas. O aceite fica registrado com a data, e vale também para o Portal. Se o texto tiver um documento completo, ele abre pelo link. Precisa de sinal.',
  envio: 'O que foi feito no celular e ainda não chegou ao sistema. Fica guardado aqui e sobe sozinho quando houver sinal; "Enviar agora" manda na hora. Nada é apagado enquanto não chega. Se aparecer que o endereço do servidor mudou, avise a administração: o celular não manda para um endereço que não reconhece.',
  avisos: 'Em cima, o que é só para você (o problema que você relatou e foi corrigido, por exemplo): "Marcar como lido" tira o aviso daqui. Embaixo, as comunicações da Compel dos últimos 30 dias; as marcadas como "novo" chegaram depois da última vez que você abriu esta tela. Precisa de sinal.',
  relato: 'Algo deu errado no app, ou você tem uma ideia para ele? Marque "Deu erro" ou "Tenho uma sugestão" e conte com as suas palavras: no erro, o que você tentou fazer e o que apareceu; na sugestão, o que poderia melhorar. A tela, a versão do app e a hora vão junto, sozinhas. Se quiser, anexe um print (tire o print com o botão do celular antes de abrir aqui). Precisa de sinal. Quando o problema for corrigido, o aviso aparece em Avisos.',
  perfil: 'Os seus dados, como estão no cadastro. "Trocar de pessoa" deixa outra pessoa entrar neste celular. "Tirar meus dados deste celular" apaga daqui a sua entrada sem sinal. "Como está este celular" mostra a versão do app e de cada sistema que abre no celular, se o servidor confere e se o sistema abre sem sinal.'
};
/* A ajuda da tela mora no "?" da barra de cima (pedido do Dalton, 24/11/2026: o pessoal já aprendeu que "toda tela tem
   a ajuda em cima", e o link "Como funciona esta tela" lá embaixo deixava o app diferente do resto). O texto abre no
   alto da tela, perto do botão, e não embaixo, onde o "?" tocado deixaria a pessoa sem ver nada mudar. */
function caixaDeAjuda(tela, logado) {
  if (!E.ajuda || !AJUDAS[tela]) return;
  var alvo = logado ? $('corpo').firstElementChild : $('corpo').querySelector('.cartao');
  if (!alvo) return;
  var cx = document.createElement('div'); cx.className = 'aviso info'; cx.id = 'textoAjuda'; cx.textContent = AJUDAS[tela];
  alvo.insertBefore(cx, alvo.firstChild);
}
/* Na entrada não há barra de cima (como no Portal): o "?" fica no canto de cima da moldura vermelha. */
function botaoAjudaDaEntrada() {
  return '<button type="button" class="app-ajuda-entrada" data-acao="ajuda" aria-label="Ajuda desta tela" aria-expanded="' + (E.ajuda ? 'true' : 'false') + '">?</button>';
}
function mensagens() {
  return (E.erro ? '<div class="aviso erro" id="erro" role="alert">' + esc(E.erro) + '</div>' : '') + (E.ok ? '<div class="aviso ok" id="ok">' + esc(E.ok) + '</div>' : '');
}
function campo(id, rotulo, extra, dica) {
  return '<div class="campo"><label for="' + id + '">' + esc(rotulo) + '</label><input id="' + id + '" ' + extra + '>' + (dica ? '<div class="ajuda">' + esc(dica) + '</div>' : '') + '</div>';
}
function campoCpf() { return campo('cpf', 'Seu CPF', 'type="tel" inputmode="numeric" autocomplete="username" maxlength="14" placeholder="000.000.000-00"'); }
/* O botão de ver a senha digitada (pedido do Dalton, 26/10/2026; padrão da Interface, claude/PADRAO_VER_SENHA.md, com
   as classes n-senha-linha e n-ver-senha da folha do Núcleo).
   Duas diferenças do padrão, as duas porque o app é feito de outro jeito que o Portal:
   - não há a lista CAMPOS_DE_SENHA. Todo campo de senha do app nasce desta função, então o campo e o botão saem juntos
     e não têm como se desencontrar (o defeito que a lista e a conferência do padrão existem para pegar);
   - não há o esconderTodasAsSenhas. A casca refaz a tela inteira a cada mudança (desenhar), e o campo volta escondido
     e vazio sozinho. A bateria (T39) confere as duas coisas.
   O botão é o ícone do olho DENTRO do campo, à direita, e não um botão escrito ao lado: decisão do Dalton (26/10/2026,
   13h07), depois de ver o botão escrito na tela. O olho aberto quer dizer "toque para ver"; o olho cortado, "toque para
   esconder". Quem não vê o ícone ouve o estado pelo nome ("Mostrar senha"/"Esconder senha"), sem aria-pressed, como a
   Interface decidiu (um estado, uma fonte). */
var OLHO_ABERTO = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
var OLHO_CORTADO = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M4 20L20 4"/></svg>';
function campoSenha(id, rotulo, nova) {
  return '<div class="campo"><label for="' + id + '">' + esc(rotulo) + '</label><div class="n-senha-linha">' +
    '<input id="' + id + '" type="password" data-senha="1" autocomplete="' + (nova ? 'new-password' : 'current-password') + '">' +
    '<button type="button" class="n-ver-senha" id="ver_' + id + '" data-acao="verSenha" data-campo="' + id + '" data-a-vista="nao" aria-label="Mostrar senha">' + OLHO_ABERTO + '</button>' +
    '</div></div>';
}
function alternarVerSenha(id) {
  var c = $(id), b = $('ver_' + id);
  if (!c || !b) return;
  var aVista = c.type !== 'text';
  c.type = aVista ? 'text' : 'password';
  b.innerHTML = aVista ? OLHO_CORTADO : OLHO_ABERTO;
  b.setAttribute('data-a-vista', aVista ? 'sim' : 'nao');
  b.setAttribute('aria-label', (aVista ? 'Esconder' : 'Mostrar') + ' senha');
  c.focus();
  try { c.setSelectionRange(c.value.length, c.value.length); } catch (e) { /* campo que não aceita cursor: só não move */ }
}
function botao(acao, texto, ocupado, fantasma, desligado) {
  return '<button type="button" class="btn' + (fantasma ? ' fantasma' : '') + '" data-acao="' + acao + '"' + (desligado ? ' disabled' : '') + '>' + esc(texto) + '</button>';
}
function semLogin() { return enderecoDoLogin() ? '' : '<div class="aviso atencao" id="semLogin">O app ainda não está ligado ao login do Núcleo. Por enquanto, ninguém entra.</div>'; }
function semSinalNaEntrada() { return '<div class="aviso atencao app-sem-sinal' + (comSinal() ? ' oculto' : '') + '">Sem sinal: só entra quem já entrou neste celular.</div>'; }
// A tela de entrada é a do Portal: a moldura vermelha, a marca quadrada e o rodapé da Compel. O código da tela fica no
// mesmo canto das outras telas, como no Portal (o App.html dele explica: quem liga para pedir ajuda procura ali).
function telaDeEntrada(tela, corpo, avisoJaPosto) {
  return '<div class="login-tela"><span class="n-codigo-tela">' + CODIGOS[tela] + '</span><div class="moldura">' + botaoAjudaDaEntrada() +
    '<div class="login-marca"><svg class="logo-oficial" role="img" aria-label="Grupo Compel"><use href="#marca-quadrada"/></svg><div class="sub">App</div></div>' +
    '<div class="cartao">' + semLogin() + semSinalNaEntrada() + corpo + (avisoJaPosto ? '' : mensagens()) + '</div>' +
    '<div class="login-rodape">Desde 1983, entregando excelência em energia elétrica.</div><div class="app-versao">versão ' + esc(VERSAO_APP) + '</div></div></div>';
}

function telaEntrar() {
  var ja = Object.keys(E.pessoas).map(function (k) { return { chave: k, p: E.pessoas[k] }; })
    .sort(function (a, b) { return String(a.p.nome).localeCompare(String(b.p.nome)); });
  var comNome = E.escolhida && E.pessoas[E.escolhida], h = '';
  if (saidaVencida()) anotarAvisoDaSaida();
  if (saidaVencida()) h += '<div class="aviso erro" id="avisoSaida">Há lançamento por enviar neste celular que o App não consegue mais enviar sozinho. Se for seu, entre com sinal para enviar.</div>';
  if (ja.length) {
    h += '<p class="etiqueta app-rotulo">Já entraram neste celular</p><div class="app-pessoas">' + ja.map(function (x) {
      var trava = x.p.travadoAte && Date.parse(x.p.travadoAte) > Date.now();
      return '<button type="button" data-acao="escolher" data-chave="' + esc(x.chave) + '" class="' + (E.escolhida === x.chave ? 'ativo' : '') + '"><span class="app-inicial">' + esc(primeiroNome(x.p.nome).charAt(0)) + '</span><span class="app-quem"><b>' + esc(x.p.nome) + '</b><small>' + esc(x.p.funcao || '') + '</small></span>' + (trava ? '<span class="selo andando">aguarde</span>' : '') + '</button>';
    }).join('') + '<button type="button" data-acao="escolher" data-chave="" class="' + (comNome ? '' : 'ativo') + '"><span class="app-inicial">+</span><span class="app-quem"><b>Outra pessoa</b><small>Entrar com o CPF</small></span></button></div>';
  }
  var peloCpf = !comNome || cartaoPedeCpf(comNome);
  if (comNome && !peloCpf) h += '<p class="n-saudacao app-ola">Olá, ' + esc(primeiroNome(comNome.nome)) + '.</p>' + campoSenha('senha', 'Senha de ' + primeiroNome(comNome.nome));
  else if (comNome) h += '<p class="n-saudacao app-ola">Olá, ' + esc(primeiroNome(comNome.nome)) + '.</p><p class="app-dica-cpf">Desta vez o login pede o seu CPF. Depois desta entrada, volta a ser só a senha.</p>' + campoCpf() + campoSenha('senha', 'Senha de ' + primeiroNome(comNome.nome));
  else h += campoCpf() + campoSenha('senha', 'Sua senha');
  armarMatriculaDesdeOInicio(peloCpf ? null : comNome);
  h += campoMatricula();
  h += botao(peloCpf ? 'entrarCpf' : 'entrarEscolhida', E.ocupado ? 'Entrando…' : 'Entrar', E.ocupado, false, E.ocupado || !enderecoDoLogin());
  h += botao('irPrimeiro', 'Primeiro acesso: criar a senha', false, true) + botao('irEsqueci', 'Esqueci minha senha', false, true);
  return telaDeEntrada('entrar', h);
}
function telaPrimeiro() {
  // 823: com a confirmação ligada o e-mail não se digita aqui; ele é o da ficha, que a pessoa confirma ou troca.
  var p = E.prova, semEmail = E.confirmaEmail || !!(p && (p.emailCerto || p.tipo === 'EMAIL_CERTO'));
  return telaDeEntrada('primeiro', '<p class="etiqueta n-secao app-sem-margem">Primeiro acesso</p>' + campoCpf() +
    (semEmail ? '' : campo('email', 'Seu e-mail', 'type="email" inputmode="email" autocomplete="email" placeholder="nome@dominio.com"', 'É por aqui que a senha temporária chega, se um dia você esquecer a sua.')) +
    campoSenha('senha', 'Crie uma senha', true) + campoSenha('senha2', 'Repita a senha', true) + campoMatricula() + avisoDaProva() + campoDaProva() +
    (p && p.tipo === 'EMAIL_CERTO' ? '' : botao('criarSenha', E.ocupado ? 'Criando…' : p && p.tipo === 'TROCA' ? 'Continuar' : 'Criar senha e entrar', E.ocupado, false, E.ocupado || !enderecoDoLogin())) + botao('irEntrar', 'Voltar', false, true), !!p);
}
/* 823: com um passo de confirmação aberto, o aviso vem antes dos campos novos; embaixo do "Voltar" a pessoa só o via rolando.
   `alert` nos dois: a tela é redesenhada inteira, e um `status` que já nasce escrito o leitor de tela costuma não falar. */
function avisoDaProva() {
  var m = E.prova ? mensagens().replace(' role="alert"', '').replace(/ id="(erro|ok)"/g, ' id="$1" role="alert"') : '';
  return m ? '<div class="app-aviso-prova">' + m + '</div>' : '';
}
function telaTrocar() {
  return telaDeEntrada('trocar', '<p class="etiqueta n-secao app-sem-margem">Troca de senha</p><p>Escolha uma senha sua para continuar. A que você usou agora (a senha temporária, ou a que a administração pediu para trocar) deixa de valer.</p>' +
    campoSenha('senha', 'Nova senha', true) + campoSenha('senha2', 'Repita a nova senha', true) +
    botao('trocarSenha', E.ocupado ? 'Gravando…' : 'Salvar e continuar', E.ocupado, false, E.ocupado) + botao('irEntrar', 'Cancelar', false, true));
}
function telaEsqueci() {
  return telaDeEntrada('esqueci', '<p class="etiqueta n-secao app-sem-margem">Esqueci minha senha</p>' + campoCpf() +
    botao('esqueciSenha', E.ocupado ? 'Pedindo…' : 'Mandar uma senha nova para o meu e-mail', E.ocupado, false, E.ocupado || !enderecoDoLogin()) + botao('irEntrar', 'Voltar', false, true));
}

/* O INÍCIO EM DUAS PARTES (decisão do Dalton, 27/10/2026, 20h07; desenho em DESENHO_ACESSO_RAPIDO_NO_APP_27-10.md).
   Em cima, o ACESSO RÁPIDO: um botão por formulário que a pessoa pode fazer, venha do bloco que vier, abrindo direto o
   formulário, no celular e sem sinal ("se eu quiser ver acesso rápido, eu caio direto já nos checklists, nos
   formulários que aquela função ou aquela pessoa pode ter"). Embaixo, os SISTEMAS COMPLETOS, agrupados pela coluna
   GRUPO da MODULOS, como no menu do Portal.
   Quem vê cada atalho é o bloco que declara (bloco.json, `atalhos`), pelo perfil da pessoa naquele módulo, que é o que
   o login devolve da ACESSOS. O cartão do sistema completo de um bloco aparece só para os perfis do `completo` dele.
   Quem só tem acesso rápido não vê a parte de baixo (Dalton: "ele vê só o que precisa ver"). */
/* A célula PERFIL da ACESSOS pode trazer dois perfis separados por vírgula ("VIABILIZADOR,FECHADOR"): o Núcleo a devolve
   como está escrita, e separar aqui é a leitura segura (carta nº 1 do Núcleo ao App, ao Suporte e ao Financeiro,
   28/10/2026). Quem tem um perfil só não muda nada. */
function perfisDaCelula(perfil) { return String(perfil || '').split(',').map(function (x) { return x.trim().toUpperCase(); }).filter(String); }
function perfilNaLista(lista, perfil) {
  var meus = perfisDaCelula(perfil);
  return (lista || []).some(function (x) { x = String(x).trim().toUpperCase(); return x === '*' || meus.indexOf(x) >= 0; });
}
function enderecoBom(m) { return !!m.url && /^https:\/\/\S+$/.test(m.url); }
function atalhosDe(p) {
  var l = [], porBloco = E.atalhosDaPessoa || {}, mat = cascaMatricula(p.matricula);
  (p.modulos || []).forEach(function (m) {
    // Módulo travado ou com o endereço com defeito não dá atalho: o formulário abriria e não teria para onde mandar.
    if (m.liberado === false || !enderecoBom(m)) return;
    /* Operação no modo servidor: o bloco antigo não abre (telaDoCelular devolve null), mas o botão do Acesso rápido continua, com os
       atalhos e perfis que o bloco.json declara, e o toque abre o sistema novo (abrirAtalho). Sem isso o encarregado só achava a
       Operação em Sistemas completos (relato do Dalton, 30/11/2026). */
    var b = operacaoNoServidor(m) ? cascaBlocoDoModulo(m.modulo) : telaDoCelular(m);
    if (!b || !Array.isArray(b.atalhos)) return;
    // A lista que o bloco mandou para esta pessoa, quando ele mandou (Casca.atalhosDaPessoa); senão, o padrão do bloco.json.
    var dele = porBloco[b.id] && Array.isArray(porBloco[b.id][mat]) ? porBloco[b.id][mat] : null;
    b.atalhos.forEach(function (a) { if (dele ? dele.indexOf(a.id) >= 0 : perfilNaLista(a.perfis, m.perfil)) l.push({ bloco: b, atalho: a, modulo: m }); });
  });
  return l;
}
function vaiAosCompletos(m) { var b = telaDoCelular(m); return !b || !Array.isArray(b.completo) || perfilNaLista(b.completo, m.perfil); }
function cartaoDoModulo(m, i) {
  // O endereço vem da célula URL da MODULOS como está, só sem os espaços das pontas (carta nº 11 do Núcleo, 21/10/2026).
  // Uma quebra de linha ou um espaço no meio não sai com o trim, e o endereço não abre em lugar nenhum: o cartão diz
  // que a célula está com defeito, em vez de abrir uma página de erro do Google.
  var breve = !m.url, defeito = !breve && !enderecoBom(m), travado = m.liberado === false, local = !!abreNoCelular(m), semRede = !comSinal() && !local;
  var motivo = travado ? (m.motivo || 'Ainda não liberado.') : breve ? 'Em breve.' : defeito ? 'O endereço deste sistema está com defeito na planilha. Avise a administração.' : semRede ? 'Precisa de sinal para abrir.' : '';
  return '<button type="button" class="n-modulo' + (motivo ? ' n-bloqueado' : '') + '" data-acao="abrirModulo" data-i="' + i + '"' + (motivo || E.ocupado ? ' disabled' : '') + '>' +
    // Quadro pequeno, dois por linha, emoji num quadrinho cinza à esquerda (decisão do Dalton de 12/11/2026, 16h45:
    // "emoji, mas com os quadros menores"). Sem emoji na MODULOS, o quadrinho fica com a inicial, para a coluna não dançar.
    '<span class="n-icone" aria-hidden="true">' + esc(m.icone || String(m.nome || m.modulo || '?').charAt(0)) + '</span><span class="app-sis-texto"><span class="n-nome">' + esc(m.nome || m.modulo) + '</span>' +
    (m.perfil ? '<span class="n-perfil">' + esc(m.perfil) + '</span>' : '') + (motivo ? '<span class="n-motivo">' + esc(motivo) + '</span>' : local ? '<span class="n-perfil app-local">funciona sem sinal</span>' : '') + '</span></button>';
}
function telaInicio() {
  var p = pessoaAtual(), mods = p.modulos || [];
  var h = '<p class="n-saudacao">Olá, ' + esc(primeiroNome(p.nome)) + '.</p>' + mensagens();
  // O aviso da localização de uso (569): o mesmo texto do app do campo. Sem o "Entendi", nada é registrado.
  if (cascaUsoLigado() && E.usoViu && !E.usoViu[E.atual.chave]) h += '<div class="aviso info" id="avisoLocalizacao">' + esc(CASCA_AVISO_DE_COLETA) + ' ' + botao('entendiLocalizacao', 'Entendi', false, true) + '</div>';
  h += htmlDaNotificacao(false);
  h += avisoDaFilaPresa();
  var n = quantosNovos();
  if (n) h += '<div class="aviso info" id="avisoNovo">' + (n === 1 ? 'Há 1 aviso novo.' : 'Há ' + n + ' avisos novos.') + ' <a href="#" data-aba="avisos">Ver</a></div>';
  // O atalho com "noInicio": false não vira botão aqui, mas continua em atalhosDe: a agenda abre o formulário por ele.
  var todos = atalhosDe(p).filter(function (x) { return x.atalho.noInicio !== false; });
  /* O atalho "relato" vai para o topo, em largura toda (casca 1.22.0; desenho §2 e §11, Dalton 12/11/2026): quem precisa
     relatar um acidente está com pressa, e o botão no meio da grade parece mais um formulário. O primeiro que aparecer vale. */
  var relatar = todos.filter(function (x) { return x.atalho.id === 'relato'; })[0], atalhos = todos.filter(function (x) { return x !== relatar; });
  if (relatar) h += '<button type="button" class="app-relatar-inicio" id="relatarTopo" data-acao="atalho" data-bloco="' + esc(relatar.bloco.id) + '" data-atalho="relato"' + (E.ocupado ? ' disabled' : '') + '>' +
    '<span class="app-relatar-inicio-icone" aria-hidden="true">' + esc(relatar.atalho.icone || '⚠️') + '</span><span><b>' + esc(relatar.atalho.nome) + '</b><small>Funciona sem sinal</small></span></button>';
  h += htmlDoCartaoDasCorrecoes() + htmlDasDecisoes();
  h += htmlDoCartaoDoCarro();
  var mat = cascaMatricula(p.matricula), retidos = quantosRetidos();
  if (atalhos.length || retidos) h += '<p class="etiqueta n-secao">Acesso rápido</p><div class="app-atalhos" id="atalhos">' + (retidos ? atalhoDosRetidos(retidos) : '') + atalhos.map(function (x) {
    var rb = ((E.resumos || {})[x.bloco.id] || {})[mat], r = resumoDoDia(rb && rb.itens && rb.itens[x.atalho.id], rb && rb.em, p);
    return '<button type="button" class="app-atalho" data-acao="atalho" data-bloco="' + esc(x.bloco.id) + '" data-atalho="' + esc(x.atalho.id) + '"' + (E.ocupado ? ' disabled' : '') + '>' +
      (r && r.numero ? '<span class="app-atalho-numero" aria-label="' + r.numero + ' pendente(s)">' + (r.numero > 99 ? '99+' : r.numero) + '</span>' : '') +
      (x.atalho.icone ? '<span class="app-atalho-icone" aria-hidden="true">' + esc(x.atalho.icone) + '</span>' : '') +
      '<span class="app-atalho-nome">' + esc(x.atalho.nome) + '</span><span class="app-atalho-de">' + esc(r && r.linha ? r.linha : (x.modulo.nome || x.bloco.nome)) + '</span>' +
      (r && typeof r.progresso === 'number' ? '<span class="app-atalho-barra" aria-hidden="true"><i style="width:' + Math.round(r.progresso * 100) + '%"></i></span>' : '') + '</button>';
  }).join('') + '</div>';
  var completos = [];
  mods.forEach(function (m, i) { if (vaiAosCompletos(m)) completos.push({ m: m, i: i }); });
  if (completos.length) {
    // Os soltos vêm antes dos grupos, como no menu do Portal: embaixo do último grupo eles pareceriam estar dentro dele.
    // A ordem dentro de cada parte é a do login (a coluna ORDEM): a casca não ordena nada (carta nº 9 do Núcleo).
    var soltos = completos.filter(function (x) { return !String(x.m.grupo || '').trim(); }), grupos = [], porGrupo = {};
    completos.forEach(function (x) {
      var g = String(x.m.grupo || '').trim();
      if (!g) return;
      if (!porGrupo[g]) { porGrupo[g] = []; grupos.push(g); }
      porGrupo[g].push(x);
    });
    var grade = function (l) { return '<div class="n-grade">' + l.map(function (x) { return cartaoDoModulo(x.m, x.i); }).join('') + '</div>'; };
    h += '<p class="etiqueta n-secao">' + (atalhos.length ? 'Sistemas completos' : 'Seus sistemas') + '</p><div id="modulos">' +
      (soltos.length ? grade(soltos) : '') +
      grupos.map(function (g) { return '<p class="etiqueta app-grupo">' + esc(g) + '</p>' + grade(porGrupo[g]); }).join('') + '</div>';
  } else if (!atalhos.length) h += '<div class="vazio" id="semModulos">Nenhum sistema liberado para você ainda.<br>Fale com o seu supervisor.</div>';
  return '<div class="conteudo">' + h + '</div>';
}
/* O resumo fica guardado até o bloco mandar outro (vale sem sinal). Passada a meia-noite, o que fala de "hoje" e a
   barrinha são de ontem e saem; o resto (vencidas, pendentes) continua valendo. */
function resumoDoDia(r, em, p) {
  if (!r || !em || diaNoFuso(new Date(em), fusoDe(p)) === diaNoFuso(new Date(), fusoDe(p))) return r;
  return { numero: r.numero, linha: String(r.linha || '').split(' · ').filter(function (t) { return !/ hoje$/.test(t); }).join(' · ') };
}
/* O atalho abre a tela do bloco direto no formulário: o contexto { abrir: id } vai no fragmento, que nunca sai do
   celular, e funciona sem sinal (o mesmo caminho do Casca.abrirBloco, desde a casca 1.7). Sem `de=`, de propósito: o
   `de` só aceita um bloco, e sem ele o voltar do bloco já traz para o Início. */
function abrirAtalho(id, atalho) {
  var b = cascaBloco(id);
  // Operação no modo servidor: o atalho abre o mesmo destino do cartão (o sistema novo, com o token), nunca a tela do bloco antigo.
  var pe = pessoaAtual(), io = b && b.servidor === 'OPERACAO' ? agIndiceDoModulo('OPERACAO') : -1;
  if (pe && io >= 0 && operacaoNoServidor(pe.modulos[io])) return abrirModulo(io);
  /* O atalho com "tela" (casca 1.31.0) é uma tela do sistema novo, e não do bloco (a FIN-24 do Financeiro): com o módulo no servidor
     novo ele abre o sistema já nela, com o token, como o cartão. Com o módulo ainda no Apps Script, segue para a tela do bloco. */
  var at = b && Array.isArray(b.atalhos) ? b.atalhos.filter(function (a) { return a.id === atalho; })[0] : null;
  var im = at && at.tela && b.servidor ? agIndiceDoModulo(b.servidor) : -1;
  if (pe && im >= 0 && cascaSistemaNovoDe(b.servidor, pe.modulos[im].url)) return abrirModulo(im, at.tela);
  if (!b || !b.entrada || !at) return;
  /* O `toque` muda a cada toque no cartão e fica igual quando o navegador reabre a página morta (a câmera mata a página no
     Android e o navegador a restaura com o MESMO endereço). O bloco compara com o do rascunho e sabe se é restauração ou
     toque novo, sem depender de o celular contar a reabertura como recarga (carta nº 29 da Segurança, 16/11/2026). */
  /* O atalho que só abre o módulo ("inicio") vai sem contexto, como o cartão: com ele o bloco apagava o preenchimento
     pela metade, e a pessoa que voltava do meio de uma inspeção perdia tudo ao tocar em Segurança (25/12/2026). */
  location.href = atalho === 'inicio' ? b.entrada : b.entrada + '#ctx=' + cascaB64Url(JSON.stringify({ abrir: atalho, toque: Date.now() }));
}
function telaAvisos() {
  var p = pessoaAtual(), h = '<p class="etiqueta n-secao app-sem-margem">Avisos</p>' + mensagens() + htmlDaNotificacao(true);
  var retidos = quantosRetidos();
  if (retidos) h += '<p class="etiqueta n-secao">Precisa de você</p><button type="button" class="cartao app-pessoal app-precisa" id="retidosNosAvisos" data-acao="verRetidos"><b class="app-titulo">' + retidos + (retidos === 1 ? ' veículo retido esperando você' : ' veículos retidos esperando você') + '</b><span>Frota · toque para ver e decidir</span></button>';
  if (!comSinal()) h += '<div class="aviso atencao">Sem sinal: os avisos aparecem quando o celular tiver sinal.</div>';
  else if (!E.avisos) h += '<div class="carregando">Buscando os avisos…</div>';
  else if (E.avisos.erro) h += '<div class="aviso atencao">' + esc(E.avisos.erro) + '</div>';
  else if (!retidos && !E.avisos.lista.length && !(E.avisos.fixas || []).length && !(E.avisos.pessoais && E.avisos.pessoais.length)) h += '<div class="vazio" id="semAvisos">Nenhum aviso nos últimos ' + DIAS_DOS_AVISOS + ' dias.</div>';
  else {
    /* Só com fixas (ou só com avisos da pessoa) a tela mostra o que há, sem a frase de "nenhum aviso": a frase seria
       falsa, porque a pessoa está vendo avisos. */
    if (retidos && (E.avisos.pessoais || []).length) h += '<p class="etiqueta n-secao">Para você</p>';
    h += avisosPessoaisHtml();
    if (retidos && (E.avisos.lista.length || (E.avisos.fixas || []).length)) h += '<p class="etiqueta n-secao">Comunicados</p>';
    if (E.avisos.lista.length) h += '<div id="listaAvisos">' + E.avisos.lista.map(function (a) {
      return cartaoDeAviso(a, String(a.data).slice(0, 10) > String(E.avisosNovosAntes !== undefined ? E.avisosNovosAntes : p.vistoAvisos || ''), false);
    }).join('') + '</div>';
    if ((E.avisos.fixas || []).length) h += '<div id="listaFixas">' + E.avisos.fixas.map(function (a) { return cartaoDeAviso(a, false, true); }).join('') + '</div>';
  }
  return '<div class="conteudo">' + h + '</div>';
}
function cartaoDeAviso(a, novo, fixa) {
  /* A `proporcao` sai das medidas da imagem desde 22/10/2026 (carta nº 15 do Núcleo), e pode vir com decimal
     ("1.91:1"). Ela só reserva o espaço antes de a arte chegar; o `object-fit: contain` não deixa deformar. O
     `arte: ''` (a linha vem sem imagem em vez de sumir) desenha o cartão sem a imagem. A fixa não leva data na tela:
     ela não tem. */
  var prop = /^\d+(\.\d+)?:\d+(\.\d+)?$/.test(String(a.proporcao || '')) ? String(a.proporcao).replace(':', ' / ') : '4 / 5';
  return '<div class="cartao aviso-item' + (fixa ? ' app-fixa' : '') + '"><div class="app-linha">' + (a.categoria ? '<span class="app-cat">' + esc(a.categoria) + '</span>' : '') + (novo ? '<span class="app-novo">novo</span>' : '') + '</div>' +
    '<b class="app-titulo">' + esc(a.titulo) + '</b>' + (fixa ? '' : '<span class="app-data">' + esc(brDe(a.data)) + '</span>') +
    (a.arte ? '<img src="' + esc(a.arte) + '" alt="' + esc(a.titulo) + '" loading="lazy" style="aspect-ratio:' + prop + '">' : '') +
    (a.link ? '<a class="link-texto" href="' + esc(a.link) + '" target="_blank" rel="noopener">Abrir</a>' : '') + '</div>';
}
function indiceDoModulo(nome) {
  var ms = (pessoaAtual() || {}).modulos || [];
  for (var i = 0; i < ms.length; i++) if (ms[i].modulo === nome && ms[i].url && ms[i].liberado !== false) return i;
  return -1;
}
function temModulo(nome) { return indiceDoModulo(nome) >= 0; }
function avisosPessoaisHtml() {
  var l = E.avisos && E.avisos.pessoais || [];
  if (!l.length) return '';
  return '<div id="avisosPessoais">' + l.map(function (a) {
    return '<div class="cartao aviso-item app-pessoal">' + (a.origem ? '<div class="app-linha"><span class="app-cat">' + esc(a.origem) + '</span></div>' : '') +
      '<p class="app-texto">' + esc(a.texto) + '</p>' + (a.criadoEm ? '<span class="app-data">' + esc(brDe(a.criadoEm)) + '</span>' : '') +
      (/^https:\/\/\S+$/.test(String(a.link || '')) ? '<a class="link-texto" href="' + esc(a.link) + '" target="_blank" rel="noopener">Abrir</a>' : '') +
      (a.modulo && temModulo(a.modulo) ? '<button type="button" class="btn fantasma auto" data-acao="abrirDoAviso" data-modulo="' + esc(a.modulo) + '"' + (E.ocupado ? ' disabled' : '') + '>Abrir o sistema</button>' : '') +
      (a.marcavel === true ? '<button type="button" class="btn fantasma auto" data-acao="marcarLido" data-id="' + esc(a.id) + '"' + (comSinal() && !E.ocupado ? '' : ' disabled') + '>Marcar como lido</button>' : '') + '</div>';
  }).join('') + '</div>';
}
/* ---------- veículo retido (pedido 231; desenho aprovado pelo Dalton em 25/12/2026) ----------
   Quem pode liberar é o servidor da Segurança que diz: ele manda só os retidos das bases da pessoa, e nada enquanto a chave
   dele (SEG_APP_RETIDOS) está desligada. O celular não guarda a lista: liberar precisa de sinal, e lista velha mandaria a
   pessoa decidir sobre veículo que já saiu. */
var RETIDOS_VALE_MS = 5 * 60000;
function blocoDosRetidos(p) {
  var m = (p && p.modulos) || [], seg = m.filter(function (x) { return x.modulo === 'SEGURANCA' && x.liberado !== false && x.url; })[0];
  // Liberar é de engenheiro, Frota e gestor da base: o colaborador sem a Frota nem pergunta (cada pergunta nova gasta um token).
  if (!seg || (String(seg.perfil || '').toUpperCase() === 'COLABORADOR' && !m.some(function (x) { return x.modulo === 'FROTA'; }))) return null;
  return cascaBlocoDoModulo('SEGURANCA');
}
function retidosDaPessoa() { return E.retidos && E.atual && E.retidos.chave === E.atual.chave ? E.retidos : null; }
function quantosRetidos() { var R = retidosDaPessoa(); return R && R.itens ? R.itens.length : 0; }
function pedirAosRetidos(corpo, ms) {
  var p = pessoaAtual();
  return cascaPostarComSessaoEm(blocoDosRetidos(p), p, cascaMatricula(p.matricula), corpo, ms);
}
function oQueOCasoMostra(R) {
  var x = R.caso && (R.itens || []).filter(function (i) { return i.id === R.caso.id; })[0];
  return JSON.stringify([(R.motivos || []).length, (x && x.pendencias) || []]);
}
function buscarRetidos(forcar) {
  var p = pessoaAtual();
  if (!p || !p.sessao || !comSinal() || !enderecoDoLogin() || !cascaMatricula(p.matricula) || !blocoDosRetidos(p)) return;
  var R = retidosDaPessoa();
  if (!R) R = E.retidos = { chave: E.atual.chave, itens: null, texto: '' };
  if (R.buscando || (!forcar && R.quando && Date.now() - R.quando < RETIDOS_VALE_MS)) return;
  R.buscando = true;
  var versao = R.versao || 0;
  pedirAosRetidos({ acao: 'retidos' }).then(function (r) {
    // Pedida antes de uma decisão: pode trazer o veículo que acabou de sair. A busca de depois é que vale.
    if ((R.versao || 0) !== versao) return;
    R.buscando = false;
    if (E.retidos !== R || retidosDaPessoa() !== R) return;
    // Na tela do caso só se redesenha quando o que ela mostra mudou (chave ligada com a lista já aberta, pendências novas).
    var antes = oQueOCasoMostra(R);
    if (r && r.ok === true && Array.isArray(r.itens)) {
      // A janela aparece uma vez por abertura do app (o desenho): só na primeira lista que chega.
      if (R.itens === null && r.itens.length && E.tela !== 'retidos' && E.tela !== 'retido') R.perguntar = true;
      R.itens = r.itens; R.conferido = r.rodouConferido !== false; R.prova = r.provaNaBaixa === true; R.motivos = Array.isArray(r.motivosDeManter) ? r.motivosDeManter : []; R.erro = ''; R.quando = Date.now();
    } else {
      // Chave desligada ou servidor sem a ação: a tela fica como se não existisse. O erro só aparece na lista.
      R.erro = (r && r.erro) || 'Não consegui buscar os veículos retidos.';
    }
    if (telaLogada() && E.tela !== 'relato' && E.tela !== 'agenda' && (E.tela !== 'retido' || oQueOCasoMostra(R) !== antes)) desenhar();
  }, function () { if ((R.versao || 0) === versao) R.buscando = false; });
}
function diaEHora(iso) {
  var d = new Date(iso); if (isNaN(d.getTime())) return '';
  function dois(n) { return (n < 10 ? '0' : '') + n; }
  return dois(d.getDate()) + '/' + dois(d.getMonth() + 1) + ' às ' + dois(d.getHours()) + 'h' + dois(d.getMinutes());
}
/* A última decisão de "manter retido", para quem abre depois não decidir às cegas. Servidor sem o campo: nada aparece. */
function quemManteve(x) {
  var m = x.mantido; if (!m) return '';
  return '<p class="app-texto app-mantido">Mantido retido' + (m.quem ? ' por ' + esc(m.quem) : '') + (diaEHora(m.em) ? ' em ' + diaEHora(m.em) : '') + '.</p>';
}
function atalhoDosRetidos(n) {
  return '<button type="button" class="app-atalho" id="atalhoRetidos" data-acao="verRetidos"' + (E.ocupado ? ' disabled' : '') + '><span class="app-atalho-numero" aria-label="' + n + ' pendente(s)">' + (n > 99 ? '99+' : n) + '</span>' +
    '<span class="app-atalho-icone" aria-hidden="true">🚚</span><span class="app-atalho-nome">Veículos retidos</span><span class="app-atalho-de">Liberar ou manter</span></button>';
}
function janelaDosRetidos(tela) {
  var R = retidosDaPessoa(), caixa = $('janelaRetidos'), n = quantosRetidos();
  if (!(tela === 'inicio' && R && R.perguntar && n)) { if (caixa) caixa.remove(); return; }
  if (!caixa) {
    caixa = document.createElement('div'); caixa.id = 'janelaRetidos'; caixa.className = 'app-janela';
    caixa.setAttribute('role', 'dialog'); caixa.setAttribute('aria-modal', 'true'); caixa.setAttribute('aria-labelledby', 'janelaRetidosTexto');
    document.body.appendChild(caixa);
  }
  caixa.innerHTML = '<div class="cartao"><p class="etiqueta n-secao app-sem-margem">Pendência sua</p><p id="janelaRetidosTexto"><b>Você tem ' + n +
    (n === 1 ? ' veículo retido que foi impedido' : ' veículos retidos que foram impedidos') + ' de trabalhar. Deseja revisar?</b></p>' +
    '<button type="button" class="btn" data-acao="verRetidos">Revisar</button><button type="button" class="btn secundario" data-acao="retidosAgoraNao">Agora não</button></div>';
}
function tituloDoRetido(x) { return esc(x.placa) + (x.base ? ' · ' + esc(x.base) : ''); }
/* ---------- a decisão sem sinal (840) ----------
   Quem libera está no pátio, muitas vezes sem sinal. A decisão, com a foto, fica no banco do celular e sobe sozinha, como a
   foto da correção (correcoes.js). Até o servidor confirmar, o veículo CONTINUA RETIDO, e a tela diz isso.
   As travas (Revisão 2 nº 4093 e Linha, 01/01/2027): uma decisão por veículo, e a nova substitui a anterior; apagada não
   sobe; a que já saiu não se apaga; só sobe com quem decidiu conectado; com mais de 24 horas, só se a pessoa confirmar.
   Se o servidor recebeu e a resposta se perdeu, liberar de novo volta recusado ("já foi liberado"); manter de novo, depois
   de 5 minutos, fica registrado duas vezes no histórico. */
var RET = { envios: [], enviando: null, repetir: false, indo: '', apagadas: {} };
var RET_VALE_SOZINHA_MS = 24 * 36e5;
function retMarca(x) { return x.id + '|' + x.quando; }
/* As duas horas são do relógio do celular: o servidor usa a diferença, e assim relógio errado não engana a conferência de
   "alguém manteve o veículo depois da sua decisão". */
function retComEnvio(corpo) { return Object.assign({ enviadoEm: new Date().toISOString() }, corpo); }
function retVencida(x) { return Date.now() - new Date(x.confirmada || x.quando).getTime() > RET_VALE_SOZINHA_MS; }
/* Tira na hora: a marca vale para o envio que está para começar, antes mesmo de o banco apagar. */
function retTirar(x) {
  RET.apagadas[retMarca(x)] = true;
  RET.envios = RET.envios.filter(function (y) { return retMarca(y) !== retMarca(x); });
  return retBanco.apagar('envios', x.id);
}
var retBanco = cascaBanco('app-compel-retidos', 1, { envios: 'id' });
function retLerFila() {
  return retBanco.listar('envios').then(function (l) { RET.envios = (l || []).sort(function (a, b) { return a.quando < b.quando ? -1 : 1; }); });
}
function retMinhas() { var chave = E.atual && E.atual.chave; return RET.envios.filter(function (x) { return x.chave === chave; }); }
function retDoCaso(id) { return retMinhas().filter(function (x) { return x.idRetencao === id && x.estado !== 'enviado'; })[0]; }
function retEsperando() { return retMinhas().filter(function (x) { return x.estado === 'esperando'; }); }
function retRedesenhar() { if (telaLogada() && ['inicio', 'retidos', 'retido', 'envio'].indexOf(E.tela) >= 0) desenhar(); }
function retGuardar(x, corpo) {
  var envio = { id: E.atual.chave + '|' + x.id, chave: E.atual.chave, idRetencao: x.id, placa: x.placa, corpo: corpo, quando: new Date().toISOString(), estado: 'esperando', erro: '' };
  return retBanco.gravar('envios', envio).then(retLerFila).then(function () {
    var R = retidosDaPessoa(); if (R) R.caso = null;
    irPara('retidos');
  }, function () { mostrarErro('Não consegui guardar neste celular. Libere espaço e tente de novo.'); });
}
function retEnviar() {
  if (RET.enviando) { RET.repetir = true; return RET.enviando; }
  if (!comSinal() || !entradaValeHoje()) return Promise.resolve();
  var mexeu = false, semRede = false;
  var tudo = retLerFila().then(function () {
    return RET.envios.filter(function (x) { return x.estado === 'esperando'; }).reduce(function (fila, x) {
      return fila.then(function () {
        var p = E.pessoas[x.chave];
        // Só com quem decidiu conectado neste aparelho.
        if (semRede || !E.atual || E.atual.chave !== x.chave || !p || !p.sessao || !blocoDosRetidos(p)) return null;
        // Confere no banco na hora de sair: apagada ou trocada não sobe.
        return retBanco.ler('envios', x.id).then(function (agora) {
          if (!agora || agora.quando !== x.quando || agora.estado !== 'esperando' || RET.apagadas[retMarca(x)]) return null;
          if (!E.atual || E.atual.chave !== x.chave || retVencida(agora)) return null;
          x = agora; RET.indo = retMarca(x); mexeu = true; retRedesenhar();
          return cascaPostarComSessaoEm(blocoDosRetidos(p), p, cascaMatricula(p.matricula), retComEnvio(x.corpo), x.corpo.prova && x.corpo.prova.arquivo ? 60000 : undefined).then(function (r) {
            if (r.ok === true) {
              x.estado = 'enviado'; x.corpo = { acao: x.corpo.acao }; x.erro = r.recado || '';
              var R = E.retidos;
              if (R && R.chave === x.chave) {
                R.versao = (R.versao || 0) + 1; R.buscando = false; R.quando = 0;
                if (x.corpo.acao === 'liberarRetido' && R.itens) R.itens = R.itens.filter(function (i) { return i.id !== x.idRetencao; });
              }
            } else {
              if (r.recusa) {
                // Recusada sai da fila (e larga a foto): fica só o aviso, e o veículo é buscado de novo.
                x.estado = 'recusado'; x.corpo = { acao: x.corpo.acao };
                var Q = E.retidos;
                if (Q && Q.chave === x.chave) { if (r.faltaAProva) Q.prova = true; Q.versao = (Q.versao || 0) + 1; Q.buscando = false; Q.quando = 0; }
              }
              if (r.semRede) semRede = true;
              x.erro = r.semRede || r.servidorFora ? '' : r.erro || '';
            }
            // Apagada ("tirar os meus dados") ou trocada enquanto a resposta vinha: não se regrava, senão subiria de novo.
            return retBanco.ler('envios', x.id).then(function (ainda) {
              if (!ainda || ainda.quando !== x.quando || RET.apagadas[retMarca(x)]) return null;
              return retBanco.gravar('envios', x);
            }).then(function () { RET.indo = ''; });
          }, function () { semRede = true; RET.indo = ''; });
        });
      });
    }, Promise.resolve());
  }).then(retLerFila).then(soltar, soltar);
  function soltar() {
    RET.enviando = null; RET.indo = '';
    if (mexeu) { retRedesenhar(); buscarRetidos(true); }
    if (RET.repetir) { RET.repetir = false; return retEnviar(); }
  }
  RET.enviando = tudo;
  return tudo;
}
function retPreparar() { return retLerFila().then(function () { if (retMinhas().length) retRedesenhar(); return retEnviar(); }).catch(function () { }); }
function retApagar(id) {
  var x = RET.envios.filter(function (y) { return y.id === id; })[0];
  if (!x) return;
  if (RET.indo === retMarca(x)) return mostrarErro('Já saiu do celular: não dá mais para desfazer.');
  if (x.estado === 'esperando' && !window.confirm('Apagar esta decisão? Ela não foi enviada: o veículo ' + x.placa + ' continua retido.')) return;
  return retTirar(x).then(retLerFila).then(desenhar);
}
function retConfirmar(id) {
  var x = RET.envios.filter(function (y) { return y.id === id; })[0];
  if (!x || !window.confirm('Esta decisão sobre o veículo ' + x.placa + ' é de ' + diaEHora(x.quando) + '. O carro pode ter mudado de situação. Enviar assim mesmo?')) return;
  x.confirmada = new Date().toISOString();
  return retBanco.gravar('envios', x).then(retEnviar).then(desenhar);
}
function retEsquecer(chave) {
  return retBanco.listar('envios').then(function (l) {
    return Promise.all((l || []).filter(function (x) { return x.chave === chave; }).map(retTirar));
  }).then(retLerFila).catch(function () { });
}
function htmlDaDecisao(x) {
  var liberar = x.corpo.acao === 'liberarRetido', que = liberar ? 'Liberação' : 'Decisão de manter retido', placa = esc(x.placa);
  var botaoDe = function (texto) { return '<div><button type="button" class="btn fantasma auto" data-acao="apagarDecisao" data-id="' + esc(x.id) + '">' + texto + '</button></div>'; };
  if (x.estado === 'enviado') return '<div class="aviso info ret-enviada">' + (liberar ? 'Veículo ' + placa + ' liberado.' : 'Registrado: o veículo ' + placa + ' continua retido.') + (x.erro ? ' ' + esc(x.erro) : '') + botaoDe('Ok') + '</div>';
  if (x.estado === 'recusado') return '<div class="aviso erro ret-recusada">' + que + ' do veículo ' + placa + ' não foi aceita: ' + esc(x.erro) + botaoDe('Apagar o aviso') + '</div>';
  if (RET.indo === retMarca(x)) return '<div class="aviso atencao ret-esperando">Enviando agora a ' + que.toLowerCase() + ' do veículo ' + placa + '. Já saiu do celular: não dá mais para desfazer. Espere a resposta.</div>';
  if (retVencida(x)) return '<div class="aviso atencao ret-esperando">' + que + ' do veículo ' + placa + ' guardada há mais de 24 horas (' + diaEHora(x.quando) + ') e NÃO enviada. O carro pode ter mudado de situação: ele continua retido até você escolher.' +
    '<div><button type="button" class="btn auto" data-acao="confirmarDecisao" data-id="' + esc(x.id) + '">Enviar assim mesmo</button></div>' + botaoDe('Apagar') + '</div>';
  return '<div class="aviso atencao ret-esperando">' + que + ' do veículo ' + placa + ' guardada neste celular em ' + diaEHora(x.quando) + ', ainda NÃO enviada. ' +
    'O veículo continua retido. Sobe sozinha com internet e o App aberto.' + (x.erro ? ' ' + esc(x.erro) : '') + botaoDe('Apagar') + '</div>';
}
function htmlDasDecisoes() { return retMinhas().map(htmlDaDecisao).join(''); }
window.addEventListener('online', function () { retPreparar(); });
document.addEventListener('visibilitychange', function () { if (!document.hidden) retPreparar(); });

function telaRetidos() {
  var R = retidosDaPessoa() || {}, h = '<p class="etiqueta n-secao app-sem-margem">Veículos retidos' + (R.itens ? ' (' + R.itens.length + ')' : '') + '</p>' + mensagens();
  h += htmlDasDecisoes();
  if (!comSinal()) h += '<div class="aviso atencao">Sem sinal: ' + (R.itens ? 'a lista é a última que chegou. O que você decidir fica guardado e sobe depois.' : 'a lista de veículos retidos precisa de sinal.') + '</div>';
  else if (R.erro) h += '<div class="aviso atencao" id="retidosErro">' + esc(R.erro) + '</div>';
  else if (!R.itens) h += '<div class="carregando">Buscando os veículos…</div>';
  else if (!R.itens.length) h += '<div class="vazio" id="semRetidos">Nenhum veículo retido esperando você.</div>';
  if (R.itens && R.itens.length && !R.conferido) h += '<div class="aviso info">Não deu para conferir agora se algum deles rodou retido.</div>';
  h += (R.itens || []).map(function (x) {
    var andou = x.rodouRetida;
    return '<div class="cartao app-retido"><b class="app-titulo">' + tituloDoRetido(x) + '</b><p class="app-texto">' + esc(x.itens) + '</p>' +
      (diaEHora(x.retidaEm) ? '<span class="app-data">Retido em ' + diaEHora(x.retidaEm) + '</span>' : '') +
      quemManteve(x) +
      (andou ? '<div class="aviso atencao app-rodou">Rodou retido em ' + esc(brDe(andou.em).slice(0, 5)) + (andou.fonte === 'PORTARIA' ? ' (portaria).' : ' (abastecimento).') + '</div>' : '') +
      '<button type="button" class="btn secundario" data-acao="verRetido" data-id="' + esc(x.id) + '">Ver o caso</button></div>';
  }).join('');
  return '<div class="conteudo">' + h + '</div>';
}
function casoRetido() {
  var R = retidosDaPessoa();
  return R && R.caso && (R.itens || []).filter(function (x) { return x.id === R.caso.id; })[0] || null;
}
function abrirCasoRetido(id) {
  var R = retidosDaPessoa(); if (!R) return;
  R.caso = { id: id, ciencia: false, motivo: '', foto: '', semFoto: '', prova: '', os: '', razao: '', feitas: {} };
  irPara('retido');
  var caso = R.caso, x = casoRetido();
  if (!x || !x.temFoto) return;
  pedirAosRetidos({ acao: 'fotoRetido', idRetencao: id }).then(function (r) {
    if (R.caso !== caso) return;
    if (r && r.ok === true && /^image\//.test(String(r.tipo)) && r.base64) caso.foto = 'data:' + r.tipo + ';base64,' + r.base64;
    else caso.semFoto = (r && r.erro) || 'Não consegui abrir a foto.';
    if (E.tela === 'retido') desenhar();
  });
}
function telaRetido() {
  var x = casoRetido();
  if (!x) return telaRetidos();
  var R = retidosDaPessoa(), c = R.caso, travado = E.ocupado ? ' disabled' : '', guardada = retDoCaso(x.id);
  // Enquanto não sai, decidir de novo substitui a guardada; depois que saiu, só esperar a resposta.
  if (guardada && RET.indo === retMarca(guardada)) return '<div class="conteudo"><p class="etiqueta n-secao app-sem-margem">' + tituloDoRetido(x) + '</p>' + mensagens() + htmlDaDecisao(guardada) + '<button type="button" class="btn secundario" data-acao="verRetidos">Ver os veículos retidos</button></div>';
  return '<div class="conteudo"><p class="etiqueta n-secao app-sem-margem">' + tituloDoRetido(x) + '</p>' + (comSinal() ? '' : '<div class="aviso atencao" id="retidoSemSinal">Sem sinal: pode decidir. Fica guardado neste celular e o veículo CONTINUA RETIDO até subir.</div>') +
    '<div class="cartao app-retido">' + (c.foto ? '<img class="app-retido-foto" id="retidoFoto" src="' + esc(c.foto) + '" alt="Foto do item">' : x.temFoto ? '<p class="app-data" id="retidoSemFoto">' + esc(c.semFoto || 'Buscando a foto…') + '</p>' : '') +
    '<b>' + esc(x.itens) + '</b><p class="app-texto">Checklist veicular' + (x.quem ? ' · ' + esc(x.quem) : '') + (diaEHora(x.retidaEm) ? ' ' + diaEHora(x.retidaEm) : '') + '</p>' + quemManteve(x) + '</div>' +
    (guardada ? htmlDaDecisao(guardada) + (guardada.estado === 'esperando' ? '<p class="app-data">Decidir de novo substitui a decisão guardada.</p>' : '') : '') +
    '<div class="cartao">' + mensagens() + '<label class="app-ciencia"><input type="checkbox" id="retidoCiencia"' + (c.ciencia ? ' checked' : '') + '><span>Declaro que sei do risco de liberar o veículo antes do reparo concluído e assumo a responsabilidade pela liberação.</span></label>' +
    campoDasPendencias(c) + (R.prova ? campoDoConserto(c) : '') +
    '<div class="campo"><label for="retidoMotivo">Por que está liberando ou mantendo?</label><textarea id="retidoMotivo" rows="3" class="app-texto-longo">' + esc(c.motivo) + '</textarea></div>' +
    '<button type="button" class="btn" data-acao="liberarRetido"' + travado + '>Liberar veículo</button><button type="button" class="btn secundario" data-acao="manterRetido"' + travado + '>Manter retido</button></div></div>';
}
/* Baixa das pendências (840): o servidor só manda a lista com a prova obrigatória ligada. O que não for marcado continua aberto. */
function pendenciasDoCaso() { var x = casoRetido(); return x && Array.isArray(x.pendencias) ? x.pendencias : []; }
function campoDasPendencias(c) {
  var lista = pendenciasDoCaso();
  if (!lista.length) return '';
  return '<div class="campo app-pendencias"><label>O que foi consertado? Marque.</label>' + lista.map(function (p) {
    return '<label class="app-ciencia"><input type="checkbox" data-pendencia="' + esc(p.id) + '"' + (c.feitas[p.id] ? ' checked' : '') + '><span>' + esc(p.item) + '</span></label>';
  }).join('') + '<p class="app-data">O que não for marcado continua aberto.</p></div>';
}
/* Prova na baixa (840): só aparece quando o servidor da Segurança pede (chave ligada lá). */
var TETO_DA_PROVA = 850 * 1024;
function campoDoConserto(c) {
  var R = retidosDaPessoa();
  return '<div class="campo"><label>Para liberar: foto do conserto ou número da ordem de serviço</label>' +
    (c.prova ? '<p class="app-print" id="retidoProvaVai">Foto anexada. <button type="button" class="link-texto" data-acao="tirarProva">tirar</button></p>'
      : '<button type="button" class="btn fantasma" data-acao="fotoDaProva"' + (E.ocupado ? ' disabled' : '') + '>Tirar foto do conserto</button>') +
    '<input type="text" id="retidoOs" inputmode="text" autocomplete="off" maxlength="20" placeholder="Número da ordem, ex.: OM-123" aria-label="Número da ordem de serviço" value="' + esc(c.os) + '"></div>' +
    '<div class="campo"><label for="retidoRazao">Para manter retido: qual o motivo?</label><select id="retidoRazao"><option value="">Escolha</option>' +
    (R.motivos || []).map(function (m) { return '<option' + (m === c.razao ? ' selected' : '') + '>' + esc(m) + '</option>'; }).join('') + '</select></div>';
}
function anexarProva(arquivo) {
  var R = retidosDaPessoa(), c = R && R.caso; if (!arquivo || !c) return;
  E.ocupado = true; E.erro = ''; desenhar();
  return cascaReduzirFoto(arquivo, [1600, 1200, 900], TETO_DA_PROVA, null).then(function (r) {
    return new Promise(function (ok, falha) { var fr = new FileReader(); fr.onload = function () { ok(fr.result); }; fr.onerror = falha; fr.readAsDataURL(r.blob); });
  }).then(function (url) { E.ocupado = false; c.prova = url; desenhar(); }, function () { E.ocupado = false; mostrarErro('Não consegui ler essa foto. Tire outra.'); });
}
function decidirRetido(liberar) {
  var x = casoRetido(); if (!x || E.ocupado) return;
  var R = retidosDaPessoa(), c = R.caso, motivo = c.motivo.trim();
  if (liberar && !c.ciencia) return mostrarErro('Marque a declaração de ciência antes de liberar.');
  if (R.prova && liberar && !c.prova && !c.os.trim()) return mostrarErro('Para liberar, tire a foto do conserto ou escreva o número da ordem de serviço.');
  if (R.prova && !liberar && !c.razao) return mostrarErro('Escolha na lista o motivo de manter retido.');
  if (motivo.length < 10) return mostrarErro('Escreva o motivo (pelo menos uma frase).');
  var lista = pendenciasDoCaso(), feitas = lista.filter(function (p) { return c.feitas[p.id]; }), faltam = lista.filter(function (p) { return !c.feitas[p.id]; });
  if (liberar && faltam.length && !window.confirm((faltam.length === 1 ? 'Este item NÃO está marcado e continua aberto: ' : 'Estes ' + faltam.length + ' itens NÃO estão marcados e continuam abertos: ') +
    faltam.map(function (p) { return p.item; }).join('; ') + '. Liberar o veículo assim mesmo?')) return;
  var anterior = retDoCaso(x.id);
  if (anterior && RET.indo === retMarca(anterior)) return mostrarErro('A decisão anterior já saiu do celular: espere a resposta.');
  if (anterior) retTirar(anterior);
  E.ocupado = true; E.erro = ''; desenhar();
  var corpo = { acao: liberar ? 'liberarRetido' : 'manterRetido', idRetencao: x.id, motivo: motivo, decididoEm: new Date().toISOString() };
  if (liberar) corpo.ciencia = true;
  // A foto vale mais que o número quando há as duas.
  if (R.prova && liberar) corpo.prova = c.prova ? { arquivo: { tipo: 'image/jpeg', base64: c.prova.split(',')[1] } } : { os: c.os.trim() };
  if (R.prova && !liberar) corpo.razao = c.razao;
  if (liberar && lista.length) corpo.pendenciasConsertadas = feitas.map(function (p) { return p.id; });
  if (!comSinal()) { E.ocupado = false; return retGuardar(x, corpo); }
  pedirAosRetidos(retComEnvio(corpo), corpo.prova && corpo.prova.arquivo ? 60000 : undefined).then(function (r) {
    E.ocupado = false;
    if (retidosDaPessoa() !== R || E.tela !== 'retido' || R.caso !== c) return desenhar();
    if (!r || r.ok !== true) {
      // A chave foi ligada depois da lista: os campos aparecem agora e a lista é buscada de novo para trazer os motivos.
      if (r && r.faltaAProva) R.prova = true;
      // Recusa com a chave recém-ligada ou com a lista de pendências mudada: busca de novo e a tela do caso se atualiza.
      if (r && r.recusa) buscarRetidos(true);
      R.quando = 0;
      // Sinal fraco: a decisão e a foto não se perdem. Se o servidor já tiver recebido, a repetição volta recusada e a pessoa lê.
      if (r && (r.semRede || r.servidorFora)) return retGuardar(x, corpo);
      return mostrarErro((r && r.erro) || 'O sistema não registrou.');
    }
    R.versao = (R.versao || 0) + 1; R.buscando = false;
    if (liberar) R.itens = R.itens.filter(function (i) { return i.id !== x.id; });
    R.caso = null;
    R.quando = 0; // busca de novo: o "mantido por quem" vem do servidor
    irPara('retidos', liberar ? 'Veículo ' + x.placa + ' liberado.' + (r.recado ? ' ' + r.recado : '') : 'Registrado: o veículo ' + x.placa + ' continua retido.');
  });
}

function telaRelato() {
  var r = E.relato || (E.relato = { texto: '', foto: '', de: 'inicio', tipo: 'ERRO' }), falta = faltaNoRelato(r);
  var tipo = tipoDoRelato(r), T = TIPOS_DE_RELATO[tipo];
  // Dois botões grandes, e não uma lista: é um toque com luva, e as duas escolhas ficam à vista ao mesmo tempo.
  var seletor = '<div class="app-tipos" role="group" aria-label="Erro ou sugestão">' + ['ERRO', 'SUGESTAO'].map(function (k) {
    return '<button type="button" class="app-tipo' + (k === tipo ? ' app-tipo-marcado' : '') + '" data-acao="tipoRelato" data-tipo="' + k + '" aria-pressed="' + (k === tipo) + '">' + esc(TIPOS_DE_RELATO[k].botao) + '</button>';
  }).join('') + '</div>';
  var h = '<p class="etiqueta n-secao app-sem-margem" id="relatoTitulo">' + esc(T.titulo) + '</p>' + mensagens() +
    (comSinal() ? '' : '<div class="aviso atencao" id="relatoSemSinal">Sem sinal: o relato precisa de sinal para ir. O que você escreveu fica aqui enquanto o app estiver aberto.</div>') +
    '<div class="cartao">' + seletor + '<div class="campo"><label for="relatoTexto">' + esc(T.pergunta) + '</label><textarea id="relatoTexto" rows="5" class="app-texto-longo">' + esc(r.texto) + '</textarea>' +
    '<div class="ajuda">A tela, a versão do app e a hora vão junto, sozinhas.</div></div>' +
    (r.retrato ? '<div class="ajuda" id="retratoVai">A foto da tela em que você estava vai junto.</div>' : '') +
    '<div class="campo"><label>Outro print (se quiser)</label>' + (r.foto ? '<p class="app-print" id="printAnexado">Print anexado ✓ <button type="button" class="link-texto" data-acao="tirarPrint">tirar</button></p>'
      : '<button type="button" class="btn fantasma auto" data-acao="anexarPrint"' + (E.ocupado ? ' disabled' : '') + '>Anexar um print</button>') + '</div>' +
    (r.foto || r.retrato ? '<div class="ajuda">Com a imagem, escrever é opcional.</div>' : '') +
    (r.perguntando ? '<div class="aviso atencao" id="relatoSoImagem" role="alert">' + PERGUNTA_SO_A_IMAGEM + '</div>' +
      botao('relatoSoImagem', 'Enviar', E.ocupado, false, E.ocupado || !comSinal()) + botao('relatoEscrever', 'Escrever antes', false, true)
      : botao('enviarRelato', E.ocupado ? 'Enviando…' : T.enviar, E.ocupado, false, E.ocupado || falta || !comSinal())) +
    '<p class="ajuda' + (falta ? '' : ' oculto') + '" id="relatoFalta">' + FRASE_FALTA_NO_RELATO + '</p>' +
    botao('voltarDoRelato', 'Voltar', false, true) + '</div>';
  return '<div class="conteudo">' + h + '</div>';
}
function quandoDe(iso) {
  if (!iso) return '';
  var d = new Date(iso);
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' às ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}
function telaEnvio() {
  var h = '<p class="etiqueta n-secao app-sem-margem">Envio</p>' + mensagens();
  if (!comSinal()) h += '<div class="aviso atencao">Sem sinal: o que está guardado sobe quando o sinal voltar.</div>';
  if (cascaEhIphone()) h += '<div class="aviso info" id="notaIphone">No iPhone, o envio pode só acontecer com o app aberto. Quando tiver sinal, abra o app e confira esta tela.</div>';
  if (E.instalacao && E.instalacao.problemas && E.instalacao.problemas.length) h += '<div class="aviso atencao" id="problemaInstalacao">Uma parte do app não ficou guardada neste celular. Abra o app com sinal de novo. Se repetir, avise a administração.</div>';
  h += blocosQueEnviam().map(function (b) {
    var x = E.envio[b.id] || {}, e = x.estado || {}, n = x.pendentes;
    var c = '<div class="cartao app-envio" data-bloco="' + esc(b.id) + '"><div class="app-linha"><b class="app-titulo">' + esc(b.nome) + '</b>' +
      '<span class="selo' + (n ? ' andando' : '') + '" data-pendentes="' + esc(n === null || n === undefined ? '' : n) + '">' +
      (x.quebrado ? 'não carregou' : n === null || n === undefined ? '…' : n ? n + ' esperando' : 'nada esperando') + '</span></div>';
    // O endereço recusado aparece uma vez, no bloco, e não como erro em cada registro (carta nº 6 da Operação).
    if (e.enderecoMudou) c += '<div class="aviso erro app-endereco" role="alert">' + esc(e.erro) + '</div>';
    else if (x.quebrado) c += '<div class="aviso erro">O envio deste sistema não carregou neste celular. Abra o app com sinal de novo.</div>';
    else if (e.erro) c += '<div class="aviso atencao">' + esc(e.erro) + '</div>';
    if (e.quando) c += '<p class="ajuda app-ultimo">Última tentativa: ' + esc(quandoDe(e.quando)) + ' (' + esc(e.enviadoPor || '') + ') · ' + esc(e.enviados || 0) + ' enviado(s)</p>';
    // Com o endereço recusado, o botão fica apagado: tentar de novo não conserta, e o conserto é da administração.
    c += botao('enviarBloco', x.enviando ? 'Enviando…' : 'Enviar agora', x.enviando, false, x.enviando || !comSinal() || x.quebrado || !n || e.enderecoMudou);
    if (x.acordadas && x.acordadas.length) c += '<details class="app-acordadas"><summary>As últimas vezes que o celular acordou o app para enviar</summary><ul>' +
      x.acordadas.slice().reverse().map(function (a) { return '<li>' + esc(quandoDe(a.quando)) + ': ' + esc(a.resultado) + '</li>'; }).join('') + '</ul></details>';
    return c.replace('data-acao="enviarBloco"', 'data-acao="enviarBloco" data-bloco="' + esc(b.id) + '"') + '</div>';
  }).join('');
  return '<div class="conteudo">' + h + htmlDasCorrecoesNoEnvio() + (retMinhas().length ? '<p class="etiqueta n-secao">Veículos retidos</p>' + htmlDasDecisoes() : '') + '</div>';
}
function telaTermo() {
  var t = E.termo;
  if (!t) return '<div class="conteudo"><div class="vazio">Nenhum termo para aceitar.</div>' + '</div>';
  return '<div class="conteudo"><p class="etiqueta n-secao app-sem-margem">Termo</p>' + mensagens() +
    (t.quantos > 1 ? '<div class="aviso atencao" id="quantosTermos">Há ' + t.quantos + ' termos para aceitar. Este é o primeiro.</div>' : '') +
    '<div class="cartao" id="termo"><b class="app-titulo">' + esc(t.titulo) + '</b>' +
    (t.texto ? '<p class="app-termo-texto">' + esc(t.texto) + '</p>' : '') +
    (t.link ? '<a class="link-texto" href="' + esc(t.link) + '" target="_blank" rel="noopener">Ler o documento completo</a>' : '') +
    botao('aceitarTermo', E.ocupado ? 'Gravando…' : 'Li e aceito', E.ocupado, false, E.ocupado || !comSinal()) +
    '<button type="button" class="btn fantasma" data-aba="inicio">Agora não</button></div>' + '</div>';
}
function telaPerfil() {
  var p = pessoaAtual(), par = parametrosDe(p);
  var linhas = [['Nome', p.nomeCompleto || p.nome], ['Matrícula', p.matricula], ['Função', p.funcao], ['Lotação', p.lotacao]].filter(function (l) { return l[1]; });
  return '<div class="conteudo"><p class="etiqueta n-secao app-sem-margem">Perfil</p>' + mensagens() +
    '<div class="cartao"><dl class="app-resumo" id="dados">' + linhas.map(function (l) { return '<dt>' + esc(l[0]) + '</dt><dd>' + esc(l[1]) + '</dd>'; }).join('') + '</dl></div>' +
    '<p class="etiqueta n-secao">Neste celular</p><div class="cartao"><dl class="app-resumo">' +
    '<dt>Entrada</dt><dd>vale até o fim de hoje (' + esc(fusoDe(p).replace('America/', '').replace('_', ' ')) + ')</dd>' +
    '<dt>Sem sinal</dt><dd>' + (p.verif ? 'entra com a senha, até ' + par.diasSemSinal + ' dias sem falar com o login' : 'só entra com sinal') + '</dd>' +
    (p.sessaoAte ? '<dt>Aparelho</dt><dd>registrado até ' + esc(brDe(p.sessaoAte)) + ' (renova a cada entrada com sinal)</dd>' : '') + '</dl>' +
    botao('sair', 'Trocar de pessoa') + botao('esquecer', 'Tirar meus dados deste celular', false, true) + '</div>' +
    saudeDoCelular() + '<p class="app-versao">App Compel · versão ' + esc(VERSAO_APP) + '</p></div>';
}
/* "COMO ESTÁ ESTE CELULAR" (casca 1.23.0, proposta do App na carta nº 5 à Linha, 13/11/2026). Do shell, o App não alcança
   o site nem o celular: cada "já está no ar?" virava pergunta ao Dalton, e o mapa ficava em "instalado, uso a conferir".
   Uma foto desta parte responde: a versão do app, a de cada bloco que a pessoa usa, se o endereço do servidor confere
   com o resumo publicado e se o bloco ficou guardado para abrir sem sinal. O endereço nunca aparece: só "confere". */
function lerSaude() {
  var p = pessoaAtual(); if (!p) return Promise.resolve();
  /* O quadro lista o bloco mesmo escondido (endereço que não bate): é aqui que a administração vê "mudou". */
  var vistos = {}, blocos = (p.modulos || []).map(function (m) { if (operacaoNoServidor(m)) return null; var b = cascaBlocoDoModulo(m.modulo); return b && b.entrada ? b : null; }).filter(function (b) { if (!b || vistos[b.id]) return false; return (vistos[b.id] = true); });
  return Promise.all([cascaLer('instalacao').catch(function () { return null; })].concat(blocos.map(function (b) {
    // Bloco sem servidor (só do celular, sem fila nem conversa) não tem o que conferir: não aparece "mudou" à toa.
    var servidor = (b.envia || b.posta) ? cascaServidorDe(b).then(function (r) { return r.ok ? 'confere' : r.semEndereco ? 'ainda não chegou' : 'mudou'; }, function () { return 'não deu para conferir'; }) : Promise.resolve('');
    var guardado = (typeof caches === 'undefined' || !b.cache || !b.arquivos || !b.arquivos.length) ? Promise.resolve(null) :
      caches.has(b.cache + b.versao).then(function (tem) {
        // has antes de open: o open criaria um cache vazio com o nome da versão (a mesma cautela do sw.js).
        return tem ? caches.open(b.cache + b.versao).then(function (c) { return c.keys(); }).then(function (k) { return k.length >= b.arquivos.length; }) : false;
      }).catch(function () { return null; });
    return Promise.all([servidor, guardado]).then(function (v) { return { nome: b.nome || b.id, versao: b.versao, servidor: v[0], guardado: v[1] }; });
  }))).then(function (v) {
    E.saude = { instalacao: v[0] || null, blocos: v.slice(1) };
    // Só redesenha se a pessoa ainda está no Perfil: em outra aba, o redesenho poderia apagar o que ela digita.
    if (E.tela === 'perfil') desenharSeLogado();
  });
}
function horaNoFuso(iso, fuso) {
  var d = new Date(iso); if (isNaN(d)) return '';
  try { return d.toLocaleString('pt-BR', { timeZone: fuso, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ''); }
  catch (e) { return brDe(iso); }
}
function saudeDoCelular() {
  var s = E.saude;
  var h = '<p class="etiqueta n-secao">Como está este celular</p><div class="cartao" id="saude"><dl class="app-resumo">' +
    '<dt>App</dt><dd>' + esc(VERSAO_APP) + '</dd>';
  if (!s) return h + '</dl><p class="app-texto">Conferindo…</p></div>';
  var i = s.instalacao;
  // A hora gravada pelo service worker é UTC: mostrada crua, a guarda das 22h50 aparecia como 01h50 do dia seguinte (visto no
  // teste de 13/11/2026). Vai no fuso da pessoa, o mesmo que fecha o dia da entrada.
  if (i && i.quando) h += '<dt>Guardado</dt><dd>' + esc(horaNoFuso(i.quando, fusoDe(pessoaAtual()))) + (i.problemas && i.problemas.length ? ' · faltou uma parte' : ' · completo') + '</dd>';
  s.blocos.forEach(function (b) {
    var partes = ['versão ' + b.versao];
    if (b.servidor) partes.push('servidor ' + b.servidor);
    if (b.guardado !== null) partes.push(b.guardado ? 'abre sem sinal' : 'ainda não guardado');
    h += '<dt>' + esc(b.nome) + '</dt><dd class="app-saude-bloco' + (b.servidor === 'mudou' ? ' app-saude-ruim' : '') + '">' + esc(partes.join(' · ')) + '</dd>';
  });
  return h + '</dl><p class="app-texto app-saude-dica">Se o suporte pedir, mande uma foto desta parte.</p></div>';
}

function desenhar() {
  var tela = E.tela, logado = TELAS_DE_DENTRO.indexOf(tela) >= 0;
  if (logado && !entradaValeHoje()) { tela = E.tela = 'entrar'; logado = false; if (E.atual) { E.escolhida = E.atual.chave; E.atual = null; gravarAtual(); } }
  var s = $('sinal'); s.className = 'app-sinal ' + (comSinal() ? 'on' : 'off'); s.textContent = comSinal() ? 'Com sinal' : 'Sem sinal';
  $('codigo').textContent = CODIGOS[tela] || '';
  // Na entrada não há barra (como no Portal); dentro, a barra grafite com a marca e as abas de baixo.
  $('topo').classList.toggle('oculto', !logado);
  $('abas').classList.toggle('oculto', !logado);
  $('botaoAjuda').setAttribute('aria-expanded', E.ajuda ? 'true' : 'false');
  $('botaoRelato').classList.toggle('oculto', !(logado && E.relatoLigado && tela !== 'relato'));
  Array.prototype.forEach.call(document.querySelectorAll('#abas button'), function (b) { b.classList.toggle('ativo', b.getAttribute('data-aba') === (tela === 'retidos' || tela === 'retido' || tela === 'carro' || tela === 'correcoes' || tela === 'correcao' ? 'inicio' : tela)); });
  var n = logado ? quantosNovos() : 0, bol = $('bolinha'); bol.classList.toggle('oculto', !n); bol.textContent = n > 9 ? '9+' : n;
  // A aba de Envio só existe quando algum bloco deste app envia; a bolinha dela é o que espera para subir.
  $('abaEnvio').classList.toggle('oculto', !blocosQueEnviam().length);
  $('abaAgenda').classList.toggle('oculto', E.agenda.semAcesso === true);
  $('abaDuvidas').classList.toggle('oculto', !(logado && blocoDeDuvidas()));
  var pe = logado ? totalPendente() + corMinhasEsperando().length + retEsperando().length : 0, bolE = $('bolinhaEnvio'); bolE.classList.toggle('oculto', !pe); bolE.textContent = pe > 9 ? '9+' : pe;
  // O que a pessoa já digitou no CPF e no e-mail sobrevive ao redesenho (um erro não a obriga a digitar de novo).
  // A senha não: depois de um erro, ela é digitada outra vez.
  var guardados = {};
  // Com o campo da matrícula à vista, a senha também fica: a pessoa já a digitou e só errou ou ainda não deu a matrícula.
  // Também durante o envio (E.ocupado): o redesenho que mostra "Entrando..." vem antes da resposta, e sem isso a senha sumia antes de o servidor pedir a matrícula.
  var comMatricula = (E.matricula || E.ocupado || E.prova) && (tela === 'entrar' || tela === 'primeiro');
  if (E.telaDesenhada === tela) ['cpf', 'email', 'matricula', 'codigoEmail', 'nascimento', 'conta', 'emailNovo', 'emailNovo2'].concat(comMatricula ? ['senha', 'senha2'] : []).forEach(function (id) { var c = $(id); if (c) guardados[id] = c.value; });
  E.telaDesenhada = tela;
  var html = { entrar: telaEntrar, primeiro: telaPrimeiro, trocar: telaTrocar, esqueci: telaEsqueci, inicio: telaInicio, avisos: telaAvisos, envio: telaEnvio, termo: telaTermo, perfil: telaPerfil, relato: telaRelato, agenda: telaAgenda, retidos: telaRetidos, retido: telaRetido, carro: telaCarro, correcoes: telaCorrecoes, correcao: telaCorrecao }[tela];
  $('corpo').innerHTML = html ? html() : '<div class="carregando">Abrindo…</div>';
  if (html) caixaDeAjuda(tela, logado);
  janelaDosRetidos(logado && tela);
  Object.keys(guardados).forEach(function (id) { var c = $(id); if (c) c.value = guardados[id]; });
  // 823: ao voltar do código para os quatro campos, o que foi digitado neles volta junto.
  if (E.prova && E.prova.tipo === 'TROCA' && E.prova.troca) Object.keys(E.prova.troca).forEach(function (id) { var c = $(id); if (c && !c.value) c.value = E.prova.troca[id]; });
  var av = document.querySelector('.app-aviso-prova'); if (av) av.scrollIntoView({ block: 'nearest' });
  if (E.cpfLevar) { var cc = $('cpf'); if (cc && !cc.value) cc.value = mascaraDoCpf(E.cpfLevar); E.cpfLevar = ''; }
}
function telaLogada() { return TELAS_DE_DENTRO.indexOf(E.tela) >= 0; }
/* O sinal que vai e volta não redesenha a tela de entrada (apagaria o que a pessoa está digitando): só o aviso do
   topo muda. Nas telas de dentro, redesenha, porque os módulos e os avisos dependem do sinal. */
function mudouOSinal() {
  if (comSinal()) enviarOQueEspera('o sinal voltou');
  if (telaLogada()) { desenhar(); if (comSinal() && pessoaAtual() && !E.avisos) buscarAvisos(); return; }
  var s = $('sinal'); s.className = 'app-sinal ' + (comSinal() ? 'on' : 'off'); s.textContent = comSinal() ? 'Com sinal' : 'Sem sinal';
  var aviso = document.querySelector('.app-sem-sinal'); if (aviso) aviso.classList.toggle('oculto', comSinal());
}

/* O voltar do celular numa tela de dentro leva ao Início, em vez de sair do App (volta completa, 25/12/2026). Fica uma
   entrada só no histórico, por mais telas que a pessoa passe; no Início o voltar continua saindo. */
function guardarVoltar(tela) {
  if (tela === 'inicio' || TELAS_DE_DENTRO.indexOf(tela) < 0) return;
  try { if (!(history.state && history.state.dentro)) history.pushState({ dentro: true }, ''); } catch (e) { }
}
window.addEventListener('popstate', function () { if (E.atual && telaLogada() && E.tela !== 'inicio') irPara(E.tela === 'retido' ? 'retidos' : E.tela === 'carro' && DOC.aberto ? 'carro' : E.tela === 'correcao' ? 'correcoes' : 'inicio'); });
function irPara(tela, ok) {
  guardarVoltar(tela);
  docFecharDocumento();
  // "Os documentos saíram" já foi lido: some ao deixar a tela do carro.
  if (E.tela === 'carro' && tela !== 'carro') { DOC.busca = null; if (DOC.rec && DOC.rec.saiu) { DOC.rec.saiu = ''; docGravar(DOC.rec).catch(function () { }); } }
  if (tela !== 'correcao') corLargarRascunho();
  E.tela = tela; E.erro = ''; E.ok = ok || ''; E.ajuda = false; E.ocupado = false; E.matricula = null; E.prova = null;
  if (tela === 'avisos') { if (E.avisos && E.avisos.lista) marcarAvisosVistos(); else buscarAvisos(); }
  if (tela === 'inicio' && !E.avisos) buscarAvisos();
  if (tela === 'inicio') cascaPerguntarUso();
  if (tela === 'inicio' || tela === 'avisos' || tela === 'retidos') buscarRetidos(tela === 'retidos');
  if (tela !== 'avisos') delete E.avisosNovosAntes;
  if (tela === 'envio') lerEnvio();
  if (tela === 'inicio' || tela === 'envio' || tela === 'retidos') retPreparar();
  if (tela === 'inicio' || tela === 'envio' || tela === 'correcoes') prepararCorrecoes(tela === 'correcoes');
  // O item do link espera a entrada: abre assim que o Início aparece.
  if (tela === 'inicio') setTimeout(corAbrirDoLink, 0);
  if (tela === 'inicio' || tela === 'avisos') prepararNotificacao();
  if (tela === 'inicio' || tela === 'carro') prepararDocumentos(tela === 'carro');
  // Quem tocou na notificação antes de entrar vai ao destino assim que o Início abre.
  if (tela === 'inicio' && NOTIF.abrir) setTimeout(abrirAvisoPendente, 0);
  if (tela === 'perfil') { E.saude = null; lerSaude(); }
  if (tela === 'agenda') { E.agenda.form = null; E.agenda.confirma = null; E.agenda.sel = null; E.agenda.erro = ''; E.agenda.ancora = agHoje(); E.agenda.carregada = false; desenhar(); window.scrollTo(0, 0); return agCarregar(); }
  desenhar();
  window.scrollTo(0, 0);
}

/* ---------- a agenda (APP-12; casca 1.16.0, 07/11/2026) ----------
   Pedido do Dalton (06/11, 05h23): a agenda como quinto item da barra de baixo. O servidor é o do Portal: o Núcleo abre
   as repetições, decide quem executa cada tarefa e recusa o que não é da pessoa; a casca só pede e desenha (cartas do
   Núcleo nº 30 e 33, 06/11/2026). Só com sinal: a agenda tem repetição e a gravação pode ser recusada com frase, e uma
   fila no aparelho esconderia a recusa (carta da Interface nº 2). Só a "minha agenda" (ver:'eu'); a visão da equipe do
   gestor fica para outra versão. O desenho vem de claude/agenda_script.js e agenda_n-ag.css da Interface (referência
   de comportamento): aqui só a faixa da semana e a lista do dia, que é o desenho que o Dalton escolheu para o celular. */
var AG_REPETE = { NAO: 'Só nesta data', DIARIA: 'Diária, só dias úteis', SEMANAL: 'Semanal', MENSAL: 'Mensal', SEMESTRAL: 'Semestral', ANUAL: 'Anual' };
var AG_DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
var AG_DIAS_LONGO = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
var AG_MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
var AG_TIPOS_FIXOS = ['Lembrete', 'Compromisso', 'Reunião', 'Visita à obra'];
/* A frase exata do Núcleo para quem não pode ter agenda (afastado, carta nº 33). Só ela esconde a aba: qualquer outra
   recusa (período grande, data ruim) é erro daquele pedido e a aba continua. */
var AG_SEM_ACESSO = 'Você não tem acesso à agenda.';
E.agenda = { itens: [], tipos: AG_TIPOS_FIXOS.slice(), ancora: '', sel: null, form: null, confirma: null, carregando: false, erro: '', carregada: false, semAcesso: false, token: 0, ocupado: false };

/* Datas sempre como texto AAAA-MM-DD e contas ao meio-dia: new Date('2026-11-05') é meia-noite UTC e, no Brasil, vira o
   dia anterior. O "hoje" é o do fuso da pessoa (o mesmo da entrada), não o do relógio do aparelho. */
function agIso(d) { var m = d.getMonth() + 1, dia = d.getDate(); return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (dia < 10 ? '0' : '') + dia; }
function agData(iso) { var p = String(iso).split('-'); return new Date(+p[0], (+p[1]) - 1, +p[2], 12, 0, 0); }
function agSoma(iso, n) { var d = agData(iso); d.setDate(d.getDate() + n); return agIso(d); }
function agHoje() { return diaNoFuso(new Date(), fusoDe(pessoaAtual())); }
function agIsoValido(t) { return /^\d{4}-\d{2}-\d{2}$/.test(String(t || '')); }
function agDom(iso) { return agSoma(iso, -agData(iso).getDay()); }
function agBr(iso) { var p = iso.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
function agPrimeira(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function agLinkSeguro(u) { return /^https?:\/\//i.test(String(u || '')); }
function agChave(it) { return it.id + '|' + it.data; }
function agEhPessoal(it) { return it.tipo === 'PESSOAL'; }
function agHoras(it) { return !it.hora ? '' : it.horaFim ? it.hora + '–' + it.horaFim : it.hora; }
function agDoDia(iso) {
  return E.agenda.itens.filter(function (it) { return it.data === iso; }).sort(function (a, b) {
    var ha = a.hora || '', hb = b.hora || '';
    if (ha !== hb) return ha === '' ? -1 : (hb === '' ? 1 : (ha < hb ? -1 : 1));
    return (a.ordem || 0) - (b.ordem || 0);
  });
}
function agSelecionado() {
  var A = E.agenda; if (!A.sel) return null;
  for (var i = 0; i < A.itens.length; i++) if (agChave(A.itens[i]) === A.sel) return A.itens[i];
  return null;
}

/* ---------- pedidos ---------- */
function agPedirServidor(corpo) {
  var p = pessoaAtual();
  corpo.sessao = p && p.sessao;
  return postarAoLogin(corpo).then(function (r) {
    if (r && r.pedirCpf) { exigirEntrada(true, r.erro || 'Entre de novo com o seu CPF.', 'agPedirServidor'); return null; }
    if (r && r.entrarDeNovo) { exigirEntrada(false, senhaMudou(r.erro)); return null; }
    return r || { ok: false, erro: 'O login não respondeu.' };
  }, function (e) {
    // O "Falha de conexão" valia para qualquer falha e escondia a causa (prova de 07/11/2026, 12h34, no celular do Dalton:
    // 5 s e a mesma frase, com sinal; o tempo limite é 30 s, então não foi tempo). Quando a casca sabe o motivo, ele aparece:
    // o login fora do ar, ou a resposta fora do combinado. Só a falta de rede de verdade fica com a frase de conexão.
    return { ok: false, erro: e && e.semResposta && e.msg ? e.msg : 'Falha de conexão. Tente de novo.' };
  });
}
/* O sem acesso esconde a aba e leva ao Início: ficar numa tela que o servidor nega seria mostrar um erro sem saída. */
function agSemAcesso(r) {
  if (!r || r.ok === true || r.erro !== AG_SEM_ACESSO) return false;
  E.agenda.semAcesso = true; E.agenda.carregando = false;
  if (E.tela === 'agenda') irPara('inicio'); else desenhar();
  return true;
}
function agCarregar() {
  var A = E.agenda, p = pessoaAtual();
  if (!p || !p.sessao || !comSinal() || A.semAcesso) return Promise.resolve();
  if (!agIsoValido(A.ancora)) A.ancora = agHoje();
  var ini = agDom(A.ancora), fim = agSoma(ini, 6), minha = ++A.token;
  A.carregando = true; A.erro = ''; desenhar();
  return agPedirServidor({ acao: 'agenda', de: ini, ate: fim, ver: 'eu' }).then(function (r) {
    // A resposta que chega depois de a pessoa ter mudado de semana não pode desenhar a semana antiga por cima.
    if (minha !== A.token || r === null) return;
    A.carregando = false;
    if (agSemAcesso(r)) return;
    if (!r.ok || !Array.isArray(r.itens)) { A.erro = r.erro || 'Não consegui carregar a agenda.'; return desenhar(); }
    A.itens = r.itens.filter(function (it) { return it && agIsoValido(it.data) && it.id && it.titulo; });
    var tipos = AG_TIPOS_FIXOS.slice();
    (Array.isArray(r.tipos) ? r.tipos : []).forEach(function (t) { if (t && typeof t === 'string' && tipos.indexOf(t) < 0) tipos.push(t); });
    A.tipos = tipos; A.carregada = true;
    // Ausente é falso (carta nº 30): o aviso só aparece quando o servidor cortou a resposta no teto.
    if (r.truncado === true) A.erro = 'Há mais compromissos nesta semana do que cabem na tela.';
    desenhar();
  });
}
function agIrPara(iso) {
  var A = E.agenda, antes = agDom(A.ancora || agHoje());
  A.ancora = iso; A.sel = null; A.form = null; A.confirma = null;
  if (agDom(iso) !== antes) return agCarregar();
  desenhar();
}

/* ---------- a tela ---------- */
function agTitulo() {
  var A = E.agenda, i = agDom(A.ancora), f = agSoma(i, 6);
  var de = agData(i), ate = agData(f), ini = String(de.getDate());
  // Semana que atravessa o mês (ou o ano) diz o mês (e o ano) das duas pontas: "27 a 2 de janeiro de 2027" lia como janeiro.
  if (de.getMonth() !== ate.getMonth()) ini += ' de ' + AG_MESES[de.getMonth()] + (de.getFullYear() !== ate.getFullYear() ? ' de ' + de.getFullYear() : '');
  return ini + ' a ' + ate.getDate() + ' de ' + AG_MESES[ate.getMonth()] + ' de ' + ate.getFullYear();
}
function agChip(it, semHora) {
  var A = E.agenda, feita = it.feita === true, h = (it.hora && !semHora) ? it.hora + ' ' : '';
  return '<button type="button" class="n-ag-chip ' + (agEhPessoal(it) ? 'n-ag-pessoal' : 'n-ag-empresa') + (feita ? ' n-ag-feita' : '') + (A.sel === agChave(it) ? ' n-ag-aqui' : '') +
    '" data-acao="agSel" data-chave="' + esc(agChave(it)) + '" aria-label="' + esc((agEhPessoal(it) ? 'Compromisso pessoal' : 'Tarefa da empresa') + ': ' +
    (it.hora ? (it.horaFim ? 'das ' + it.hora + ' às ' + it.horaFim : it.hora) + ', ' : 'dia todo, ') + it.titulo + (feita ? ', feita' : '')) + '">' +
    (feita ? '✓ ' : '') + esc(h + it.titulo) + '</button>';
}
function agFaixa() {
  var A = E.agenda, hoje = agHoje(), ini = agDom(A.ancora), h = '<div class="n-ag-faixa">';
  for (var k = 0; k < 7; k++) {
    var iso = agSoma(ini, k), qtd = agDoDia(iso).length;
    h += '<button type="button" class="n-ag-fdia' + (iso === A.ancora ? ' n-ag-aqui' : '') + (iso === hoje ? ' n-ag-hoje' : '') + '" data-acao="agDia" data-iso="' + iso + '" aria-label="' +
      esc(agBr(iso) + (qtd ? ', ' + qtd + (qtd === 1 ? ' item' : ' itens') : ', nada marcado')) + '"><span class="n-ag-fnome">' + AG_DIAS[agData(iso).getDay()] + '</span><span class="n-ag-fnum">' +
      agData(iso).getDate() + '</span><span class="n-ag-fponto' + (qtd ? ' n-ag-tem' : '') + '">' + (qtd ? '●' : '') + '</span></button>';
  }
  return h + '</div>';
}
function agListaDoDia() {
  var A = E.agenda, lista = agDoDia(A.ancora);
  var h = '<p class="n-ag-lado-quando">' + esc(agPrimeira(AG_DIAS_LONGO[agData(A.ancora).getDay()]) + ', ' + agBr(A.ancora)) + '</p><ul class="n-ag-dia">';
  if (!lista.length) h += '<li class="n-ag-vazio">Nada marcado para este dia.</li>';
  lista.forEach(function (it) { h += '<li class="n-ag-linha"><span class="n-ag-hora">' + esc(agHoras(it) || 'dia todo') + '</span>' + agChip(it, true) + '</li>'; });
  return h + '</ul>';
}
function agFeitaEm(iso) {
  var t = Date.parse(iso); if (isNaN(t)) return String(iso);
  var p = new Intl.DateTimeFormat('en-CA', { timeZone: fusoDe(pessoaAtual()), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(t)), v = {};
  p.forEach(function (x) { v[x.type] = x.value; });
  return v.day + '/' + v.month + '/' + v.year + ' às ' + v.hour + ':' + v.minute;
}
function agDetalhe(it) {
  var A = E.agenda, pes = agEhPessoal(it);
  var h = '<div class="n-ag-lado" id="agLado"><button type="button" class="n-ag-fechar" data-acao="agFechar" aria-label="Fechar o detalhe">×</button>' +
    '<p class="n-ag-selo ' + (pes ? 'n-ag-pessoal' : 'n-ag-empresa') + '">' + esc(pes ? (it.tipoLivre || 'Compromisso') + ' · só você vê' : 'Tarefa da empresa') + '</p>' +
    '<h3 class="n-ag-lado-titulo">' + esc(it.titulo) + '</h3>' +
    '<p class="n-ag-lado-quando">' + esc(AG_DIAS_LONGO[agData(it.data).getDay()] + ', ' + agBr(it.data) + (it.hora ? (it.horaFim ? ' das ' + it.hora + ' às ' + it.horaFim : ' às ' + it.hora) : ' · dia todo')) + '</p>';
  if (it.repete && it.repete !== 'NAO') h += '<p class="n-ag-lado-linha">Repete: ' + esc((AG_REPETE[it.repete] || '') + (it.ate ? ' até ' + agBr(it.ate) : '')) + '</p>';
  if (pes) {
    if (it.obs) h += '<p class="n-ag-obs">' + esc(it.obs) + '</p>';
    if (it.editavel === true) {
      h += '<div class="n-ag-pe"><button type="button" class="btn" data-acao="agEditar">Editar</button><button type="button" class="btn n-ag-sec" data-acao="agExcluirPedir">Excluir</button></div>';
      if (A.confirma === it.id) h += '<div class="n-ag-confirma"><p>' + esc(it.repete && it.repete !== 'NAO' ? 'Excluir "' + it.titulo + '" em todas as datas?' : 'Excluir "' + it.titulo + '"?') +
        '</p><button type="button" class="btn" data-acao="agExcluirSim"' + (A.ocupado ? ' disabled' : '') + '>Sim, excluir</button><button type="button" class="btn n-ag-sec" data-acao="agExcluirNao">Não</button></div>';
    }
    return h + '</div>';
  }
  if (it.ordem) h += '<p class="n-ag-lado-linha">Ordem de execução no dia: ' + esc(it.ordem) + 'ª</p>';
  if (it.procCodigo || it.procNome) {
    var txt = (it.procCodigo ? it.procCodigo + ' · ' : '') + (it.procNome || '');
    h += '<p class="n-ag-lado-linha">Procedimento: ' + (agLinkSeguro(it.procLink) ? '<a href="' + esc(it.procLink) + '" target="_blank" rel="noopener noreferrer">' + esc(txt) + '</a>' : esc(txt)) + '</p>';
  }
  if (it.videoNome) {
    var vt = it.videoNome + (it.videoDuracao ? ' (' + it.videoDuracao + ')' : '');
    h += '<p class="n-ag-lado-linha">Treinamento: ' + (agLinkSeguro(it.videoLink) ? '<a href="' + esc(it.videoLink) + '" target="_blank" rel="noopener noreferrer">' + esc(vt) + '</a>' : esc(vt)) + '</p>';
  }
  h += '<div class="n-ag-pe">';
  if (it.tela && it.tela.modulo) {
    var at = agAtalhoDaTela(it.tela), i = at ? -1 : agIndiceDoModulo(it.tela.modulo);
    // O formulário do celular abre sem sinal; é o caso do checklist de EPI feito em campo.
    if (at) h += '<button type="button" class="btn" data-acao="agAbrirAtalho" data-bloco="' + esc(at.bloco.id) + '" data-atalho="' + esc(at.atalho.id) + '">Abrir ' + esc(it.tela.rotulo || at.atalho.nome) + '</button>';
    else
    // Sistema que a pessoa não tem na grade: o botão apagado diz por quê, em vez de abrir o que o servidor recusaria.
    h += i < 0 ? '<button type="button" class="btn" disabled>Abrir ' + esc(it.tela.rotulo || 'o sistema') + '</button><p class="n-ag-lado-linha">Você não tem acesso a este sistema.</p>' :
      '<button type="button" class="btn" data-acao="agAbrirTela" data-i="' + i + '"' + (comSinal() ? '' : ' disabled') + '>Abrir ' + esc(it.tela.rotulo || 'o sistema') + '</button>';
  }
  var feita = it.feita === true;
  h += '<button type="button" class="btn' + (feita ? ' n-ag-sec' : '') + '" data-acao="agMarcar"' + (A.ocupado ? ' disabled' : '') + '>' + (feita ? 'Desfazer' : 'Marcar como feita') + '</button></div>';
  if (feita && it.feitaEm) h += '<p class="n-ag-feitaem">Feita em ' + esc(agFeitaEm(it.feitaEm)) + '.</p>';
  return h + '</div>';
}
/* Tarefa de um módulo com formulário no celular abre o formulário direto (decisão do Dalton, 09/11/2026, a pedido da
   Segurança, carta nº 19): `tela.id` é o id do atalho do bloco ('epi', 'luvas', 'veicular'). Só vale se a pessoa
   enxerga esse atalho (mesma regra do Acesso rápido do Início); senão cai no que já existia, abrir o sistema do Google. */
function agAtalhoDaTela(t) {
  var p = pessoaAtual(); if (!p || !t || !t.modulo || !t.id) return null;
  var l = atalhosDe(p);
  for (var i = 0; i < l.length; i++) if (l[i].modulo.modulo === t.modulo && l[i].atalho.id === t.id) return l[i];
  return null;
}
function agIndiceDoModulo(cod) {
  var p = pessoaAtual(), ms = (p && p.modulos) || [];
  for (var i = 0; i < ms.length; i++) if (ms[i].modulo === cod && ms[i].liberado !== false && enderecoBom(ms[i])) return i;
  return -1;
}
function agForm() {
  var A = E.agenda, f = A.form, ehNovo = A.tipos.indexOf(f.tipoLivre) < 0;
  var opt = function (v, t, sel) { return '<option value="' + esc(v) + '"' + (sel ? ' selected' : '') + '>' + esc(t) + '</option>'; };
  var h = '<div class="n-ag-lado" id="agLado"><button type="button" class="n-ag-fechar" data-acao="agFecharForm" aria-label="Fechar sem salvar">×</button>' +
    '<h3 class="n-ag-lado-titulo">' + (f.id ? 'Editar compromisso' : 'Novo compromisso') + '</h3><p class="n-ag-lado-linha">Só você vê. Nem o seu gestor.</p>' +
    '<div class="campo"><label for="agfTitulo">O que é</label><input id="agfTitulo" type="text" maxlength="120" value="' + esc(f.titulo) + '"></div>' +
    '<div class="n-ag-linhaf n-ag-linhaf-2"><div class="campo"><label for="agfTipo">Tipo</label><select id="agfTipo">' +
      A.tipos.map(function (t) { return opt(t, t, !ehNovo && t === f.tipoLivre); }).join('') + opt('__outro', 'Outro…', ehNovo || f.outro) + '</select></div>' +
    '<div class="campo"><label for="agfRepete">Repete</label><select id="agfRepete">' + Object.keys(AG_REPETE).map(function (k) { return opt(k, AG_REPETE[k], k === f.repete); }).join('') + '</select></div></div>';
  if (ehNovo || f.outro) h += '<div class="campo"><label for="agfOutro">Nome do tipo</label><input id="agfOutro" type="text" maxlength="40" placeholder="Nome do novo tipo" value="' + esc(ehNovo ? f.tipoLivre : f.outroTexto || '') + '"></div>';
  h += '<div class="n-ag-linhaf n-ag-linhaf-3"><div class="campo"><label for="agfInicio">Data</label><input id="agfInicio" type="date" value="' + esc(f.inicio) + '"></div>' +
    '<div class="campo"><label for="agfHora">Hora</label><input id="agfHora" type="time" value="' + esc(f.hora) + '"></div>' +
    '<div class="campo"><label for="agfHoraFim">Termina às</label><input id="agfHoraFim" type="time" value="' + esc(f.horaFim) + '"></div></div>' +
    '<p class="n-ag-dica">Hora vazia = dia todo. O término é opcional.</p>';
  if (f.repete !== 'NAO') h += '<div class="campo"><label for="agfAte">Repete até (vazio = sem fim)</label><input id="agfAte" type="date" value="' + esc(f.ate) + '"></div>';
  h += '<div class="campo"><label for="agfObs">Observação (opcional)</label><textarea id="agfObs" rows="2" maxlength="500">' + esc(f.obs) + '</textarea></div>' +
    '<p class="n-ag-aviso' + (f.aviso ? '' : ' oculto') + '" id="agAviso" role="alert">' + esc(f.aviso || '') + '</p>' +
    '<div class="n-ag-pe"><button type="button" class="btn" data-acao="agSalvar"' + (A.ocupado ? ' disabled' : '') + '>Salvar</button><button type="button" class="btn n-ag-sec" data-acao="agFecharForm">Cancelar</button></div></div>';
  return h;
}
function telaAgenda() {
  var A = E.agenda, h = '<p class="etiqueta n-secao app-sem-margem">Agenda</p>' + mensagens();
  if (!comSinal()) return '<div class="conteudo">' + h + '<div class="aviso atencao" id="agSemSinal">A agenda precisa de sinal. Quando o celular tiver sinal, ela aparece aqui.</div>' + '</div>';
  if (!A.ancora) A.ancora = agHoje();
  h += '<div class="n-ag-barra"><div class="n-ag-nav"><button type="button" class="n-ag-btn" data-acao="agAnt" aria-label="Semana anterior">‹</button>' +
    '<button type="button" class="n-ag-btn" data-acao="agHoje">Hoje</button><button type="button" class="n-ag-btn" data-acao="agProx" aria-label="Próxima semana">›</button></div>' +
    '<h2 class="n-ag-titulo" id="agTitulo">' + esc(agTitulo()) + '</h2></div>';
  if (A.erro) h += '<p class="n-ag-erro" id="agErro" role="alert">' + esc(A.erro) + '</p>';
  h += agFaixa();
  if (A.carregando && !A.carregada) h += '<div class="carregando">Buscando a agenda…</div>';
  else {
    h += agListaDoDia();
    if (!A.form) h += '<button type="button" class="btn n-ag-novo" data-acao="agNovo" id="agNovo">+ Compromisso</button>';
    var it = agSelecionado();
    h += A.form ? agForm() : it ? agDetalhe(it) : '';
  }
  return '<div class="conteudo">' + h + '</div>';
}

/* ---------- o formulário ---------- */
function agNovoForm(it) {
  var A = E.agenda; A.confirma = null;
  A.form = it ? { id: it.id, titulo: it.titulo, tipoLivre: it.tipoLivre || 'Compromisso', inicio: it.inicio || it.data, hora: it.hora || '', horaFim: it.horaFim || '', repete: it.repete || 'NAO', ate: it.ate || '', obs: it.obs || '', aviso: '' }
    : { id: '', titulo: '', tipoLivre: 'Compromisso', inicio: A.ancora, hora: '', horaFim: '', repete: 'NAO', ate: '', obs: '', aviso: '' };
  desenhar();
  var c = $('agfTitulo'); if (c) c.focus();
}
/* Os campos são lidos antes de qualquer redesenho (trocar o tipo ou a repetição muda o formulário): sem isso o que a
   pessoa digitou sumiria. O "input" também chama, para o sinal que vai e volta não apagar o texto. */
function agLerCampos() {
  var A = E.agenda, f = A.form; if (!f || !$('agfTitulo')) return;
  var v = function (id) { var c = $(id); return c ? c.value : undefined; };
  f.titulo = v('agfTitulo'); f.inicio = v('agfInicio') || ''; f.hora = v('agfHora') || ''; f.horaFim = v('agfHoraFim') || '';
  f.repete = v('agfRepete') || 'NAO'; f.obs = v('agfObs') || '';
  var ate = v('agfAte'); if (ate !== undefined) f.ate = ate;
  var tipo = v('agfTipo'), outro = v('agfOutro');
  if (tipo === '__outro') { f.outro = true; if (outro !== undefined) { f.outroTexto = outro; f.tipoLivre = outro; } else if (A.tipos.indexOf(f.tipoLivre) >= 0) f.tipoLivre = ''; }
  else if (tipo !== undefined) { f.outro = false; f.tipoLivre = tipo; }
}
function agErroDoForm(c) {
  if (!c.titulo) return 'Escreva o que é o compromisso.';
  if (!c.tipoLivre) return 'Escolha o tipo, ou escreva o nome de um novo.';
  if (!agIsoValido(c.inicio)) return 'Escolha a data.';
  if (c.horaFim && !c.hora) return 'Para marcar o término, informe também a hora de início.';
  if (c.horaFim && c.horaFim <= c.hora) return 'O término precisa ser depois do início.';
  if (c.ate && !agIsoValido(c.ate)) return 'A data final não é válida.';
  if (c.ate && c.ate < c.inicio) return 'A data final não pode ser antes da data de início.';
  return '';
}
function agSalvar() {
  var A = E.agenda, f = A.form; if (!f || A.ocupado) return;
  agLerCampos();
  var c = { id: f.id || '', titulo: String(f.titulo || '').trim(), tipoLivre: String(f.tipoLivre || '').trim(), inicio: f.inicio, hora: f.hora, horaFim: f.horaFim,
    repete: f.repete, ate: f.repete === 'NAO' ? '' : f.ate, obs: String(f.obs || '').trim() };
  var erro = agErroDoForm(c);
  if (erro) { f.aviso = erro; return desenhar(); }
  f.aviso = ''; A.ocupado = true; desenhar();
  return agPedirServidor({ acao: 'salvarCompromisso', compromisso: c }).then(function (r) {
    A.ocupado = false;
    if (r === null) return;
    if (agSemAcesso(r)) return;
    // A frase de recusa do servidor aparece como veio, no formulário: nunca "erro ao salvar" (pedido da Interface).
    if (!r.ok) { f.aviso = r.erro || 'Não consegui salvar.'; return desenhar(); }
    A.form = null; A.ancora = c.inicio; A.sel = null; A.carregada = false;
    return agCarregar();
  });
}
function agMarcar() {
  var A = E.agenda, it = agSelecionado(); if (!it || A.ocupado) return;
  var feita = it.feita !== true;
  A.ocupado = true; A.erro = ''; desenhar();
  return agPedirServidor({ acao: 'marcarTarefa', id: it.id, data: it.data, feita: feita }).then(function (r) {
    A.ocupado = false;
    if (r === null) return;
    if (agSemAcesso(r)) return;
    if (!r.ok) { A.erro = r.erro || 'Não consegui marcar.'; return desenhar(); }
    it.feita = feita; it.feitaEm = feita ? (r.feitaEm || '') : '';
    desenhar();
  });
}
function agExcluir() {
  var A = E.agenda, it = agSelecionado(); if (!it || A.ocupado) return;
  A.ocupado = true; A.erro = ''; desenhar();
  return agPedirServidor({ acao: 'excluirCompromisso', id: it.id }).then(function (r) {
    A.ocupado = false;
    if (r === null) return;
    if (agSemAcesso(r)) return;
    if (!r.ok) { A.erro = r.erro || 'Não consegui excluir.'; return desenhar(); }
    A.confirma = null; A.sel = null;
    return agCarregar();
  });
}

/* ---------- os toques ---------- */
document.addEventListener('click', function (ev) {
  var aba = ev.target.closest('[data-aba]');
  if (aba && aba.getAttribute('data-aba') === 'duvidas') { ev.preventDefault(); var bd = blocoDeDuvidas(); if (bd) location.href = bd.entrada; return; }
  if (aba) { ev.preventDefault(); return irPara(aba.getAttribute('data-aba')); }
  var b = ev.target.closest('[data-acao]');
  if (!b || b.disabled) return;
  var a = b.getAttribute('data-acao');
  if (a === 'ajuda') { E.ajuda = !E.ajuda; desenhar(); window.scrollTo(0, 0); return; }
  if (a === 'agDia') return agIrPara(b.getAttribute('data-iso'));
  if (a === 'agAnt') return agIrPara(agSoma(E.agenda.ancora, -7));
  if (a === 'agProx') return agIrPara(agSoma(E.agenda.ancora, 7));
  if (a === 'agHoje') return agIrPara(agHoje());
  if (a === 'agSel') { E.agenda.sel = b.getAttribute('data-chave'); E.agenda.form = null; E.agenda.confirma = null; return desenhar(); }
  if (a === 'agFechar') { E.agenda.sel = null; E.agenda.confirma = null; return desenhar(); }
  if (a === 'agNovo') return agNovoForm(null);
  if (a === 'agEditar') return agNovoForm(agSelecionado());
  if (a === 'agFecharForm') { E.agenda.form = null; return desenhar(); }
  if (a === 'agSalvar') return agSalvar();
  if (a === 'agMarcar') return agMarcar();
  if (a === 'agExcluirPedir') { var sl = agSelecionado(); E.agenda.confirma = sl && sl.id; return desenhar(); }
  if (a === 'agExcluirNao') { E.agenda.confirma = null; return desenhar(); }
  if (a === 'agExcluirSim') return agExcluir();
  if (a === 'agAbrirAtalho') return abrirAtalho(b.getAttribute('data-bloco'), b.getAttribute('data-atalho'));
  if (a === 'agAbrirTela') return abrirModulo(+b.getAttribute('data-i'));
  if (a === 'escolher') { E.escolhida = b.getAttribute('data-chave') || ''; E.erro = ''; E.matricula = null; desenhar(); var c = $(E.escolhida && !cartaoPedeCpf(E.pessoas[E.escolhida]) ? 'senha' : 'cpf'); if (c) c.focus(); return; }
  if (a === 'verSenha') return alternarVerSenha(b.getAttribute('data-campo'));
  if (a === 'entrarCpf') return entrarComCpf();
  if (a === 'entrarEscolhida') return entrarComoEscolhida();
  if (a === 'criarSenha') return criarSenha();
  if (a === 'semCodigo') return criarSenha(true);
  if (a === 'emailSim') return criarSenha(false, 'SIM');
  if (a === 'emailNao') return criarSenha(false, 'NAO');
  if (a === 'corrigirEmail') { E.prova.tipo = 'TROCA'; E.erro = ''; E.ok = ''; return desenhar(); }
  if (a === 'trocarSenha') return trocarSenha();
  if (a === 'esqueciSenha') return esqueciSenha();
  if (a === 'irPrimeiro') return irPara('primeiro');
  if (a === 'irEsqueci') return irPara('esqueci');
  if (a === 'irEntrar') { E.memoria = null; return irPara('entrar'); }
  // O cartão de "Sistemas completos" abre o sistema inteiro; o Acesso rápido da Operação segue no app de campo.
  if (a === 'abrirModulo') return abrirModulo(+b.getAttribute('data-i'), undefined, true);
  if (a === 'verCarro') return irPara('carro');
  if (a === 'abrirDocumento') return abrirDocumento(b.getAttribute('data-tipo'));
  if (a === 'fecharDocumento') return irPara('carro');
  if (a === 'compartilharPdf') return compartilharDocumento();
  if (a === 'outroCarro') { DOC.busca = ''; desenhar(); var pc = $('placaDoCarro'); if (pc) pc.focus(); return; }
  if (a === 'escolherCarro') return escolherCarro(b.getAttribute('data-placa'));
  if (a === 'confirmarDecisao') return retConfirmar(b.getAttribute('data-id'));
  if (a === 'apagarDecisao') return retApagar(b.getAttribute('data-id'));
  if (a === 'verCorrecoes') return irPara('correcoes');
  if (a === 'verCorrecao') return corAbrir(b.getAttribute('data-id'));
  if (a === 'corEnviar') return corGuardarEnvio(true);
  if (a === 'corMaisUma') return corGuardarEnvio(false);
  if (a === 'apagarEnvio') return corApagarEnvio(b.getAttribute('data-id'));
  if (a === 'atalho') return abrirAtalho(b.getAttribute('data-bloco'), b.getAttribute('data-atalho'));
  if (a === 'aceitarTermo') return aceitarTermo();
  if (a === 'enviarBloco') return enviarBloco(b.getAttribute('data-bloco'), 'Enviar agora');
  if (acaoDeDescarte(a, b)) return;
  if (a === 'marcarLido') return marcarAvisoLido(b.getAttribute('data-id'));
  if (a === 'entendiLocalizacao') { cascaLerPosicao(); E.usoViu[E.atual.chave] = true; return cascaGravar('usoViu', E.usoViu).then(desenhar); }
  if (a === 'verRetidos') { if (E.retidos) E.retidos.perguntar = false; return irPara('retidos'); }
  if (a === 'retidosAgoraNao') { if (E.retidos) E.retidos.perguntar = false; return desenhar(); }
  if (a === 'verRetido') return abrirCasoRetido(b.getAttribute('data-id'));
  if (a === 'fotoDaProva') { var cam = document.createElement('input'); cam.type = 'file'; cam.accept = 'image/*'; cam.setAttribute('capture', 'environment'); cam.id = 'retidoCamera'; cam.hidden = true; var velha = $('retidoCamera'); if (velha) velha.remove(); document.body.appendChild(cam); cam.onchange = function () { anexarProva(cam.files && cam.files[0]); cam.remove(); }; return cam.click(); }
  if (a === 'tirarProva') { if (retidosDaPessoa() && retidosDaPessoa().caso) retidosDaPessoa().caso.prova = ''; return desenhar(); }
  if (a === 'liberarRetido') return decidirRetido(true);
  if (a === 'manterRetido') return decidirRetido(false);
  if (a === 'relatar') return irRelato();
  if (a === 'voltarDoRelato') { var de = E.relato && TELAS_DE_DENTRO.indexOf(E.relato.de) >= 0 && E.relato.de !== 'relato' ? E.relato.de : 'inicio'; E.relato = null; return irPara(de); }
  if (a === 'anexarPrint') { var i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = function () { anexarPrint(i.files && i.files[0]); }; return i.click(); }
  if (a === 'tirarPrint') { if (E.relato) E.relato.foto = ''; return desenhar(); }
  if (a === 'enviarRelato') return enviarRelato();
  if (a === 'relatoSoImagem') return enviarRelato(true);
  if (a === 'relatoEscrever') { E.relato.perguntando = false; desenhar(); var cx = $('relatoTexto'); if (cx) cx.focus(); return; }
  if (a === 'tipoRelato') { if (E.relato && !E.ocupado) E.relato.tipo = b.dataset.tipo === 'SUGESTAO' ? 'SUGESTAO' : 'ERRO'; return desenhar(); }
  if (a === 'ativarNotificacoes') return ativarNotificacoes();
  if (a === 'adiarConvite') return adiarConvite();
  if (a === 'abrirDoAviso') { var im = indiceDoModulo(b.getAttribute('data-modulo')); return im >= 0 ? abrirModulo(im) : undefined; }
  if (a === 'sair') return sair();
  if (a === 'esquecer') return esquecerNesteCelular();
});
document.addEventListener('input', function (ev) {
  var pendencia = ev.target.getAttribute && ev.target.getAttribute('data-pendencia');
  if (pendencia && retidosDaPessoa() && retidosDaPessoa().caso) { retidosDaPessoa().caso.feitas[pendencia] = ev.target.checked; return; }
  var campoDoRetido = { retidoMotivo: 'motivo', retidoCiencia: 'ciencia', retidoOs: 'os', retidoRazao: 'razao' }[ev.target.id];
  if (campoDoRetido && retidosDaPessoa() && retidosDaPessoa().caso) {
    retidosDaPessoa().caso[campoDoRetido] = campoDoRetido === 'ciencia' ? ev.target.checked : ev.target.value;
    return;
  }
  if (ev.target && ev.target.id === 'cpf') { ev.target.value = mascaraDoCpf(ev.target.value); largarProvaDeOutroCpf(ev.target); }
  if (ev.target && ev.target.id === 'nascimento') ev.target.value = comBarras(ev.target.value);
  if (ev.target && ev.target.id === 'conta') ev.target.value = ev.target.value.replace(/[^0-9xX]/g, '').slice(0, 5);
  /* Mexer no CPF derruba o que veio depois dele (a matrícula e a senha), como no Portal: sem isso a matrícula de um CPF
     seguiria para outro. Tira o campo da tela sem redesenhar, senão o cursor sai do CPF. */
  // No modo da 1.18.0 o campo é de todos e fica: é a própria pessoa digitando o CPF e a matrícula dela juntos.
  if (ev.target && ev.target.id === 'cpf' && E.matricula && !E.matricula.desdeOInicio) {
    E.matricula = null;
    var bm = $('blocoMatricula'); if (bm) bm.remove();
    var sn = $('senha'); if (sn) sn.value = '';
  }
  if (ev.target && /^agf/.test(ev.target.id || '')) agLerCampos();
  /* O texto do relato não redesenha a tela (o cursor sairia do campo): só o botão e a frase do que falta mudam. */
  if (ev.target && ev.target.id === 'relatoTexto' && E.relato) {
    E.relato.texto = ev.target.value;
    var falta = faltaNoRelato(E.relato), b = document.querySelector('[data-acao="enviarRelato"]'), m = $('relatoFalta');
    if (b) b.disabled = falta || !comSinal() || E.ocupado;
    if (m) m.classList.toggle('oculto', !falta);
  }
});
/* Trocar o tipo ou a repetição muda os campos do formulário da agenda (o nome do tipo novo, o "repete até"). */
document.addEventListener('change', function (ev) {
  if (ev.target && (ev.target.id === 'agfTipo' || ev.target.id === 'agfRepete') && E.agenda.form) { agLerCampos(); desenhar(); }
});
document.addEventListener('keydown', function (ev) {
  // Na agenda o Enter não clica no primeiro botão da tela (seria o "+ Compromisso" e apagaria o que se digitou).
  if (E.tela === 'agenda') return;
  if (ev.key !== 'Enter' || !ev.target || ev.target.tagName !== 'INPUT') return;
  if (E.prova && E.prova.tipo === 'EMAIL_CERTO') return;   // 823: a resposta é um toque de propósito, nunca o Enter
  var b = $('corpo').querySelector('.btn:not(.fantasma)'); if (b && !b.disabled) { ev.preventDefault(); b.click(); }
});
window.addEventListener('online', mudouOSinal);
window.addEventListener('offline', mudouOSinal);
window.addEventListener('uso-mudou', function () { if (E.tela === 'inicio') desenhar(); });
// Um celular que fica aberto de um dia para o outro: ao voltar para o app, a entrada é conferida de novo.
document.addEventListener('visibilitychange', function () { if (!document.hidden && telaLogada()) { if (!entradaValeHoje()) desenhar(); else atualizarGrade(); } });

/* ---------- a versão nova ---------- */
function registrarServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  // O segundo plano mexeu na fila: a tela relê.
  navigator.serviceWorker.addEventListener('message', function (ev) { if (ev.data && ev.data.fila) lerEnvio(); });
  // O aviso de versão nova é da casca (casca.js, cascaMostrarVersaoNova): vale também dentro dos blocos.
  navigator.serviceWorker.register('sw.js').catch(function () { });
}

/* ---------- abrir ---------- */
function iniciar() {
  return Promise.all([lerKv('aparelho'), lerKv('pessoas'), lerKv('atual'), cascaLer('atalhos'), lerKv('relatoLigado'), lerKv('pedeMatricula'), cascaLer('resumos'), cascaLer('usoViu')]).then(function (v) {
    E.resumos = v[6] || {};
    E.usoViu = v[7] || {};
    E.relatoLigado = v[4] === true; E.pedeMatricula = typeof v[5] === 'boolean' ? v[5] : null;
    E.aparelho = v[0]; E.pessoas = v[1] || {}; E.atual = v[2] || null; E.atalhosDaPessoa = v[3] || {};
    if (!E.aparelho) { E.aparelho = { id: sorteio(16), chave: sorteio(16) }; return gravarKv('aparelho', E.aparelho); }
  }).then(function () {
    if (E.atual && !E.pessoas[E.atual.chave]) E.atual = null;
    var chaves = Object.keys(E.pessoas);
    E.escolhida = chaves.length === 1 ? chaves[0] : null;
    irPara(E.atual && entradaValeHoje() ? 'inicio' : 'entrar');
    lerAvisoDoEndereco();
    perguntarSePedeMatricula();
    // O "!" da faixa das telas dos blocos chega aqui por #relatar (04/11/2026).
    if (location.hash === '#relatar') { try { history.replaceState(null, '', location.pathname); } catch (e) { } if (E.atual && E.relatoLigado) abrirRelato(E.tela, { motivo: 'aberto de outro sistema' }); }
    return carregarEnvioDosBlocos().then(lerEnvio).then(lerBlocosUsaveis).then(function () { atualizarGrade(); return enviarOQueEspera('ao abrir'); });
  }, function () {
    $('corpo').innerHTML = '<div class="conteudo"><div class="aviso erro">Este navegador não deixou o app guardar dados (modo anônimo?). Abra o app instalado ou o navegador normal.</div></div>';
  });
}
iniciar();
registrarServiceWorker();

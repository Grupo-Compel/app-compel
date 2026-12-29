/* casca.js — o que a casca dá às telas (21/10/2026): à dela e às dos blocos. Só roda na tela (usa `window`); o que
 * roda também no service worker está em servicos.js, que tem de ser carregado antes deste.
 *
 * A TELA DE UM BLOCO carrega, nesta ordem:
 *   <script src="../../config/login.js"></script>
 *   <script src="../../servicos.js"></script>
 *   <script src="../indice.js"></script>
 *   <script src="../../casca.js"></script>
 *   <script src="envio.js"></script>          (só o bloco que envia: o mesmo arquivo do envia.script)
 * e começa por Casca.iniciar('<id do bloco>'). Sem a entrada de hoje, a casca leva a pessoa de volta para entrar.
 *
 * O QUE O BLOCO NÃO RECEBE (FRONTEIRA §5.2): o CPF, o resumo dele, a sessão do aparelho e o verificador da senha. O
 * token do Núcleo é pedido pela casca no toque e vai direto para quem o usa, sem passar pelo bloco (§2.1, regra 1):
 * para a janela nova (Casca.abrirSistema) ou para o servidor do bloco (Casca.sessaoNova). A sessão que o servidor do
 * bloco devolve também fica com a casca, e sobe com cada registro pelo ctx.sessaoDe do envio.
 */
'use strict';

var CASCA_ESPERA_DO_LOGIN_MS = 30000;

/* ---------- a conversa com o login do Núcleo ----------
   O único servidor com que a casca fala é o do login, em config/login.js. Nenhuma resposta, link ou configuração troca
   esse endereço (carta nº 8 do Núcleo, 19/10/2026). Texto puro pelo mesmo motivo do cascaPostar (servicos.js). */
function cascaEnderecoDoLogin() { return typeof ENDERECO_DO_LOGIN === 'string' ? ENDERECO_DO_LOGIN : ''; }
function cascaPostarAoLogin(corpo) {
  var url = cascaEnderecoDoLogin();
  if (!url) return Promise.reject({ semEndereco: true });
  /* O `versao` do envelope é a versão do app (carta nº 12 do App), mas o `aceitarTermo` do login usa o mesmo nome
     para a versão do TERMO (carta nº 14 do Núcleo). A versão do termo é a que decide o aceite, então ela fica, e a do
     app vai também em `versaoApp`. Achado pela bateria em 22/10/2026 (T28): o aceite saía com a versão do app no
     lugar da do termo, e o login respondia "termo desconhecido". */
  corpo.app = 'casca'; if (corpo.versao === undefined) corpo.versao = VERSAO_APP; corpo.versaoApp = VERSAO_APP;
  var controle = new AbortController(), relogio = setTimeout(function () { controle.abort(); }, CASCA_ESPERA_DO_LOGIN_MS);
  return fetch(url, { method: 'POST', body: JSON.stringify(corpo), redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: controle.signal })
    .then(function (r) { return r.text(); })
    .then(function (texto) {
      clearTimeout(relogio);
      var r;
      try { r = JSON.parse(texto); } catch (e) { throw { semResposta: true, msg: 'O login respondeu fora do combinado.' }; }
      // A CENTRAL fora do ar com o projeto do login no ar: a resposta chega inteira e diz que não respondeu (carta nº 9).
      if (r && r.respondeu === false) throw { semResposta: true, msg: r.erro || 'O cadastro está fora do ar agora.' };
      return r;
    }, function () { clearTimeout(relogio); throw { semResposta: true, rede: true }; });
}

/* Abrir uma tela do sistema já com a pessoa entrada. A janela abre no toque, antes de qualquer espera (senão o
   navegador a bloqueia): quem chama abre com cascaAbrirJanela() no próprio toque e passa a janela; o endereço entra
   quando o token chegar. Devolve uma promessa com { ok } ou { erro }. */
function cascaAbrirJanela() {
  var janela = window.open('', '_blank');
  if (janela) { try { janela.opener = null; janela.document.title = 'Abrindo…'; } catch (e) { } }
  return janela;
}
/* Pedir o token de passagem de um módulo, no toque. As recusas são as mesmas para quem abre a tela do sistema e para
   quem cria a sessão de um bloco (Casca.sessaoNova): por isso moram numa função só, e não em duas cópias que um dia
   divergiriam. Devolve { ok, token } ou a recusa com a marca dela. O token nunca é guardado (FRONTEIRA §2.1, regra 1). */
function cascaPedirToken(pessoaGuardada, modulo) {
  return cascaPostarAoLogin({ acao: 'token', sessao: pessoaGuardada.sessao, modulo: modulo }).then(function (r) {
    var termo = cascaTermoPendente(r);
    if (termo) return { termo: termo };
    if (r && r.pedirCpf) return { pedirCpf: true, erro: r.erro || 'Entre de novo com o seu CPF.' };
    if (r && r.entrarDeNovo) return { entrarDeNovo: true, erro: r.erro || 'Sua senha mudou. Entre de novo com a senha nova.' };
    /* O `precisaTrocar` (cartas nº 30 à Interface e nº 16 ao App, do Núcleo, 22/10/2026): no app ele só chega quando
       a administração marca TROCAR_SENHA = SIM na CENTRAL sem trocar a senha (o reset vem como `entrarDeNovo`). Sem
       tratar, a pessoa lia o aviso e ficava no Início, sem caminho para a troca: a troca só começa numa entrada. */
    if (r && r.precisaTrocar) return { precisaTrocar: true, erro: r.erro || '' };
    if (!r || r.ok !== true || !r.token) return { erro: (r && r.erro) || 'O login não liberou a abertura.' };
    return { ok: true, token: r.token };
  }, function () { return { erro: 'Não consegui falar com o login. Tente com sinal melhor.' }; });
}
/* A sessão de uma pessoa no servidor de um bloco, nascida do token do Núcleo: o miolo do `sessaoNova` da tela, para a
   tela e para a renovação sem tela (cascaRenovarSessaoSemTela) usarem o MESMO caminho, com as mesmas conferências. */
var CASCA_DA_CASCA = ['acao', 'token', 'sessao', 'app', 'versao', 'relogio', 'fuso'];
function cascaSemSegredos(r) { var c = Object.assign({}, r || {}); delete c.sessao; delete c.token; return c; }
function cascaAppDoBloco(b) { return b && (b.envia ? b.envia.app : b.posta ? b.posta.app : '') || ''; }
function cascaSessaoNovaNoServidor(b, pessoaGuardada, mat, extra) {
  // O endereço é conferido antes de pedir o token: com o resumo errado, nenhum token é gasto nem vai a lugar nenhum.
  return cascaServidorDe(b).then(function (s) {
    if (!s.ok) return Object.assign({ ok: false }, s);
    function tentar(vez) {
      return cascaPedirToken(pessoaGuardada, b.servidor).then(function (t) {
        if (t.termo) return { ok: false, termo: true, erro: 'Há um termo da Compel para aceitar. Volte ao Início e toque no sistema por lá.' };
        if (!t.ok) return Object.assign({ ok: false }, t);
        var corpo = {};
        Object.keys(extra || {}).forEach(function (k) { if (CASCA_DA_CASCA.indexOf(k) < 0) corpo[k] = extra[k]; });
        corpo.acao = 'sessaoDoNucleo'; corpo.token = t.token;
        return cascaPostar(s.url, corpo, { app: cascaAppDoBloco(b), versao: b.versao }).then(function (r) {
          // Token já usado ou vencido no caminho (a Operação, carta nº 9): um outro, uma vez só.
          if (r && r.tokenRecusado && vez === 1) return tentar(2);
          if (!r || r.ok !== true || !r.sessao) return Object.assign(cascaSemSegredos(r), { ok: false, erro: (r && r.erro) || 'O sistema não abriu a sua entrada.' });
          // A sessão é guardada pela matrícula de quem entrou no celular. Se o servidor responder por outra
          // pessoa, guardar faria os registros de uma subirem com a sessão da outra.
          var devolvida = cascaMatricula(r.matricula !== undefined ? r.matricula : r.mat);
          if (devolvida && devolvida !== mat) return { ok: false, outraPessoa: true, erro: 'O sistema respondeu com outra pessoa. Nada foi guardado. Avise a administração.' };
          return cascaGuardarSessaoDoBloco(b.id, mat, r.sessao, r.valeAte).then(function () { return cascaSemSegredos(r); });
        }, function (e) {
          return { ok: false, semRede: !!(e && e.rede && !e.comSinal), servidorFora: !!(e && (e.servidor || (e.rede && e.comSinal))), erro: (e && e.msg) || 'Não consegui falar com o sistema.' };
        });
      });
    }
    return tentar(1);
  });
}

/* O pedido com a sessão da pessoa ao servidor de um bloco (o `postarComSessao` da tela do bloco). Mora aqui fora porque a
   casca também pede sem o bloco aberto (o veículo retido, 231, 25/12/2026): um caminho só, com a mesma renovação única. */
function cascaPostarComSessaoEm(b, guardada, mat, corpo, ms) {
  var pedido = {};
  Object.keys(corpo).forEach(function (k) { if (k !== 'sessao' && k !== 'token') pedido[k] = corpo[k]; });
  function comSessao(sessao) {
    return cascaServidorDe(b).then(function (s) {
      if (!s.ok) return Object.assign({ ok: false }, s);
      var c = Object.assign({}, pedido, { sessao: sessao });
      return cascaPostar(s.url, c, { app: cascaAppDoBloco(b), versao: b.versao, ms: ms }).then(function (r) { return r || { ok: false, erro: 'O sistema não respondeu.' }; }, function (e) {
        return { ok: false, semRede: !!(e && e.rede && !e.comSinal), servidorFora: !!(e && (e.servidor || (e.rede && e.comSinal))), erro: (e && e.msg) || 'Não consegui falar com o sistema.' };
      });
    });
  }
  function renovarERepetir() {
    return cascaSessaoNovaNoServidor(b, guardada, mat, {}).then(function (n) {
      if (!n || n.ok !== true) return n;
      return cascaSessaoDoBloco(b.id, mat).then(comSessao);
    });
  }
  return cascaSessaoDoBloco(b.id, mat).then(function (sessao) {
    if (!sessao) return renovarERepetir();
    return comSessao(sessao).then(function (r) { return r && r.sessaoExpirada ? renovarERepetir() : r; });
  }).then(cascaSemSegredos);
}

/* Renovar a sessão de uma pessoa num bloco SEM a tela do bloco aberta (1/12/2026, virada da Segurança): a fila que o servidor
   novo recusa por `sessaoExpirada` pede a sessão nova pela sessão do App, que está guardada no celular (a de 30 dias, que
   vale para pedir token). Só roda onde a casca está carregada (a tela do app); o segundo plano (sw.js) não tem este arquivo
   e espera a pessoa abrir o app. Gasta um token do Núcleo por chamada, por isso o bloco chama no máximo uma vez por envio. */
function cascaRenovarSessaoSemTela(b, matricula) {
  var mat = cascaMatricula(matricula);
  if (!b || !mat || !cascaAppDoBloco(b)) return Promise.resolve({ ok: false });
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve({ ok: false, semSinal: true });
  return cascaLer('pessoas').then(function (todas) {
    var achada = null;
    Object.keys(todas || {}).forEach(function (k) { var p = todas[k]; if (p && p.sessao && cascaMatricula(p.matricula) === mat) achada = p; });
    if (!achada) return { ok: false, semSessaoDoApp: true };
    return cascaSessaoNovaNoServidor(b, achada, mat, {});
  }).then(function (r) { return r || { ok: false }; }, function () { return { ok: false }; });
}

/* ---------- a grade de endereços, sem pedir senha (1/12/2026) ----------
   O endereço de cada módulo chega ao celular na ENTRADA (CPF, senha e sinal). Quando um módulo vira para o servidor novo, quem
   já estava entrado ficaria no endereço antigo até sair e entrar. A casca pergunta ao login a grade de hoje, com a sessão do
   aparelho, ao abrir e ao voltar ao app, no máximo uma vez a cada 10 minutos. Regras que não mudam:
     - só aceita endereço https em script.google.com ou sgi.grupocompel.com.br (o login é o dono dos endereços, mas um
       defeito ou ataque na resposta não pode mandar o token das pessoas para outro lugar: o token vai no endereço da grade);
     - resposta que não é JSON válido, recusa, "ação desconhecida" ou grade sem endereço aceitável não mudam NADA, e nunca
       tiram a pessoa da entrada (sessão cortada de verdade aparece na próxima ação que precisa dela);
     - o que a grade não menciona fica como está: tirar acesso de alguém continua sendo o login. */
var CASCA_GRADE_MINUTOS = 10;
var CASCA_SERVIDORES_ACEITOS = ['script.google.com', 'sgi.grupocompel.com.br'];
function cascaEnderecoDeModuloAceito(url) {
  var t = String(url || '').trim();
  if (!/^https:\/\/[^\s]+$/.test(t)) return '';
  try {
    var u = new URL(t);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return '';
    return CASCA_SERVIDORES_ACEITOS.indexOf(u.hostname) >= 0 ? t : '';
  } catch (e) { return ''; }
}
function cascaGradeDoLogin(pessoa, agora) {
  agora = agora || Date.now();
  if (!pessoa || !pessoa.sessao) return Promise.resolve({ pulou: 'sem sessão' });
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve({ pulou: 'sem sinal' });
  return cascaLer('gradeEm').then(function (t) {
    // A tentativa conta mesmo se falhar: login fora do ar não pode ser martelado a cada volta ao app.
    if (typeof t === 'number' && t <= agora && agora - t < CASCA_GRADE_MINUTOS * 60000) return { pulou: 'recente' };
    return cascaGravar('gradeEm', agora).then(function () {
      return cascaPostarAoLogin({ acao: 'modulos', sessao: pessoa.sessao }).then(function (r) {
        if (!r || r.ok !== true || !Array.isArray(r.modulos)) return { pulou: 'resposta sem grade' };
        var bons = [];
        r.modulos.forEach(function (m) {
          var url = m && typeof m.modulo === 'string' && /^[A-Za-z0-9_]{2,40}$/.test(m.modulo) ? cascaEnderecoDeModuloAceito(m.url) : '';
          if (url) bons.push(Object.assign({}, m, { url: url }));
        });
        return bons.length ? { ok: true, modulos: bons } : { pulou: 'grade sem endereço aceitável' };
      }, function () { return { pulou: 'sem resposta' }; });
    });
  }).catch(function () { return { pulou: 'erro' }; });
}

/* O bloco do módulo, quando o url do login é exatamente a porta dele no servidor novo; senão null (o url do Apps Script não termina
   na porta). Um lugar só para o cartão e para o atalho com "tela" decidirem a mesma coisa. */
function cascaSistemaNovoDe(modulo, url) {
  var bloco = typeof cascaBlocoDoModulo === 'function' ? cascaBlocoDoModulo(modulo) : null, sn = bloco && bloco.sistemaNovo;
  if (!sn) return null;
  try { return new URL(url).pathname === sn.porta ? sn : null; } catch (e) { return null; }
}
/* `tela` (casca 1.31.0, Financeiro 05/12/2026): o código de catálogo de uma tela do sistema novo (ex.: FIN-24), que vai no
   fragmento junto do token para o sistema abrir já nela. Só no servidor novo e só no formato do catálogo: no Apps Script não
   há para onde levar, e um valor solto nunca vira pedaço de endereço. */
var CASCA_CODIGO_DE_TELA = /^[A-Z]{2,6}-\d{1,3}$/;
function cascaAbrirComToken(pessoaGuardada, modulo, url, janela, tela, completo) {
  var fechar = function (r) { if (janela) janela.close(); return r; };
  if (!url || !/^https:\/\/\S+$/.test(url)) return Promise.resolve(fechar({ erro: 'O endereço deste sistema está com defeito na planilha. Avise a administração.' }));
  if (navigator.onLine === false) return Promise.resolve(fechar({ erro: 'Sem sinal: as telas do sistema só abrem com sinal.' }));
  return cascaPedirToken(pessoaGuardada, modulo).then(function (t) {
    if (!t.ok) return fechar(t);
    /* O sistema da Operação no servidor novo lê o token no FRAGMENTO (#t=): o fragmento não vai ao servidor nem ao registro do
       nginx (decisão do Dalton nº 38, 29/11/2026). Os sistemas do Apps Script continuam lendo ?t=, e por isso só o módulo
       OPERACAO, e só no modo 'servidor' (config/modo.js), muda de forma. */
    var noFragmento = modulo === 'OPERACAO' && typeof MODO_DA_OPERACAO === 'string' && MODO_DA_OPERACAO === 'servidor' && typeof CAMINHO_DO_CELULAR_DA_OPERACAO === 'string';
    /* O endereço do login para a OPERACAO é o da tela web (/operacao/entrar, sessão por cookie). O app de celular da Operação mora
       noutro caminho do mesmo servidor, e esse caminho é constante do app (config/modo.js, Linha, 29/11/2026): só o servidor
       (a origem) vem do login, e nenhum endereço entra no repositório. */
    /* O módulo que já está no servidor novo tem UM url na grade, e ele é o da porta do bloco; o sistema inteiro mora noutro caminho do
       mesmo servidor, que o bloco declara (sistemaNoServidorNovo). Só vale quando o url do login termina exatamente na porta: o url
       do Apps Script não termina, e abre como sempre. O token vai no fragmento (decisão nº 38), como na Operação. */
    var sn = cascaSistemaNovoDe(modulo, url), noServidorNovo = !!sn;
    /* `completo` (carta Operação → App nº 1, decisão do Dalton de 01/12): o cartão de "Sistemas completos" abre o módulo web no
       próprio endereço do login (/operacao/entrar, que também lê o #t=); o Diário da equipe continua no app de campo. */
    var destino = noFragmento ? (completo ? url : new URL(url).origin + CAMINHO_DO_CELULAR_DA_OPERACAO) + '#t=' + encodeURIComponent(t.token)
      : noServidorNovo ? new URL(url).origin + sn.abre + '#t=' + encodeURIComponent(t.token) + (CASCA_CODIGO_DE_TELA.test(tela || '') ? '&tela=' + tela : '')
      : url + (url.indexOf('?') >= 0 ? '&' : '?') + 't=' + encodeURIComponent(t.token);
    if (janela) janela.location.href = destino; else location.href = destino;
    return { ok: true };
  });
}

/* ---------- o contexto entre blocos (FRONTEIRA §5.4, "uma tela, duas portas") ----------
   Quem abre a tela de outro bloco leva junto o que ela precisa saber (a equipe do dia, a placa), no fragmento do
   endereço: `#de=<bloco>&ctx=<base64url do JSON em UTF-8>`. O fragmento nunca sai do celular — nem no pedido da página
   nem no service worker —, então funciona sem sinal e não aparece em registro de servidor nenhum. A casca confere na
   ida e na volta, porque um link pode ser escrito à mão: nada de CPF, token, sessão ou senha, e no máximo 8.000
   caracteres. O contexto é uma sugestão de quem chamou, e nunca permissão: quem recebe confere no servidor dele
   (cartas nº 1 do Módulo Segurança, nº 1 do PESSOAS e nº 1 da Linha ao App, 23/10/2026). */
var CASCA_TAMANHO_DO_CONTEXTO = 8000;
// "sessao" inteira, e não "sess": "assessor" e "assessoria" são campos que um contexto pode ter.
var CASCA_CHAVE_PROIBIDA = /cpf|token|sessao|sessão|session|senha|verificador/i;
var CASCA_PARECE_CPF = /^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/;
function cascaContextoRecusado(dados) {
  var achado = '';
  (function olhar(v, onde) {
    if (achado || v === null || v === undefined) return;
    if (typeof v === 'string') { if (CASCA_PARECE_CPF.test(v.trim())) achado = 'o valor em "' + onde + '" parece um CPF'; return; }
    if (typeof v !== 'object') return;
    Object.keys(v).forEach(function (k) {
      if (!achado && !Array.isArray(v) && CASCA_CHAVE_PROIBIDA.test(k)) achado = 'o campo "' + k + '" não pode ir no contexto';
      olhar(v[k], onde ? onde + '.' + k : k);
    });
  })(dados, '');
  if (achado) return achado;
  if (JSON.stringify(dados).length > CASCA_TAMANHO_DO_CONTEXTO) return 'o contexto passa de ' + CASCA_TAMANHO_DO_CONTEXTO + ' caracteres';
  return '';
}
function cascaB64Url(texto) {
  var bin = ''; new TextEncoder().encode(texto).forEach(function (b) { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function cascaDeB64Url(b64) {
  var s = String(b64).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
  var bin = atob(s), bytes = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
/* O que veio no fragmento desta página: { de, contexto }, ou nulos. Contexto recusado chega como nulo, e não pela
   metade: um contexto podado em silêncio esconderia o defeito de quem chamou. */
function cascaContextoDaPagina() {
  var q = new URLSearchParams(String(location.hash || '').replace(/^#/, '')), de = q.get('de'), ctx = q.get('ctx'), dados = null;
  if (ctx) { try { dados = JSON.parse(cascaDeB64Url(ctx)); } catch (e) { dados = null; } }
  if (dados !== null && (typeof dados !== 'object' || cascaContextoRecusado(dados))) dados = null;
  return { de: de && cascaBloco(de) ? de : null, contexto: dados };
}

/* O TERMO PENDENTE (carta nº 14 do Núcleo, 22/10/2026). O token não sai enquanto a pessoa não aceitar o termo ativo,
   e para quem é de campo e não abre o Portal a ação `aceitarTermo` do app é o único caminho. A forma é a mesma do
   `api_abrir` do Portal (CODIGO_GS_DO_PORTAL_21-10): { ok:false, precisaAceitarTermo:true, id, versao, titulo,
   texto, link, quantos }. A casca aceita também o termo dentro de um objeto, para não depender de qual das duas formas o
   login escolheu; `id` e `versao` são o que volta no aceite, e sem eles nada é mostrado. */
function cascaTermoPendente(r) {
  if (!r || !r.precisaAceitarTermo) return null;
  var t = typeof r.precisaAceitarTermo === 'object' ? r.precisaAceitarTermo : r.termo && typeof r.termo === 'object' ? r.termo : r;
  if (!t.id || t.versao === undefined || t.versao === null || t.versao === '') return null;
  /* O `quantos` (carta nº 15 do Núcleo, 22/10/2026): o token traz um termo por vez, e a pessoa precisa saber que
     outro vem depois, senão o segundo parece o primeiro voltando. Número estranho vira 1. */
  var quantos = Math.floor(Number(r.quantos || t.quantos || 1)); if (!(quantos >= 1)) quantos = 1;
  return { id: String(t.id), versao: t.versao, titulo: String(t.titulo || 'Termo para aceitar'), texto: String(t.texto || t.detalhe || ''),
           link: /^https:\/\/\S+$/.test(String(t.link || '')) ? String(t.link) : '', quantos: quantos };
}

/* Pedir ao Android que acorde o app para enviar quando o sinal voltar. No iPhone isso não existe (não medido; a
   FRONTEIRA §5.5 pede a medida num iPhone), e o envio acontece com o app aberto. */
function cascaPedirSegundoPlano(etiqueta) {
  if (!('serviceWorker' in navigator)) return Promise.resolve(false);
  return navigator.serviceWorker.ready.then(function (reg) { return reg.sync ? reg.sync.register(etiqueta).then(function () { return true; }) : false; }).catch(function () { return false; });
}
function cascaEhIphone() { return /iPhone|iPad|iPod/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }

/* ---------- a foto ----------
   A mesma escada do campo/ (app.js da Operação, 5a): reduz o lado e a qualidade até caber no teto, com a marca d'água
   GRAVADA na imagem (o book é impresso, e texto ao lado da foto se perde). A foto fica como arquivo (Blob): como
   texto, ocuparia um terço a mais no celular. */
function cascaCarregarImagem(arquivo) {
  if (self.createImageBitmap) return createImageBitmap(arquivo, { imageOrientation: 'from-image' }).catch(function () { return createImageBitmap(arquivo); });
  return new Promise(function (ok, falha) { var img = new Image(); img.onload = function () { ok(img); }; img.onerror = falha; img.src = URL.createObjectURL(arquivo); });
}
function cascaMarcaDagua(ctx, w, h, linhas) {
  if (!linhas || !linhas.length) return;
  var fonte = Math.max(13, Math.round(w / 42)), alto = Math.round(fonte * 1.35 * linhas.length + fonte * 0.8);
  ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, h - alto, w, alto);
  ctx.fillStyle = '#fff'; ctx.font = '600 ' + fonte + 'px system-ui, sans-serif'; ctx.textBaseline = 'top';
  linhas.forEach(function (t, i) { ctx.fillText(t, Math.round(fonte * 0.6), h - alto + Math.round(fonte * 0.4) + i * Math.round(fonte * 1.35)); });
}
function cascaReduzirFoto(arquivo, lados, teto, linhas) {
  return cascaCarregarImagem(arquivo).then(function (img) {
    var w0 = img.width, h0 = img.height, tentativas = [];
    lados.forEach(function (lado) { [0.72, 0.6, 0.5, 0.4].forEach(function (q) { tentativas.push([lado, q]); }); });
    var i = 0;
    function tenta() {
      var lado = tentativas[i][0], q = tentativas[i][1], f = Math.min(1, lado / Math.max(w0, h0));
      var c = document.createElement('canvas');
      c.width = Math.round(w0 * f); c.height = Math.round(h0 * f);
      var ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, c.width, c.height);
      cascaMarcaDagua(ctx, c.width, c.height, linhas);
      return new Promise(function (ok) { c.toBlob(ok, 'image/jpeg', q); }).then(function (b) {
        i++;
        if (b.size <= teto || i >= tentativas.length) return { blob: b, largura: c.width, altura: c.height };
        return tenta();
      });
    }
    return tenta().then(function (r) { if (img.close) img.close(); return r; });
  });
}
/* A posição na hora da foto, ou nada em 8 segundos (sem sinal o GPS funciona, mas pode demorar; campo/, 5c). */
function cascaLerPosicao(ms, semLocal) {
  return new Promise(function (ok) {
    var porque = function (motivo) { if (semLocal) semLocal(motivo); };
    if (!navigator.geolocation) { porque('indisponivel'); return ok(null); }
    var feito = false, fim = function (v, motivo) { if (!feito) { feito = true; if (!v) porque(motivo || 'indisponivel'); ok(v); } };
    setTimeout(function () { fim(null); }, ms || 8000);
    try {
      navigator.geolocation.getCurrentPosition(function (p) { fim({ lat: p.coords.latitude, lon: p.coords.longitude, precisao: Math.round(p.coords.accuracy || 0) }); },
        function (e) { fim(null, e && e.code === 1 ? 'negado' : 'indisponivel'); }, { enableHighAccuracy: true, timeout: 7500, maximumAge: 60000 });
    } catch (e) { fim(null); }
  });
}
/* Onde e quando a foto foi tirada, pelo EXIF do arquivo ORIGINAL (pedido 218; carta Segurança → App nº 3): a redução
   redesenha a imagem e o EXIF se perde. A mesma regra do servidor (seguranca/regras/exif.mts): hora sem fuso não serve
   (há bases em UTC-4 e UTC-3), então vale a do GPS, que é UTC, ou a da câmera quando traz o fuso. Sem EXIF ou arquivo
   quebrado devolve {}: nunca atrapalha a foto. */
function cascaLerExif(arquivo) {
  // Dentro da promessa: sem Blob.arrayBuffer (iPhone antes do iOS 14, Chrome antes do 76) a foto segue sem o EXIF, e não falha.
  return Promise.resolve().then(function () { return arquivo.slice(0, 256 * 1024).arrayBuffer(); }).then(function (ab) {
    var d = new DataView(ab), u8 = function (i) { return d.getUint8(i); };
    if (u8(0) !== 0xFF || u8(1) !== 0xD8) return {};
    var p = 2, tiff = -1;
    while (u8(p) === 0xFF) {
      var marca = u8(p + 1);
      if (marca === 0xDA || marca === 0xD9) break;
      if (marca === 0xE1 && d.getUint32(p + 4) === 0x45786966 && d.getUint16(p + 8) === 0) { tiff = p + 10; break; }
      p += 2 + d.getUint16(p + 2);
    }
    if (tiff < 0) return {};
    var le = u8(tiff) === 0x49;
    var u16 = function (i) { return d.getUint16(i, le); }, u32 = function (i) { return d.getUint32(i, le); };
    var tamanhos = { 2: 1, 3: 2, 4: 4, 5: 8 };
    var diretorio = function (desloc) {
      var campos = {}, base = tiff + desloc, total = u16(base);
      for (var k = 0; k < total; k++) {
        var e = base + 2 + k * 12, tipo = u16(e + 2), n = u32(e + 4);
        campos[u16(e)] = { tipo: tipo, n: n, pos: (tamanhos[tipo] || 0) * n <= 4 ? e + 8 : tiff + u32(e + 8) };
      }
      return campos;
    };
    var texto = function (c) {
      if (!c || c.tipo !== 2 || c.n > 64) return '';
      var s = '';
      for (var i = 0; i < c.n && u8(c.pos + i); i++) s += String.fromCharCode(u8(c.pos + i));
      return s.trim();
    };
    var tres = function (c) {
      if (!c || c.tipo !== 5 || c.n !== 3) return null;
      var v = [0, 1, 2].map(function (i) { return u32(c.pos + i * 8) / u32(c.pos + i * 8 + 4); });
      return v.every(isFinite) ? v : null;
    };
    var raiz = diretorio(u32(tiff + 4));
    var dentro = function (tag) { return raiz[tag] ? diretorio(u32(raiz[tag].pos)) : {}; };
    var gps = dentro(0x8825), exif = dentro(0x8769), r = {};
    var grau = function (tagRef, tag, negativo, limite) {
      var v = tres(gps[tag]), ref = texto(gps[tagRef]).toUpperCase();
      if (!v || !ref) return null;
      var g = (v[0] + v[1] / 60 + v[2] / 3600) * (ref === negativo ? -1 : 1);
      return Math.abs(g) <= limite ? Math.round(g * 1e6) / 1e6 : null;
    };
    var lat = grau(1, 2, 'S', 90), lon = grau(3, 4, 'W', 180);
    if (lat !== null && lon !== null && (lat || lon)) { r.exifLat = lat; r.exifLon = lon; }
    var dois = function (n) { return ('0' + Math.floor(n)).slice(-2); }, em = '';
    var dia = /^(\d{4}):(\d{2}):(\d{2})$/.exec(texto(gps[0x1d])), hora = tres(gps[7]);
    if (dia && hora) em = dia[1] + '-' + dia[2] + '-' + dia[3] + 'T' + dois(hora[0]) + ':' + dois(hora[1]) + ':' + dois(hora[2]) + 'Z';
    if (!em) {
      var local = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}:\d{2}:\d{2})$/.exec(texto(exif[0x9003])), fuso = /^[+-]\d{2}:\d{2}$/.exec(texto(exif[0x9011]));
      if (local && fuso) em = local[1] + '-' + local[2] + '-' + local[3] + 'T' + local[4] + fuso[0];
    }
    if (em && !isNaN(Date.parse(em))) r.exifEm = em;
    return r;
  }).catch(function () { return {}; /* vigia: EXIF ilegível vale como foto sem EXIF */ });
}

/* ---------- a localização de uso (pedido 569; Dalton, 24/12/2026) ----------
   A cada toque, com o app aberto, a posição é guardada numa fila no celular e mandada pelo login (`enviarPosicoes`).
   Quem liga e desliga é o SERVIDOR (`localizacaoLigada`, na porta do login), sem versão nova do app. Enquanto ele não
   responder que está ligada, fica desligada, e erro ou servidor antigo desligam. Sem sinal, vale a última resposta, só
   para registrar: antes de enviar pergunta de novo, porque o servidor não recusa os pontos pela chave.
   Só registra quem já viu o aviso e deu a permissão de localização. O pedido do aparelho sai uma vez só, no toque do
   "Entendi" (app.js): o registro por toque nunca pede, e quem negou usa tudo igual. Nada disto roda no service worker: com o app fechado não há captura nem envio. */
var CASCA_AVISO_DE_COLETA = 'Este aplicativo registra onde você está quando usa. Só o administrador consulta, e o registro é guardado enquanto durar o vínculo.';
var CASCA_USO_MAXIMO = 1000;            // pontos guardados sem sinal, de cada pessoa; o mais velho dela sai
var CASCA_USO_PERGUNTA_MS = 15 * 60000; // de quanto em quanto tempo o app pergunta se continua ligada
var CASCA_USO_POR_ENVIO = 500;          // o teto do servidor por envio
var CASCA_USO_DIAS = 30;                // mais velho que isso o servidor descarta

var cascaUsoAtivo = false, cascaUsoPerguntado = 0;   // a última resposta guardada em `usoLigado`, e quando se perguntou
function cascaUsoLigado() { return cascaUsoAtivo; }
function cascaDefinirUso(ligado) {
  if (cascaUsoAtivo === ligado) return;
  cascaUsoAtivo = ligado;
  window.dispatchEvent(new Event('uso-mudou'));     // o Início mostra ou tira o aviso
}
function cascaCarregarUso() { return cascaLer('usoLigado').then(function (v) { cascaDefinirUso(v === true); }); }
/* Pergunta se continua ligada e diz se o servidor confirmou AGORA. Qualquer resposta que não seja o "sim" desliga; só a
   falta de sinal mantém a anterior. Sem `ja`, pergunta de tempos em tempos e só com alguém entrado. */
function cascaPerguntarUso(ja) {
  if (navigator.onLine === false || (!ja && Date.now() - cascaUsoPerguntado < CASCA_USO_PERGUNTA_MS)) return Promise.resolve(false);
  return Promise.all([cascaLer('atual'), cascaLer('pessoas')]).then(function (v) {
    if (!ja && !cascaEntradaVale(v[0], v[1] || {})) return false;
    cascaUsoPerguntado = Date.now();
    return cascaPostarAoLogin({ acao: 'localizacaoLigada' }).then(function (r) {
      var ligada = !!r && r.ok === true && r.ligada === true;
      return cascaGravar('usoLigado', ligada).then(function () { cascaDefinirUso(ligada); return ligada; });
    });
  }).catch(function () { return false; });
}
/* Ler e regravar a fila numa transação só: a tela do app e a de um bloco podem estar abertas ao mesmo tempo. */
function cascaMudarUso(muda) {
  return cascaAbrirBanco().then(function (db) {
    return new Promise(function (ok, falha) {
      var t = db.transaction('kv', 'readwrite'), s = t.objectStore('kv'), q = s.get('uso');
      q.onsuccess = function () {
        var limite = new Date(Date.now() - CASCA_USO_DIAS * 864e5).toISOString(), conta = {};
        // De trás para a frente: ficam os mais novos de cada pessoa.
        s.put(muda(q.result || []).reverse().filter(function (x) { return x.quando > limite && (conta[x.chave] = (conta[x.chave] || 0) + 1) <= CASCA_USO_MAXIMO; }).reverse(), 'uso');
      };
      t.oncomplete = function () { db.close(); ok(); };
      t.onerror = t.onabort = function () { db.close(); falha(t.error); };
    });
  });
}
var cascaUsoLendo = null, cascaUsoMandando = null, cascaUsoUltimoEnvio = 0;
/* O ponto do toque: a hora é a do toque, e o dono é quem está com a entrada de hoje. Toda falha é calada. */
function cascaAnotarUso() {
  cascaPerguntarUso();
  if (!navigator.permissions || !navigator.geolocation) return Promise.resolve();
  var quando = new Date().toISOString();
  return Promise.all([cascaLer('atual'), cascaLer('pessoas'), cascaLer('usoViu'), cascaCarregarUso()]).then(function (v) {
    var atual = v[0];
    if (!cascaUsoLigado()) return;
    if (!cascaEntradaVale(atual, v[1] || {}) || !(v[2] || {})[atual.chave]) return;
    return navigator.permissions.query({ name: 'geolocation' }).then(function (estado) {
      if (estado.state !== 'granted') return;
      // Toques seguidos dividem a mesma leitura.
      if (!cascaUsoLendo) cascaUsoLendo = cascaLerPosicao().then(function (pos) { cascaUsoLendo = null; return pos; });
      return cascaUsoLendo.then(function (pos) {
        if (!pos) return;
        var ponto = { chave: atual.chave, quando: quando, lat: pos.lat, lng: pos.lon, precisao: pos.precisao };
        return cascaMudarUso(function (fila) { return fila.concat([ponto]); }).then(function () {
          if (Date.now() - cascaUsoUltimoEnvio > 60000) cascaEnviarUso();
        });
      });
    });
  }).catch(function () { });
}
/* Manda a fila, cada pessoa com a sessão dela. Só o ok do servidor apaga. */
function cascaEnviarUso() {
  if (navigator.onLine === false) return Promise.resolve();
  if (cascaUsoMandando) return cascaUsoMandando;
  cascaUsoUltimoEnvio = Date.now();
  var recusadas = {};                   // celular dividido: a sessão encerrada de uma pessoa não segura o envio das outras
  function lote() {
    return Promise.all([cascaLer('uso'), cascaLer('pessoas')]).then(function (v) {
      var fila = v[0] || [], pessoas = v[1] || {};
      var dono = fila.filter(function (x) { return !recusadas[x.chave] && pessoas[x.chave] && pessoas[x.chave].sessao; })[0];
      if (!dono) return;
      var meus = fila.filter(function (x) { return x.chave === dono.chave; }).slice(0, CASCA_USO_POR_ENVIO);
      var posicoes = meus.map(function (x) { return { lat: x.lat, lng: x.lng, quando: x.quando, precisao: x.precisao }; });
      return cascaPostarAoLogin({ acao: 'enviarPosicoes', sessao: pessoas[dono.chave].sessao, aceite: true, posicoes: posicoes }).then(function (r) {
        if (!r || r.ok !== true) { recusadas[dono.chave] = 1; return lote(); }
        var foram = {};
        meus.forEach(function (x) { foram[x.chave + x.quando] = 1; });
        return cascaMudarUso(function (f) { return f.filter(function (x) { return !foram[x.chave + x.quando]; }); }).then(lote);
      });
    });
  }
  var fim = function () { cascaUsoMandando = null; };
  return (cascaUsoMandando = cascaLer('uso').then(function (fila) {
    if (!fila || !fila.length) return;
    return cascaPerguntarUso(true).then(function (sim) { if (sim) return lote(); });
  }).then(fim, fim));
}
/* Quando a pessoa tira os dados dela deste celular, os pontos e o "Entendi" vão junto. */
function cascaEsquecerUso(chave) {
  return cascaLer('usoViu').then(function (v) {
    v = v || {}; delete v[chave];
    return Promise.all([cascaGravar('usoViu', v), cascaMudarUso(function (f) { return f.filter(function (x) { return x.chave !== chave; }); })]);
  });
}
document.addEventListener('click', function () { cascaAnotarUso(); }, true);
/* Ao abrir, ao voltar para o app e quando o sinal volta: confere se continua ligada e manda a fila. */
function cascaRetomarUso() { return cascaCarregarUso().then(function () { return cascaPerguntarUso(); }).then(cascaEnviarUso).catch(function () { }); }
window.addEventListener('online', cascaRetomarUso);
window.addEventListener('load', cascaRetomarUso);
document.addEventListener('visibilitychange', function () { if (!document.hidden) cascaRetomarUso(); });

/* ---------- a ajuda ----------
   Toda tela tem a ajuda dela (a regra da conferência, FRONTEIRA §4). Desde 24/11/2026 (pedido do Dalton) ela mora no "?"
   da faixa de cima, ao lado do "!", como nas telas da casca: o bloco continua chamando Casca.ajuda(elemento, texto), e a
   casca só guarda o texto para o "?" (em Casca.ajuda, dentro do objeto, porque a faixa e o estado dela moram lá). O
   elemento fica vazio, porque o link de baixo deixou de existir. */

/* ---------- o aviso de versão nova ----------
   18/11/2026, pedido do Dalton: a faixa cinza de "versão nova instalada" dava para ignorar, e quem a ignorava seguia na
   versão velha. Agora a versão nova cobre a tela inteira e só deixa um caminho, "Atualizar agora". O botão "O que mudou"
   mostra as notas (notas.json, mantido a cada publicação) sem tirar a pessoa do aviso.

   O QUE DISPARA É O `controllerchange`, e não o `updatefound`: ele só acontece quando a versão nova JÁ assumiu a página
   (o sw.js chama clients.claim), então o botão nunca leva para uma versão que ainda não está guardada inteira. A guarda
   `cascaVersaoTinhaControle` existe porque a primeira instalação também assume a página, e ali não há o que trocar.
   Vale em toda tela que carrega a casca, a do Início e a dos blocos: quem está dentro de um bloco quando a versão
   chega também vê o aviso.

   O QUE ESTÁ NA TELA NÃO SE PERDE: antes de recarregar, a casca avisa a página (`app-compel:vai-atualizar`) e espera
   700 ms. O bloco que guarda o rascunho com atraso (a Segurança espera 300 ms) termina de gravar, e a recarga reabre o
   mesmo endereço, que é o caso em que o rascunho vale (Segurança 0.7.4). A fila de envio fica no banco do celular. */
var cascaVersaoTinhaControle = ('serviceWorker' in navigator) && !!navigator.serviceWorker.controller;
var CASCA_ESPERA_DO_SALVAR_MS = 700;
function cascaBaseDoSite() { var p = location.pathname, i = p.indexOf('/blocos/'); return i >= 0 ? p.slice(0, i + 1) : './'; }
function cascaMostrarVersaoNova() {
  if (document.getElementById('casca-versao')) return;
  var st = document.createElement('style'); st.id = 'casca-versao-estilo';
  st.textContent = '#casca-versao{position:fixed;inset:0;z-index:2147483000;background:rgba(35,31,32,.82);display:flex;align-items:center;justify-content:center;padding:22px;font-family:Inter,system-ui,sans-serif}' +
    '#casca-versao .cv-cartao{background:#fff;color:#231F20;border-radius:16px;padding:22px 18px 16px;width:100%;max-width:380px;max-height:100%;overflow:auto;text-align:center;box-sizing:border-box}' +
    '#casca-versao .cv-icone{width:48px;height:48px;border-radius:50%;background:#FDECEE;color:#B2101F;margin:0 auto 12px;display:flex;align-items:center;justify-content:center;font-size:26px;line-height:1}' +
    '#casca-versao h2{font-size:19px;font-weight:600;margin:0 0 8px}#casca-versao p{font-size:15px;line-height:1.5;margin:0 0 16px;color:#4a4a4a}' +
    '#casca-versao button{font:inherit;cursor:pointer;width:100%;box-sizing:border-box}' +
    '#casca-versao .cv-atualizar{min-height:52px;border:0;border-radius:12px;background:#B2101F;color:#fff;font-size:16px;font-weight:600}' +
    '#casca-versao .cv-atualizar:disabled{opacity:.7;cursor:default}' +
    '#casca-versao .cv-notas{min-height:44px;margin-top:8px;border:0;background:transparent;color:#B2101F;font-size:14px;font-weight:600;text-decoration:underline}' +
    '#casca-versao .cv-painel{text-align:left;margin-top:6px;border-top:1px solid #E6E7EA;padding-top:10px}' +
    '#casca-versao .cv-painel h3{font-size:13px;font-weight:600;margin:10px 0 4px;color:#231F20}#casca-versao .cv-painel ul{margin:0;padding-left:18px;font-size:14px;line-height:1.45;color:#4a4a4a}' +
    '#casca-versao .cv-painel li{margin:0 0 3px}#casca-versao .cv-vazio{font-size:14px;color:#4a4a4a;margin:6px 0}';
  document.head.appendChild(st);
  var el = document.createElement('div'); el.id = 'casca-versao';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'cv-titulo');
  el.innerHTML = '<div class="cv-cartao"><div class="cv-icone" aria-hidden="true">↻</div><h2 id="cv-titulo">Tem versão nova do app</h2>' +
    '<p>Para continuar, atualize agora. Leva poucos segundos e o que você já digitou fica guardado.</p>' +
    '<button type="button" class="cv-atualizar">Atualizar agora</button>' +
    '<button type="button" class="cv-notas" aria-expanded="false">O que mudou</button><div class="cv-painel" hidden></div></div>';
  document.body.appendChild(el);
  // O resto da tela fica inerte: sem isto, o Tab e o leitor de tela chegavam aos botões de trás do aviso.
  Array.prototype.forEach.call(document.body.children, function (n) { if (n !== el && n.tagName !== 'SCRIPT' && n.tagName !== 'STYLE') n.setAttribute('inert', ''); });
  document.documentElement.style.overflow = 'hidden';
  var atualizar = el.querySelector('.cv-atualizar'), notas = el.querySelector('.cv-notas'), painel = el.querySelector('.cv-painel'), carregadas = false;
  atualizar.addEventListener('click', function () {
    atualizar.disabled = true; atualizar.textContent = 'Atualizando…';
    try { window.dispatchEvent(new CustomEvent('app-compel:vai-atualizar')); } catch (e) { }
    setTimeout(function () { location.reload(); }, CASCA_ESPERA_DO_SALVAR_MS);
  });
  notas.addEventListener('click', function () {
    var abrir = painel.hidden;
    painel.hidden = !abrir; notas.setAttribute('aria-expanded', String(abrir)); notas.textContent = abrir ? 'Esconder o que mudou' : 'O que mudou';
    if (!abrir || carregadas) return;
    carregadas = true;
    // Texto montado com textContent: as notas são do repositório, mas a tela nunca interpreta marcação vinda de arquivo.
    var vazio = function (t) { painel.innerHTML = ''; var q = document.createElement('p'); q.className = 'cv-vazio'; q.textContent = t; painel.appendChild(q); carregadas = false; };
    painel.innerHTML = ''; var c = document.createElement('p'); c.className = 'cv-vazio'; c.textContent = 'Abrindo as notas…'; painel.appendChild(c);
    fetch(cascaBaseDoSite() + 'notas.json').then(function (r) { if (!r.ok) throw new Error('notas'); return r.json(); }).then(function (n) {
      var lista = (n && n.versoes || []).slice(0, 3);
      if (!lista.length) return vazio('Não há notas desta versão.');
      painel.innerHTML = '';
      lista.forEach(function (v) {
        var h = document.createElement('h3'); h.textContent = String(v.titulo || ''); painel.appendChild(h);
        var ul = document.createElement('ul');
        (v.itens || []).forEach(function (i) { var li = document.createElement('li'); li.textContent = String(i); ul.appendChild(li); });
        painel.appendChild(ul);
      });
    }).catch(function () { vazio('Não consegui abrir as notas agora. A atualização funciona do mesmo jeito.'); });
  });
  // O foco fica preso nos dois botões e o Esc não fecha: o aviso só sai pela atualização.
  el.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Tab') return;
    var a = atualizar.disabled ? [notas] : [atualizar, notas], i = a.indexOf(document.activeElement);
    ev.preventDefault(); a[(i + (ev.shiftKey ? a.length - 1 : 1)) % a.length].focus();
  });
  atualizar.focus();
}
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('controllerchange', function () {
  if (cascaVersaoTinhaControle) cascaMostrarVersaoNova();
  cascaVersaoTinhaControle = true;
});

/* ---------- o objeto que a tela do bloco usa ---------- */
var Casca = (function () {
  var estado = { id: '', bloco: null, guardada: null, pessoa: null, de: null };
  function raiz() { var p = location.pathname, i = p.indexOf('/blocos/'); return i >= 0 ? p.slice(0, i + 1) : './'; }
/* A faixa padrão do app nas telas dos blocos (04/11/2026, pedido do Dalton): o nome Compel, o "!" do relato, o sinal e o
   "‹ Voltar" ficam em cima em toda tela, e os botões de voltar do corpo da tela podem subir para cá. Só o app mexe na
   faixa; o bloco escolhe o destino do "Voltar" com Casca.barra({ voltar: fn, rotulo: 'Voltar ao diário' }). */
var cascaBarra = { voltar: null, rotulo: 'Voltar', relato: false, ajuda: '', ajudaAberta: false };
function cascaDesenharBarra() {
  var el = document.getElementById('casca-barra');
  if (!el) {
    var st = document.createElement('style');
    st.textContent = '#casca-barra{position:sticky;top:0;z-index:1000;display:flex;align-items:center;gap:10px;background:#231F20;color:#fff;padding:8px 12px;min-height:48px;font:600 15px Inter,system-ui,sans-serif}' +
      '#casca-barra button{font:inherit;color:#fff;background:#3A3639;border:0;border-radius:8px;min-height:40px;padding:0 12px;cursor:pointer}' +
      // Rótulo comprido (até 40 letras) cortava a marca em duas linhas e a faixa dobrava de altura (achado de 13/11/2026):
      // o "Voltar" fica numa linha só, com reticências, e a marca some antes de quebrar.
      '#casca-barra .cb-voltar{flex:0 1 auto;max-width:60%;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '#casca-barra .cb-marca{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:.04em}#casca-barra .cb-rel,#casca-barra .cb-aj{width:44px;padding:0;font-size:22px;font-weight:700}' +
      '#casca-barra .cb-aj[aria-expanded=true]{background:#fff;color:#231F20}' +
      '#casca-barra .cb-sinal{font-size:12px;padding:3px 9px;border-radius:12px;background:#FFF1D6;color:#8A5A00;white-space:nowrap}#casca-barra .cb-sinal.on{background:#DDF3E4;color:#1B7F3B}';
    document.head.appendChild(st);
    el = document.createElement('header'); el.id = 'casca-barra';
    el.innerHTML = '<button type="button" class="cb-voltar"></button><span class="cb-marca">COMPEL · App</span>' +
      '<button type="button" class="cb-aj" aria-label="Ajuda desta tela" aria-expanded="false">?</button><button type="button" class="cb-rel" aria-label="Relatar um problema ou dar uma sugestão">!</button><span class="cb-sinal"></span>';
    document.body.insertBefore(el, document.body.firstChild);
    el.querySelector('.cb-voltar').addEventListener('click', function () { if (cascaBarra.voltar) cascaBarra.voltar(); else Casca.voltar(); });
    el.querySelector('.cb-aj').addEventListener('click', function () { cascaBarra.ajudaAberta = !cascaBarra.ajudaAberta; cascaDesenharBarra(); window.scrollTo(0, 0); });
    el.querySelector('.cb-rel').addEventListener('click', function () { location.href = raiz() + '#relatar'; });
    var atual = function () { var n = el.querySelector('.cb-sinal'); var on = navigator.onLine !== false; n.textContent = on ? 'Com sinal' : 'Sem sinal'; n.className = 'cb-sinal' + (on ? ' on' : ''); };
    window.addEventListener('online', atual); window.addEventListener('offline', atual); atual();
  }
  el.querySelector('.cb-voltar').textContent = '‹ ' + cascaBarra.rotulo;
  el.querySelector('.cb-rel').style.display = cascaBarra.relato ? '' : 'none';
  // O "?" só aparece depois que a tela do bloco registra a ajuda dela; o texto abre logo abaixo da faixa.
  var aj = el.querySelector('.cb-aj'), cx = document.getElementById('casca-ajuda'), aberta = !!(cascaBarra.ajuda && cascaBarra.ajudaAberta);
  aj.style.display = cascaBarra.ajuda ? '' : 'none'; aj.setAttribute('aria-expanded', aberta ? 'true' : 'false');
  if (aberta && !cx) { cx = document.createElement('div'); cx.id = 'casca-ajuda'; cx.className = 'aviso info'; cx.style.margin = '12px 12px 0'; el.parentNode.insertBefore(cx, el.nextSibling); }
  if (cx) { if (aberta) cx.textContent = cascaBarra.ajuda; else cx.parentNode.removeChild(cx); }
}
/* O VOLTAR DO CELULAR NO MEIO DE UM PREENCHIMENTO (25/12/2026): o primeiro toque na tela do bloco cria um degrau no
   histórico; o voltar cai nele, e com algo preenchido a casca pergunta antes de sair. O degrau é reposto a cada volta,
   então apertar duas vezes não fecha o App. Sem nada preenchido, sai no mesmo toque, como antes. Só a Segurança guarda
   o rascunho também com o App fechado; nos outros a pergunta não promete isso. */
function cascaVigiarSaida(id) {
  var mexeu = false, saindo = false, caixa = null;
  function preenchido() {
    var c = document.getElementById('corpo');
    if (!c || !c.querySelector('input:not([type=file]):not([type=hidden]),textarea,[data-acao^="salvar"],[data-acao="etapaSeguir"]')) return false;
    // Da segunda etapa em diante (a revisão não tem campo nenhum) já há coisa preenchida.
    if (c.querySelector('[data-acao="etapaVoltar"],input[type=checkbox]:checked,input[type=radio]:checked,.chip.ativo,[aria-pressed="true"]')) return true;
    // Lista escolhida e foto anexada também (carta 2627): só a lista que começa vazia, para a que já vem marcada não contar.
    if (c.querySelector('img[src^="data:"],img[src^="blob:"]') || [].some.call(c.querySelectorAll('button'), function (b) { return b.textContent.indexOf('Foto tirada') >= 0; })) return true;
    if ([].some.call(c.querySelectorAll('select'), function (s) { return s.options.length && s.options[0].value === '' && s.value !== ''; })) return true;
    return [].some.call(c.querySelectorAll('input:not([type=file]):not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=date]):not([type=time]),textarea'), function (e) { return e.value.trim() !== ''; });
  }
  function degrau() { try { if (!(history.state && history.state.saida)) history.pushState({ saida: true }, ''); } catch (e) { /* vigia: sem histórico, o voltar sai direto, como antes */ } }
  function tocou(ev) { if (ev.isTrusted && ev.target.closest && ev.target.closest('#corpo')) { mexeu = true; degrau(); } }
  document.addEventListener('click', tocou, true);
  document.addEventListener('input', tocou, true);
  function fechar() { if (caixa) caixa.parentNode.removeChild(caixa); caixa = null; }
  function perguntar() {
    if (caixa) return;
    caixa = document.createElement('div'); caixa.id = 'casca-sair';
    caixa.setAttribute('role', 'alertdialog'); caixa.setAttribute('aria-modal', 'true');
    caixa.style.cssText = 'position:fixed;inset:0;z-index:999;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.55)';
    caixa.innerHTML = '<div class="cartao" style="max-width:360px;width:100%;margin:0"><p style="margin:0 0 8px"><b>Sair sem enviar?</b></p><p style="margin:0 0 12px"></p>' +
      '<button type="button" class="btn" data-sair="nao">Continuar aqui</button><button type="button" class="btn fantasma" data-sair="sim" style="margin-top:8px">Sair</button></div>';
    caixa.querySelectorAll('p')[1].textContent = id === 'seguranca' ? 'O que você já preencheu fica guardado neste celular.' : 'O que você preencheu e não enviou pode se perder.';
    caixa.addEventListener('click', function (ev) {
      var q = ev.target.getAttribute('data-sair'); if (!q) return;
      fechar(); if (q === 'sim') { saindo = true; history.go(-2); }
    });
    document.body.appendChild(caixa);
  }
  window.addEventListener('popstate', function () {
    if (saindo || (history.state && history.state.saida)) return;
    if (mexeu && preenchido()) { degrau(); return perguntar(); }
    saindo = true; history.back();
  });
  // A volta pela memória do navegador traz a página como estava: a vigia recomeça.
  window.addEventListener('pageshow', function (ev) { if (ev.persisted) { saindo = false; fechar(); } });
}
  function exigir() { if (!estado.pessoa) throw new Error('Casca.iniciar ainda não terminou'); }
  // O que a tela do bloco recebe de volta de um servidor: nunca a sessão nem o token, que ficam com a casca.
  function semSegredos(r) { var c = Object.assign({}, r || {}); delete c.sessao; delete c.token; return c; }
  // Campos que o `extra` do sessaoNova não troca: são o pedido em si, e o resto a casca põe em todo postar.
  var DA_CASCA = ['acao', 'token', 'sessao', 'app', 'versao', 'relogio', 'fuso'];
  /* O `app` que o servidor do bloco espera vem do `envia` (bloco com fila) ou do `posta` (bloco que só conversa, casca
     1.20.0). Sem nenhum dos dois, o bloco não tem servidor para a casca falar. */
  function appDoBloco(b) { return b && (b.envia ? b.envia.app : b.posta ? b.posta.app : '') || ''; }
  return {
    versao: VERSAO_APP,
    /* Confere a entrada de hoje e devolve { pessoa, bloco, contexto, de }. Sem ela, volta para a entrada da casca, e a
       promessa não se resolve (a tela do bloco não chega a desenhar nada). `contexto` e `de` só vêm quando outro bloco
       abriu esta tela (Casca.abrirBloco); senão, nulos. */
    iniciar: function (id) {
      estado.id = id; estado.bloco = cascaBloco(id);
      return cascaPessoaDoDia().then(function (p) {
        if (!p || !estado.bloco) { location.replace(raiz()); return new Promise(function () { }); }
        estado.guardada = p; estado.pessoa = cascaPessoaParaBloco(p);
        cascaLer('relatoLigado').then(function (v) { cascaBarra.relato = v === true; cascaDesenharBarra(); }, function () { });
        cascaDesenharBarra();
        cascaVigiarSaida(id);
        var c = cascaContextoDaPagina(); estado.de = c.de;
        // A tela do bloco é onde a equipe passa o dia: o sinal que volta com ela aberta manda o que espera, sem depender
        // do Android acordar o app (no iPhone, ele não acorda).
        if (estado.bloco.envia) window.addEventListener('online', function () { cascaEnviar(id, 'o sinal voltou'); });
        return { pessoa: JSON.parse(JSON.stringify(estado.pessoa)), bloco: { id: estado.bloco.id, nome: estado.bloco.nome, versao: estado.bloco.versao },
                 contexto: c.contexto, de: c.de };
      });
    },
    /* Ajusta o "Voltar" da faixa: { voltar: função, rotulo: 'Voltar ao diário' }. Sem isso, volta para quem abriu. */
    barra: function (o) { o = o || {}; if (typeof o.voltar === 'function') cascaBarra.voltar = o.voltar; if (o.rotulo) cascaBarra.rotulo = String(o.rotulo).slice(0, 40); cascaDesenharBarra(); },
    pessoa: function () { exigir(); return JSON.parse(JSON.stringify(estado.pessoa)); },
    sinal: function () { return navigator.onLine !== false; },
    aoMudarOSinal: function (fn) { window.addEventListener('online', function () { fn(true); }); window.addEventListener('offline', function () { fn(false); }); },
    /* De volta para quem abriu esta tela: o bloco que chamou (o diário, depois do checklist), ou o Início. */
    voltar: function () {
      var de = estado.de && cascaBloco(estado.de);
      location.href = raiz() + (de && de.entrada ? de.entrada : '');
    },
    /* Abre a tela do celular de outro bloco, levando o contexto (ver cascaContextoRecusado). Funciona sem sinal. */
    abrirBloco: function (id, contexto) {
      exigir();
      var b = cascaBloco(id);
      if (!b || !b.entrada) return { erro: 'O bloco "' + id + '" não tem tela neste celular.' };
      var dados = contexto === undefined ? null : contexto;
      if (dados !== null && typeof dados !== 'object') return { erro: 'O contexto é um objeto.' };
      var recusa = dados === null ? '' : cascaContextoRecusado(dados);
      if (recusa) return { erro: 'O contexto foi recusado: ' + recusa + '.' };
      location.href = raiz() + b.entrada + '#de=' + encodeURIComponent(estado.id) + (dados === null ? '' : '&ctx=' + cascaB64Url(JSON.stringify(dados)));
      return { ok: true };
    },
    /* A sessão desta pessoa no servidor do bloco existe e não venceu? Diz só sim ou não, e até quando: a sessão em si
       fica com a casca e vai pelo ctx.sessaoDe do envio. É para o bloco chamar o sessaoNova só quando precisa, e não a
       cada abertura (cada chamada gasta um token do Núcleo). */
    temSessao: function () {
      exigir();
      return cascaLer('sessoes:' + estado.id).then(function (s) {
        var x = (s || {})[cascaMatricula(estado.pessoa.matricula)];
        if (!x || !x.sessao) return { tem: false };
        var ate = x.validaAte === '' || x.validaAte === undefined ? null : typeof x.validaAte === 'number' ? x.validaAte : Date.parse(x.validaAte);
        if (ate !== null && !isNaN(ate) && ate <= Date.now()) return { tem: false, venceu: true, valeAte: x.validaAte };
        return { tem: true, valeAte: x.validaAte };
      });
    },
    /* A sessão desta pessoa no servidor do bloco, nascida do token do Núcleo (cartas nº 8 a 10 da Operação e nº 1 do
       Módulo Segurança ao App, 22 a 24/10/2026). No toque: pede o token ao login, confere o endereço pelo resumo e posta
       `{ acao: 'sessaoDoNucleo', token, ...extra }` ao servidor do bloco. O token vai direto da casca ao servidor e
       nunca passa pela tela (FRONTEIRA §2.1, regra 1); a sessão que volta fica guardada pela matrícula e também não
       passa. A tela recebe a resposta do servidor sem a sessão, ou a recusa com a marca dela. */
    sessaoNova: function (extra) {
      exigir();
      var b = estado.bloco, mat = cascaMatricula(estado.pessoa.matricula);
      if (!appDoBloco(b)) return Promise.resolve({ ok: false, erro: 'Este bloco não tem servidor para entrar.' });
      if (!mat) return Promise.resolve({ ok: false, semMatricula: true, erro: 'O seu cadastro não tem matrícula, e este sistema precisa dela. Avise a administração.' });
      if (navigator.onLine === false) return Promise.resolve({ ok: false, semSinal: true, erro: 'Sem sinal: a entrada neste sistema precisa de sinal.' });
      return cascaSessaoNovaNoServidor(b, estado.guardada, mat, extra);
    },
    /* Um pedido da TELA do bloco ao servidor dele, fora da fila: o "ligar" do celular, o pacote do dia, o documento da
       obra (o bloco da Operação, 27/10/2026; o FRONTEIRA §5.5 deixava este serviço para quando a Operação entrasse).
       É o mesmo postar do envio: o endereço que veio do login, conferido pelo resumo do bloco antes de sair, com o `app`
       e a `versao` do bloco.json, o relógio e o fuso. Com o resumo errado, nada sai, e a promessa é recusada com
       { servidorRecusado, enderecoMudou, msg }; sem rede, com { rede, comSinal, msg }, como o postar do envio. A
       sessão da pessoa NÃO vai sozinha: o pedido que precisa dela é do envio, pelo ctx.sessaoDe. */
    postar: function (corpo, ms) {
      exigir();
      var b = estado.bloco;
      if (!appDoBloco(b)) return Promise.reject({ msg: 'Este bloco não tem servidor.' });
      if (!corpo || typeof corpo !== 'object') return Promise.reject({ msg: 'O pedido é um objeto.' });
      return cascaServidorDe(b).then(function (s) {
        if (!s.ok) throw { servidorRecusado: !!s.enderecoMudou, enderecoMudou: !!s.enderecoMudou, semEndereco: !!s.semEndereco, msg: s.erro };
        return cascaPostar(s.url, corpo, { app: appDoBloco(b), versao: b.versao, ms: ms });
      });
    },
    /* Um pedido da tela ao servidor do bloco COM a sessão da pessoa (casca 1.20.0, 13/11/2026; o chat do Suporte, cartas nº 5
       do App e nº 2 do Suporte). A sessão sai do que a casca guardou pela matrícula e entra no pedido aqui dentro: ela nunca
       passa pela tela (FRONTEIRA §2.1, regra 1), como no sessaoNova. Sem sessão guardada, ou com o servidor dizendo
       `sessaoExpirada`, a casca pede uma nova (sessaoNova, um token do Núcleo) e repete o pedido UMA vez: repetir sem limite
       gastaria um token a cada volta se o servidor recusasse sempre. Sem sinal, nada sai e nada fica guardado: é pergunta de
       conversa, e uma resposta que chega horas depois confunde mais do que ajuda (proposta do Suporte, aceita). A resposta
       chega sem a sessão, e o erro de rede volta como { ok:false, semRede | servidorFora }, nunca como exceção. */
    postarComSessao: function (corpo, ms) {
      exigir();
      var b = estado.bloco, mat = cascaMatricula(estado.pessoa.matricula);
      if (!appDoBloco(b)) return Promise.resolve({ ok: false, erro: 'Este bloco não tem servidor.' });
      if (!corpo || typeof corpo !== 'object') return Promise.resolve({ ok: false, erro: 'O pedido é um objeto.' });
      if (!mat) return Promise.resolve({ ok: false, semMatricula: true, erro: 'O seu cadastro não tem matrícula, e este sistema precisa dela. Avise a administração.' });
      if (navigator.onLine === false) return Promise.resolve({ ok: false, semSinal: true, erro: 'Sem sinal: esta conversa precisa de sinal.' });
      return cascaPostarComSessaoEm(b, estado.guardada, mat, corpo, ms);
    },
    /* O número e a linha de baixo de cada cartão do Acesso rápido (casca 1.22.0; desenho das telas da Segurança §2 e §11,
       decidido pelo Dalton em 12/11/2026): { inicio: { linha: '1 de 3 hoje', progresso: 0.33 }, irregularidades: { numero: 7,
       linha: '7 vencidas' } }. O bloco chama quando lê o pacote; a casca guarda por bloco e por matrícula e o Início mostra
       mesmo sem sinal, até o bloco mandar outro. Só ids DECLARADOS no bloco.json entram, e o texto é cortado: o Início não
       pode virar um painel que cada bloco desenha do seu jeito. Chamar com {} apaga o resumo da pessoa nesse bloco. */
    resumoDosAtalhos: function (mapa) {
      exigir();
      if (!mapa || typeof mapa !== 'object' || Array.isArray(mapa)) return Promise.resolve({ ok: false, erro: 'O resumo é um objeto { idDoAtalho: { numero, linha, progresso } }.' });
      var declarados = (estado.bloco.atalhos || []).map(function (a) { return a.id; }), limpo = {};
      Object.keys(mapa).forEach(function (id) {
        var r = mapa[id]; if (declarados.indexOf(id) < 0 || !r || typeof r !== 'object') return;
        var x = {};
        if (typeof r.numero === 'number' && isFinite(r.numero) && r.numero >= 0) x.numero = Math.min(999, Math.floor(r.numero));
        if (typeof r.linha === 'string' && r.linha.trim()) x.linha = r.linha.trim().slice(0, 60);
        if (typeof r.progresso === 'number' && isFinite(r.progresso)) x.progresso = Math.max(0, Math.min(1, r.progresso));
        if (Object.keys(x).length) limpo[id] = x;
      });
      return cascaLer('resumos').then(function (t) {
        t = t || {}; t[estado.id] = t[estado.id] || {}; t[estado.id][cascaMatricula(estado.pessoa.matricula)] = { itens: limpo, em: new Date().toISOString() };
        return cascaGravar('resumos', t);
      }).then(function () { return { ok: true, atalhos: Object.keys(limpo) }; });
    },
    /* Quais dos atalhos DECLARADOS no bloco.json esta pessoa pode usar, pela permissão que o servidor do bloco mandou
       (casca 1.12.1; ver cascaGuardarAtalhosDaPessoa). Id que o bloco.json não declara é ignorado: o botão do Início
       só nasce da declaração. Sem esta chamada, vale o `perfis` do bloco.json. */
    atalhosDaPessoa: function (ids) {
      exigir();
      if (!Array.isArray(ids)) return Promise.resolve({ ok: false, erro: 'A lista dos atalhos é uma lista de ids.' });
      var declarados = (estado.bloco.atalhos || []).map(function (a) { return a.id; });
      var l = ids.filter(function (x, i) { return declarados.indexOf(x) >= 0 && ids.indexOf(x) === i; });
      return cascaGuardarAtalhosDaPessoa(estado.id, estado.pessoa.matricula, l).then(function () { return { ok: true, atalhos: l }; });
    },
    /* O banco do bloco, com os ajudantes da casca. O nome é do bloco; a casca nunca o apaga. */
    banco: function (nome, versao, lojas) { return cascaBanco(nome, versao, lojas); },
    /* Quem fez e em nome de quem (D20). Sem `emNomeDe`, é a própria pessoa. */
    carimbo: function (emNomeDe) { exigir(); return cascaCarimbo(estado.pessoa, emNomeDe); },
    /* Onde a pessoa estava na hora de gravar (Dalton, 26/11/2026: localização de cada lançamento, para o mapa). Tira a
       posição AGORA, não no envio: o registro pode esperar horas na fila. Espera no máximo 4 s (a foto espera 8) para não
       travar o botão Salvar; aceita posição de até 60 s atrás. Negou a permissão, sem GPS ou demorou: { semGps: true },
       a mesma forma do `gpsLimpo` da Operação, e o registro segue. Só no instante do lançamento, nada em segundo plano. */
    posicao: function () {
      return cascaLerPosicao(4000).then(function (p) {
        var emMs = Date.now();
        return p ? { lat: p.lat, lon: p.lon, precisao: p.precisao, emMs: emMs } : { semGps: true, emMs: emMs };
      });
    },
    /* O mesmo carimbo de sempre, mais `local`. Um bloco que não chama esta função continua gravando como antes. */
    carimboComLocal: function (emNomeDe) {
      exigir(); var c = cascaCarimbo(estado.pessoa, emNomeDe);
      return Casca.posicao().then(function (l) { c.local = l; return c; });
    },
    /* "Guarde e mande quando der": o bloco já gravou o registro no banco dele; a casca pede ao Android que acorde o app
       e, com sinal, tenta agora. Devolve o resumo do envio (ou { esperando: true }, sem sinal). */
    pedirEnvio: function () {
      var b = estado.bloco;
      if (!b || !b.envia) return Promise.resolve({ erro: 'Este bloco não envia.' });
      cascaPedirSegundoPlano(b.envia.etiqueta);
      if (navigator.onLine === false) return Promise.resolve({ esperando: true });
      return cascaEnviar(b.id, 'na hora');
    },
    guardarSessao: function (matricula, sessao, validaAte) { return cascaGuardarSessaoDoBloco(estado.id, matricula, sessao, validaAte); },
    /* A foto de um arquivo que a pessoa acabou de tirar (o <input type="file" capture> é do bloco: o navegador só abre
       a câmera num toque). Devolve { blob, largura, altura, meta: { lat, lon, precisao, tiradaEm,
       exifEm, exifLat, exifLon (só se o arquivo trouxer), semLocal: 'negado' | 'indisponivel' } }. */
    foto: function (arquivo, opcoes) {
      var o = opcoes || {}, tiradaEm = new Date().toISOString(), semLocal;
      var posicao = o.semGps ? null : cascaLerPosicao(0, function (motivo) { semLocal = motivo; });
      return Promise.all([cascaReduzirFoto(arquivo, o.lados || [1600, 1280], o.teto || 200 * 1024, o.linhas || []), posicao, cascaLerExif(arquivo)]).then(function (v) {
        var r = v[0], pos = v[1] || {};
        r.meta = Object.assign({ lat: pos.lat, lon: pos.lon, precisao: pos.precisao, tiradaEm: tiradaEm }, v[2]);
        // Sem isto a conferência não distingue "negou o local" de "versão antiga". Foto da galeria não pede posição.
        if (semLocal) r.meta.semLocal = semLocal;
        return r;
      });
    },
    ajuda: function (elemento, texto) {
      if (elemento) elemento.textContent = '';
      cascaBarra.ajuda = String(texto || ''); cascaBarra.ajudaAberta = false;
      cascaDesenharBarra();
    },
    /* Uma tela do sistema deste bloco (espécie ambas), com a pessoa já entrada. Chamar no toque. */
    abrirSistema: function () {
      exigir();
      if (navigator.onLine === false) return Promise.resolve({ erro: 'Sem sinal: as telas do sistema só abrem com sinal.' });
      var janela = cascaAbrirJanela();
      return cascaLer('enderecos').then(function (e) {
        var url = String(e && e[estado.bloco.servidor] || '').trim();
        if (!url) { if (janela) janela.close(); return { erro: 'O endereço do sistema ainda não chegou a este celular. Entre no app com sinal uma vez.' }; }
        // O termo e a sessão cortada se resolvem na casca, e não na tela do bloco: o bloco recebe só o recado.
        return cascaAbrirComToken(estado.guardada, estado.bloco.servidor, url, janela).then(function (r) {
          if (r.termo) return { erro: 'Há um termo da Compel para aceitar. Volte ao Início e toque no sistema por lá.' };
          return r;
        });
      });
    }
  };
})();

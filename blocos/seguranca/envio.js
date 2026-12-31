/* envio.js — a fila do bloco Segurança no App Compel (23/10/2026).
 *
 * Roda na tela E no service worker da casca (blocos/README.md): por isso nada de `document` nem `window`. O que está
 * aqui é só do bloco — o que vai em cada envio, a ordem e o que fazer com cada resposta do servidor SEGURANCA. O
 * endereço conferido pelo resumo, a trava, a paciência do segundo plano e a sessão de cada pessoa vêm do `ctx`.
 *
 * A ORDEM, e por quê:
 *   1. as fotos de um registro antes do registro (a mesma ordem do campo/ da Operação): o registro cita as fotos pelo
 *      ID, e o servidor que recebe um registro sem a foto não tem como pedi-la depois;
 *   2. cada registro sobe com a sessão de quem o FEZ (carimbo.feitoPor). No celular do encarregado, o checklist feito
 *      em nome do José sobe com a sessão do encarregado, que é quem estava com o celular (D20);
 *   3. depois dos registros, o pacote do dia (catálogo, itens, listas do DDS), se houver sessão: é o mesmo caminho
 *      conferido, e assim o celular atualiza o que sabe sempre que manda alguma coisa.
 *
 * O QUE FAZER COM CADA RESPOSTA:
 *   ok ou jaTinha  → enviado (o servidor não grava duas vezes: com sinal e sem resposta, a fila manda de novo);
 *   sessaoExpirada → para aquela pessoa, apaga a sessão guardada dela (para a tela pedir outra com sinal) e espera;
 *   recusa: true   → a regra do servidor disse não (perfil, base, documento): fica "recusado", com a frase, e a fila
 *                    não insiste. A tela tem "mandar de novo" para quando a regra mudar;
 *   permanente: true → igual à recusa: o servidor garante que repetir não adianta (destino ou credencial não configurados,
 *                    erro 4xx); fica "recusado" com a frase dele. Passageiro (rede, 5xx) não traz a marca e segue na fila;
 *   somenteLeitura (ou a frase "só para consulta") → o servidor novo ainda está em modo consulta: o registro CONTINUA guardado, sem virar
 *                    recusado, e sobe quando o interruptor do servidor voltar a NAO (virada da Segurança, 30/11/2026);
 *   qualquer outro "não" (servidor ocupado, tempo esgotado, Núcleo fora) → continua guardado e vai na próxima. Até
 *                    23/10/2026 esse "não" do momento também virava "recusado", e o checklist do pico das 7h se perdia
 *                    (revisão independente);
 *   erro de rede   → para tudo; o que não subiu espera, e a casca tenta de novo.
 */
var SEG_BANCO = cascaBanco('seguranca-bloco', 1, { registros: 'id', fotos: 'id', config: 'chave' });
var SEG_PACOTE_MINUTOS = 10;
var SEG_RENOVAR_MINUTOS = 10;   // espera entre duas tentativas de sessão nova pela sessão do App, por matrícula
var SEG_DIAS_GUARDADOS = 35;   // o enviado fica no celular para o "Meus dados" do mês; depois disso sai

/* O servidor novo, enquanto está em modo "só para consulta" (SEG_SITE_SOMENTE_LEITURA=SIM), recusa o que grava com uma frase. Essa recusa
   é do MOMENTO: o interruptor volta a NAO no minuto da troca (ou volta a SIM, se a troca for desfeita), e o registro do celular é
   bom. Tratá-la como "recusado" tiraria da fila, de uma vez, tudo o que estava parado no celular. O campo somenteLeitura é o que
   o servidor passa a mandar; a frase cobre o intervalo até ele mandar (30/11/2026, carta nº 1 da Segurança ao App). */
function segSoConsulta(resp) { return !!resp && !resp.ok && (resp.somenteLeitura === true || /s[óo] para consulta/i.test(String(resp.erro || ''))); }

function segGuardarRegistro(r) { r.estado = 'guardado'; r.guardadoEm = new Date().toISOString(); return SEG_BANCO.gravar('registros', r); }
function segGuardarFoto(f) { f.estado = 'guardada'; f.guardadaEm = new Date().toISOString(); return SEG_BANCO.gravar('fotos', f); }
function segConfig(chave) { return SEG_BANCO.ler('config', chave).then(function (x) { return x ? x.valor : undefined; }); }
function segGravarConfig(chave, valor) { return SEG_BANCO.gravar('config', { chave: chave, valor: valor }); }

function segEsperando() {
  return SEG_BANCO.listar('registros').then(function (l) {
    return l.filter(function (r) { return r.estado === 'guardado'; }).sort(function (a, b) { return a.carimbo.feitoEm < b.carimbo.feitoEm ? -1 : 1; });
  });
}

/* Blob → base64, sem FileReader (no service worker do Chrome ele existe, mas o arrayBuffer é o caminho que não depende
   de nada da tela). Em pedaços: String.fromCharCode com 200 mil argumentos estoura a pilha. */
function segBase64(blob) {
  return blob.arrayBuffer().then(function (buf) {
    var b = new Uint8Array(buf), s = '', passo = 0x8000;
    for (var i = 0; i < b.length; i += passo) s += String.fromCharCode.apply(null, b.subarray(i, i + passo));
    return btoa(s);
  });
}

function segEnviarFotosDe(ctx, registro, sessao) {
  return SEG_BANCO.listar('fotos').then(function (todas) {
    var minhas = todas.filter(function (f) { return f.idRegistro === registro.id && f.estado !== 'enviada'; });
    var i = 0;
    function proxima() {
      if (i >= minhas.length) return Promise.resolve({ ok: true });
      var f = minhas[i++];
      return segBase64(f.blob).then(function (b64) {
        return ctx.postar({ acao: 'foto', sessao: sessao, foto: { id: f.id, idRegistro: f.idRegistro, dia: registro.dia, base64: b64, meta: f.meta || {} } });
      }).then(function (r) {
        if (r && r.sessaoExpirada) return { sessaoExpirada: true };
        if (segSoConsulta(r)) return { erro: r.erro || 'o servidor está só para consulta agora' };   // espera: não é recusa do registro
        if (r && r.recusa) return { recusa: true, erro: 'a foto foi recusada: ' + (r.erro || '') };
        /* permanente: o servidor diz que a falha não muda na próxima tentativa (destino não configurado, credencial, 4xx).
           Insistir só gastaria o plano de dados: a foto para, e o registro fica recusado com a frase (carta nº 5 da Segurança). */
        if (r && r.permanente) return { recusa: true, erro: r.erro || 'a foto não pôde ser enviada' };
        if (!r || !r.ok) return { erro: (r && r.erro) || 'a foto não subiu agora' };
        f.estado = 'enviada'; f.blob = null;   // a foto enviada sai do celular: o servidor guardou, e o espaço é da equipe
        return SEG_BANCO.gravar('fotos', f).then(proxima);
      });
    }
    return proxima();
  });
}

/* ---------- "já foi corrigido?" (pedido 292, Dalton 24/12/2026) ----------
   O pacote traz o que estava com problema ou faltando no último checklist. No aparelho fica SÓ o da própria pessoa. */
var SEG_DIAS_PERGUNTA_EPI = 4;
function segMat(m) { return String(m == null ? '' : m).trim().replace(/^0+(?=\d)/, ''); }
function segSoOMeuProblema(pacote, mat) {
  if (!pacote || !pacote.problemasDeEpi) return pacote;
  var c = {}; Object.keys(pacote).forEach(function (k) { c[k] = pacote[k]; });
  delete c.problemasDeEpi;
  Object.keys(pacote.problemasDeEpi).forEach(function (k) { if (mat && segMat(k) === segMat(mat)) { c.problemasDeEpi = {}; c.problemasDeEpi[k] = pacote.problemasDeEpi[k]; } });
  // Saiu a lista de alguém: este pacote já não é o inteiro de ninguém, e o próximo pedido tem de trazê-lo de novo (carta 2447).
  if (Object.keys(pacote.problemasDeEpi).some(function (k) { return !(c.problemasDeEpi && c.problemasDeEpi[k]); })) c.problemasDe = '';
  return c;
}
/* O último checklist da própria pessoa antes de hoje, até 4 dias atrás: o do servidor (pacote) ou o deste aparelho, o
   mais novo. No empate vale o do aparelho, que tem o que ainda não subiu. Devolve { d, estados: { item: estado } }. */
function segProblemaDeOntem(pacote, registros, mat, hoje) {
  var limite = new Date(new Date(hoje + 'T12:00:00Z').getTime() - SEG_DIAS_PERGUNTA_EPI * 86400000).toISOString().slice(0, 10);
  function vale(d) { return !!d && d < hoje && d >= limite; }
  var local = null;
  (registros || []).forEach(function (r) {
    // De quem é o checklist é o "em nome de": o que eu fiz por um colega não é meu.
    var dono = r.carimbo && (r.carimbo.emNomeDe || r.carimbo.feitoPor);
    if (r.tipo !== 'epi' || r.estado === 'recusado' || !vale(r.dia) || !dono || segMat(dono.matricula) !== segMat(mat)) return;
    if (!local || r.dia > local.dia || (r.dia === local.dia && String(r.guardadoEm) > String(local.guardadoEm))) local = r;
  });
  var doPacote = null, todos = pacote && pacote.problemasDeEpi || {};
  Object.keys(todos).forEach(function (k) { if (segMat(k) === segMat(mat) && vale(todos[k] && todos[k].d)) doPacote = todos[k]; });
  var estados = {};
  if (doPacote && (!local || doPacote.d > local.dia)) {
    (doPacote.itens || []).forEach(function (it) { estados[it] = (doPacote.estados || {})[it] === 'falta' ? 'falta' : 'problema'; });
    return { d: doPacote.d, estados: estados };
  }
  if (!local) return null;
  (local.itens || []).forEach(function (x) { if (x.estado === 'problema' || x.estado === 'falta') estados[x.item] = x.estado; });
  return { d: local.dia, estados: estados };
}
function segQuandoFoi(d, hoje) {
  var dias = Math.round((new Date(hoje + 'T12:00:00Z') - new Date(d + 'T12:00:00Z')) / 86400000);
  if (dias === 1) return 'Ontem';
  var s = new Date(d + 'T12:00:00Z').getUTCDay();
  return ['No domingo', 'Na segunda', 'Na terça', 'Na quarta', 'Na quinta', 'Na sexta', 'No sábado'][s] + ' (' + d.slice(8) + '/' + d.slice(5, 7) + ')';
}

function segAtualizarPacote(ctx) {
  return segConfig('ultimaMatricula').then(function (mat) {
    if (!mat) return null;
    return ctx.sessaoDe(mat).then(function (sessao) {
      // Sem sessão a pessoa saiu do aparelho ("Tirar meus dados"): o que ela marcou nos EPIs sai junto.
      if (!sessao) return segConfig('pacote').then(function (atual) {
        if (atual && atual.problemasDeEpi) return segGravarConfig('pacote', segSoOMeuProblema(atual, ''));
        return null;
      });
      return Promise.all([segConfig('pacote'), segConfig('pacoteEm')]).then(function (v) {
        var atual = v[0];
        /* No máximo a cada 10 minutos: cada envio pedia o pacote, e cada pedido custa ao servidor a leitura do catálogo
           e da tabela de funções (revisão de 23/10/2026). Sem pacote, pede sempre. */
        var meu = !!atual && atual.problemasDe === mat;
        if (meu && v[1] && Date.now() - new Date(v[1]).getTime() < SEG_PACOTE_MINUTOS * 60000) return null;
        return ctx.postar({ acao: 'pacote', sessao: sessao, versaoQueTenho: meu && atual.versao || '' }).then(function (p) {
          if (p && p.ok && !p.igual) {
            var q = Object.assign({}, segSoOMeuProblema(p, mat), { problemasDe: mat, confirmadoEm: new Date().toISOString() });
            return segGravarConfig('pacote', q).then(function () { return segGravarConfig('pacoteEm', new Date().toISOString()); });
          }
          // "Igual" também é notícia de agora: o que o pacote conta do mês e de hoje continua valendo (tela.js, pacoteAindaDe).
          if (p && p.ok && p.igual) return segConfig('pacote').then(function (q) {
            return q ? segGravarConfig('pacote', Object.assign({}, q, { confirmadoEm: new Date().toISOString() })) : null;
          }).then(function () { return segGravarConfig('pacoteEm', new Date().toISOString()); });
          return null;
        });
      });
    });
  }).catch(function () { return null; });   // o pacote é bônus do envio: falhar nele não pode marcar o envio como falho
}

/* O enviado fica 35 dias (o "Meus dados" do mês) e sai. E as FOTOS órfãs também saem (revisão de 23/10/2026): a foto
   de um formulário abandonado, ou de um registro que já saiu, ficava no celular para sempre. Órfã é a foto guardada há
   mais de 3 dias cujo registro não está no banco e que não é do rascunho aberto. */
function segLimparVelhos() {
  var limite = new Date(Date.now() - SEG_DIAS_GUARDADOS * 86400000).toISOString(), tres = new Date(Date.now() - 3 * 86400000).toISOString();
  return Promise.all([SEG_BANCO.listar('registros'), SEG_BANCO.listar('fotos'), segConfig('rascunho')]).then(function (v) {
    var regs = v[0] || [], fotos = v[1] || [], rasc = v[2], vivos = {};
    var sai = regs.filter(function (r) { return (r.estado === 'enviado' && r.enviadoEm < limite) || (r.estado === 'recusado' && r.guardadoEm < limite); });
    var saem = {}; sai.forEach(function (r) { saem[r.id] = true; });
    regs.forEach(function (r) { if (!saem[r.id]) vivos[r.id] = true; });
    if (rasc && rasc.form && rasc.form.id) vivos[rasc.form.id] = true;
    var orfas = fotos.filter(function (f) { return !vivos[f.idRegistro] && f.guardadaEm && f.guardadaEm < tres; });
    return Promise.all(sai.map(function (r) { return SEG_BANCO.apagar('registros', r.id); }).concat(orfas.map(function (f) { return SEG_BANCO.apagar('fotos', f.id); })));
  });
}

/* "Tirar meus dados deste celular" (Linha, 24/12/2026): o que o bloco guarda da pessoa sai na hora. O lançamento que
   ainda não foi aceito pelo servidor fica (§5.5, cuidado 2): a casca avisa antes, e ele não se perde calado. */
function segEsquecer(mat) {
  if (!segMat(mat)) return Promise.resolve();
  function meu(r) { var c = r.carimbo || {}; return segMat((c.emNomeDe || c.feitoPor || {}).matricula) === segMat(mat); }
  return Promise.all([SEG_BANCO.listar('registros'), SEG_BANCO.listar('fotos'), segConfig('ultimaMatricula'), segConfig('pacote')]).then(function (v) {
    var sai = {}, tira = [];
    (v[0] || []).forEach(function (r) { if (r.estado === 'enviado' && meu(r)) { sai[r.id] = true; tira.push(SEG_BANCO.apagar('registros', r.id)); } });
    (v[1] || []).forEach(function (f) { if (sai[f.idRegistro]) tira.push(SEG_BANCO.apagar('fotos', f.id)); });
    ['sessao:', 'baseDia:', 'renovouEm:'].forEach(function (k) { tira.push(SEG_BANCO.apagar('config', k + mat)); });
    if (segMat(v[2]) === segMat(mat)) ['pacote', 'pacoteEm', 'ultimaMatricula', 'rascunho'].forEach(function (k) { tira.push(SEG_BANCO.apagar('config', k)); });
    else if (v[3] && v[3].problemasDeEpi) tira.push(segGravarConfig('pacote', segSoOMeuProblema(v[3], v[2])));
    return Promise.all(tira);
  });
}

cascaBlocoEnvia('seguranca', {
  esquecer: segEsquecer,
  pendentes: function () { return segEsperando().then(function (l) { return l.length; }); },
  enviar: function (ctx) {
    var resumo = { enviados: 0, pendentes: 0, erro: '', semRede: false, servidorFora: false }, semSessao = {};
    /* A sessão que o servidor diz vencida (ou cortada) sai do banco do bloco: a tela olha esse registro para saber se
       precisa pedir outra, e sem apagar ela achava que tinha sessão por 30 dias (revisão de 23/10/2026). */
    function sessaoVenceu(mat) { semSessao[mat] = true; resumo.erro = 'A sessão venceu: abra o Segurança com sinal.'; return segGravarConfig('sessao:' + mat, null); }
    /* Antes de pedir à pessoa que abra a tela, tenta a sessão nova pela sessão do App (ctx.renovarSessao, só quando a casca está na
       tela; no segundo plano é nulo). Uma vez por matrícula e por envio: cada tentativa gasta um token do Núcleo. Se renovou, o
       MESMO registro vai de novo agora (o id é o mesmo, o servidor não duplica). Virada da Segurança, 1/12/2026. */
    var tentouRenovar = {};
    /* Espera de 10 minutos entre tentativas, POR MATRÍCULA e guardada no banco do bloco (revisão nº 20, leve 1, 1/12/2026): sem ela,
       com o servidor do bloco recusando a sessão (endereço antigo arquivado, servidor novo fora), cada abertura do app, cada "Enviar
       agora" e cada volta do sinal pedia um token novo ao Núcleo. A hora é gravada ANTES de pedir, como o `gradeEm` da casca: a
       tentativa que falha também conta. */
    function renovou(mat) {
      if (!ctx.renovarSessao || tentouRenovar[mat]) return Promise.resolve(false);
      tentouRenovar[mat] = true;
      return segConfig('renovouEm:' + mat).then(function (ultima) {
        var agora = Date.now();
        if (typeof ultima === 'number' && ultima <= agora && agora - ultima < SEG_RENOVAR_MINUTOS * 60000) return false;
        return segGravarConfig('renovouEm:' + mat, agora).then(function () { return tentarRenovar(mat); });
      });
    }
    function tentarRenovar(mat) {
      return Promise.resolve(ctx.renovarSessao(mat)).then(function (n) { return n; }, function () { return { ok: false }; }).then(function (n) {
        if (n && n.ok === true) return segGravarConfig('sessao:' + mat, { valeAte: n.valeAte, perfil: n.perfil }).then(function () { return true; });
        return false;
      });
    }
    return segEsperando().then(function (fila) {
      var i = 0;
      function proximo() {
        if (i >= fila.length) return Promise.resolve();
        var r = fila[i++], mat = r.carimbo.feitoPor.matricula;
        if (semSessao[mat]) return proximo();
        return ctx.sessaoDe(mat).then(function (sessao) {
          if (!sessao) return renovou(mat).then(function (ok) {
            if (ok) { i--; return proximo(); }
            semSessao[mat] = true; resumo.erro = 'Falta entrar no Segurança com sinal uma vez (sessão).'; return proximo();
          });
          return segEnviarFotosDe(ctx, r, sessao).then(function (rf) {
            if (rf.sessaoExpirada) return renovou(mat).then(function (ok) { if (ok) { i--; return proximo(); } return sessaoVenceu(mat).then(proximo); });
            // A foto recusada pela regra (grande demais) não muda na próxima tentativa: o registro inteiro fica recusado,
            // em vez de subir a mesma foto a cada envio gastando o plano de dados (revisão de 23/10/2026).
            if (rf.recusa) { r.estado = 'recusado'; r.ultimoErro = rf.erro; return SEG_BANCO.gravar('registros', r).then(proximo); }
            if (rf.erro) { r.ultimoErro = rf.erro; return SEG_BANCO.gravar('registros', r).then(proximo); }
            var corpo = { acao: 'registro', sessao: sessao, enviadoPor: ctx.enviadoPor, registro: segSemCamposLocais(r) };
            return ctx.postar(corpo).then(function (resp) {
              if (resp && resp.sessaoExpirada) return renovou(mat).then(function (ok) { if (ok) { i--; return proximo(); } return sessaoVenceu(mat).then(proximo); });
              if (resp && resp.ok) { r.estado = 'enviado'; r.enviadoEm = new Date().toISOString(); r.resposta = segResumoDaResposta(resp); resumo.enviados++; }
              else if (segSoConsulta(resp)) { r.ultimoErro = resp.erro || 'o servidor está só para consulta agora'; resumo.erro = r.ultimoErro; }   // continua guardado, sem contar como erro do registro
              else if (resp && (resp.recusa || resp.permanente)) { r.estado = 'recusado'; r.ultimoErro = resp.erro || 'recusado pelo servidor'; }
              else { r.ultimoErro = (resp && resp.erro) || 'o servidor não aceitou agora'; r.tentativas = (r.tentativas || 0) + 1; resumo.erro = r.ultimoErro; }
              return SEG_BANCO.gravar('registros', r).then(proximo);
            });
          });
        });
      }
      return proximo();
    }).then(function () { return segAtualizarPacote(ctx); })
      .then(segLimparVelhos)
      .then(segEsperando).then(function (l) { resumo.pendentes = l.length; return resumo; })
      .catch(function (e) {
        // Sem rede no meio: o que não subiu continua "guardado". A casca tenta de novo.
        resumo.erro = e && e.msg || String(e && e.message || e); if (e && e.rede && e.comSinal) resumo.servidorFora = true; else if (e && e.rede) resumo.semRede = true;
        return segEsperando().then(function (l) { resumo.pendentes = l.length; return resumo; });
      });
  }
});

/* O que fica só no celular (o estado da fila, os erros) não vai ao servidor. */
function segSemCamposLocais(r) {
  var c = {}; Object.keys(r).forEach(function (k) { if (['estado', 'guardadoEm', 'enviadoEm', 'ultimoErro', 'resposta', 'rotulo'].indexOf(k) < 0) c[k] = r[k]; });
  return c;
}
function segResumoDaResposta(resp) {
  return { retido: !!resp.retido, criticos: resp.criticos || [], irregularidades: resp.irregularidades || 0, presentes: resp.presentes, jaTinha: !!resp.jaTinha };
}

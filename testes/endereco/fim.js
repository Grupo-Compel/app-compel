/* Endereço de TESTE: a faixa, a porta de administrador e a foto com a equipe já ligada neste aparelho. */
(function () {
  'use strict';
  var faixa = document.createElement('div');
  faixa.id = 'faixaDeTeste';
  faixa.textContent = 'TESTE · nada do que você fizer aqui é salvo';
  faixa.style.cssText = 'position:sticky;top:0;z-index:2000000000;background:#FFD400;color:#231F20;font:600 13px/1.3 system-ui,sans-serif;text-align:center;padding:6px 8px';
  document.body.insertBefore(faixa, document.body.firstChild);

  // A trava da foto vale só AQUI: o parâmetro do servidor fica vazio, e ninguém do App de verdade é avisado nem recusado.
  if (typeof regraDaFotoDaEquipe === 'function') regraDaFotoDaEquipe = function () { var d = hoje(); return { desde: d, trava: d }; };

  /* TELA DO SITE NÃO ABRE (Revisão 2, carta 3304): ela é a de verdade, sem a faixa, e o que se faz nela é gravado. São
     três caminhos: o cartão e o "Abrir o sistema", o toque num aviso do aparelho e o link de aviso, agenda ou termo. */
  var NAO_ABRE = 'teste: tela do site não abre, porque lá tudo é gravado de verdade';
  if (typeof cascaAbrirComToken === 'function') {
    cascaAbrirJanela = function () { return null; };
    cascaAbrirComToken = function () { avisarNoTeste(NAO_ABRE); return Promise.resolve({ erro: NAO_ABRE }); };
  }
  if (typeof abrirAvisoPendente === 'function') abrirAvisoPendente = function () {
    if (!NOTIF.abrir) return;
    NOTIF.abrir = null; irPara('avisos'); avisarNoTeste(NAO_ABRE); mostrarErro(NAO_ABRE);
  };
  var daqui = new URL('.', document.currentScript.src).href;
  var doSite = [location.origin];
  if (typeof ENDERECO_DO_LOGIN === 'string' && ENDERECO_DO_LOGIN) doSite.push(new URL(ENDERECO_DO_LOGIN).origin);
  // `contextmenu` junto: segurar o dedo no link ofereceria "abrir em outra aba".
  ['click', 'auxclick', 'contextmenu'].forEach(function (tipo) {
    document.addEventListener(tipo, function (ev) {
      var a = ev.target && ev.target.closest && ev.target.closest('a[href]');
      if (!a || doSite.indexOf(new URL(a.href).origin) < 0 || a.href.indexOf(daqui) === 0 || !/^https?:/.test(a.href)) return;
      ev.preventDefault(); ev.stopImmediatePropagation(); avisarNoTeste(NAO_ABRE);
    }, true);
  });

  /* Porta de tela, e não de segurança: o código é público e o servidor confere cada pessoa como no App. Serve para
     ninguém usar o teste por engano. */
  if (typeof pessoaAtual !== 'function') return;
  setInterval(function () {
    var p = pessoaAtual(), barrar = !!p && !(p.modulos || []).some(function (m) { return String(m.perfil || '').toUpperCase() === 'ADMIN'; });
    var porta = document.getElementById('portaDeTeste');
    if (!barrar) { if (porta) porta.remove(); return; }
    if (porta) return;
    porta = document.createElement('div');
    porta.id = 'portaDeTeste';
    porta.style.cssText = 'position:fixed;inset:0;z-index:2100000000;background:#231F20;color:#fff;display:flex;flex-direction:column;gap:16px;align-items:center;justify-content:center;padding:24px;text-align:center;font:16px/1.5 system-ui,sans-serif';
    porta.innerHTML = '<p>Este é o endereço de teste do App. Só abre para administrador.<br>Use o App Compel de sempre.</p><button type="button" style="font:inherit;padding:12px 24px;border-radius:12px;border:0">Sair</button>';
    porta.querySelector('button').addEventListener('click', function () { sair(); });
    document.body.appendChild(porta);
  }, 500);
})();

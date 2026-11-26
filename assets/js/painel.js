/* SMS Web – login e painel (index.html) */
(function () {
  "use strict";
  const { sb, el, $, avisar } = SMS;

  const telaLogin = $("#tela-login");
  const telaPainel = $("#tela-painel");
  const querNovaSenha = /type=(recovery|invite)/.test(location.hash);

  function mostrarLogin(novaSenha) {
    telaPainel.hidden = true;
    telaLogin.hidden = false;
    $("#form-login").hidden = !!novaSenha;
    $("#form-nova-senha").hidden = !novaSenha;
  }

  async function iniciar() {
    if (!sb) {
      telaLogin.hidden = false;
      $("#form-login").hidden = true;
      $("#sem-config").hidden = false;
      return;
    }
    sb.auth.onAuthStateChange((evento) => {
      if (evento === "PASSWORD_RECOVERY") mostrarLogin(true);
    });
    const s = await SMS.sessao();
    if (s && querNovaSenha) return mostrarLogin(true);
    if (!s) return mostrarLogin(false);
    abrirPainel();
  }

  $("#form-login").addEventListener("submit", async (e) => {
    e.preventDefault();
    const bt = $("#bt-entrar");
    bt.disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: $("#login-email").value.trim(), password: $("#login-senha").value });
    bt.disabled = false;
    if (error) return avisar(/invalid/i.test(error.message) ? "E-mail ou senha incorretos." : error.message, "erro");
    $("#login-senha").value = "";
    abrirPainel();
  });

  $("#bt-esqueci").addEventListener("click", async () => {
    const email = $("#login-email").value.trim();
    if (!email) return avisar("Digite o seu e-mail primeiro.", "erro");
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    avisar(error ? error.message : "Se o e-mail estiver cadastrado, chega um link para criar uma senha nova.", error ? "erro" : "ok");
  });

  $("#form-nova-senha").addEventListener("submit", async (e) => {
    e.preventDefault();
    const a = $("#nova-senha").value, b = $("#nova-senha2").value;
    if (a !== b) return avisar("As senhas não são iguais.", "erro");
    const { error } = await sb.auth.updateUser({ password: a });
    if (error) return avisar(error.message, "erro");
    history.replaceState(null, "", location.pathname);
    avisar("Senha salva.", "ok");
    abrirPainel();
  });

  async function abrirPainel() {
    telaLogin.hidden = true;
    const s = await SMS.iniciarPagina("painel");
    if (!s) return;
    telaPainel.hidden = false;
    SMS.vigiarRobo((info) => {
      $("#robo-grande").className = "robo-grande " + info.estado;
      $("#robo-texto").textContent = info.texto;
      $("#robo-detalhe").textContent = info.detalhe + (info.r ? ` (versão ${info.r.versao || "?"}, sinal ${SMS.haQuanto(info.r.visto_em)})` : "");
    });
    await carregarTarefas();
    sb.channel("painel-tarefas").on("postgres_changes", { event: "*", schema: "public", table: "tarefas" }, () => carregarTarefas()).subscribe();
    setInterval(carregarTarefas, 30000);
  }

  async function carregarTarefas() {
    const lista = await SMS.listarTarefas(null, null, 15);
    SMS.tabela($("#tab-tarefas"), [
      { chave: "criado_em", titulo: "Quando", fmt: (t) => SMS.dataHora(t.criado_em) },
      { chave: "acao", titulo: "Tarefa", fmt: (t) => SMS.nomeAcao(t) },
      { chave: "criado_por_email", titulo: "Pedido por" },
      { chave: "status", titulo: "Situação", fmt: (t) => SMS.seloStatus(t.status) },
      { chave: "resumo", titulo: "Resultado", fmt: (t) => resumoCurto(t) },
    ], lista);
    for (const [sistema, alvo] of [["reef", "#ult-reef"], ["automacao", "#ult-automacao"]]) {
      const t = lista.find((x) => x.sistema === sistema);
      $(alvo).replaceChildren(t ? el("span", {}, "Última: " + SMS.nomeAcao(t) + " · " + SMS.dataHora(t.criado_em) + " · ", SMS.seloStatus(t.status)) : "Nenhuma tarefa ainda.");
    }
  }

  function resumoCurto(t) {
    const r = t.resumo || {};
    if (t.status === "erro") return t.erro || "erro";
    if (t.status === "pendente") return "esperando o robô";
    if (t.status === "rodando") return r && t.progresso ? `${t.progresso.atual}/${t.progresso.total}` : "rodando…";
    const k = `${t.sistema}/${t.acao}`;
    if (k === "reef/buscar" || k === "reef/regerar") return `${r.no_formulario ?? "?"} no formulário, ${r.retirados ?? "?"} retirados`;
    if (k === "reef/enviar") return `e-mail enviado; ${r.criadas ?? 0} solicitação(ões) criada(s)`;
    if (k === "reef/lancar") return r.criar ? `${r.criadas ?? 0} criada(s)` : `${r.a_lancar ?? 0} para lançar`;
    if (k === "reef/kemis") return `${r.aprovados ?? 0} aprovados, ${r.atualizados ?? 0} → Apto`;
    if (k === "automacao/executar") return `${r.gravados ?? 0} gravado(s), ${r.pendentes ?? 0} pendente(s), ${r.erros ?? 0} erro(s)`;
    return "";
  }

  iniciar();
})();

/* SMS Web – login e Painel (index.html): Iniciar / Parar, o que roda sozinho e configurações */
(function () {
  "use strict";
  const { sb, el, $, avisar } = SMS;
  const CURSOS = ["NR-12", "NR-20/26", "NR-11/17"];

  const telaLogin = $("#tela-login");
  const telaPainel = $("#tela-painel");
  const querNovaSenha = /type=(recovery|invite)/.test(location.hash);

  let confs = {};          // chave -> valor
  let agenda = {};         // robo_status.info.agenda
  let sistemaLigado = false;

  // ================================================================== login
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

  // ================================================================== painel
  async function abrirPainel() {
    telaLogin.hidden = true;
    const s = await SMS.iniciarPagina("painel");
    if (!s) return;
    telaPainel.hidden = false;

    SMS.vigiarRobo((info) => {
      $("#robo-grande").className = "robo-grande " + info.estado;
      $("#robo-texto").textContent = info.texto;
      $("#robo-detalhe").textContent = info.detalhe + (info.r ? ` (versão ${info.r.versao || "?"}, sinal ${SMS.haQuanto(info.r.visto_em)})` : "");
      agenda = (info.r && info.r.info && info.r.info.agenda) || {};
      desenharRotina();
    });
    SMS.vigiarSistema(mostrarSistema);
    $("#bt-iniciar").addEventListener("click", ligar);
    $("#bt-parar").addEventListener("click", parar);
    $("#bt-salvar-config").addEventListener("click", salvarConfig);

    await carregarConfig();
    await carregarTarefas();
    sb.channel("painel-tarefas").on("postgres_changes", { event: "*", schema: "public", table: "tarefas" }, () => carregarTarefas()).subscribe();
    setInterval(carregarTarefas, 30000);
    setInterval(desenharRotina, 30000);
  }

  // ------------------------------------------------------------------ Iniciar / Parar
  function mostrarSistema(e) {
    sistemaLigado = e.estado === "ligado";
    $("#controle").className = "cartao controle " + e.estado;
    $("#auto-texto").textContent = e.texto;
    $("#auto-detalhe").textContent = e.estado === "erro" ? "" : e.detalhe;
    $("#bt-iniciar").hidden = sistemaLigado;
    $("#bt-iniciar").lastChild.textContent = e.estado === "erro" ? " Iniciar de novo" : " Iniciar";
    $("#bt-parar").hidden = !sistemaLigado;
    const caixa = $("#auto-erro");
    caixa.hidden = e.estado !== "erro";
    if (e.estado === "erro") {
      caixa.replaceChildren(
        el("span", {}, el("b", { text: "Parado por erro" }), e.v.parado_em ? ` em ${SMS.dataHora(e.v.parado_em)}` : "", ": "),
        el("span", { text: e.v.parado_por_erro }),
        el("a", { href: "acompanhamento.html" + (e.v.tarefa_erro ? "#tarefa=" + encodeURIComponent(e.v.tarefa_erro) : ""), text: "Ver no Acompanhamento" }));
    }
    desenharRotina();
  }

  function problemasConfig() {
    const p = [];
    const b = confs.reef_auto_busca || {}, k = confs.reef_auto_kemis || {}, a = confs.automacao_auto || {};
    if (b.ligado !== false && !((confs.reef_email || {}).para || "").trim()) p.push("preencha o destinatário do e-mail da REEF");
    if (a.ligado !== false && !(a.kemis !== false || a.asurre !== false || a.sharepoint !== false)) p.push("marque ao menos uma origem da Automação");
    if (b.ligado === false && k.ligado === false && a.ligado === false) p.push("inclua pelo menos uma parte no automático");
    return p;
  }

  async function ligar() {
    const p = problemasConfig();
    if (p.length) {
      $("#config").open = true;
      return avisar("Antes de iniciar: " + p.join("; ") + ".", "erro");
    }
    const bt = $("#bt-iniciar");
    bt.disabled = true;
    await SMS.ligarSistema(true);
    bt.disabled = false;
  }

  async function parar() {
    if (!(await SMS.confirmar({
      titulo: "Parar o automático?",
      texto: "A tarefa que estiver rodando é interrompida no próximo passo e as da fila são canceladas.",
      confirmar: "Parar", cancelar: "Deixar ligado", perigo: true, icone: "parar",
    }))) return;
    const bt = $("#bt-parar");
    bt.disabled = true;
    await SMS.ligarSistema(false);
    bt.disabled = false;
  }

  // ------------------------------------------------------------------ o que roda sozinho
  const pad = (n) => String(n).padStart(2, "0");
  function horaDe(d) { return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
  function proximaIntervalo(chave, minutos) {
    if (!sistemaLigado) return "—";
    const ult = agenda[chave];
    if (!ult) return "em instantes";
    const prox = new Date(new Date(ult).getTime() + Math.max(minutos || 30, 10) * 60000);
    return prox <= new Date() ? "em instantes" : `às ${horaDe(prox)}`;
  }
  function proximaBusca(hora) {
    if (!sistemaLigado) return "—";
    const hoje = SMS.isoLocal(new Date());
    const [h, m] = String(hora || "07:00").split(":").map(Number);
    const alvo = new Date(); alvo.setHours(h || 0, m || 0, 0, 0);
    if (agenda.reef_busca_dia === hoje) return `amanhã às ${hora || "07:00"}`;
    return alvo <= new Date() ? "em instantes" : `hoje às ${hora || "07:00"}`;
  }

  let ultimas = {};
  function desenharRotina() {
    const b = confs.reef_auto_busca || {}, k = confs.reef_auto_kemis || {}, a = confs.automacao_auto || {}, e = confs.reef_email || {};
    const origens = [a.kemis !== false && "Kemis", a.asurre !== false && "Asurre", a.sharepoint !== false && "SharePoint"].filter(Boolean).join(", ");
    const itens = [
      { inc: b.ligado !== false, titulo: "REEF – busca diária, e-mail e lançamento", ult: ultimas["reef/buscar"],
        texto: `Todo dia às ${b.hora || "07:00"}: busca no VLP (${(b.cursos || CURSOS).join(", ")}), envia o formulário para ${e.para || "(destinatário não preenchido)"} e lança "Em andamento" no VLP.`,
        prox: proximaBusca(b.hora) },
      { inc: k.ligado !== false, titulo: "Certificados Kemis → VLP", ult: ultimas["reef/kemis"],
        texto: `A cada ${k.minutos || 30} min: aprovados dos últimos ${k.dias || 60} dias viram Apto no VLP com o certificado.`,
        prox: proximaIntervalo("reef_kemis", k.minutos) },
      { inc: a.ligado !== false, titulo: "Automação de Treinamentos", ult: ultimas["automacao/executar"],
        texto: `A cada ${a.minutos || 30} min: ${origens || "nenhuma origem"} → VLP (cursos dos últimos ${a.dias || 30} dias).`,
        prox: proximaIntervalo("automacao", a.minutos) },
    ];
    $("#rotina").replaceChildren(...itens.map((i) => el("li", { class: i.inc ? "" : "fora" },
      el("div", { class: "rotina-texto" }, el("b", { text: i.titulo }), el("span", { class: "dica", text: i.inc ? i.texto : "Fora do automático (Configurações)." })),
      el("div", { class: "rotina-quando" },
        el("span", { class: "dica" }, "Última: ", i.ult ? `${SMS.dataHora(i.ult.criado_em)} ` : "—", i.ult ? SMS.seloStatus(i.ult.status) : ""),
        el("span", { class: "dica" }, "Próxima: ", el("b", { text: i.inc ? i.prox : "—" }))))));
  }

  // ------------------------------------------------------------------ configurações
  function marcasCursos(marcados) {
    $("#c-busca-cursos").replaceChildren(...CURSOS.map((c) => el("label", { class: "marca-opcao" },
      el("input", { type: "checkbox", value: c, checked: (marcados || CURSOS).includes(c) }), c)));
  }
  async function carregarConfig() {
    const { data } = await sb.from("configuracoes").select("chave,valor,atualizado_em,atualizado_por");
    confs = {};
    let ult = null;
    for (const c of data || []) {
      confs[c.chave] = c.valor || {};
      if (c.chave !== "sistema" && c.atualizado_por && (!ult || c.atualizado_em > ult.atualizado_em)) ult = c;
    }
    const b = confs.reef_auto_busca || {}, k = confs.reef_auto_kemis || {}, a = confs.automacao_auto || {}, e = confs.reef_email || {};
    $("#c-busca-inc").checked = b.ligado !== false;
    $("#c-busca-hora").value = b.hora || "07:00";
    $("#c-busca-kemis").checked = b.conferir_kemis !== false;
    marcasCursos(b.cursos);
    $("#c-para").value = e.para || "";
    $("#c-cc").value = e.cc || "";
    $("#c-assunto").value = e.assunto || "SOLICITAÇÃO DE ACESSO";
    $("#c-mensagem").value = e.mensagem || "";
    $("#c-msgapp").checked = e.msg_app !== false;
    $("#c-remetente").textContent = e.remetente ? `Enviado pelo Gmail de ${e.remetente} (senha de app salva no servidor).` : "";
    $("#c-kemis-inc").checked = k.ligado !== false;
    $("#c-kemis-min").value = k.minutos || 30;
    $("#c-kemis-dias").value = k.dias || 60;
    $("#c-auto-inc").checked = a.ligado !== false;
    $("#c-auto-min").value = a.minutos || 30;
    $("#c-auto-dias").value = a.dias || 30;
    $("#c-auto-kemis").checked = a.kemis !== false;
    $("#c-auto-asurre").checked = a.asurre !== false;
    $("#c-auto-sp").checked = a.sharepoint !== false;
    $("#c-info").textContent = ult ? `Última alteração: ${ult.atualizado_por} em ${SMS.dataHora(ult.atualizado_em)}.` : "";
    if (problemasConfig().length) $("#config").open = true;
    desenharRotina();
  }

  const entre = (v, min, max, pad_) => Math.min(Math.max(parseInt(v, 10) || pad_, min), max);
  async function salvarConfig() {
    const cursos = [...document.querySelectorAll("#c-busca-cursos input:checked")].map((i) => i.value);
    const busca = { ...(confs.reef_auto_busca || {}), ligado: $("#c-busca-inc").checked, hora: $("#c-busca-hora").value || "07:00",
      cursos, conferir_kemis: $("#c-busca-kemis").checked };
    const email = { ...(confs.reef_email || {}), para: $("#c-para").value.trim(), cc: $("#c-cc").value.trim(),
      assunto: $("#c-assunto").value, mensagem: $("#c-mensagem").value, msg_app: $("#c-msgapp").checked };
    const kemis = { ...(confs.reef_auto_kemis || {}), ligado: $("#c-kemis-inc").checked,
      minutos: entre($("#c-kemis-min").value, 10, 720, 30), dias: entre($("#c-kemis-dias").value, 1, 365, 60) };
    const auto = { ...(confs.automacao_auto || {}), ligado: $("#c-auto-inc").checked,
      minutos: entre($("#c-auto-min").value, 10, 720, 30), dias: entre($("#c-auto-dias").value, 1, 365, 30),
      kemis: $("#c-auto-kemis").checked, asurre: $("#c-auto-asurre").checked, sharepoint: $("#c-auto-sp").checked };
    if (busca.ligado && !cursos.length) return avisar("Marque pelo menos um treinamento na busca diária.", "erro");
    if (busca.ligado && !email.para) return avisar("Preencha o destinatário do e-mail da REEF.", "erro");
    if (auto.ligado && !(auto.kemis || auto.asurre || auto.sharepoint)) return avisar("Marque pelo menos uma origem da Automação.", "erro");
    const bt = $("#bt-salvar-config");
    bt.disabled = true;
    let ok = true;
    for (const [chave, valor] of [["reef_auto_busca", busca], ["reef_email", email], ["reef_auto_kemis", kemis], ["automacao_auto", auto]]) {
      const { data, error } = await sb.from("configuracoes").update({ valor }).eq("chave", chave).select();
      if (error || !data || !data.length) {
        ok = false;
        avisar(`Não consegui salvar "${chave}"` + (error ? ": " + error.message : " (ligue o robô uma vez para criar a configuração)."), "erro");
      }
    }
    bt.disabled = false;
    if (ok) avisar("Configurações salvas. Valem a partir da próxima rodada.", "ok");
    carregarConfig();
  }

  // ------------------------------------------------------------------ últimas tarefas
  async function carregarTarefas() {
    const lista = await SMS.listarTarefas(null, null, 10);
    SMS.tabela($("#tab-tarefas"), [
      { chave: "criado_em", titulo: "Quando", nw: true, fmt: (t) => SMS.dataHora(t.criado_em) },
      { chave: "acao", titulo: "Tarefa", fmt: (t) => SMS.nomeAcao(t) + (t.automatica ? " (automático)" : "") },
      { chave: "status", titulo: "Situação", fmt: (t) => SMS.seloStatus(t.status) },
      { chave: "resumo", titulo: "Resultado", fmt: (t) => SMS.resumoCurto(t) },
    ], lista, (t) => (t.status === "erro" ? "erro" : ""));
    for (const [sistema, alvo] of [["reef", "#ult-reef"], ["automacao", "#ult-automacao"]]) {
      const t = lista.find((x) => x.sistema === sistema);
      $(alvo).replaceChildren(t ? el("span", {}, "Última: " + SMS.nomeAcao(t) + " · " + SMS.dataHora(t.criado_em), SMS.seloStatus(t.status)) : "Nenhuma tarefa ainda.");
    }
    // última execução automática de cada rotina
    const { data } = await sb.from("tarefas").select("sistema,acao,status,criado_em").eq("automatica", true)
      .in("acao", ["buscar", "kemis", "executar"]).order("criado_em", { ascending: false }).limit(30);
    ultimas = {};
    for (const t of data || []) { const k = `${t.sistema}/${t.acao}`; if (!ultimas[k]) ultimas[k] = t; }
    desenharRotina();
  }

  iniciar();
})();

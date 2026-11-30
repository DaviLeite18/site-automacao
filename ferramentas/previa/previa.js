/*
 * SMS Web – prévia visual (ferramentas/previa). Monta as telas com os DADOS de exemplo (dados.js), usando as mesmas
 * classes e a mesma marcação que assets/js/*.js produzem, para conferir o estilo sem Supabase.
 * Estados pela URL:  ?estado=vazio | carregando | erro   (bloco principal de cada tela)
 *                    ?auto=ligado | desligado | erro       ?robo=ligado | ocupado | desligado
 */
(function () {
  "use strict";
  const D = window.DADOS;
  const Q = new URLSearchParams(location.search);
  const ESTADO = Q.get("estado") || "", AUTO = Q.get("auto") || "ligado", ROBO = Q.get("robo") || "ocupado";
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  function el(tag, attrs, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k === "style") e.style.cssText = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (v === true) e.setAttribute(k, "");
      else e.setAttribute(k, v);
    }
    for (const f of filhos.flat()) if (f !== null && f !== undefined && f !== false) e.append(f instanceof Node ? f : String(f));
    return e;
  }
  const icone = (n) => el("span", { class: "icone i-" + n, "aria-hidden": "true" });
  const NOMES = { pendente: "Na fila", rodando: "Rodando", concluida: "Concluída", erro: "Erro", cancelada: "Cancelada" };
  const selo = (s) => el("span", { class: "status " + s, text: NOMES[s] || s });
  const chip = (k, v, c) => el("span", { class: "chip " + (c || "") }, k + ": ", el("b", { text: String(v) }));
  const tarefa = (id) => D.tarefas.find((t) => t.id === id);

  // ---------------------------------------------------------------- avisos e confirmação (mesma marcação do comum.js)
  function avisar(msg, tipo) {
    let caixa = $("#avisos");
    if (!caixa) { caixa = el("div", { id: "avisos", role: "status", "aria-live": "polite" }); document.body.append(caixa); }
    const t = el("div", { class: "toast " + (tipo || ""), text: msg });
    caixa.append(t);
    setTimeout(() => t.remove(), 4000);
  }
  function confirmar(o) {
    return new Promise((resolve) => {
      const btVoltar = el("button", { class: "bt linha", type: "button", text: o.cancelar || "Voltar" });
      const btOk = el("button", { class: "bt " + (o.perigo ? "perigo" : "primario"), type: "button" }, o.icone ? icone(o.icone) : null, " " + o.confirmar);
      const dlg = el("dialog", { class: "dialogo", role: "alertdialog", "aria-modal": "true", "aria-labelledby": "dlg-t", "aria-describedby": "dlg-d" },
        el("h2", { id: "dlg-t", text: o.titulo }),
        el("div", { id: "dlg-d", class: "dialogo-corpo" }, el("p", { text: o.texto }),
          o.detalhes ? el("dl", { class: "dialogo-detalhes" }, ...o.detalhes.flatMap(([k, v]) => [el("dt", { text: k }), el("dd", { text: v })])) : null),
        el("div", { class: "dialogo-botoes" }, btVoltar, btOk));
      document.body.append(dlg);
      const fim = (v) => { dlg.close(); dlg.remove(); resolve(v); };
      btVoltar.addEventListener("click", () => fim(false));
      btOk.addEventListener("click", () => fim(true));
      dlg.addEventListener("cancel", () => resolve(false));
      dlg.showModal();
      btVoltar.focus();
    });
  }

  // ---------------------------------------------------------------- moldura (igual ao montarTopo do comum.js)
  function montarTopo(ativo) {
    const autoInfo = { ligado: ["ligado", "Automático ligado"], erro: ["desligado", "Parado por erro"], desligado: ["", "Automático desligado"] }[AUTO];
    const roboInfo = { ligado: "Robô ligado", ocupado: "Robô trabalhando", desligado: "Robô desligado" }[ROBO];
    const pill = el("span", { class: "robo " + ROBO, tabindex: "0", title: "Robô no servidor" }, el("i"), el("span", { text: roboInfo }));
    const pillAuto = el("a", { class: "robo " + autoInfo[0], href: "painel.html", title: "Automático: Iniciar e Parar ficam no Painel" }, el("i"), el("span", { text: autoInfo[1] }));
    const item = (id, href, txt, extra) => el("a", { href, class: (extra || "") + (id === ativo ? " ativo" : ""), "aria-current": id === ativo ? "page" : null, "data-rotulo": txt },
      icone(id), el("span", { class: "nav-txt", text: txt }));
    const manuais = [item("reef", "reef.html", "REEF (manual)", "avancado"), item("automacao", "automacao.html", "Automação (manual)", "avancado")];
    const abrirManuais = ativo === "reef" || ativo === "automacao";
    const subManuais = el("div", { class: "nav-sub", id: "nav-manuais", hidden: !abrirManuais }, ...manuais);
    const btManuais = el("button", { class: "nav-grupo", type: "button", "aria-expanded": String(abrirManuais), "aria-controls": "nav-manuais" },
      el("span", { text: "Telas manuais" }), icone("chevron"));
    btManuais.addEventListener("click", () => {
      const abrir = subManuais.hidden;
      subManuais.hidden = !abrir;
      btManuais.setAttribute("aria-expanded", String(abrir));
    });
    const raiz = document.documentElement, media = matchMedia("(max-width: 1200px)"), celular = matchMedia("(max-width: 900px)");
    let pref = false;
    const btRecolher = el("button", { class: "bt-recolher", type: "button", "aria-controls": "menu-lateral" }, icone("menu"), el("span", { class: "so-leitor", text: "Recolher o menu" }));
    const rotular = () => {
      const r = raiz.classList.contains("menu-recolhido");
      btRecolher.setAttribute("aria-expanded", String(!r));
      btRecolher.lastChild.textContent = r ? "Abrir o menu" : (celular.matches ? "Fechar o menu" : "Recolher o menu");
    };
    const aplicar = () => { raiz.classList.toggle("menu-recolhido", media.matches || pref); rotular(); };
    btRecolher.addEventListener("click", () => {
      if (media.matches) raiz.classList.toggle("menu-recolhido"); else { pref = !pref; raiz.classList.toggle("menu-recolhido", pref); }
      rotular();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !celular.matches || raiz.classList.contains("menu-recolhido")) return;
      raiz.classList.add("menu-recolhido"); rotular(); btRecolher.focus();
    });
    media.addEventListener("change", aplicar);
    aplicar();
    const topo = el("header", { class: "topo", id: "menu-lateral" },
      el("div", { class: "topo-dentro" },
        btRecolher,
        el("a", { class: "marca", href: "painel.html" },
          el("span", { class: "marca-placa" }, el("img", { src: "../../assets/img/fratelli-horizontal.png", alt: "Fratelli Cosulich", width: "300", height: "55" })),
          el("b", { text: "SMS Treinamentos" })),
        el("nav", { class: "nav", "aria-label": "Sistemas" },
          item("painel", "painel.html", "Painel"), item("acompanhamento", "acompanhamento.html", "Acompanhamento"), btManuais, subManuais),
        el("div", { class: "topo-dir" }, pillAuto, pill,
          el("span", { class: "usuario", text: "sms.operacao@exemplo.com.br" }),
          el("button", { class: "bt pequeno linha", type: "button", onclick: () => avisar("Prévia: aqui o botão Sair encerra a sessão.") }, icone("sair"), el("span", { class: "rotulo", text: "Sair" })))));
    const conteudo = $("main.pagina");
    conteudo.id = conteudo.id || "conteudo";
    conteudo.setAttribute("tabindex", "-1");
    document.body.prepend(topo);
    requestAnimationFrame(() => requestAnimationFrame(() => raiz.classList.add("menu-pronto")));
    document.body.prepend(el("a", { class: "pular", href: "#" + conteudo.id, text: "Pular para o conteúdo" }));
    // um aviso discreto por tela: estes números são de exemplo
    $(".cabeca").after(el("p", { class: "aviso previa", style: "margin-bottom: var(--secao-gap)" }, "Sample data: exemplo para conferir o visual. No site, tudo vem do Supabase."));
  }

  // ---------------------------------------------------------------- tabela (igual ao SMS.tabela) + estados
  function tabela(caixa, colunas, linhas, classeLinha, vazio) {
    if (ESTADO === "carregando" && caixa.dataset.principal) { caixa.replaceChildren(); return; }
    if (ESTADO === "erro" && caixa.dataset.principal) {
      caixa.replaceChildren(el("div", { class: "aviso erro", style: "margin: var(--esp-3)" }, "Não foi possível carregar. Última atualização às 14:05.",
        el("button", { class: "link", type: "button", onclick: () => location.assign(location.pathname) }, "Tentar de novo")));
      return;
    }
    if (!linhas.length) { caixa.replaceChildren(el("div", { class: "vazio", text: vazio || "Nada para mostrar." })); return; }
    const corpo = el("tbody");
    for (const l of linhas) {
      const tr = el("tr", { class: classeLinha ? classeLinha(l) || "" : "" });
      for (const c of colunas) {
        const v = c.fmt ? c.fmt(l, tr) : l[c.chave];
        tr.append(el("td", { class: c.num ? "num" : (c.nw ? "nw" : "") }, v instanceof Node ? v : (v ?? "")));
      }
      corpo.append(tr);
    }
    caixa.replaceChildren(el("table", {}, el("thead", {}, el("tr", {}, ...colunas.map((c) => el("th", { scope: "col", class: c.num ? "num" : "", text: c.titulo })))), corpo));
  }
  const filtrarTexto = (l, txt, chaves) => !txt || chaves.some((k) => String(l[k] || "").toLowerCase().includes(txt));

  // ---------------------------------------------------------------- abas (igual ao SMS.abas)
  function abas(container, nomes) {
    const botoes = nomes.map(([id, txt]) => el("button", { type: "button", role: "tab", id: "aba-" + id, "aria-controls": "painel-" + id, "data-aba": id, text: txt }));
    container.replaceChildren(...botoes);
    container.setAttribute("role", "tablist");
    $$("[data-painel]").forEach((p) => { p.id = "painel-" + p.dataset.painel; p.setAttribute("role", "tabpanel"); p.setAttribute("aria-labelledby", "aba-" + p.dataset.painel); });
    function ativar(id) {
      botoes.forEach((b) => { const sim = b.dataset.aba === id; b.classList.toggle("ativa", sim); b.setAttribute("aria-selected", sim); b.tabIndex = sim ? 0 : -1; });
      $$("[data-painel]").forEach((p) => { p.hidden = p.dataset.painel !== id; });
    }
    botoes.forEach((b, i) => {
      b.addEventListener("click", () => ativar(b.dataset.aba));
      b.addEventListener("keydown", (e) => {
        const alvo = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: botoes.length - 1 }[e.key];
        if (alvo === undefined) return;
        e.preventDefault();
        const b2 = botoes[(alvo + botoes.length) % botoes.length];
        ativar(b2.dataset.aba); b2.focus();
      });
    });
    ativar(Q.get("aba") || nomes[0][0]);
  }

  // ---------------------------------------------------------------- quadro da tarefa ao vivo (igual ao QuadroTarefa)
  function quadroTarefa(container, t, conferidos, total, linhas) {
    const pct = t.status === "concluida" ? 100 : Math.round((100 * conferidos) / total);
    const consoleEl = el("div", { class: "console", role: "log", "aria-live": "off", tabindex: "0" },
      ...linhas.flatMap(([h, txt]) => [el("span", { class: "h", text: h + "  " }), el("span", { class: /ERRO/.test(txt) ? "e" : "", text: txt + "\n" })]));
    const barra = el("div", { style: "width:" + pct + "%" });
    const btCancelar = el("button", { class: "bt pequeno linha", type: "button" }, icone("fechar"), "Cancelar");
    btCancelar.addEventListener("click", async () => {
      if (await confirmar({ titulo: "Cancelar esta tarefa?", texto: "O robô para no próximo passo. O que já foi gravado no VLP continua gravado.",
        confirmar: "Cancelar tarefa", cancelar: "Continuar rodando", perigo: true, icone: "fechar" })) avisar("Prévia: a tarefa seria cancelada.", "ok");
    });
    container.append(el("section", { class: "tarefa" },
      el("div", { class: "tarefa-cab" }, el("span", { class: "titulo", text: t.nome + " (automático)" }), selo(t.status),
        el("span", { class: "quando", text: `pedido ${D.HOJE} ${t.hora} pelo automático` }), btCancelar),
      el("div", { class: "barra" }, barra),
      el("div", { class: "resumo" }, chip("Conferidos", `${conferidos} de ${total}`), chip("Gravados no VLP", 1, "ok")),
      consoleEl));
    return { barra, consoleEl };
  }

  // ---------------------------------------------------------------- linha do dia (igual ao SMS.linhaDoDia)
  function linhaDoDia(caixa) {
    const fr = (h) => { const [a, b] = h.split(":").map(Number); return (a * 60 + b) / 1440; };
    caixa.style.setProperty("--agora", fr(D.AGORA).toFixed(4));
    const raias = [
      { rotulo: "REEF", de: (t) => t.sistema === "reef" && t.acao !== "kemis", prox: null, quando: "amanhã às 07:00" },
      { rotulo: "Kemis", de: (t) => t.sistema === "reef" && t.acao === "kemis", prox: "15:00", quando: "às 15:00" },
      { rotulo: "Automação", de: (t) => t.sistema === "automacao", prox: "16:00", quando: "às 16:00" },
    ];
    const SIT = { concluida: "concluída", erro: "erro", cancelada: "cancelada", rodando: "rodando", pendente: "na fila" };
    const escala = el("div", { class: "dia-escala", "aria-hidden": "true" }, el("span"),
      el("div", { class: "dia-horas" }, ...[0, 4, 8, 12, 16, 20, 24].map((h) => el("span", { class: "dia-hora", style: `--x:${h / 24}`, text: String(h).padStart(2, "0") })),
        el("span", { class: "dia-agora", text: "agora " + D.AGORA })),
      el("span", { class: "dia-prox dia-cab", text: "Próxima" }));
    const linhas = raias.map((r) => {
      const ts = D.tarefas.filter(r.de);
      const trilha = el("div", { class: "trilha", "aria-hidden": "true" },
        ...ts.map((t) => el("span", { class: "marca-dia " + t.status, style: `--x:${fr(t.hora).toFixed(4)}`, title: `${t.nome} (automático): ${SIT[t.status]} às ${t.hora}` })),
        r.prox ? el("span", { class: "marca-dia futura", style: `--x:${fr(r.prox).toFixed(4)}`, title: `Próxima ${r.rotulo}: ${r.quando}` }) : null);
      return el("div", { class: "dia-raia" }, el("span", { class: "dia-rotulo", text: r.rotulo }), trilha, el("span", { class: "dia-prox", text: r.quando }),
        el("span", { class: "so-leitor", text: `${r.rotulo}: ${ts.length} hoje; próxima: ${r.quando}.` }));
    });
    const legenda = el("div", { class: "legenda dia-legenda", "aria-hidden": "true" },
      ...[["concluida", "concluída"], ["rodando", "rodando"], ["pendente", "na fila"], ["futura", "próxima"]].map(([c, t]) => el("span", { class: "dia-leg " + c, text: t })));
    caixa.replaceChildren(escala, ...linhas, legenda);
  }

  // ================================================================ telas
  const TELAS = {};

  TELAS.painel = function () {
    montarTopo("painel");
    const placa = $("#controle");
    const estados = {
      ligado: ["Automático ligado", `Rodando: Kemis → VLP desde 14:00. ${D.ao_vivo.conferidos} de ${D.ao_vivo.total} certificados conferidos.`],
      desligado: ["Automático desligado", "Nada roda sozinho até alguém clicar em Iniciar."],
      erro: ["Parado por erro", ""],
    };
    function mostrar(estado) {
      placa.className = "cartao controle placa " + estado;
      $("#auto-texto").replaceChildren(el("span", { text: estados[estado][0] }));
      $("#auto-detalhe").textContent = estados[estado][1];
      $("#bt-iniciar").hidden = estado === "ligado";
      $("#bt-parar").hidden = estado !== "ligado";
      $("#bt-iniciar").lastChild.textContent = estado === "erro" ? " Iniciar de novo" : " Iniciar";
      $("#auto-erro").hidden = estado !== "erro";
      $("#auto-erro").textContent = "Parou às 11:42: o Kemis pediu o código de acesso enviado por e-mail.";
      $("#kemis-codigo").hidden = estado !== "erro";
    }
    mostrar(AUTO);
    $("#bt-parar").addEventListener("click", async () => {
      if (await confirmar({ titulo: "Parar o automático?", texto: "A tarefa que está rodando termina antes de parar. Nada novo começa até alguém clicar em Iniciar.",
        confirmar: "Parar", cancelar: "Continuar ligado", perigo: true, icone: "parar" })) { mostrar("desligado"); avisar("Automático parado.", "ok"); $("#bt-iniciar").focus(); }
    });
    $("#bt-iniciar").addEventListener("click", () => { mostrar("ligado"); avisar("Automático ligado.", "ok"); $("#bt-parar").focus(); });
    $("#form-kemis-codigo").addEventListener("submit", (e) => { e.preventDefault(); avisar("Prévia: o código seria enviado ao robô.", "ok"); });

    const robo = { ligado: ["Robô ligado", "Pronto para executar. Último sinal às 14:05."], ocupado: ["Robô trabalhando", "Executando Kemis → VLP. Último sinal às 14:05."],
      desligado: ["Robô desligado", "Visto pela última vez às 11:58. As tarefas ficam na fila até ele ligar."] }[ROBO];
    $("#robo-grande").className = "robo-grande " + ROBO;
    $("#robo-texto").textContent = robo[0];
    $("#robo-detalhe").textContent = robo[1];

    const lista = $("#rotina");
    if (ESTADO === "carregando") { lista.replaceChildren(...[1, 2, 3, 4].map(() => el("li", {}, el("div", { class: "rotina-texto" }, el("span", { class: "chip", style: "width: var(--rotulo-coluna)" }, " "))))); }
    else if (ESTADO === "vazio") lista.replaceChildren(el("li", {}, el("p", { class: "vazio", style: "grid-column: 1 / -1; margin: 0; width: 100%" }, "Nada incluído no automático. Escolha as rotinas em Configurações do automático.")));
    else lista.replaceChildren(...D.rotinas.map((i) => {
      const ult = tarefa(i.ultima);
      return el("li", { class: i.inc ? "" : "fora" },
        el("div", { class: "rotina-texto" }, el("b", { text: i.titulo }), el("span", { class: "dica", text: i.inc ? i.texto : "Fora do automático" })),
        el("div", { class: "rotina-quando" },
          el("span", { class: "dica" }, "Última: ", el("b", { text: `${D.HOJE.slice(0, 5)} ${ult.hora}` }), selo(ult.status)),
          el("span", { class: "dica" }, "Próxima: ", el("b", { text: i.inc ? i.prox : "-" }))));
    }));

    $("#a-resumo").textContent = "5 de 5 acessos salvos";
    [["vlp", "sms.robo", "12/11/2026"], ["kemis", "robo.sms@exemplo.com.br", "12/11/2026"], ["asurre", "sms.robo", "03/10/2026"],
      ["microsoft", "robo.sms@exemplo.com.br", "12/11/2026"], ["gmail", "reef.envios@exemplo.com.br", "28/08/2026"]].forEach(([k, u, d]) => {
      $("#a-" + k + "-usuario").value = u;
      $("#a-" + k + "-estado").replaceChildren(el("span", { class: "chip ok" }, "Senha salva"), "em " + d);
    });
    $("#bt-salvar-acessos").addEventListener("click", () => avisar("Acessos salvos.", "ok"));

    $("#c-busca-inc").checked = true; $("#c-busca-hora").value = "07:00"; $("#c-busca-kemis").checked = true;
    $("#c-busca-cursos").replaceChildren(...["NR-12", "NR-20/26", "NR-11/17"].map((c) => el("label", { class: "marca-opcao" }, el("input", { type: "checkbox", checked: true }), " " + c)));
    $("#c-assunto").value = "Agendamento de treinamentos NR-12, NR-20/26 e NR-11/17";
    $("#c-mensagem").value = "Bom dia,\nsegue em anexo o formulário de agendamento dos colaboradores da Fratelli Cosulich.";
    $("#c-msgapp").checked = true;
    $("#c-remetente").textContent = "Sai de: a conta Gmail salva em Acessos do robô.";
    $("#c-kemis-inc").checked = true; $("#c-kemis-min").value = 60; $("#c-kemis-dias").value = 7;
    $("#c-auto-inc").checked = true; $("#c-auto-min").value = 120; $("#c-auto-dias").value = 15;
    ["#c-auto-kemis", "#c-auto-asurre", "#c-auto-sp"].forEach((s) => { $(s).checked = true; });
    $("#c-prazo-inc").checked = false; $("#c-prazo-hora").value = "09:00";
    $("#c-prazo-titulo").value = "Treinamento sem certificado";
    $("#c-prazo-texto").value = "Seu treinamento já passou do prazo de 3 dias e o certificado ainda não chegou. Envie pelo app do VLP.";
    $("#c-info").textContent = "Salvo em 28/11/2026 às 16:20.";
    $("#bt-salvar-config").addEventListener("click", () => avisar("Configurações salvas.", "ok"));
    if (Q.get("ajustes") === "abertos") { $("#acessos").open = true; $("#config").open = true; }
  };

  TELAS.acompanhamento = function () {
    montarTopo("acompanhamento");
    const fila = D.tarefas.filter((t) => t.status === "pendente").length;
    $("#fila").replaceChildren(chip("Na fila", fila, fila ? "atencao" : ""));
    const agora = tarefa(D.ao_vivo.tarefa);
    if (Q.get("agora") === "vazio") { $("#agora-vazio").textContent = "Nada rodando agora. A próxima é Kemis → VLP às 15:00."; }
    else {
      $("#agora-vazio").hidden = true;
      const q = quadroTarefa($("#agora"), agora, D.ao_vivo.conferidos, D.ao_vivo.total, D.ao_vivo.linhas);
      // simulação: um certificado a mais a cada 4 s (só mostra a transição da barra e a linha nova do console)
      let n = D.ao_vivo.conferidos;
      const nomes = ["Camila Duarte Rocha", "Diego Ferraz Monteiro", "Eduarda Pires Albuquerque"];
      const passo = setInterval(() => {
        if (n >= D.ao_vivo.conferidos + nomes.length) return clearInterval(passo);
        const nome = nomes[n - D.ao_vivo.conferidos]; n++;
        q.barra.style.width = Math.round((100 * n) / D.ao_vivo.total) + "%";
        q.consoleEl.append(el("span", { class: "h", text: `14:06:${String(10 + n).padStart(2, "0")}  ` }), el("span", { text: `${nome}: já está Apto no VLP, nada a fazer.\n` }));
        q.consoleEl.scrollTop = q.consoleEl.scrollHeight;
        $(".tarefa .resumo .chip b").textContent = `${n} de ${D.ao_vivo.total}`;
      }, 4000);
    }
    linhaDoDia($("#linha-dia"));

    const caixa = $("#tab-hist");
    caixa.dataset.principal = "1";
    const resumo = (t) => t.sistema === "reef" && t.acao === "busca" ? `${t.formulario} no formulário, e-mail enviado`
      : t.acao === "cobrar" ? `${t.cobrados} cobrado(s) no app`
      : t.status === "rodando" ? `${D.ao_vivo.conferidos} de ${D.ao_vivo.total} conferidos`
      : t.status === "pendente" ? "esperando o robô"
      : `${t.gravados} gravado(s)` + (t.pendentes ? `, ${t.pendentes} pendente(s)` : "") + (t.erros ? `, ${t.erros} erro(s)` : "");
    let selecionada = null;
    function desenhar() {
      const sis = $("#f-sistema").value, sit = $("#f-status").value, so = $("#f-auto").checked;
      const ls = D.tarefas.filter((t) => (!sis || t.sistema === sis) && (!sit || t.status === sit) && (!so || t.automatica)).slice().reverse();
      tabela(caixa, [
        { titulo: "", fmt: (t) => el("button", { class: "bt pequeno linha", type: "button", text: "Ver", "aria-label": "Ver detalhes das " + t.hora, onclick: () => abrir(t) }) },
        { titulo: "Quando", nw: true, fmt: (t) => `${D.HOJE} ${t.hora}` },
        { titulo: "Tarefa", chave: "nome" },
        { titulo: "Origem", fmt: () => "automático" },
        { titulo: "Situação", fmt: (t) => selo(t.status) },
        { titulo: "Duração", nw: true, num: true, fmt: (t) => t.duracao || "-" },
        { titulo: "Resultado", fmt: resumo },
      ], ls, (t) => (t.id === selecionada ? "selecionada " : "") + (t.status === "erro" ? "erro" : t.erros ? "atencao" : ""), "Nenhuma tarefa com esses filtros.");
      caixa.classList.add("historico");
    }
    ["#f-sistema", "#f-status", "#f-auto"].forEach((s) => $(s).addEventListener("change", desenhar));
    desenhar();

    function abrir(t) {
      selecionada = t.id; desenhar();
      const det = $("#detalhe");
      det.hidden = false;
      $("#detalhe-titulo").textContent = `${t.nome}, ${D.HOJE} ${t.hora}`;
      $("#detalhe-arquivos").replaceChildren(el("button", { class: "bt pequeno linha", type: "button", onclick: () => avisar("Prévia: aqui baixa o relatório.") }, icone("baixar"), "Relatório (planilha)"));
      const linhas = t.id === 109 ? D.detalhe109 : [];
      const ok = linhas.filter((l) => l.sit === "ok").length, er = linhas.filter((l) => l.sit === "erro").length;
      $("#detalhe-quadro").replaceChildren(el("div", { class: "resumo solto sem-espaco" }, chip("Gravados", t.id === 109 ? ok : t.gravados, "ok"), chip("Com erro", t.id === 109 ? er : t.erros, (t.id === 109 ? er : t.erros) ? "erro" : ""), chip("Nada a fazer", 0)));
      const desenharDet = () => {
        const txt = $("#d-filtro").value.trim().toLowerCase(), so = $("#d-problemas").checked;
        tabela($("#tab-detalhe"), [{ titulo: "Colaborador", chave: "nome" }, { titulo: "Curso", chave: "curso", nw: true }, { titulo: "Data curso", chave: "data", nw: true }, { titulo: "Resultado", chave: "resultado" }],
          linhas.filter((l) => filtrarTexto(l, txt, ["nome", "curso", "resultado"]) && (!so || l.sit !== "ok")), (l) => l.sit,
          linhas.length ? "Nada com esse filtro." : "Esta tarefa não tem tabela de resultado.");
      };
      $("#d-filtro").oninput = desenharDet; $("#d-problemas").onchange = desenharDet;
      desenharDet();
      $("#d-legenda").replaceChildren(el("span", { class: "ok", text: "Gravado no VLP" }), el("span", { class: "erro", text: "Erro" }));
      det.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    }
    if (Q.get("detalhe")) abrir(tarefa(Number(Q.get("detalhe"))));
  };

  TELAS.reef = function () {
    montarTopo("reef");
    abas($("#abas"), [["buscar", "1  Buscar no VLP"], ["enviar", "2  Enviar e-mail"], ["kemis", "3  Certificados (Kemis)"]]);
    $("#cursos").replaceChildren(...["NR-12", "NR-20/26", "NR-11/17"].map((c) => el("label", { class: "marca-opcao" }, el("input", { type: "checkbox", checked: true }), " " + c)));
    $("#bt-buscar").addEventListener("click", () => avisar("Prévia: o robô faria a busca no VLP."));
    $("#sel-busca").replaceChildren(el("option", { text: `${D.busca.quando} (automática), ${D.busca.noFormulario} no formulário` }));
    $("#arq-busca").replaceChildren(el("button", { class: "bt pequeno linha", type: "button" }, icone("baixar"), "Formulário REEF (xlsx)"));
    const mud = new Map();
    const efetivo = (l) => mud.has(l.nome) ? mud.get(l.nome) : l.status;
    const caixa = $("#tab-colab");
    caixa.dataset.principal = "1";
    function desenhar() {
      const ls = D.reef;
      const noForm = ls.filter((l) => efetivo(l) === "Incluído").length;
      $("#chips-busca").replaceChildren(chip("No formulário", noForm, "ok"), chip("Retirados", ls.length - noForm), chip("Com observação", ls.filter((l) => efetivo(l) === "Incluído" && l.obs).length, "atencao"));
      const txt = $("#filtro-texto").value.trim().toLowerCase(), st = $("#filtro-status").value;
      const vis = ls.filter((l) => filtrarTexto(l, txt, ["nome", "funcao", "unidade", "curso"]) &&
        (st === "todos" || (st === "inc" && efetivo(l) === "Incluído") || (st === "ret" && efetivo(l) === "Retirado") || (st === "obs" && l.obs)));
      tabela(caixa, [
        { titulo: "Form.", fmt: (l) => el("label", { class: "marcador-celula" }, el("input", { type: "checkbox", checked: efetivo(l) === "Incluído", "aria-label": "No formulário: " + l.nome,
          onchange: (e) => { const novo = e.target.checked ? "Incluído" : "Retirado"; if (novo === l.status) mud.delete(l.nome); else mud.set(l.nome, novo); desenhar(); } })) },
        { titulo: "Colaborador", chave: "nome" }, { titulo: "Função", chave: "funcao" }, { titulo: "Curso(s)", chave: "curso", nw: true },
        { titulo: "Vencimento", chave: "vencimento", nw: true }, { titulo: "Unidade (CC)", chave: "unidade" },
        { titulo: "Status", fmt: (l) => efetivo(l) + (mud.has(l.nome) ? " (mudou)" : "") }, { titulo: "Observação", chave: "obs" },
      ], vis, (l) => (mud.has(l.nome) ? "mudou " : "") + (efetivo(l) === "Retirado" ? "neutra" : l.obs ? "atencao" : "ok"), "Ninguém com esse filtro.");
      $("#bt-aplicar").disabled = !mud.size;
      $("#bt-desfazer").hidden = !mud.size;
    }
    $("#filtro-texto").addEventListener("input", desenhar);
    $("#filtro-status").addEventListener("change", desenhar);
    $("#bt-desfazer").addEventListener("click", () => { mud.clear(); desenhar(); });
    $("#bt-aplicar").addEventListener("click", () => { avisar("Prévia: o robô geraria o formulário de novo.", "ok"); });
    desenhar();

    const env = $("#env-busca");
    env.className = "aviso ok";
    env.replaceChildren(`Busca de ${D.busca.quando}: ${D.busca.noFormulario} colaboradores no formulário.`,
      el("button", { class: "bt pequeno linha", type: "button" }, icone("baixar"), "Formulário REEF (xlsx)"));
    $("#env-assunto").value = "Agendamento de treinamentos NR-12, NR-20/26 e NR-11/17";
    $("#env-mensagem").value = "Bom dia,\nsegue em anexo o formulário de agendamento dos colaboradores da Fratelli Cosulich.";
    $("#env-remetente").textContent = "Sai de: a conta Gmail salva em Acessos do robô.";
    $("#bt-enviar").addEventListener("click", () => confirmar({ titulo: "Enviar o formulário agora?", texto: "O e-mail vai para a REEF e as solicitações ficam Em andamento no VLP.",
      detalhes: [["Colaboradores", String(D.busca.noFormulario)], ["Busca", D.busca.quando]], confirmar: "Enviar e lançar", icone: "play" }));

    $("#k-ini").value = "2026-11-23"; $("#k-fim").value = "2026-11-30";
    $("#sel-kemis").replaceChildren(el("option", { text: `${D.HOJE} 14:00, ${D.verificacoes.length} aprovados no Kemis` }));
    const cv = D.contaSit(D.verificacoes);
    $("#quadro-kemis").replaceChildren(el("div", { class: "resumo solto sem-espaco" }, chip("Atualizadas", cv.ok, "ok"), chip("Vai atualizar", cv.atencao, "atencao"),
      chip("Nada a fazer", cv.neutra), chip("Erro / pendência", cv.erro, cv.erro ? "erro" : "")));
    const desenharK = () => {
      const txt = $("#k-filtro").value.trim().toLowerCase(), s = $("#k-filtro-sit").value;
      tabela($("#tab-cert"), [{ titulo: "Colaborador", chave: "nome" }, { titulo: "Curso", chave: "curso", nw: true }, { titulo: "Aprovado em", chave: "data", nw: true }, { titulo: "Situação", chave: "obs" }],
        D.verificacoes.filter((l) => filtrarTexto(l, txt, ["nome", "curso"]) && (s === "todos" || l.sit === s)), (l) => l.sit, "Nada com esse filtro.");
    };
    $("#k-filtro").addEventListener("input", desenharK); $("#k-filtro-sit").addEventListener("change", desenharK);
    desenharK();
  };

  TELAS.automacao = function () {
    montarTopo("automacao");
    $("#ini").value = "2026-11-15"; $("#fim").value = "2026-11-30";
    $("#bt-iniciar").addEventListener("click", () => avisar("Prévia: o robô rodaria uma vez, só conferindo."));
    const t = tarefa(111);
    $("#sel-exec").replaceChildren(el("option", { text: `${D.HOJE} ${t.hora} (automática), ${D.execucao.length} linhas` }));
    $("#arq-exec").replaceChildren(el("button", { class: "bt pequeno linha", type: "button" }, icone("baixar"), "Relatório (xlsx)"));
    const ce = D.contaSit(D.execucao);
    $("#quadro").replaceChildren(el("div", { class: "resumo solto sem-espaco" }, chip("Gravados no VLP", ce.ok, "ok"), chip("Pendentes / conferir", ce.atencao, "atencao"),
      chip("Erros", ce.erro, ce.erro ? "erro" : ""), chip("Nada a fazer", ce.neutra)));
    const caixa = $("#tab-reg");
    caixa.dataset.principal = "1";
    const desenhar = () => {
      const txt = $("#filtro").value.trim().toLowerCase(), s = $("#filtro-acao").value;
      tabela(caixa, [{ titulo: "Origem", chave: "origem" }, { titulo: "Colaborador", chave: "nome" }, { titulo: "Curso", chave: "curso", nw: true },
        { titulo: "Data curso", chave: "data", nw: true }, { titulo: "Ação", chave: "obs" }],
        (ESTADO === "vazio" ? [] : D.execucao).filter((l) => filtrarTexto(l, txt, ["nome", "curso", "obs"]) && (s === "todos" || l.sit === s)), (l) => l.sit,
        ESTADO === "vazio" ? "Nenhuma execução hoje. A próxima é às 16:00." : "Nada com esse filtro.");
    };
    $("#filtro").addEventListener("input", desenhar); $("#filtro-acao").addEventListener("change", desenhar);
    desenhar();

    $("#arq-info").textContent = `${D.pdfs.length} PDFs escolhidos`;
    const conferir = D.pdfs.filter((p) => p.aviso).length;
    $("#quadro-ler").replaceChildren(el("p", { class: "aviso ok", style: "margin-top: var(--esp-4)" },
      `${D.pdfs.length} PDFs lidos: ${D.pdfs.filter((p) => p.tipo === "Certificado").length} certificados e ${D.pdfs.filter((p) => p.tipo === "Declaração").length} declarações. ${conferir} linha para conferir.`));
    $("#conferir-arq").hidden = false;
    const lista = D.pdfs.slice();
    const campo = (v, rot, data) => el("input", { type: "text", value: v, "aria-label": rot, class: data ? "data" : "" });
    const sel = (v, rot, ops) => { const s = el("select", { "aria-label": rot }, ...ops.map((o) => el("option", { text: o }))); s.value = v; return s; };
    const desenharArq = () => tabela($("#tab-arq"), [
      { titulo: "Arquivo", chave: "arquivo" },
      { titulo: "Colaborador", fmt: (l) => campo(l.nome, "Colaborador") },
      { titulo: "Curso", fmt: (l) => sel(l.curso, "Curso", ["CBSP", "CPSO", "CA-EBS", "T-HUET"]) },
      { titulo: "Tipo", fmt: (l) => sel(l.tipo, "Tipo", ["Certificado", "Declaração"]) },
      { titulo: "Início", fmt: (l) => campo(l.inicio, "Início", true) },
      { titulo: "Fim", fmt: (l) => campo(l.fim, "Fim", true) },
      { titulo: "Leitura", fmt: (l) => (l.aviso ? "datas estimadas" : "ok") },
      { titulo: "", fmt: (l) => el("button", { class: "bt pequeno linha", type: "button", text: "Tirar", "aria-label": "Tirar " + l.arquivo,
        onclick: () => { lista.splice(lista.indexOf(l), 1); desenharArq(); } }) },
    ], lista, (l) => (l.aviso ? "atencao" : ""), "Nenhum PDF na lista.");
    desenharArq();
    $("#bt-anexar").addEventListener("click", () => confirmar({ titulo: "Gravar no VLP?", texto: "Só conferir está marcado: o robô mostra o que faria, sem gravar.",
      detalhes: [["PDFs", String(lista.length)]], confirmar: "Enviar para o VLP", icone: "salvar" }));
  };

  TELAS.login = function () {
    $("#bt-esqueci").addEventListener("click", () => { $("#form-login").hidden = true; $("#form-nova-senha").hidden = false; $("#nova-senha").focus(); });
    $("#form-login").addEventListener("submit", (e) => { e.preventDefault(); location.assign("painel.html"); });
    $("#form-nova-senha").addEventListener("submit", (e) => { e.preventDefault(); location.assign("painel.html"); });
    if (Q.get("estado") === "erro") $("#sem-config").hidden = false;
  };

  const pagina = document.body.dataset.pagina;
  if (TELAS[pagina]) TELAS[pagina]();

  // ---------------------------------------------------------------- autoconferência (?checar=1): resultado num <pre id="checagem">
  // testes de interação (rodam antes da medição): mudam filtros, abas e marcações de verdade e conferem o resultado
  async function testar() {
    const res = {};
    const linhas = (s) => $$(s + " tbody tr").length;
    const mudar = (s, v) => { const e = $(s); if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event(e.type === "checkbox" || e.tagName === "SELECT" ? "change" : "input")); };
    if (pagina === "acompanhamento") {
      res.todas = linhas("#tab-hist");
      mudar("#f-status", "concluida"); res.concluidas = linhas("#tab-hist");
      mudar("#f-status", "erro"); res.erroVazio = !!$("#tab-hist .vazio");
      mudar("#f-status", ""); mudar("#f-sistema", "automacao"); res.automacao = linhas("#tab-hist");
      mudar("#f-sistema", "");
      $$("#tab-hist tbody tr").find((tr) => tr.textContent.includes("11:00")).querySelector("button").click();
      res.detalheAberto = !$("#detalhe").hidden; res.detalheLinhas = linhas("#tab-detalhe");
      mudar("#d-problemas", true); res.soProblemas = linhas("#tab-detalhe");
      res.selecionada = $$("#tab-hist tr.selecionada").length;
    }
    if (pagina === "reef") {
      $("#aba-enviar").click(); res.abaEnviar = !$("#painel-enviar").hidden && $("#painel-buscar").hidden;
      $("#aba-enviar").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); res.setaParaKemis = !$("#painel-kemis").hidden;
      $("#aba-buscar").click();
      res.linhas = linhas("#tab-colab");
      const cx = $("#tab-colab tbody input[type=checkbox]"); cx.checked = !cx.checked; cx.dispatchEvent(new Event("change"));
      res.aplicarLigado = !$("#bt-aplicar").disabled; res.mudou = $$("#tab-colab tr.mudou").length;
      res.chipsDepois = $("#chips-busca").textContent;
      $("#bt-desfazer").click(); res.aplicarDesligadoDepoisDeDesfazer = $("#bt-aplicar").disabled;
      mudar("#filtro-status", "ret"); res.retirados = linhas("#tab-colab");
      mudar("#filtro-status", "todos"); mudar("#filtro-texto", "macaé"); res.textoMacae = linhas("#tab-colab");
      mudar("#filtro-texto", "");
      mudar("#k-filtro-sit", "atencao"); res.vaiAtualizar = linhas("#tab-cert");
    }
    if (pagina === "automacao") {
      mudar("#filtro-acao", "atencao"); res.pendentes = linhas("#tab-reg");
      mudar("#filtro-acao", "todos"); res.todas = linhas("#tab-reg");
      $("#tab-arq tbody tr .bt").click(); res.pdfsDepoisDeTirar = linhas("#tab-arq");
    }
    if (pagina === "painel") {
      $("#bt-parar").click(); const d = $("dialog.dialogo"); res.dialogoAberto = !!(d && d.open);
      d.querySelector(".bt.perigo").click(); await new Promise((ok) => setTimeout(ok, 0));
      res.depoisDeParar = [$("#controle").className, $("#auto-texto").textContent, $("#bt-iniciar").hidden, $("#bt-parar").hidden];
      $("#bt-iniciar").click(); res.depoisDeIniciar = $("#controle").className;
      $("#acessos").open = true; res.acessosAberto = getComputedStyle($("#acessos .config-corpo")).gridTemplateColumns;
    }
    return res;
  }

  if (Q.get("checar")) {
    document.fonts.ready.then(async () => {
      let testes = null;
      try { testes = await testar(); await new Promise((ok) => setTimeout(ok, 300)); } catch (e) { testes = { erro: String(e) }; }
      const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
      const largura = (txt, fam) => { const c = document.createElement("canvas").getContext("2d"); c.font = `14px ${fam}`; return c.measureText(txt).width; };
      const visivel = (e) => { const b = e.getBoundingClientRect(); const s = getComputedStyle(e); return b.width > 0 && b.height > 0 && s.visibility !== "hidden"; };
      const pequenos = $$("a[href], button, input, select, textarea, summary, [tabindex]").filter(visivel)
        .filter((e) => { const b = e.getBoundingClientRect(); return b.width < 43.5 || b.height < 43.5; })
        .map((e) => `${e.tagName.toLowerCase()}${e.id ? "#" + e.id : ""}.${String(e.className).split(" ")[0]} ${r(e).slice(2).join("x")}`);
      const span = document.createElement("span");
      span.style.cssText = "font: 14px 'Segoe UI'; font-variant-numeric: tabular-nums; position: absolute; visibility: hidden";
      span.textContent = "1111"; document.body.append(span); const w1 = span.getBoundingClientRect().width;
      span.textContent = "0000"; const w0 = span.getBoundingClientRect().width; span.remove();
      const familias = new Set($$("body *").filter(visivel).map((e) => getComputedStyle(e).fontFamily.split(",")[0].replace(/"/g, "").trim()));
      const minimo = Math.min(...$$("body *").filter((e) => visivel(e) && e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
        .map((e) => parseFloat(getComputedStyle(e).fontSize)));
      const info = {
        pagina, largura: innerWidth, h1: $$("h1").length, testes,
        falhasDados: D.falhas,
        fontes: { segoe: document.fonts.check('14px "Segoe UI"'), segoe600: document.fonts.check('600 14px "Segoe UI"'), cascadia: document.fonts.check('12px "Cascadia Mono"'),
          faceCascadia: [...document.fonts].filter((f) => f.family.replace(/"/g, "") === "Cascadia Mono").map((f) => f.status),
          familiasUsadas: [...familias], tabular1111vs0000: [Math.round(w1 * 10) / 10, Math.round(w0 * 10) / 10], canvasSegoeVsSans: [largura("Painel", "'Segoe UI'"), largura("Painel", "sans-serif")] },
        menorFonte: minimo,
        rolagemLateral: document.documentElement.scrollWidth > innerWidth,
        folha: r($("main.pagina")), menu: r($(".topo")), faixa: r($(".topo-dir")),
        folhaEstilo: (() => { if (!$("main.pagina")) return null; const s = getComputedStyle($("main.pagina")); return [s.borderTopWidth, s.borderTopColor, s.borderRadius, s.boxShadow, s.backgroundColor]; })(),
        cartaoSombra: $(".cartao") ? getComputedStyle($(".cartao")).boxShadow : null,
        linha1: $$(".painel-grade > *").map(r),
        alvosMenoresQue44: pequenos.slice(0, 30), alvosMenoresQue44Total: pequenos.length,
      };
      document.body.append(el("pre", { id: "checagem", hidden: true, text: JSON.stringify(info) }));
    });
  }
})();

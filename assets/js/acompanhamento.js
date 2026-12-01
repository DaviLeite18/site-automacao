/* SMS Web – Acompanhamento: tarefa de agora, linha do dia, histórico e detalhe com resultado */
(function () {
  "use strict";
  const { sb, el, $ } = SMS;
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const GRAVOU = /^(Atualizada para Apto|Criada como Apto|Apto Parcial \(declaração anexada|Criada Em andamento)/;

  // ------------------------------------------------------------------ resultado de cada tipo de tarefa
  const RESULTADOS = {
    "reef/buscar": {
      tabela: "reef_colaboradores", id: (t) => t.id, destaque: "status",
      colunas: [{ chave: "nome", titulo: "Colaborador" }, { chave: "funcao", titulo: "Função" }, { chave: "cursos", titulo: "Curso(s)", nw: true },
        { chave: "vencimentos", titulo: "Vencimento", nw: true }, { chave: "dias_min", titulo: "Dias", num: true }, { chave: "unidade", titulo: "Unidade (CC)" },
        { chave: "status", titulo: "Status" }, { chave: "motivo", titulo: "Motivo" }, { chave: "obs", titulo: "Observação" }],
      classe: (l) => (l.status === "Incluído" ? (l.obs ? "atencao" : "ok") : "neutra"),
      legenda: [["ok", "No formulário"], ["atencao", "No formulário – conferir observação"], ["neutra", "Retirado"]],
    },
    "reef/enviar": {
      tabela: "reef_lancamentos", id: (t) => t.id, destaque: "situacao",
      colunas: [{ chave: "nome", titulo: "Colaborador" }, { chave: "curso", titulo: "Curso", nw: true }, { chave: "unidade", titulo: "Unidade" },
        { chave: "data_curso", titulo: "Data curso", nw: true }, { chave: "situacao", titulo: "Situação" }, { chave: "solicitacao", titulo: "Solicitação", nw: true }],
      classe: (l) => (/^ERRO/.test(l.situacao) ? "erro" : /^Criada/.test(l.situacao) ? "ok" : /^A lançar/.test(l.situacao) ? "atencao" : "neutra"),
      legenda: [["ok", "Criada no VLP"], ["atencao", "A lançar"], ["neutra", "Já existia / nada a fazer"], ["erro", "Erro"]],
    },
    "reef/kemis": {
      tabela: "reef_certificados", id: (t) => t.id, destaque: "situacao",
      colunas: [{ chave: "nome", titulo: "Colaborador" }, { chave: "sit_colab", titulo: "Situação do colaborador" }, { chave: "curso", titulo: "Curso", nw: true },
        { chave: "inicio", titulo: "Início", nw: true }, { chave: "fim", titulo: "Fim", nw: true }, { chave: "validade", titulo: "Validade", nw: true },
        { chave: "situacao", titulo: "Situação" }, { chave: "solicitacao", titulo: "Solicitação", nw: true }],
      classe: (l) => {
        const s = l.situacao || "";
        if (/^ERRO|ainda não emitiu|não achado/i.test(s)) return "erro";
        if (/^A atualizar/.test(s)) return "atencao";
        if (/atualizada para Apto/i.test(s)) return "ok";
        return "neutra";
      },
      legenda: [["ok", "Atualizada para Apto"], ["atencao", "Vai atualizar"], ["neutra", "Nada a fazer"], ["erro", "Erro / pendência"]],
    },
    "automacao/executar": {
      tabela: "automacao_registros", id: (t) => t.id, destaque: "acao",
      colunas: [{ chave: "origem", titulo: "Origem" }, { chave: "nome", titulo: "Colaborador" }, { chave: "curso", titulo: "Curso", nw: true },
        { chave: "data_curso", titulo: "Data curso", nw: true }, { chave: "acao", titulo: "Ação" }, { chave: "solicitacao", titulo: "Solicitação", nw: true },
        { chave: "unidade", titulo: "Unidade" }, { chave: "observacao", titulo: "Observação" }],
      classe: (l) => {
        const a = l.acao || "";
        if (a === "ERRO") return "erro";
        if (GRAVOU.test(a)) return "ok";
        if (/^(Pendente|Conferir|Não encontrado|Desligado|Criaria|Passaria|Atualizaria)/.test(a)) return "atencao";
        return "neutra";
      },
      legenda: [["ok", "Gravado no VLP"], ["atencao", "Pendente / conferir"], ["neutra", "Nada a fazer"], ["erro", "Erro"]],
    },
    "reef/cobrar": {
      tabela: "reef_mensagens", id: (t) => t.id, destaque: "status",
      colunas: [{ chave: "nome", titulo: "Colaborador" }, { chave: "status", titulo: "Leitura" }, { chave: "visualizada", titulo: "Visualizada em", nw: true },
        { chave: "mensagem", titulo: "Mensagem" }, { chave: "tipo", titulo: "Tipo" }, { chave: "enviada_em", titulo: "Enviada em", nw: true },
        { chave: "curso", titulo: "Curso", nw: true }, { chave: "solicitacao", titulo: "Solicitação", nw: true }, { chave: "matricula", titulo: "Matrícula", nw: true }],
      classe: (l) => (l.status === "Lida" ? "ok" : l.status === "Não lida" ? "atencao" : "erro"),
      legenda: [["ok", "Leu"], ["atencao", "Ainda não leu"], ["erro", "Sem app / não conferido"]],
    },
  };
  RESULTADOS["reef/regerar"] = { ...RESULTADOS["reef/buscar"], id: (t) => (t.parametros || {}).busca_id };
  RESULTADOS["reef/lancar"] = RESULTADOS["reef/enviar"];
  RESULTADOS["automacao/anexar"] = RESULTADOS["automacao/executar"];

  function chips(t) {
    const r = t.resumo || {};
    const k = `${t.sistema}/${t.acao}`;
    if (k === "reef/buscar" || k === "reef/regerar") return [["No relatório", r.total ?? "?"], ["No formulário", r.no_formulario ?? "?", "ok"], ["Retirados", r.retirados ?? "?"],
      ["Com observação", r.com_obs ?? 0, r.com_obs ? "atencao" : ""]].concat(r.aviso ? [["Aviso", r.aviso, "atencao"]] : []);
    if (k === "reef/enviar" || k === "reef/lancar") {
      const c = [];
      if (r.enviado_para) c.push(["E-mail enviado para", r.enviado_para.join(", "), "ok"]);
      if (r.itens !== undefined) c.push(["Itens", r.itens], [r.criar === false ? "Para lançar" : "Criadas no VLP", r.criar === false ? r.a_lancar : r.criadas, "ok"]);
      if (r.erros) c.push(["Com erro", r.erros, "erro"]);
      if (r.msg_app) c.push(["App", r.msg_app]);
      return c;
    }
    if (k === "reef/kemis") return [["Período", r.periodo || "—"], ["Aprovados", r.aprovados ?? 0], ["Atualizados p/ Apto", r.atualizados ?? 0, r.atualizados ? "ok" : ""],
      ["Para atualizar", r.para_atualizar ?? 0, r.para_atualizar ? "atencao" : ""], ["Sem certificado ainda", r.sem_certificado ?? 0], ["Com erro", r.erros ?? 0, r.erros ? "erro" : ""]];
    if (k === "reef/cobrar") return [["Solicitações REEF", r.solicitacoes ?? 0], ["Data Final acertada", r.datas_acertadas ?? 0, r.datas_acertadas ? "ok" : ""],
      ["Prazo vencido", r.vencidas ?? 0, r.vencidas ? "atencao" : ""], [r.gravar === false ? "Seriam cobrados" : "Cobrados pelo app", r.cobrados ?? 0, r.cobrados ? "atencao" : ""],
      ["Leram", r.lidas ?? 0, "ok"], ["Não leram", r.nao_lidas ?? 0, r.nao_lidas ? "atencao" : ""], ["Com erro", r.erros ?? 0, r.erros ? "erro" : ""]];
    if (k === "automacao/ler_arquivos") return [["PDFs lidos", r.total ?? 0], ["Para conferir", r.conferir_leitura ?? 0, r.conferir_leitura ? "atencao" : "ok"],
      ["Próximo passo", "conferir e enviar em Certificados (OCR)"]];
    if (k === "automacao/executar" || k === "automacao/anexar") return [["Período", r.periodo || "—"], ["Origens", r.origens || "—"], ["Gravados no VLP", r.gravados ?? 0, r.gravados ? "ok" : ""],
      ["Pendentes", r.pendentes ?? 0, r.pendentes ? "atencao" : ""], ["Com erro", r.erros ?? 0, r.erros ? "erro" : ""]];
    return [];
  }
  const errosItens = (t) => ((t.resumo || {}).erros || 0);

  // ------------------------------------------------------------------ agora
  let quadroAgora, tarefaAgora = null;
  // mostra a tarefa que está rodando; quando ela termina, continua na tela até começar a próxima
  async function seguirAgora(id) {
    const vazio = $("#agora-vazio");
    vazio.hidden = !!id;
    vazio.textContent = tarefaAgora ? "Nada rodando agora. Abaixo, a última tarefa." : "Nada rodando agora.";
    if (!id || id === tarefaAgora) return;
    tarefaAgora = id;
    const { data } = await sb.from("tarefas").select("*").eq("id", id).maybeSingle();
    if (data) quadroAgora.seguir(data);
  }
  async function contarFila() {
    const { data } = await sb.from("tarefas").select("id,status").in("status", ["pendente", "rodando"]).limit(50);
    const fila = (data || []).filter((t) => t.status === "pendente").length;
    const rodando = (data || []).find((t) => t.status === "rodando");
    $("#fila").replaceChildren(el("span", { class: "chip " + (fila ? "atencao" : "") }, "Na fila: ", el("b", { text: String(fila) })));
    seguirAgora(rodando ? rodando.id : null);
  }

  // ------------------------------------------------------------------ histórico
  let selecionada = null;
  async function carregarHistorico() {
    let q = sb.from("tarefas").select("*");
    if ($("#f-sistema").value) q = q.eq("sistema", $("#f-sistema").value);
    if ($("#f-status").value) q = q.eq("status", $("#f-status").value);
    if ($("#f-auto").checked) q = q.eq("automatica", true);
    const { data } = await q.order("criado_em", { ascending: false }).limit(60);
    SMS.tabela($("#tab-hist"), [
      { titulo: "", fmt: (t) => el("button", { class: "bt pequeno linha", type: "button", text: "Ver", "aria-label": "Ver detalhes", onclick: () => abrirDetalhe(t.id) }) },
      { chave: "criado_em", titulo: "Quando", nw: true, fmt: (t) => SMS.dataHora(t.criado_em) },
      { chave: "acao", titulo: "Tarefa", fmt: (t) => SMS.nomeAcao(t) },
      { chave: "automatica", titulo: "Origem", fmt: (t) => (t.automatica ? "automático" : t.criado_por_email || "site") },
      { chave: "status", titulo: "Situação", fmt: (t) => SMS.seloStatus(t.status) },
      { chave: "duracao", titulo: "Duração", nw: true, fmt: (t) => duracao(t) },
      { chave: "resumo", titulo: "Resultado", fmt: (t) => SMS.resumoCurto(t) },
    ], data || [], (t) => (t.status === "erro" ? "erro" : errosItens(t) ? "atencao" : "") + (t.id === selecionada ? " selecionada" : ""));
  }
  function duracao(t) {
    if (!t.iniciado_em) return "";
    const s = Math.round(((t.terminado_em ? new Date(t.terminado_em) : new Date()) - new Date(t.iniciado_em)) / 1000);
    return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`;
  }

  // ------------------------------------------------------------------ detalhe
  let quadroDetalhe, linhas = [], defAtual = null;
  async function abrirDetalhe(id) {
    const { data: t } = await sb.from("tarefas").select("*").eq("id", id).maybeSingle();
    if (!t) return SMS.avisar("Tarefa não encontrada.", "erro");
    selecionada = id;
    history.replaceState(null, "", "#tarefa=" + encodeURIComponent(id));
    $("#detalhe").hidden = false;
    $("#detalhe-titulo").textContent = `${SMS.nomeAcao(t)} – ${SMS.dataHora(t.criado_em)}`;
    $("#detalhe-arquivos").replaceChildren(...SMS.botoesArquivos((t.resumo || {}).arquivos));
    defAtual = RESULTADOS[`${t.sistema}/${t.acao}`] || null;
    linhas = [];
    filtroCat = "";
    desenharDetalhe();
    quadroDetalhe.seguir(t);
    $("#detalhe").scrollIntoView({ behavior: "smooth", block: "start" });
    carregarHistorico();
  }
  async function carregarLinhas(t) {
    $("#detalhe-arquivos").replaceChildren(...SMS.botoesArquivos((t.resumo || {}).arquivos));
    if (!defAtual) { linhas = []; return desenharDetalhe(); }
    linhas = await SMS.linhasDe(defAtual.tabela, defAtual.id(t));
    desenharDetalhe();
  }
  // tabela do resultado: problemas primeiro, coluna principal como selo colorido, colunas vazias escondidas
  const PRIORIDADE = { erro: 0, atencao: 1, ok: 2, neutra: 3 };
  const SUAVES = ["obs", "observacao", "motivo", "mensagem"];
  const temValor = (v) => v !== null && v !== undefined && String(v).trim() !== "";
  let filtroCat = "";
  function colunasDetalhe() {
    const d = defAtual;
    return d.colunas
      .filter((c) => c.chave === "nome" || c.chave === d.destaque || linhas.some((l) => temValor(l[c.chave])))
      .map((c) => {
        if (c.chave === d.destaque) return { ...c, fmt: (l) => el("span", { class: "res-selo " + d.classe(l), text: temValor(l[c.chave]) ? l[c.chave] : "—" }) };
        if (c.chave === "nome") return { ...c, classe: "forte" };
        if (SUAVES.includes(c.chave)) return { ...c, classe: "suave" };
        return c;
      });
  }
  function desenharFiltros() {
    const conta = {};
    for (const l of linhas) { const c = defAtual.classe(l); conta[c] = (conta[c] || 0) + 1; }
    if (filtroCat && !conta[filtroCat]) filtroCat = "";
    const opcoes = [["", "Todos", linhas.length], ...defAtual.legenda.map(([c, t]) => [c, t, conta[c] || 0])];
    $("#d-filtros").replaceChildren(...opcoes.map(([c, t, n]) => el("button", {
      type: "button", class: filtroCat === c ? "ativa" : "", "aria-pressed": String(filtroCat === c), disabled: !!c && !n,
      onclick: () => { filtroCat = c; desenharDetalhe(); },
    }, c ? el("span", { class: "ponto " + c, "aria-hidden": "true" }) : null, t, el("b", { class: "conta", text: String(n) }))));
  }
  function desenharDetalhe() {
    const caixa = $("#tab-detalhe");
    $("#d-ferramentas").hidden = !defAtual;
    if (!defAtual) { caixa.replaceChildren(el("div", { class: "vazio", text: "Esta tarefa não tem tabela de resultado." })); return; }
    desenharFiltros();
    const txt = norm($("#d-filtro").value);
    const vis = linhas
      .filter((l) => (!filtroCat || defAtual.classe(l) === filtroCat)
        && (!txt || norm(defAtual.colunas.map((c) => l[c.chave]).join(" ")).includes(txt)))
      .sort((a, b) => (PRIORIDADE[defAtual.classe(a)] ?? 9) - (PRIORIDADE[defAtual.classe(b)] ?? 9));
    SMS.tabela(caixa, colunasDetalhe(), vis, defAtual.classe);
  }

  // ------------------------------------------------------------------ início
  async function iniciar() {
    if (!(await SMS.iniciarPagina("acompanhamento"))) return;
    quadroAgora = SMS.QuadroTarefa($("#agora"), { resumo: chips, aoTerminar: () => setTimeout(contarFila, 1000) });
    quadroDetalhe = SMS.QuadroTarefa($("#detalhe-quadro"), { resumo: chips, aoTerminar: carregarLinhas, semLog: true });
    const dia = SMS.linhaDoDia($("#linha-dia"));
    SMS.vigiarRobo((info) => { if (info.r && info.r.tarefa) seguirAgora(info.r.tarefa); });
    for (const id of ["#f-sistema", "#f-status", "#f-auto"]) $(id).addEventListener("change", carregarHistorico);
    $("#d-filtro").addEventListener("input", desenharDetalhe);
    await carregarHistorico();
    contarFila();
    let espera = null;
    sb.channel("acomp-tarefas").on("postgres_changes", { event: "*", schema: "public", table: "tarefas" }, () => {
      clearTimeout(espera);
      espera = setTimeout(() => { carregarHistorico(); contarFila(); dia.atualizar(); }, 400);
    }).subscribe();
    setInterval(() => { carregarHistorico(); contarFila(); dia.atualizar(); }, 15000);
    const m = /tarefa=([^&]+)/.exec(location.hash);
    if (m) abrirDetalhe(decodeURIComponent(m[1]));
    // clique num erro da linha "Hoje" (mesma página): abre o detalhe daquela tarefa
    window.addEventListener("hashchange", () => {
      const h = /tarefa=([^&]+)/.exec(location.hash);
      if (h && decodeURIComponent(h[1]) !== selecionada) abrirDetalhe(decodeURIComponent(h[1]));
    });
  }

  iniciar();
})();

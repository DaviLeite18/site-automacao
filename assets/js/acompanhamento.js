/* SMS Web – Acompanhamento: tarefa de agora, linha do dia, histórico e detalhe com resultado */
(function () {
  "use strict";
  const { sb, el, $ } = SMS;
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  // mesma lista do robô (automacao.ACOES_GRAVOU): ações que significam "gravou no VLP"
  const GRAVOU = /^(Atualizada para Apto|Criada como Apto|Apto Parcial \(declaração anexada|Criada Em andamento|Certificado no cadastro do colaborador)/;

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
  RESULTADOS["automacao/ativos"] = RESULTADOS["automacao/executar"];
  // pendências do portal de Gestão (pendencias.py): mesma tabela, com as ações próprias
  RESULTADOS["automacao/vencidos"] = {
    ...RESULTADOS["automacao/executar"],
    classe: (l) => {
      const a = l.acao || "";
      if (a === "ERRO") return "erro";
      if (GRAVOU.test(a) || /^(Emissor gravado|Certificado vinculado|Criada restrição|Ligado|Atualizada|Duplicado apagado)/.test(a)) return "ok";
      if (/^(Pendente|Conferir|Para conferir|Não encontrado|Sem certificado|Sem renovação|Conferir –|Sem documento|Divergência|Criaria|Passaria|Atualizaria|Gravaria|Vincularia|Ligaria|Duplicado)/.test(a)) return "atencao";
      return "neutra";
    },
  };
  RESULTADOS["automacao/a_vencer"] = RESULTADOS["automacao/vencidos"];
  RESULTADOS["automacao/declaracoes"] = RESULTADOS["automacao/vencidos"];
RESULTADOS["automacao/sem_restricao"] = RESULTADOS["automacao/vencidos"];
  RESULTADOS["automacao/faltando"] = RESULTADOS["automacao/vencidos"];
  RESULTADOS["automacao/sem_emissor"] = RESULTADOS["automacao/vencidos"];
  RESULTADOS["automacao/aviso_peat"] = RESULTADOS["automacao/vencidos"];
  RESULTADOS["automacao/pasta_certificados"] = RESULTADOS["automacao/vencidos"];
  RESULTADOS["automacao/peat_validade"] = {
    ...RESULTADOS["automacao/vencidos"],
    classe: (l) => (l.acao === "ERRO" ? "erro" : l.acao === "Validade mudada" ? "ok"
      : /^(Mudaria|Conferir)/.test(l.acao || "") ? "atencao" : "neutra"),
  };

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
      ["Leram", r.lidas ?? 0, "ok"], ["Não leram", r.nao_lidas ?? 0, r.nao_lidas ? "atencao" : ""], ["Com erro", r.erros ?? 0, r.erros ? "erro" : ""]]
      .concat(r.email ? [["E-mail da coordenação", r.email, /^ERRO/.test(r.email) ? "erro" : ""]] : []);
    if (k === "automacao/ler_arquivos") return [["PDFs lidos", r.total ?? 0], ["Para conferir", r.conferir_leitura ?? 0, r.conferir_leitura ? "atencao" : "ok"],
      ["Próximo passo", "conferir e enviar em Certificados (OCR)"]];
    if (k === "automacao/executar" || k === "automacao/anexar" || k === "automacao/ativos") return [["Período", r.periodo || "—"], ["Origens", r.origens || "—"], ["Gravados no VLP", r.gravados ?? 0, r.gravados ? "ok" : ""],
      ["Pendentes", r.pendentes ?? 0, r.pendentes ? "atencao" : ""], ["Com erro", r.erros ?? 0, r.erros ? "erro" : ""]];
    const modo = r.conferir_modo ? [["Modo", "só conferir (nada gravado)", "atencao"]] : [];
    // cópias do mesmo certificado apagadas do cadastro (só aparece quando houve alguma)
    const copias = r.apagados ? [["Cópias apagadas do cadastro", r.apagados, "ok"]] : [];
    if (k === "automacao/vencidos") return [["Vencidos no portal", r.total ?? 0], ["Lançados no VLP", r.lancados ?? 0, r.lancados ? "ok" : ""],
      ["Agendados no fornecedor", r.agendados ?? 0], ["Já tratados", r.ja_tratados ?? 0],
      ["Sem certificado válido", r.sem_certificado ?? 0, r.sem_certificado ? "atencao" : ""],
      ["Para conferir", (r.conferir ?? 0) + (r.fora_do_robo ?? 0), (r.conferir || r.fora_do_robo) ? "atencao" : ""],
      ["Com erro", r.erros ?? 0, r.erros ? "erro" : ""]].concat(copias).concat(modo);
    if (k === "automacao/faltando") return [["Faltando no cadastro", r.total ?? 0], ["Lançados no cadastro", r.lancados ?? 0, r.lancados ? "ok" : ""],
      ["Agendados no fornecedor", r.agendados ?? 0], ["Já tratados", r.ja_tratados ?? 0],
      ["Sem certificado válido", r.sem_certificado ?? 0, r.sem_certificado ? "atencao" : ""],
      ["Para conferir", (r.conferir ?? 0) + (r.fora_do_robo ?? 0), (r.conferir || r.fora_do_robo) ? "atencao" : ""],
      ["Com erro", r.erros ?? 0, r.erros ? "erro" : ""]].concat(copias).concat(modo);
    if (k === "automacao/a_vencer") return [["Treinamentos a vencer", r.total ?? 0], ["Lançados (curso novo)", r.lancados ?? 0, r.lancados ? "ok" : ""],
      ["Renovação no fornecedor", r.ja_tratados ?? 0], ["Sem renovação (no e-mail)", r.no_email ?? 0, r.no_email ? "atencao" : ""],
      ["Com solicitação no VLP (data no e-mail)", r.com_solicitacao ?? 0],
      ["Afastados (fora)", r.afastados ?? 0], ["E-mail", r.email || "—"], ["Com erro", r.erros ?? 0, r.erros ? "erro" : ""]].concat(modo);
    if (k === "automacao/sem_restricao") return [["Documentos sem restrição", r.total ?? 0], ["Ligados a restrição que já existia", r.vinculados ?? 0, r.vinculados ? "ok" : ""],
      ["Restrição criada e ligada", r.criadas ?? 0, r.criadas ? "ok" : ""],
      ["Duplicados (mesmo certificado)", r.duplicados ?? 0, r.duplicados ? "atencao" : ""],
      ["Duplicados apagados", r.apagados ?? 0, r.apagados ? "ok" : ""], ["Já tratados", r.ja_tratados ?? 0],
      ["Para conferir", r.conferir ?? 0, r.conferir ? "atencao" : ""], ["Com erro", r.erros ?? 0, r.erros ? "erro" : ""]].concat(modo);
    if (k === "automacao/declaracoes") return [["Declarações CBSP/CPSO", r.total ?? 0], ["Substituídas no VLP", r.substituidas ?? 0, r.substituidas ? "ok" : ""],
      ["Já tratadas", r.ja_tratados ?? 0], ["Sem documento novo", r.sem_documento ?? 0, r.sem_documento ? "atencao" : ""],
      ["Com erro", r.erros ?? 0, r.erros ? "erro" : ""]].concat(modo);
    if (k === "automacao/pasta_certificados") return [["PDFs na pasta", r.pdfs ?? 0], ["Certificados (mais novo por pessoa e curso)", r.total ?? 0],
      ["Lançados no VLP", r.lancados ?? 0, r.lancados ? (r.conferir_modo ? "atencao" : "ok") : ""], ["Já atualizados", r.ja_tratados ?? 0],
      ["Vencidos na pasta", r.vencidos ?? 0], ["Para conferir", r.conferir ?? 0, r.conferir ? "atencao" : ""], ["Com erro", r.erros ?? 0, r.erros ? "erro" : ""]].concat(modo);
    if (k === "automacao/aviso_peat") return [["PEAT CONTINUADO na lista", r.total ?? 0], ["Vencidos", r.vencidos ?? 0, r.vencidos ? "erro" : ""],
      ["Vencendo (30 dias)", r.vencendo ?? 0, r.vencendo ? "atencao" : ""], ["A vencer (90 dias)", r.avencer ?? 0],
      ["E-mail", r.email || "—", /^ERRO/.test(r.email || "") ? "erro" : ""]].concat(modo);
    if (k === "automacao/peat_validade") return [["PEAT CONTINUADO vencidos/vencendo", r.total ?? 0],
      [r.conferir_modo ? "Validade a mudar" : "Validade mudada", r.alterados ?? 0, r.alterados ? (r.conferir_modo ? "atencao" : "ok") : ""],
      ["Já tratados", r.ja_tratados ?? 0], ["Para conferir", r.conferir ?? 0, r.conferir ? "atencao" : ""],
      ["Com erro", r.erros ?? 0, r.erros ? "erro" : ""]].concat(modo);
    if (k === "automacao/sem_emissor") return [["Sem emissor", r.total ?? 0], ["Emissor gravado", r.gravados ?? 0, r.gravados ? "ok" : ""],
      ["Divergências (revisar)", (r.divergencias ?? 0) + (r.sem_pdf ?? 0), (r.divergencias || r.sem_pdf) ? "atencao" : ""],
      ["Ficam p/ próxima rodada", Math.max((r.total ?? 0) - (r.pulados ?? 0) - (r.gravados ?? 0) - (r.divergencias ?? 0) - (r.sem_pdf ?? 0) - (r.erros ?? 0), 0)],
      ["Com erro", r.erros ?? 0, r.erros ? "erro" : ""]].concat(modo);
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
  // A tabela é montada uma vez (cabeçalho com um filtro em cada coluna); depois só o corpo é trocado,
  // assim a atualização automática (a cada 15 s) não apaga o que a pessoa está digitando no filtro.
  let selecionada = null, historico = [];
  const LIMITE_HIST = 500;
  const filtros = {};                                   // chave da coluna -> valor escolhido
  const origem = (t) => (t.automatica ? "automático" : t.criado_por_email || "site");
  const FAIXAS = [["", "Todas"], ["1", "Até 1 min", 0, 60], ["10", "1 a 10 min", 60, 600], ["60", "10 a 60 min", 600, 3600],
    ["+", "Mais de 1 h", 3600, Infinity], ["-", "Sem duração", null, null]];
  const COLS_HIST = [
    { titulo: "", fmt: (t) => el("button", { class: "bt pequeno linha", type: "button", text: "Ver", "aria-label": "Ver detalhes", onclick: () => abrirDetalhe(t.id) }) },
    { chave: "criado_em", titulo: "Quando", nw: true, fmt: (t) => SMS.dataHora(t.criado_em), filtro: "data", valor: (t) => SMS.isoLocal(new Date(t.criado_em)) },
    { chave: "acao", titulo: "Tarefa", fmt: (t) => SMS.nomeAcao(t), filtro: "lista", valor: (t) => SMS.nomeAcao(t), todos: "Todas" },
    { chave: "automatica", titulo: "Origem", fmt: origem, filtro: "lista", valor: origem, todos: "Todas" },
    { chave: "status", titulo: "Situação", fmt: (t) => SMS.seloStatus(t.status), filtro: "lista", valor: (t) => SMS.nomeStatus(t.status), todos: "Todas" },
    { chave: "duracao", titulo: "Duração", nw: true, fmt: (t) => duracao(t), filtro: "faixa" },
    { chave: "resumo", titulo: "Resultado", fmt: (t) => SMS.resumoCurto(t), filtro: "texto", valor: (t) => SMS.resumoCurto(t) },
  ];
  const classeHist = (t) => (t.status === "erro" ? "erro" : errosItens(t) ? "atencao" : "") + (t.id === selecionada ? " selecionada" : "");

  function segundos(t) {
    if (!t.iniciado_em) return null;
    return Math.round(((t.terminado_em ? new Date(t.terminado_em) : new Date()) - new Date(t.iniciado_em)) / 1000);
  }
  function passaFiltro(t, c) {
    const f = filtros[c.chave];
    if (!c.filtro || !f) return true;
    if (c.filtro === "faixa") {
      const faixa = FAIXAS.find((x) => x[0] === f), s = segundos(t);
      if (faixa[2] === null) return s === null;
      return s !== null && s >= faixa[2] && s < faixa[3];
    }
    if (c.filtro === "texto") return norm(c.valor(t)).includes(norm(f));
    return c.valor(t) === f;
  }

  let corpoHist = null, contaHist = null, limparHist = null;
  function montarTabelaHist() {
    const ths = COLS_HIST.map((c) => {
      if (!c.filtro) return el("th", { scope: "col" });
      let campo;
      const rotulo = "Filtrar " + c.titulo.toLowerCase();
      if (c.filtro === "data") campo = el("input", { type: "date", "aria-label": rotulo });
      else if (c.filtro === "texto") campo = el("input", { type: "text", placeholder: "Contém…", "aria-label": rotulo });
      else if (c.filtro === "faixa") campo = el("select", { "aria-label": rotulo }, ...FAIXAS.map(([v, t]) => el("option", { value: v, text: t })));
      else campo = el("select", { "aria-label": rotulo }, el("option", { value: "", text: c.todos }));
      campo.classList.add("filtro-col");
      campo.dataset.chave = c.chave;
      campo.addEventListener(c.filtro === "texto" ? "input" : "change", () => { filtros[c.chave] = campo.value; desenharHist(); });
      return el("th", { scope: "col" }, el("span", { class: "th-titulo", text: c.titulo }), campo);
    });
    corpoHist = el("tbody");
    $("#tab-hist").replaceChildren(el("table", { class: "com-filtros" }, el("thead", {}, el("tr", {}, ...ths)), corpoHist));
  }
  // listas (Tarefa, Origem, Situação) com os valores que existem no histórico carregado
  function atualizarListas() {
    for (const c of COLS_HIST) {
      if (c.filtro !== "lista") continue;
      const sel = $(`#tab-hist select[data-chave="${c.chave}"]`);
      const conta = {};
      for (const t of historico) { const v = c.valor(t); conta[v] = (conta[v] || 0) + 1; }
      const valores = Object.keys(conta).sort((a, b) => a.localeCompare(b, "pt-BR"));
      if (filtros[c.chave] && !conta[filtros[c.chave]]) valores.push(filtros[c.chave]);   // não some o que está escolhido
      sel.replaceChildren(el("option", { value: "", text: c.todos }),
        ...valores.map((v) => el("option", { value: v, text: `${v} (${conta[v] || 0})` })));
      sel.value = filtros[c.chave] || "";
    }
  }
  function desenharHist() {
    const vis = historico.filter((t) => COLS_HIST.every((c) => passaFiltro(t, c)));
    const ativos = COLS_HIST.filter((c) => filtros[c.chave]).length;
    for (const campo of document.querySelectorAll("#tab-hist .filtro-col")) campo.classList.toggle("ativo", !!filtros[campo.dataset.chave]);
    contaHist.textContent = ativos ? `${vis.length} de ${historico.length} tarefas` : `${historico.length} ${historico.length === 1 ? "tarefa" : "tarefas"} hoje`;
    limparHist.hidden = !ativos;
    if (!vis.length) {
      corpoHist.replaceChildren(el("tr", {}, el("td", { colspan: String(COLS_HIST.length) },
        el("div", { class: "vazio", text: ativos ? "Nenhuma tarefa com esses filtros." : "Nenhuma tarefa hoje ainda." }))));
      return;
    }
    corpoHist.replaceChildren(...vis.map((t) => {
      const tr = el("tr", { class: classeHist(t) });
      for (const c of COLS_HIST) {
        const v = c.fmt(t);
        tr.append(el("td", { class: c.nw ? "nw" : "" }, v instanceof Node ? v : (v === null || v === undefined ? "" : String(v))));
      }
      return tr;
    }));
  }
  async function carregarHistorico() {
    // só as tarefas de hoje (a partir da meia-noite deste computador)
    const meiaNoite = new Date();
    meiaNoite.setHours(0, 0, 0, 0);
    const { data, error } = await sb.from("tarefas").select("*").gte("criado_em", meiaNoite.toISOString())
      .order("criado_em", { ascending: false }).limit(LIMITE_HIST);
    if (error) return SMS.avisar("Não consegui ler o histórico: " + error.message, "erro");
    historico = data || [];
    atualizarListas();
    desenharHist();
  }
  function limparFiltrosHist() {
    for (const k of Object.keys(filtros)) delete filtros[k];
    for (const campo of document.querySelectorAll("#tab-hist .filtro-col")) campo.value = "";
    desenharHist();
  }
  function duracao(t) {
    const s = segundos(t);
    if (s === null) return "";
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
    versaoLinhas++;
    filtroCat = "";
    for (const k of Object.keys(filtrosDet)) delete filtrosDet[k];
    desenharDetalhe();
    quadroDetalhe.seguir(t);
    $("#detalhe").scrollIntoView({ behavior: "smooth", block: "start" });
    carregarHistorico();
  }
  async function carregarLinhas(t) {
    $("#detalhe-arquivos").replaceChildren(...SMS.botoesArquivos((t.resumo || {}).arquivos));
    if (!defAtual) { linhas = []; return desenharDetalhe(); }
    linhas = await SMS.linhasDe(defAtual.tabela, defAtual.id(t));
    if (linhas.some((l) => RX_UNIDADE.test(l.observacao || ""))) await carregarUnidades().catch(() => {});
    versaoLinhas++;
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
    // padrão: só o que foi feito, atualizado ou deu erro; "nada a fazer" fica no próprio botão
    const opcoes = [["", "Feito / erro", linhas.length - (conta.neutra || 0)], ...defAtual.legenda.map(([c, t]) => [c, t, conta[c] || 0])];
    $("#d-filtros").replaceChildren(...opcoes.map(([c, t, n]) => el("button", {
      type: "button", class: filtroCat === c ? "ativa" : "", "aria-pressed": String(filtroCat === c), disabled: !!c && !n,
      onclick: () => { filtroCat = c; desenharDetalhe(); },
    }, c ? el("span", { class: "ponto " + c, "aria-hidden": "true" }) : null, t, el("b", { class: "conta", text: String(n) }))));
  }
  // filtro em cada coluna: lista (quando a coluna tem poucos valores diferentes) ou "contém…" (texto livre).
  // A tabela só é remontada quando as linhas ou as colunas mudam; ao filtrar, troca só o corpo.
  const LISTA_MAX = 25, VAZIO = "\u0000vazio";
  const filtrosDet = {};
  let versaoLinhas = 0, chaveTabDet = "", corpoDet = null, colsDet = [];
  const valorCel = (l, c) => (temValor(l[c.chave]) ? String(l[c.chave]).trim() : VAZIO);
  function passaDet(l) {
    return colsDet.every((c) => {
      const f = filtrosDet[c.chave];
      if (!f) return true;
      if (c._lista) return valorCel(l, c) === f;
      return norm(l[c.chave]).includes(norm(f));
    });
  }
  function montarTabelaDet(caixa) {
    const ths = colsDet.map((c) => {
      const conta = {};
      for (const l of linhas) { const v = valorCel(l, c); conta[v] = (conta[v] || 0) + 1; }
      const valores = Object.keys(conta);
      c._lista = c.chave !== "nome" && valores.length <= LISTA_MAX && valores.length < Math.max(linhas.length, 2);
      const rotulo = "Filtrar " + c.titulo.toLowerCase();
      let campo;
      if (c._lista) {
        valores.sort((a, b) => (a === VAZIO) - (b === VAZIO) || a.localeCompare(b, "pt-BR", { numeric: true }));
        campo = el("select", { "aria-label": rotulo }, el("option", { value: "", text: "Todos" }),
          ...valores.map((v) => el("option", { value: v, text: `${v === VAZIO ? "(em branco)" : v} (${conta[v]})` })));
        if (filtrosDet[c.chave] && !conta[filtrosDet[c.chave]]) delete filtrosDet[c.chave];
      } else {
        campo = el("input", { type: "text", placeholder: "Contém…", "aria-label": rotulo });
      }
      campo.value = filtrosDet[c.chave] || "";
      campo.classList.add("filtro-col");
      campo.dataset.chave = c.chave;
      campo.addEventListener(c._lista ? "change" : "input", () => { filtrosDet[c.chave] = campo.value; desenharDetalhe(); });
      return el("th", { scope: "col" }, el("span", { class: "th-titulo", text: c.titulo }), campo);
    });
    for (const k of Object.keys(filtrosDet)) if (!colsDet.some((c) => c.chave === k)) delete filtrosDet[k];
    corpoDet = el("tbody");
    caixa.replaceChildren(el("table", { class: "com-filtros" }, el("thead", {}, el("tr", {}, ...ths)), corpoDet));
  }
  function desenharDetalhe() {
    const caixa = $("#tab-detalhe");
    $("#d-ferramentas").hidden = !defAtual;
    if (!defAtual) { chaveTabDet = ""; caixa.replaceChildren(el("div", { class: "vazio", text: "Esta tarefa não tem tabela de resultado." })); return; }
    desenharFiltros();
    if (!linhas.length) { chaveTabDet = ""; caixa.replaceChildren(el("div", { class: "vazio", text: "Nada para mostrar." })); return; }
    const cols = colunasDetalhe();
    const chave = versaoLinhas + "|" + cols.map((c) => c.chave).join(",");
    if (chave !== chaveTabDet) { colsDet = cols; montarTabelaDet(caixa); chaveTabDet = chave; }
    const txt = norm($("#d-filtro").value);
    const vis = linhas
      .filter((l) => (filtroCat ? defAtual.classe(l) === filtroCat : defAtual.classe(l) !== "neutra")
        && (!txt || norm(defAtual.colunas.map((c) => l[c.chave]).join(" ")).includes(txt))
        && passaDet(l))
      .sort((a, b) => (PRIORIDADE[defAtual.classe(a)] ?? 9) - (PRIORIDADE[defAtual.classe(b)] ?? 9));
    const ativos = colsDet.filter((c) => filtrosDet[c.chave]).length;
    for (const campo of caixa.querySelectorAll(".filtro-col")) campo.classList.toggle("ativo", !!filtrosDet[campo.dataset.chave]);
    $("#d-conta").textContent = `${vis.length} de ${linhas.length}`;
    $("#d-limpar").hidden = !ativos;
    if (!vis.length) {
      const nadaFeito = !filtroCat && !txt && !ativos;
      const aviso = nadaFeito ? "Nada foi feito nem deu erro: tudo já estava em dia. Veja em “" + ((defAtual.legenda.find(([c]) => c === "neutra") || [])[1] || "Nada a fazer") + "”." : "Nenhuma linha com esses filtros.";
      corpoDet.replaceChildren(el("tr", {}, el("td", { colspan: String(colsDet.length) }, el("div", { class: "vazio", text: aviso }))));
      return;
    }
    corpoDet.replaceChildren(...vis.map((l) => {
      const tr = el("tr", { class: defAtual.classe(l) || "" });
      for (const c of colsDet) {
        const v = c.fmt ? c.fmt(l, tr) : l[c.chave];
        let cont = v instanceof Node ? v : (v === null || v === undefined ? "" : String(v));
        if (c.chave === "observacao" && RX_UNIDADE.test(l.observacao || "")) cont = el("div", { class: "obs-unidade" }, cont, botaoUnidade(l));
        tr.append(el("td", { class: [c.num ? "num" : (c.nw ? "nw" : ""), c.classe || ""].join(" ").trim() }, cont));
      }
      return tr;
    }));
  }

  // ------------------------------------------------------------------ unidade escolhida (erro "unidade ... não serve")
  // O SMS escolhe a unidade do VLP para o colaborador; na próxima rodada o robô usa essa unidade quando a do
  // cadastro não serve (configuração "unidade_escolhida"; a lista vem do robô em "unidades_vlp").
  const RX_UNIDADE = /unidade '.*' não serve/i;
  const chaveNome = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toUpperCase();
  let unidadesVlp = [], escolhidas = {}, unidadesEm = "";
  async function carregarUnidades() {
    const { data } = await sb.from("configuracoes").select("chave,valor").in("chave", ["unidade_escolhida", "unidades_vlp"]);
    const v = Object.fromEntries((data || []).map((c) => [c.chave, c.valor || {}]));
    escolhidas = v.unidade_escolhida || {};
    unidadesVlp = (v.unidades_vlp && v.unidades_vlp.lista) || [];
    unidadesEm = (v.unidades_vlp && v.unidades_vlp.em) || "";
    return v;
  }
  function botaoUnidade(l) {
    const esc = escolhidas[chaveNome(l.nome)];
    return el("button", { class: "bt pequeno linha", type: "button", "data-pode": "acompanhamento.tratar",
      onclick: () => escolherUnidade(l) }, SMS.icone("editar"), esc ? `Unidade escolhida: ${esc.nome} (trocar)` : "Escolher unidade");
  }
  async function escolherUnidade(l) {
    const cfg = await carregarUnidades();
    if (!("unidade_escolhida" in cfg)) return SMS.avisar("Reinicie o robô uma vez para liberar a escolha de unidade.", "erro");
    if (!unidadesVlp.length) return SMS.avisar("A lista de unidades do VLP ainda não chegou: o robô envia na próxima vez que entrar no VLP.", "erro");
    const chave = chaveNome(l.nome), atual = escolhidas[chave];
    const id = "dlg-un-" + Date.now();
    const lista = el("datalist", { id: id + "-l" }, ...unidadesVlp.map((u) => el("option", { value: u.nome })));
    const campo = el("input", { type: "text", list: id + "-l", id: id + "-c", autocomplete: "off", placeholder: "Digite parte do nome da unidade…", value: atual ? atual.nome : "" });
    const erro = el("p", { class: "dica erro", hidden: true });
    const btVoltar = el("button", { class: "bt linha", type: "button", text: "Voltar" });
    const btTirar = atual ? el("button", { class: "bt linha perigo", type: "button", text: "Tirar a escolha" }) : null;
    const btOk = el("button", { class: "bt primario", type: "button" }, SMS.icone("salvar"), "Salvar");
    const dlg = el("dialog", { class: "dialogo", "aria-modal": "true", "aria-labelledby": id + "-t" },
      el("h2", { id: id + "-t", text: "Unidade para " + l.nome }),
      el("div", { class: "dialogo-corpo" },
        el("p", { text: l.observacao || "" }),
        el("label", { for: id + "-c", text: "Unidade do VLP" }), campo, lista, erro,
        el("p", { class: "dica", text: "Na próxima rodada, se a unidade do cadastro não servir, o robô usa esta para "
          + "criar a solicitação deste colaborador." + (unidadesEm ? ` Lista do VLP de ${SMS.dataHora(unidadesEm)}.` : "") })),
      el("div", { class: "dialogo-botoes" }, btVoltar, btTirar, btOk));
    document.body.append(dlg);
    const fechar = () => { if (dlg.open) dlg.close(); dlg.remove(); };
    btVoltar.addEventListener("click", fechar);
    dlg.addEventListener("cancel", (e) => { e.preventDefault(); fechar(); });
    const gravar = async (nova) => {
      const { data } = await sb.from("configuracoes").select("valor").eq("chave", "unidade_escolhida").maybeSingle();
      const valor = { ...((data && data.valor) || {}) };
      if (nova) {
        const s = await SMS.sessao();
        valor[chave] = { cod: nova.cod, nome: nova.nome, por: s && s.user ? s.user.email : "", em: new Date().toISOString() };
      } else delete valor[chave];
      const { data: gravou, error } = await sb.from("configuracoes").update({ valor }).eq("chave", "unidade_escolhida").select("chave");
      if (error || !(gravou && gravou.length)) return SMS.avisar("Não consegui gravar" + (error ? ": " + error.message : " (sem permissão)."), "erro");
      escolhidas = valor;
      fechar();
      SMS.avisar(nova ? `${l.nome}: o robô vai usar a unidade ${nova.nome} na próxima rodada.` : `${l.nome}: escolha de unidade retirada.`, "ok");
      chaveTabDet = "";
      desenharDetalhe();
    };
    btOk.addEventListener("click", () => {
      const u = unidadesVlp.find((x) => chaveNome(x.nome) === chaveNome(campo.value));
      if (!u) { erro.textContent = "Escolha uma unidade da lista do VLP."; erro.hidden = false; campo.focus(); return; }
      gravar(u);
    });
    if (btTirar) btTirar.addEventListener("click", () => gravar(null));
    dlg.showModal();
    campo.focus();
  }
  function limparFiltrosDet() {
    for (const k of Object.keys(filtrosDet)) delete filtrosDet[k];
    for (const campo of $("#tab-detalhe").querySelectorAll(".filtro-col")) campo.value = "";
    desenharDetalhe();
  }

  // ------------------------------------------------------------------ não leram a mensagem do app (aviso para o SMS tratar)
  // Quem tem a permissão "Marcar Tratado" (Acompanhamento) marca; os outros só veem.
  const DIAS_SEM_LER = 2;
  function dataBr(txt) {           // "30/11/2026 09:02" -> Date
    const m = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/.exec(txt || "");
    return m ? new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)) : null;
  }
  async function carregarNaoLeram() {
    // última conferência de leitura (tarefa diária Prazo REEF) que terminou
    const [{ data: ts }, { data: cfg }] = await Promise.all([
      sb.from("tarefas").select("id,terminado_em").eq("sistema", "reef").eq("acao", "cobrar")
        .eq("status", "concluida").order("criado_em", { ascending: false }).limit(1),
      sb.from("configuracoes").select("valor").eq("chave", "msg_tratados").maybeSingle(),
    ]);
    const tarefa = ts && ts[0];
    const caixa = $("#nao-leram");
    if (!tarefa) { caixa.hidden = true; return; }
    const linhas = await SMS.linhasDe("reef_mensagens", tarefa.id);
    const tratados = (cfg && cfg.valor) || {};
    const agora = new Date();
    const pendentes = linhas.filter((l) => {
      if (l.status === "Lida" || l.status === "Não está na mensagem") return false;
      const env = dataBr(l.enviada_em);
      if (!env || (agora - env) / 86400000 < DIAS_SEM_LER) return false;
      return !tratados[`${l.mensagem_id}|${l.nome}`];
    }).map((l) => ({ ...l, dias: Math.floor((agora - dataBr(l.enviada_em)) / 86400000) }))
      .sort((a, b) => b.dias - a.dias || a.nome.localeCompare(b.nome));
    caixa.hidden = !pendentes.length;
    $("#nao-leram-qtd").textContent = pendentes.length ? `${pendentes.length}` : "";
    $("#nao-leram-info").textContent = `Conferido em ${SMS.dataHora(tarefa.terminado_em)}.`;
    SMS.tabela($("#tab-nao-leram"), [
      { chave: "nome", titulo: "Colaborador" },
      { chave: "status", titulo: "Situação", nw: true },
      { chave: "dias", titulo: "Dias sem ler", num: true },
      { chave: "curso", titulo: "Curso", nw: true },
      { chave: "solicitacao", titulo: "Solicitação", nw: true },
      { chave: "mensagem", titulo: "Mensagem" },
      { chave: "enviada_em", titulo: "Enviada em", nw: true },
      { chave: "matricula", titulo: "Matrícula", nw: true },
      { chave: "x", titulo: "", fmt: (l) => el("button", { class: "bt pequeno linha", type: "button", "data-pode": "acompanhamento.tratar", onclick: () => marcarTratado(l) },
        SMS.icone("salvar"), "Tratado") },
    ], pendentes, (l) => (l.status === "Não lida" ? "atencao" : "erro"));
  }
  async function marcarTratado(l) {
    const { data } = await sb.from("configuracoes").select("valor").eq("chave", "msg_tratados").maybeSingle();
    if (!data) return SMS.avisar("Ligue o robô uma vez (ou rode o 04_prazo_mensagens.sql) para poder marcar como tratado.", "erro");
    const s = await SMS.sessao();
    const valor = { ...(data.valor || {}), [`${l.mensagem_id}|${l.nome}`]: { por: s && s.user ? s.user.email : "", em: new Date().toISOString() } };
    const { data: gravou, error } = await sb.from("configuracoes").update({ valor }).eq("chave", "msg_tratados").select("chave");
    if (error || !(gravou && gravou.length)) return SMS.avisar("Não consegui marcar" + (error ? ": " + error.message : " (sem permissão)."), "erro");
    SMS.avisar(`${l.nome}: marcado como tratado.`, "ok");
    carregarNaoLeram();
  }

  // ------------------------------------------------------------------ início
  async function iniciar() {
    if (!(await SMS.iniciarPagina("acompanhamento"))) return;
    quadroAgora = SMS.QuadroTarefa($("#agora"), { resumo: chips, aoTerminar: () => setTimeout(contarFila, 1000) });
    quadroDetalhe = SMS.QuadroTarefa($("#detalhe-quadro"), { resumo: chips, aoTerminar: carregarLinhas, semLog: true });
    const dia = SMS.linhaDoDia($("#linha-dia"));
    SMS.vigiarRobo((info) => { if (info.r && info.r.tarefa) seguirAgora(info.r.tarefa); });
    contaHist = $("#hist-conta");
    limparHist = $("#hist-limpar");
    limparHist.addEventListener("click", limparFiltrosHist);
    montarTabelaHist();
    $("#d-filtro").addEventListener("input", desenharDetalhe);
    $("#d-limpar").addEventListener("click", limparFiltrosDet);
    await carregarHistorico();
    contarFila();
    carregarNaoLeram();
    setInterval(carregarNaoLeram, 300000);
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

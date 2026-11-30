/* SMS Web – Automação de Treinamentos (automacao.html) */
(function () {
  "use strict";
  const { sb, el, $, avisar } = SMS;
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const GRAVOU = /^(Atualizada para Apto|Criada como Apto|Apto Parcial \(declaração anexada)/;

  let quadro, registros = [];

  const classeReg = (l) => {
    const a = l.acao || "";
    if (a === "ERRO") return "erro";
    if (GRAVOU.test(a)) return "ok";
    if (/^(Pendente|Conferir|Não encontrado|Desligado)/.test(a)) return "atencao";
    return "neutra";
  };

  function desenhar() {
    const txt = norm($("#filtro").value);
    const f = $("#filtro-acao").value;
    const linhas = registros.filter((l) => (f === "todos" || classeReg(l) === f)
      && (!txt || norm([l.nome, l.curso, l.acao, l.origem, l.observacao, l.unidade].join(" ")).includes(txt)));
    SMS.tabela($("#tab-reg"), [{ chave: "origem", titulo: "Origem" }, { chave: "nome", titulo: "Colaborador" }, { chave: "curso", titulo: "Curso", nw: true },
      { chave: "data_curso", titulo: "Data curso", nw: true }, { chave: "acao", titulo: "Ação" }, { chave: "solicitacao", titulo: "Solicitação", nw: true },
      { chave: "unidade", titulo: "Unidade" }, { chave: "observacao", titulo: "Observação" }], linhas, classeReg);
  }

  function chips(t) {
    const r = t.resumo || {};
    return [["Período", r.periodo || "—"], ["Origens", r.origens || "—"], ["Modo", r.conferir ? "só conferir" : "gravar no VLP", r.conferir ? "" : "atencao"],
      ["Linhas", r.total ?? 0], ["Gravados no VLP", r.gravados ?? 0, r.gravados ? "ok" : ""], ["Pendentes", r.pendentes ?? 0, r.pendentes ? "atencao" : ""],
      ["Erros", r.erros ?? 0, r.erros ? "erro" : ""]];
  }

  const rotulo = (t) => `${SMS.dataHora(t.criado_em)} – ${t.parametros?.conferir ? "só conferir" : "gravar"}`
    + `${t.automatica ? " (automático)" : ""} – ${SMS.nomeStatus(t.status).toLowerCase()}`;
  async function carregarExecucoes(escolher) {
    const lista = await SMS.listarTarefas("automacao", "executar", 25);
    const sel = $("#sel-exec");
    sel.replaceChildren(...lista.map((t) => el("option", { value: t.id, text: rotulo(t) })));
    if (!lista.length) { sel.append(el("option", { value: "", text: "Nenhuma execução ainda" })); registros = []; return desenhar(); }
    const alvo = lista.find((t) => t.id === escolher) || lista[0];
    sel.value = alvo.id;
    registros = [];
    desenhar();
    $("#arq-exec").replaceChildren();
    quadro.seguir(alvo);
  }

  async function iniciarExec() {
    const ini = $("#ini").value, fim = $("#fim").value;
    if (!ini || !fim) return avisar("Preencha o período.", "erro");
    if (ini > fim) return avisar("A data inicial é maior que a final.", "erro");
    const kemis = $("#o-kemis").checked, asurre = $("#o-asurre").checked, sharepoint = $("#o-sp").checked;
    if (!kemis && !asurre && !sharepoint) return avisar("Marque pelo menos uma origem.", "erro");
    const conferir = $("#conferir").checked;
    if (!conferir) {
      const origens = [kemis && "Kemis", asurre && "Asurre", sharepoint && "SharePoint"].filter(Boolean).join(", ");
      if (!(await SMS.confirmar({
        titulo: "Gravar no VLP?",
        texto: "O robô vai gravar no VLP o que encontrar: criar solicitações e marcar Apto.",
        detalhes: [["Origens", origens], ["Cursos de", `${ini.split("-").reverse().join("/")} a ${fim.split("-").reverse().join("/")}`]],
        nota: "Para ver o resultado sem gravar nada, marque \"Só conferir\" antes.",
        confirmar: "Gravar no VLP",
      }))) return;
    }
    const nomes = $("#nomes").value.split("\n").map((s) => s.trim()).filter(Boolean);
    const t = await SMS.criarTarefa("automacao", "executar", { ini, fim, kemis, asurre, sharepoint, conferir, nomes });
    await carregarExecucoes(t.id);
  }

  // (o automático agora fica no Painel: Iniciar / Parar e Configurações do automático)

  // ------------------------------------------------------------------ anexar certificados / declarações
  const CURSOS_ARQ = ["CBSP", "CPSO", "CA-EBS", "T-HUET", "NR-12", "NR-11/17", "NR-20/26"];
  const TIPOS_ARQ = ["Certificado", "Declaração"];
  const FORN_ARQ = ["", "WEST GROUP (MACAÉ)", "LIGHTHOUSE", "REEF", "FOX", "AUTORIDADE MARITIMA"];
  const MAX_MB = 15;
  let quadroLer, quadroAnexar, leitura = null, linhasArq = [];
  const DATA_BR = /^\d{2}\/\d{2}\/\d{4}$/;

  function campoTexto(l, chave, rotulo, data) {
    const i = el("input", { type: "text", value: l[chave] || "", "aria-label": rotulo, class: data ? "data" : "",
      placeholder: data ? "dd/mm/aaaa" : "", inputmode: data ? "numeric" : null });
    i.addEventListener("input", () => { l[chave] = i.value.trim(); i.classList.toggle("invalido", !!(data && l[chave] && !DATA_BR.test(l[chave]))); });
    if (data && l[chave] && !DATA_BR.test(l[chave])) i.classList.add("invalido");
    return i;
  }
  function campoLista(l, chave, rotulo, opcoes) {
    const s = el("select", { "aria-label": rotulo }, ...opcoes.map((o) => el("option", { value: o, text: o || "—" })));
    if (l[chave] && !opcoes.includes(l[chave])) s.append(el("option", { value: l[chave], text: l[chave] }));
    s.value = l[chave] || "";
    s.addEventListener("change", () => { l[chave] = s.value; });
    return s;
  }
  function desenharArq() {
    $("#conferir-arq").hidden = !linhasArq.length;
    SMS.tabela($("#tab-arq"), [
      { chave: "arquivo", titulo: "Arquivo" },
      { chave: "nome", titulo: "Colaborador", fmt: (l) => campoTexto(l, "nome", "Colaborador") },
      { chave: "curso", titulo: "Curso", fmt: (l) => campoLista(l, "curso", "Curso", ["", ...CURSOS_ARQ]) },
      { chave: "tipo", titulo: "Tipo", fmt: (l) => campoLista(l, "tipo", "Tipo", TIPOS_ARQ) },
      { chave: "ini", titulo: "Início", fmt: (l) => campoTexto(l, "ini", "Início", true) },
      { chave: "fim", titulo: "Fim", fmt: (l) => campoTexto(l, "fim", "Fim", true) },
      { chave: "validade", titulo: "Validade", fmt: (l) => campoTexto(l, "validade", "Validade", true) },
      { chave: "emissao", titulo: "Data decl.", fmt: (l) => campoTexto(l, "emissao", "Data da declaração", true) },
      { chave: "forn", titulo: "Fornecedor", fmt: (l) => campoLista(l, "forn", "Fornecedor", FORN_ARQ) },
      { chave: "leitura", titulo: "Leitura" },
      { chave: "x", titulo: "", fmt: (l) => el("button", { class: "bt pequeno linha", type: "button", text: "Tirar",
        onclick: () => { linhasArq = linhasArq.filter((x) => x !== l); desenharArq(); } }) },
    ], linhasArq, (l) => (l.leitura ? "atencao" : ""));
  }

  async function enviarLer() {
    const arqs = [...$("#arq-pdfs").files];
    if (!arqs.length) return avisar("Escolha os PDFs primeiro.", "erro");
    const ruins = arqs.filter((f) => !/\.pdf$/i.test(f.name) || f.size > MAX_MB * 1048576);
    if (ruins.length) return avisar(`Só PDF de até ${MAX_MB} MB: ${ruins.map((f) => f.name).join(", ")}`, "erro");
    const bt = $("#bt-ler");
    bt.disabled = true;
    try {
      const lote = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
      const enviados = [];
      for (const [n, f] of arqs.entries()) {
        $("#arq-info").textContent = `Enviando ${n + 1} de ${arqs.length}: ${f.name}`;
        const seguro = f.name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\- ]+/g, "_").replace(/\s+/g, "_");
        const caminho = `entrada/${lote}/${String(n + 1).padStart(3, "0")}_${seguro}`;
        const { error } = await sb.storage.from("arquivos").upload(caminho, f, { contentType: "application/pdf", upsert: false });
        if (error) throw new Error(`${f.name}: ${error.message}`);
        enviados.push({ caminho, nome: f.name });
      }
      $("#arq-info").textContent = "";
      linhasArq = [];
      desenharArq();
      const t = await SMS.criarTarefa("automacao", "ler_arquivos", { arquivos: enviados });
      $("#arq-pdfs").value = "";
      quadroLer.seguir(t);
    } catch (e) {
      $("#arq-info").textContent = "";
      avisar("Não consegui enviar os PDFs: " + e.message + " (rode o 05_anexar_arquivos.sql no Supabase se ainda não rodou).", "erro");
    } finally {
      bt.disabled = false;
    }
  }

  async function enviarVlp() {
    if (!linhasArq.length) return avisar("Não há linhas para enviar.", "erro");
    const falta = linhasArq.filter((l) => !(l.nome && l.curso && l.ini && l.fim));
    if (falta.length) return avisar("Preencha Colaborador, Curso, Início e Fim em: " + falta.map((l) => l.arquivo).join(", "), "erro");
    const datas = linhasArq.filter((l) => ["ini", "fim", "validade", "emissao"].some((k) => l[k] && !DATA_BR.test(l[k])));
    if (datas.length) return avisar("Data fora do formato dd/mm/aaaa em: " + datas.map((l) => l.arquivo).join(", "), "erro");
    const decl = linhasArq.filter((l) => l.tipo === "Declaração" && !["CBSP", "CPSO"].includes(l.curso));
    if (decl.length) return avisar("Declaração (Apto Parcial) só existe para CBSP e CPSO: " + decl.map((l) => l.arquivo).join(", "), "erro");
    const conferir = $("#arq-conferir").checked;
    if (!conferir && !(await SMS.confirmar({
      titulo: "Gravar no VLP?",
      texto: `O robô vai anexar ${linhasArq.length} arquivo(s) no VLP: certificado → Apto, declaração → Apto Parcial.`,
      nota: "Para ver o resultado sem gravar nada, marque \"Só conferir\" antes.",
      confirmar: "Gravar no VLP",
    }))) return;
    const itens = linhasArq.map(({ arquivo, caminho, nome, curso, tipo, ini, fim, validade, emissao, forn }) =>
      ({ arquivo, caminho, nome, curso, tipo, ini, fim, validade, emissao, forn }));
    const t = await SMS.criarTarefa("automacao", "anexar", { itens, conferir, leitura_id: leitura && leitura.id });
    $("#tab-anexar").hidden = true;
    $("#arq-anexar").replaceChildren();
    quadroAnexar.seguir(t);
  }

  function chipsLer(t) {
    const r = t.resumo || {};
    return [["PDFs", r.total ?? 0], ["Para conferir", r.conferir_leitura ?? 0, r.conferir_leitura ? "atencao" : "ok"]];
  }

  async function iniciarAnexar() {
    quadroLer = SMS.QuadroTarefa($("#quadro-ler"), {
      resumo: chipsLer,
      aoTerminar: (t) => {
        leitura = t;
        linhasArq = t.status === "concluida" ? ((t.resumo || {}).itens || []).map((x) => ({ ...x })) : [];
        desenharArq();
      },
    });
    quadroAnexar = SMS.QuadroTarefa($("#quadro-anexar"), {
      resumo: chips,
      aoTerminar: async (t) => {
        $("#arq-anexar").replaceChildren(...SMS.botoesArquivos(t.resumo?.arquivos));
        const regs = await SMS.linhasDe("automacao_registros", t.id);
        $("#tab-anexar").hidden = !regs.length;
        SMS.tabela($("#tab-anexar"), [{ chave: "nome", titulo: "Colaborador" }, { chave: "curso", titulo: "Curso", nw: true },
          { chave: "data_curso", titulo: "Data curso", nw: true }, { chave: "acao", titulo: "Ação" }, { chave: "solicitacao", titulo: "Solicitação", nw: true },
          { chave: "observacao", titulo: "Observação" }], regs, classeReg);
      },
    });
    $("#bt-ler").addEventListener("click", enviarLer);
    $("#bt-anexar").addEventListener("click", enviarVlp);
    // volta para a última leitura/envio (ex.: a página foi recarregada enquanto o robô lia)
    const [ultLer] = await SMS.listarTarefas("automacao", "ler_arquivos", 1);
    const [ultAnexar] = await SMS.listarTarefas("automacao", "anexar", 1);
    if (ultLer && !(ultAnexar && ultAnexar.parametros?.leitura_id === ultLer.id && !ultAnexar.parametros?.conferir)) quadroLer.seguir(ultLer);
    if (ultAnexar) quadroAnexar.seguir(ultAnexar);
  }

  async function iniciar() {
    if (!(await SMS.iniciarPagina("automacao"))) return;
    const hoje = new Date();
    const primMesAnt = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
    $("#ini").value = SMS.isoLocal(primMesAnt);
    $("#fim").value = SMS.isoLocal(hoje);
    quadro = SMS.QuadroTarefa($("#quadro"), {
      resumo: chips,
      aoTerminar: async (t) => {
        const o = $(`#sel-exec option[value="${t.id}"]`);
        if (o) o.textContent = rotulo(t);
        $("#arq-exec").replaceChildren(...SMS.botoesArquivos(t.resumo?.arquivos));
        registros = await SMS.linhasDe("automacao_registros", t.id);
        desenhar();
      },
    });
    $("#bt-iniciar").addEventListener("click", iniciarExec);
    $("#sel-exec").addEventListener("change", (e) => carregarExecucoes(e.target.value));
    $("#filtro").addEventListener("input", desenhar);
    $("#filtro-acao").addEventListener("change", desenhar);
    await carregarExecucoes();
    await iniciarAnexar();
  }

  iniciar();
})();

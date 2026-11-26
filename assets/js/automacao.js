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
      if (!confirm(`Vou GRAVAR no VLP o que encontrar (${origens}, cursos de ${ini.split("-").reverse().join("/")} a ${fim.split("-").reverse().join("/")}): `
        + "criar solicitações e marcar Apto.\n\nDica: marque \"Só conferir\" antes para ver o resultado sem gravar nada.\n\nContinuar e gravar no VLP?")) return;
    }
    const nomes = $("#nomes").value.split("\n").map((s) => s.trim()).filter(Boolean);
    const t = await SMS.criarTarefa("automacao", "executar", { ini, fim, kemis, asurre, sharepoint, conferir, nomes });
    await carregarExecucoes(t.id);
  }

  async function carregarAuto() {
    const c = await SMS.lerConfig("automacao_auto");
    const v = c.valor || {};
    $("#a-ligado").checked = !!v.ligado;
    $("#a-min").value = v.minutos || 30;
    $("#a-dias").value = v.dias || 30;
    $("#a-kemis").checked = v.kemis !== false;
    $("#a-asurre").checked = v.asurre !== false;
    $("#a-sp").checked = v.sharepoint !== false;
    const { data } = await sb.from("tarefas").select("criado_em,status").eq("sistema", "automacao").eq("automatica", true)
      .order("criado_em", { ascending: false }).limit(1);
    const ult = data && data[0];
    $("#a-info").textContent = (c.atualizado_por ? `Alterado por ${c.atualizado_por} em ${SMS.dataHora(c.atualizado_em)}. ` : "")
      + (ult ? `Última rodada automática: ${SMS.dataHora(ult.criado_em)} (${SMS.nomeStatus(ult.status).toLowerCase()}).` : "");
  }

  async function salvarAuto() {
    const kemis = $("#a-kemis").checked, asurre = $("#a-asurre").checked, sharepoint = $("#a-sp").checked;
    if ($("#a-ligado").checked && !kemis && !asurre && !sharepoint) return avisar("Marque pelo menos uma origem.", "erro");
    const valor = {
      ligado: $("#a-ligado").checked,
      minutos: Math.min(Math.max(parseInt($("#a-min").value, 10) || 30, 10), 720),
      dias: Math.min(Math.max(parseInt($("#a-dias").value, 10) || 30, 1), 365),
      kemis, asurre, sharepoint,
    };
    if (await SMS.salvarConfig("automacao_auto", valor)) carregarAuto();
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
    SMS.abas($("#abas"), [["rodar", "Buscar e lançar"], ["auto", "Automático"]]);
    $("#bt-iniciar").addEventListener("click", iniciarExec);
    $("#sel-exec").addEventListener("change", (e) => carregarExecucoes(e.target.value));
    $("#filtro").addEventListener("input", desenhar);
    $("#filtro-acao").addEventListener("change", desenhar);
    $("#bt-auto").addEventListener("click", salvarAuto);
    await carregarExecucoes();
    carregarAuto();
  }

  iniciar();
})();

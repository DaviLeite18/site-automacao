/* SMS Web – Automação de Treinamentos (automacao.html) */
(function () {
  "use strict";
  const { sb, el, $, avisar } = SMS;
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const GRAVOU = /^(Atualizada para Apto|Criada como Apto|Apto Parcial \(declaração anexada|Criada Em andamento)/;

  let quadro, registros = [];

  const classeReg = (l) => {
    const a = l.acao || "";
    if (a === "ERRO") return "erro";
    if (GRAVOU.test(a)) return "ok";
    if (/^(Pendente|Conferir|Não encontrado|Desligado|Criaria|Passaria|Atualizaria)/.test(a)) return "atencao";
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

  // (anexar certificados e declarações agora tem a tela própria: certificados.html)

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
  }

  iniciar();
})();

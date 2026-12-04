/* SMS Web – Agendamento REEF (reef.html) */
(function () {
  "use strict";
  const { sb, el, $, avisar } = SMS;
  const CURSOS = ["NR-12", "NR-20/26", "NR-11/17"];
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

  let buscaSel = null;          // tarefa (busca) escolhida
  let colabs = [];              // linhas de reef_colaboradores da busca
  const mudancas = new Map();   // nome -> "Incluído" | "Retirado"
  let certs = [];
  let quadroBusca, quadroEnviar, quadroKemis;

  function marcasCursos(alvo, marcados, prefixo) {
    $(alvo).replaceChildren(...CURSOS.map((c) => el("label", { class: "marca-opcao" },
      el("input", { type: "checkbox", value: c, checked: (marcados || CURSOS).includes(c), id: prefixo + c }), c)));
  }
  const cursosMarcados = (alvo) => [...document.querySelectorAll(alvo + " input:checked")].map((i) => i.value);

  // ================================================================== 1. busca
  function chipsBusca(t) {
    const r = t.resumo || {};
    if (t.acao === "regerar") return [["Formulário gerado de novo", `${r.no_formulario ?? "?"} pessoas`, "ok"], ["Mudanças", r.alterados ?? 0]];
    return [["No relatório", r.total ?? "?"], ["No formulário", r.no_formulario ?? "?", "ok"], ["Retirados", r.retirados ?? "?"],
      ["Com observação", r.com_obs ?? 0, r.com_obs ? "atencao" : ""]].concat(r.aviso ? [["Aviso", r.aviso, "atencao"]] : []);
  }

  async function carregarBuscas(escolher) {
    const lista = (await SMS.listarTarefas("reef", "buscar", 20)).filter((t) => t.status === "concluida");
    const sel = $("#sel-busca");
    sel.replaceChildren(...lista.map((t) => el("option", { value: t.id,
      text: `${SMS.dataHora(t.criado_em)} – ${t.resumo?.no_formulario ?? "?"} no formulário${t.automatica ? " (automática)" : ""}` })));
    if (!lista.length) {
      sel.append(el("option", { value: "", text: "Nenhuma busca concluída ainda" }));
      return mostrarBusca(null);
    }
    const alvo = lista.find((t) => t.id === escolher) || lista[0];
    sel.value = alvo.id;
    mostrarBusca(alvo);
  }

  async function mostrarBusca(t) {
    buscaSel = t;
    mudancas.clear();
    $("#arq-busca").replaceChildren(...(t ? SMS.botoesArquivos(t.resumo?.arquivos) : []));
    $("#chips-busca").replaceChildren(...(t ? chipsBusca(t).map(([k, v, c]) => el("span", { class: "chip " + (c || "") }, k + ": ", el("b", { text: String(v) }))) : []));
    colabs = t ? await SMS.linhasDe("reef_colaboradores", t.id) : [];
    desenharColabs();
    mostrarBuscaEnvio();
  }

  const statusEfetivo = (l) => mudancas.get(l.nome) || l.status;

  function desenharColabs() {
    const txt = norm($("#filtro-texto").value);
    const f = $("#filtro-status").value;
    const linhas = colabs.filter((l) => {
      const st = statusEfetivo(l);
      if (f === "inc" && st !== "Incluído") return false;
      if (f === "ret" && st === "Incluído") return false;
      if (f === "obs" && !l.obs) return false;
      return !txt || norm([l.nome, l.funcao, l.unidade, l.cursos, l.motivo, l.obs].join(" ")).includes(txt);
    });
    SMS.tabela($("#tab-colab"), [
      { titulo: "Form.", fmt: (l) => el("label", { class: "marcador-celula" }, el("input", { type: "checkbox", checked: statusEfetivo(l) === "Incluído", "aria-label": "No formulário: " + l.nome,
        onchange: (e) => { const novo = e.target.checked ? "Incluído" : "Retirado"; if (novo === l.status) mudancas.delete(l.nome); else mudancas.set(l.nome, novo); desenharColabs(); } })) },
      { chave: "nome", titulo: "Colaborador" }, { chave: "funcao", titulo: "Função" }, { chave: "cursos", titulo: "Curso(s)", nw: true },
      { chave: "vencimentos", titulo: "Vencimento", nw: true }, { chave: "dias_min", titulo: "Dias", num: true },
      { chave: "unidade", titulo: "Unidade (CC)" }, { chave: "situacao_emb", titulo: "Situação de embarque" },
      { titulo: "Status", fmt: (l) => statusEfetivo(l) + (mudancas.has(l.nome) ? " (mudou)" : "") },
      { chave: "motivo", titulo: "Motivo" }, { chave: "obs", titulo: "Observação" },
    ], linhas, (l) => (statusEfetivo(l) === "Incluído" ? (l.obs ? "atencao" : "ok") : "neutra") + (mudancas.has(l.nome) ? " mudou" : ""));
    $("#bt-aplicar").disabled = !mudancas.size;
    $("#bt-aplicar").textContent = mudancas.size ? `Aplicar mudanças (${mudancas.size})` : "Aplicar mudanças";
    $("#bt-desfazer").hidden = !mudancas.size;
  }

  async function buscar() {
    const cursos = cursosMarcados("#cursos");
    if (!cursos.length) return avisar("Marque pelo menos um treinamento.", "erro");
    const t = await SMS.criarTarefa("reef", "buscar", { cursos, conferir_kemis: $("#conf-kemis").checked });
    quadroBusca.seguir(t);
  }

  async function aplicar() {
    if (!buscaSel || !mudancas.size) return;
    const retirar = [], incluir = [];
    mudancas.forEach((st, nome) => (st === "Incluído" ? incluir : retirar).push(nome));
    const t = await SMS.criarTarefa("reef", "regerar", { busca_id: buscaSel.id, retirar, incluir });
    quadroBusca.seguir(t);
  }

  // ================================================================== 2. enviar / lançar
  function mostrarBuscaEnvio() {
    const caixa = $("#env-busca");
    const t = buscaSel;
    if (!t) { caixa.className = "aviso erro"; caixa.replaceChildren("Faça uma busca na aba 1 primeiro."); return; }
    const form = (t.resumo?.arquivos || []).filter((a) => /formul/i.test(a.nome));
    caixa.className = "aviso" + (t.resumo?.no_formulario ? " ok" : " erro");
    caixa.replaceChildren(el("span", {}, "Busca de ", el("b", { text: SMS.dataHora(t.criado_em) }), ` – ${t.resumo?.no_formulario ?? 0} pessoa(s) no formulário. `),
      ...SMS.botoesArquivos(form), el("span", { class: "dica", text: " (para usar outra busca, escolha na aba 1)" }));
  }

  async function carregarEmail() {
    const c = (await SMS.lerConfig("reef_email")).valor || {};
    $("#env-para").value = c.para || "";
    $("#env-cc").value = c.cc || "";
    $("#env-assunto").value = c.assunto || "SOLICITAÇÃO DE ACESSO";
    $("#env-mensagem").value = c.mensagem || "";
    $("#env-msgapp").checked = c.msg_app !== false;
    $("#env-remetente").textContent = c.remetente ? `Enviado pelo Gmail de ${c.remetente} (senha de app salva no servidor).` : "";
  }

  async function enviar() {
    if (!buscaSel) return avisar("Faça uma busca primeiro.", "erro");
    if (!buscaSel.resumo?.no_formulario) return avisar("Essa busca não tem ninguém no formulário.", "erro");
    const para = $("#env-para").value.trim();
    if (!para) return avisar("Preencha o destinatário.", "erro");
    const cc = $("#env-cc").value.trim();
    const lancar = $("#env-lancar").checked;
    if (!(await SMS.confirmar({
      titulo: "Enviar o formulário agora?",
      texto: `${buscaSel.resumo.no_formulario} pessoa(s) no formulário.`,
      detalhes: [["Para", para], ["Cc", cc || "(nenhum)"], ["Depois", lancar ? "o robô cria as solicitações \"Em andamento\" no VLP" : "nada no VLP (só o e-mail)"]],
      confirmar: "Enviar e-mail",
    }))) return;
    const valor = { ...((await SMS.lerConfig("reef_email")).valor || {}), para, cc, assunto: $("#env-assunto").value, mensagem: $("#env-mensagem").value, msg_app: $("#env-msgapp").checked };
    await sb.from("configuracoes").update({ valor }).eq("chave", "reef_email");
    const t = await SMS.criarTarefa("reef", "enviar", { busca_id: buscaSel.id, para, cc, assunto: valor.assunto, mensagem: valor.mensagem,
      lancar, msg_app: valor.msg_app });
    $("#tab-lanc").hidden = true;
    quadroEnviar.seguir(t);
  }

  async function lancar(criar) {
    if (!buscaSel) return avisar("Faça uma busca primeiro.", "erro");
    if (criar && !(await SMS.confirmar({
      titulo: "Lançar no VLP sem enviar o e-mail?",
      texto: "Cria agora as solicitações \"Em andamento\" no VLP para quem está no formulário. O e-mail para a REEF NÃO é enviado.",
      confirmar: "Lançar no VLP",
    }))) return;
    const t = await SMS.criarTarefa("reef", "lancar", { busca_id: buscaSel.id, criar, msg_app: criar && $("#env-msgapp").checked });
    $("#tab-lanc").hidden = true;
    quadroEnviar.seguir(t);
  }

  async function mostrarLancamentos(t) {
    const linhas = await SMS.linhasDe("reef_lancamentos", t.id);
    const caixa = $("#tab-lanc");
    caixa.hidden = !linhas.length;
    SMS.tabela(caixa, [{ chave: "nome", titulo: "Colaborador" }, { chave: "curso", titulo: "Curso" }, { chave: "unidade", titulo: "Unidade" },
      { chave: "data_curso", titulo: "Data curso" }, { chave: "situacao", titulo: "Situação" }, { chave: "solicitacao", titulo: "Solicitação" }],
    linhas, (l) => /^ERRO/.test(l.situacao) ? "erro" : /^Criada/.test(l.situacao) ? "ok" : /^A lançar/.test(l.situacao) ? "atencao" : "neutra");
  }

  // ================================================================== 3. Kemis
  const rotuloKemis = (t) => `${SMS.dataHora(t.criado_em)} – ${t.parametros?.gravar ? "conferir e atualizar" : "só conferir"}`
    + `${t.automatica ? " (automático)" : ""} – ${SMS.nomeStatus(t.status).toLowerCase()}`;
  async function carregarKemis(escolher) {
    const lista = await SMS.listarTarefas("reef", "kemis", 20);
    const sel = $("#sel-kemis");
    sel.replaceChildren(...lista.map((t) => el("option", { value: t.id, text: rotuloKemis(t) })));
    if (!lista.length) { sel.append(el("option", { value: "", text: "Nenhuma verificação ainda" })); certs = []; return desenharCerts(); }
    const alvo = lista.find((t) => t.id === escolher) || lista[0];
    sel.value = alvo.id;
    certs = [];
    desenharCerts();
    quadroKemis.seguir(alvo);
  }
  function chipsKemis(t) {
    const r = t.resumo || {};
    return [["Período", r.periodo || "—"], ["Aprovados", r.aprovados ?? 0], ["Atualizados p/ Apto", r.atualizados ?? 0, r.atualizados ? "ok" : ""],
      ["Para atualizar", r.para_atualizar ?? 0, r.para_atualizar ? "atencao" : ""], ["Sem certificado ainda", r.sem_certificado ?? 0],
      ["Erros", r.erros ?? 0, r.erros ? "erro" : ""]];
  }
  const classeCert = (l) => {
    const s = l.situacao || "";
    if (/^ERRO|ainda não emitiu|não achado/i.test(s)) return "erro";
    if (/^A atualizar/.test(s)) return "atencao";
    if (/atualizada para Apto/i.test(s)) return "ok";
    return "neutra";
  };
  function desenharCerts() {
    const txt = norm($("#k-filtro").value);
    const f = $("#k-filtro-sit").value;
    // padrão "feito": esconde quem não precisou de nada (ex.: "Já está Apto")
    const linhas = certs.filter((l) => (f === "todos" || (f === "feito" ? classeCert(l) !== "neutra" : classeCert(l) === f)) && (!txt || norm([l.nome, l.curso, l.curso_kemis, l.situacao].join(" ")).includes(txt)));
    SMS.tabela($("#tab-cert"), [{ chave: "nome", titulo: "Colaborador" }, { chave: "sit_colab", titulo: "Situação do colaborador (VLP)" },
      { chave: "curso", titulo: "Curso", nw: true }, { chave: "curso_kemis", titulo: "Curso (Kemis)" }, { chave: "inicio", titulo: "Início", nw: true },
      { chave: "fim", titulo: "Fim", nw: true }, { chave: "validade", titulo: "Validade", nw: true }, { chave: "gestora", titulo: "Gestora" },
      { chave: "situacao", titulo: "Situação" }, { chave: "solicitacao", titulo: "Solicitação", nw: true }], linhas, classeCert);
  }
  async function pedirKemis(gravar) {
    const ini = $("#k-ini").value, fim = $("#k-fim").value;
    if (!ini || !fim || ini > fim) return avisar("Confira o período.", "erro");
    if (gravar && !(await SMS.confirmar({
      titulo: "Atualizar para Apto no VLP?",
      texto: "Quem tiver certificado novo no Kemis no período passa para Apto no VLP, com o certificado anexado.",
      detalhes: [["Período", `${ini.split("-").reverse().join("/")} a ${fim.split("-").reverse().join("/")}`]],
      confirmar: "Atualizar no VLP",
    }))) return;
    const nomes = $("#k-nomes").value.split(/[\n;]/).map((s) => s.trim()).filter(Boolean);
    const t = await SMS.criarTarefa("reef", "kemis", { gravar, ini, fim, nomes });
    await carregarKemis(t.id);
  }

  // (os automáticos agora ficam no Painel: Iniciar / Parar e Configurações do automático)

  // ================================================================== início
  async function iniciar() {
    if (!(await SMS.iniciarPagina("reef"))) return;
    marcasCursos("#cursos", CURSOS, "c-");
    const hoje = new Date();
    $("#k-fim").value = SMS.isoLocal(hoje);
    $("#k-ini").value = SMS.isoLocal(new Date(hoje.getTime() - 60 * 86400000));

    quadroBusca = SMS.QuadroTarefa($("#quadro-busca"), {
      resumo: chipsBusca,
      aoTerminar: (t) => carregarBuscas(t.acao === "regerar" ? t.parametros.busca_id : t.id),
    });
    quadroEnviar = SMS.QuadroTarefa($("#quadro-enviar"), {
      resumo: (t) => {
        const r = t.resumo || {};
        const c = [];
        if (r.enviado_para) c.push(["E-mail enviado para", r.enviado_para.join(", "), "ok"]);
        if (r.itens !== undefined) c.push(["Itens", r.itens], [r.criar === false ? "Para lançar" : "Criadas no VLP", r.criar === false ? r.a_lancar : r.criadas, "ok"]);
        if (r.erros) c.push(["Erros", r.erros, "erro"]);
        if (r.msg_app) c.push(["App", r.msg_app]);
        return c;
      },
      aoTerminar: mostrarLancamentos,
    });
    quadroKemis = SMS.QuadroTarefa($("#quadro-kemis"), {
      resumo: chipsKemis,
      aoTerminar: async (t) => {
        const o = $(`#sel-kemis option[value="${t.id}"]`);
        if (o) o.textContent = rotuloKemis(t);
        certs = await SMS.linhasDe("reef_certificados", t.id);
        desenharCerts();
      },
    });

    SMS.abas($("#abas"), [["buscar", "1  Buscar no VLP"], ["enviar", "2  Enviar e-mail"], ["kemis", "3  Certificados (Kemis)"]]);
    $("#bt-buscar").addEventListener("click", buscar);
    $("#sel-busca").addEventListener("change", async (e) => {
      const { data } = await sb.from("tarefas").select("*").eq("id", e.target.value).single();
      mostrarBusca(data);
    });
    $("#filtro-texto").addEventListener("input", desenharColabs);
    $("#filtro-status").addEventListener("change", desenharColabs);
    $("#bt-aplicar").addEventListener("click", aplicar);
    $("#bt-desfazer").addEventListener("click", () => { mudancas.clear(); desenharColabs(); });
    $("#bt-enviar").addEventListener("click", enviar);
    $("#bt-conferir-lanc").addEventListener("click", () => lancar(false));
    $("#bt-lancar").addEventListener("click", () => lancar(true));
    $("#bt-k-conferir").addEventListener("click", () => pedirKemis(false));
    $("#bt-k-atualizar").addEventListener("click", () => pedirKemis(true));
    $("#sel-kemis").addEventListener("change", (e) => carregarKemis(e.target.value));
    $("#k-filtro").addEventListener("input", desenharCerts);
    $("#k-filtro-sit").addEventListener("change", desenharCerts);

    // estado inicial: última busca/ajuste em andamento ou concluída, último envio, última verificação do Kemis
    const { data: ultBusca } = await sb.from("tarefas").select("*").eq("sistema", "reef").in("acao", ["buscar", "regerar"])
      .order("criado_em", { ascending: false }).limit(1);
    if (ultBusca && ultBusca[0]) quadroBusca.seguir(ultBusca[0]);
    await carregarBuscas();
    const { data: ultEnv } = await sb.from("tarefas").select("*").eq("sistema", "reef").in("acao", ["enviar", "lancar"])
      .order("criado_em", { ascending: false }).limit(1);
    if (ultEnv && ultEnv[0]) quadroEnviar.seguir(ultEnv[0]);
    carregarEmail();
    carregarKemis();
  }

  iniciar();
})();

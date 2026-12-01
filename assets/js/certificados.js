/* SMS Web – Certificados (OCR) (certificados.html): ler PDFs, conferir e anexar no VLP.
   Tarefas do robô: automacao/ler_arquivos (lê com PyMuPDF + Tesseract) e automacao/anexar (grava no VLP). */
(function () {
  "use strict";
  const { sb, el, $, avisar } = SMS;
  const GRAVOU = /^(Atualizada para Apto|Criada como Apto|Apto Parcial \(declaração anexada|Criada Em andamento)/;
  const CURSOS_ARQ = ["CBSP", "CPSO", "CA-EBS", "T-HUET", "NR-12", "NR-11/17", "NR-20/26"];
  const TIPOS_ARQ = ["Certificado", "Declaração"];
  // fornecedores: a lista completa do VLP (Solicitação de cursos), que o robô copia para o site;
  // enquanto o robô ainda não copiou, usa os mais comuns
  let FORN_ARQ = ["", "WEST GROUP (MACAÉ)", "LIGHTHOUSE", "REEF", "FOX", "AUTORIDADE MARITIMA"];
  const normF = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();
  async function carregarFornecedores() {
    const { data } = await sb.from("configuracoes").select("valor").eq("chave", "vlp_fornecedores").maybeSingle();
    const nomes = ((data && data.valor && data.valor.lista) || []).map((f) => f.nome).filter(Boolean);
    if (nomes.length) FORN_ARQ = ["", ...nomes];
    $("#forn-info").textContent = nomes.length
      ? `${nomes.length} fornecedores do VLP (atualizado em ${SMS.dataHora(data.valor.em)}).`
      : "Lista de fornecedores do VLP ainda não copiada: o robô copia na próxima leitura de PDFs.";
  }
  /** "LIGHTHOUSE" lido no PDF -> o nome completo do fornecedor no VLP (se houver um só que combine). */
  function fornecedorDoVlp(lido) {
    if (!lido || FORN_ARQ.includes(lido)) return lido;
    const n = normF(lido);
    const achados = FORN_ARQ.filter((f) => f && normF(f).includes(n));
    return achados.length === 1 ? achados[0] : lido;
  }
  const MAX_MB = 15;
  const DATA_BR = /^\d{2}\/\d{2}\/\d{4}$/;
  let quadroLer, quadroAnexar, leitura = null, linhasArq = [];

  const classeReg = (l) => {
    const a = l.acao || "";
    if (a === "ERRO") return "erro";
    if (GRAVOU.test(a)) return "ok";
    if (/^(Pendente|Conferir|Não encontrado|Desligado|Passaria|Criaria)/.test(a)) return "atencao";
    return "neutra";
  };

  function chipsLer(t) {
    const r = t.resumo || {};
    return [["PDFs", r.total ?? 0], ["Para conferir", r.conferir_leitura ?? 0, r.conferir_leitura ? "atencao" : "ok"]];
  }
  function chipsAnexar(t) {
    const r = t.resumo || {};
    return [["Arquivos", r.total ?? 0], ["Modo", r.conferir ? "só conferir" : "gravar no VLP", r.conferir ? "" : "atencao"],
      ["Gravados no VLP", r.gravados ?? 0, r.gravados ? "ok" : ""], ["Pendentes", r.pendentes ?? 0, r.pendentes ? "atencao" : ""],
      ["Erros", r.erros ?? 0, r.erros ? "erro" : ""]];
  }

  // ------------------------------------------------------------------ tabela de conferência (editável)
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

  // ------------------------------------------------------------------ 1. enviar e ler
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
      $("#resultado-arq").hidden = true;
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

  // ------------------------------------------------------------------ 2. enviar para o VLP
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
    $("#resultado-arq").hidden = false;
    quadroAnexar.seguir(t);
    $("#resultado-arq").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ------------------------------------------------------------------ início
  async function iniciar() {
    if (!(await SMS.iniciarPagina("certificados"))) return;
    await carregarFornecedores();
    quadroLer = SMS.QuadroTarefa($("#quadro-ler"), {
      resumo: chipsLer,
      aoTerminar: async (t) => {
        leitura = t;
        await carregarFornecedores();               // o robô acabou de atualizar a lista
        linhasArq = t.status === "concluida" ? ((t.resumo || {}).itens || []).map((x) => ({ ...x, forn: fornecedorDoVlp(x.forn) })) : [];
        desenharArq();
      },
    });
    quadroAnexar = SMS.QuadroTarefa($("#quadro-anexar"), {
      resumo: chipsAnexar,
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
    const lerJaGravado = ultLer && ultAnexar && ultAnexar.parametros?.leitura_id === ultLer.id && !ultAnexar.parametros?.conferir;
    if (ultLer && !lerJaGravado) quadroLer.seguir(ultLer);
    if (ultAnexar) { $("#resultado-arq").hidden = false; quadroAnexar.seguir(ultAnexar); }
  }

  iniciar();
})();

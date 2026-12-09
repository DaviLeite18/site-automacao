/* Portal do SMS – Solicitação de curso (dados no SMS – Gestão de Cursos, abertos só com o login do Portal do SMS – veja sso-gestao.js) */
(function () {
  "use strict";
  // Igual à Solicitação de cursos do VLP, mas o período não é obrigatório: sem período fica "Aguardando data";
  // com início e fim, o robô da VPS (robos.js vlp_solicitacao) cria no VLP como Em andamento em até 1 minuto.
  const SB = SSO_GESTAO.cliente();   // sessão só na memória, aberta com o login do Portal do SMS
  // E-mails do link para o funcionário escolher a data (e o pedido de datas à escola): prontos, mas DESLIGADOS até o SMS confirmar
  // as regras. Para ligar: aplicar a migração dos e-mails no banco, o robô (aplica_email.py) e trocar para true.
  const COMUNICACAO = false;
  const $id = (i) => document.getElementById(i);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const NU = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
  const chave = (s) => NU(s).replace(/[^A-Z0-9]+/g, " ").trim();
  const fmtD = (d) => d ? String(d).slice(0, 10).split("-").reverse().join("/") : "";
  const fmtDH = (iso) => iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
  const hoje = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const txtData = (o) => `${fmtD(o.ini)}${o.fim && o.fim !== o.ini ? " a " + fmtD(o.fim) : ""}`;
  /** datas da escola que o funcionário ainda pode escolher (começam depois de hoje) */
  const futuras = (r) => (Array.isArray(r && r.datas_opcoes) ? r.datas_opcoes : []).filter((o) => o && o.ini > hoje());
  const ST = {
    aguardando_data: ["Aguardando data", "atencao"], pendente: ["Na fila do robô", ""], rodando: ["Enviando ao VLP", ""],
    ok: ["Feita no VLP", "ok"], erro: ["Erro", "erro"], cancelada: ["Cancelada", ""],
  };
  const ABAS = [
    ["abertas", "Abertas", (s) => ["aguardando_data", "pendente", "rodando", "erro"].includes(s)],
    ["aguardando_data", "Aguardando data", (s) => s === "aguardando_data"],
    ["fila", "Na fila", (s) => s === "pendente" || s === "rodando"],
    ["ok", "Feitas no VLP", (s) => s === "ok"],
    ["erro", "Com erro", (s) => s === "erro"],
    ["cancelada", "Canceladas", (s) => s === "cancelada"],
    ["todas", "Todas", () => true],
  ];
  let COLABS = [], CURSOS = [], FORN = [], UNID = [], MATRIZ = [], LISTA = [], PODE = false, EDIT = null, OPCOES = [], MATRIZ_ID = null, timer = null;
  let LINKS = new Map();   // links mandados ao funcionário para escolher a data (vlp_solicitacao_links), por solicitação
  let ENVIOS = new Map();  // e-mails com o link (vlp_solicitacao_envios), por solicitação: o robô manda do sistemafcb@fratellicosulich.com.br
  const ABERTOS = new Set();
  const F = { st: "abertas", q: "" };

  // ------------------------------------------------------------------ dados
  async function todos(tabela, campos, filtro) {
    const out = [];
    for (let de = 0; ; de += 1000) {
      let q = SB.from(tabela).select(campos);
      if (filtro) q = filtro(q);
      const r = await q.range(de, de + 999);
      if (r.error) throw r.error;
      out.push(...r.data); if (r.data.length < 1000) return out;
    }
  }
  const porNome = (a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR");
  async function carregarListas() {
    const [cl, li, mz] = await Promise.all([
      todos("vlp_colaboradores", "codigo,nome,funcao,unidade,ativo", (q) => q.eq("ativo", true)),
      todos("vlp_listas", "tipo,id,nome,extra", (q) => q.in("tipo", ["curso_solic", "fornecedor_curso", "unidade_negocio"])),
      todos("sms_matriz", "id,nome,abrev,curso_vlp,sinonimos"),
    ]);
    COLABS = cl.filter((c) => c.nome).sort(porNome);
    CURSOS = li.filter((x) => x.tipo === "curso_solic").sort(porNome);
    FORN = li.filter((x) => x.tipo === "fornecedor_curso").sort(porNome);
    UNID = li.filter((x) => x.tipo === "unidade_negocio").sort(porNome);
    MATRIZ = mz;
    const falta = [!CURSOS.length && "cursos", !FORN.length && "fornecedores", !UNID.length && "centros de custo"].filter(Boolean);
    $id("sc-listas-aviso").hidden = !falta.length;
    $id("sc-listas-aviso").textContent = falta.length ? `Ainda não chegaram do VLP: ${falta.join(", ")}. O robô traz as listas de hora em hora (no minuto 19); tente de novo mais tarde.` : "";
    $id("sc-colabs").innerHTML = COLABS.map((c) => `<option value="${esc(c.nome + " (" + c.codigo + ")")}">${esc((c.funcao || "") + (c.unidade ? " · " + c.unidade : ""))}</option>`).join("");
    $id("sc-cursos").innerHTML = CURSOS.map((c) => `<option value="${esc(c.nome)}"></option>`).join("");
    $id("sc-forn").innerHTML = '<option value="">— escolha —</option>' + FORN.map((f) => `<option value="${esc(f.id)}">${esc(f.nome)}</option>`).join("");
    $id("sc-unid").innerHTML = '<option value="">— escolha —</option>' + UNID.map((u) => `<option value="${esc(u.id)}">${esc(u.nome)}</option>`).join("");
  }
  async function carregarSolicitacoes() {
    const { data, error } = await SB.from("vlp_solicitacoes").select("*").order("id", { ascending: false }).limit(1000);
    if (error) throw error;
    LISTA = data || [];
    LINKS = new Map(); ENVIOS = new Map();
    if (!COMUNICACAO) return;
    const [lk, ev] = await Promise.all([
      SB.from("vlp_solicitacao_links").select("id,solicitacao_id,canal,teste,criado_em,criado_por,expira_em,aberto_em,respondido_em,escolha").order("id"),
      SB.from("vlp_solicitacao_envios").select("id,solicitacao_id,canal,teste,status,pedido_em,pedido_por,link_id,destino,resultado,enviado_em,lido_em,leitura").order("id"),
    ]);
    for (const l of (lk.data || [])) { if (!LINKS.has(l.solicitacao_id)) LINKS.set(l.solicitacao_id, []); LINKS.get(l.solicitacao_id).push(l); }
    for (const x of (ev.data || [])) { if (!ENVIOS.has(x.solicitacao_id)) ENVIOS.set(x.solicitacao_id, []); ENVIOS.get(x.solicitacao_id).push(x); }
  }

  // ------------------------------------------------------------------ formulário
  const colabDoTexto = (t) => {
    const m = /\((\d+)\)\s*$/.exec(String(t || "")); if (m) return COLABS.find((c) => String(c.codigo) === m[1]) || null;
    const k = NU(t); if (!k) return null;
    if (/^\d+$/.test(k)) return COLABS.find((c) => String(c.codigo) === k) || null;
    const iguais = COLABS.filter((c) => NU(c.nome) === k); return iguais.length === 1 ? iguais[0] : null;
  };
  const cursoDoTexto = (t) => { const k = NU(t); return k ? CURSOS.find((c) => NU(c.nome) === k) || null : null; };
  /** centro de custo do colaborador: a unidade do cadastro do VLP com o mesmo nome (sem acento e pontuação) */
  function unidadeDoColab(c) {
    const k = chave(c && c.unidade); if (!k) return null;
    return UNID.find((u) => chave(u.nome) === k) || UNID.find((u) => { const n = chave(u.nome); return n.length > 4 && (n.includes(k) || k.includes(n)); }) || null;
  }
  function mostrarColab() {
    const c = colabDoTexto($id("sc-colab").value);
    $id("sc-colab-info").textContent = c ? `${c.nome} · mat. ${c.codigo}${c.funcao ? " · " + c.funcao : ""}${c.unidade ? " · " + c.unidade : ""}` : "";
    if (c && !$id("sc-unid").value) { const u = unidadeDoColab(c); if (u) $id("sc-unid").value = u.id; }
    return c;
  }
  function dicaPeriodo() {
    const ini = $id("sc-ini").value, fim = $id("sc-fim").value;
    $id("sc-periodo-dica").innerHTML = ini && fim ? "Com o período preenchido, o robô cria a solicitação no VLP como <b>Em andamento</b> logo depois de salvar."
      : "Sem início e fim, a solicitação fica <b>aguardando a data</b> e não vai para o VLP.";
  }
  function desenharOpcoes() {
    $id("sc-op-lista").innerHTML = OPCOES.length ? OPCOES.map((o, i) => `<li><span>${esc(fmtD(o.ini))}${o.fim && o.fim !== o.ini ? " a " + esc(fmtD(o.fim)) : ""}</span>
      <button type="button" class="bt pequeno" data-op-usar="${i}">Usar esta data</button> <button type="button" class="bt pequeno linha" data-op-tirar="${i}">Tirar</button></li>`).join("")
      : '<li class="suave">Nenhuma data guardada.</li>';
  }
  function limpar() {
    EDIT = null; OPCOES = []; MATRIZ_ID = null;
    $id("sc-form").reset();
    $id("sc-pedido").value = hoje(); $id("sc-folga").value = "N"; $id("sc-enviar").checked = true;
    $id("sc-colab-info").textContent = "";
    $id("sc-form-titulo").innerHTML = '<span class="icone i-certificados" aria-hidden="true"></span>Nova solicitação';
    $id("sc-salvar").textContent = "Salvar solicitação"; $id("sc-desistir").hidden = true;
    desenharOpcoes(); dicaPeriodo();
  }
  function editar(r) {
    limpar(); EDIT = r.id; MATRIZ_ID = r.matriz_id || null; OPCOES = Array.isArray(r.datas_opcoes) ? r.datas_opcoes.slice() : [];
    $id("sc-colab").value = `${r.nome} (${r.codigo})`; $id("sc-curso").value = r.curso;
    $id("sc-forn").value = String(r.cforn); $id("sc-unid").value = String(r.cuneg);
    $id("sc-pedido").value = r.pedido || hoje(); $id("sc-ini").value = r.ini || ""; $id("sc-fim").value = r.fim || "";
    $id("sc-hora").value = r.hora || ""; $id("sc-folga").value = r.paga_folga === "S" ? "S" : "N"; $id("sc-obs").value = r.obs || "";
    $id("sc-opcoes-caixa").open = OPCOES.length > 0;
    $id("sc-enviar").checked = !(ENVIOS.get(r.id) || []).some((x) => !x.teste && ["ok", "pendente", "rodando"].includes(x.status));
    $id("sc-form-titulo").innerHTML = `<span class="icone i-certificados" aria-hidden="true"></span>Editar a solicitação de ${esc(r.nome)}`;
    $id("sc-salvar").textContent = "Salvar alterações"; $id("sc-desistir").hidden = false;
    mostrarColab(); desenharOpcoes(); dicaPeriodo();
    $id("sc-form-cartao").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  async function salvar(e) {
    e.preventDefault();
    const c = colabDoTexto($id("sc-colab").value), cu = cursoDoTexto($id("sc-curso").value);
    const f = FORN.find((x) => x.id === $id("sc-forn").value), u = UNID.find((x) => x.id === $id("sc-unid").value);
    const pedido = $id("sc-pedido").value, ini = $id("sc-ini").value, fim = $id("sc-fim").value, hora = $id("sc-hora").value;
    const erro = !c ? ["sc-colab", "Escolha o colaborador na lista (nome ou matrícula)."] : !cu ? ["sc-curso", "Escolha o curso na lista do VLP."]
      : !f ? ["sc-forn", "Escolha o fornecedor."] : !u ? ["sc-unid", "Escolha o centro de custo."] : !pedido ? ["sc-pedido", "Informe a data da solicitação."]
      : (!!ini !== !!fim) ? [ini ? "sc-fim" : "sc-ini", "Preencha o início e o fim do curso (ou deixe os dois vazios para aguardar a data)."]
      : (ini && fim < ini) ? ["sc-fim", "O fim do curso não pode ser antes do início."]
      : (hora && !/^\d{2}:\d{2}$/.test(hora)) ? ["sc-hora", "Hora no formato 08:00."] : null;
    if (erro) { SMS.avisar(erro[1], "atencao"); $id(erro[0]).focus(); return; }
    // matriz: a que veio do Faltando no VLP, ou a da Matriz de documentos com o mesmo nome do curso
    const mz = MATRIZ_ID || (MATRIZ.find((m) => [m.curso_vlp, m.nome, m.abrev, ...(m.sinonimos || [])].some((n) => n && NU(n) === NU(cu.nome))) || {}).id || null;
    const eu = SMS.eu() || {};
    const linha = { codigo: Number(c.codigo), nome: c.nome, funcao: c.funcao || null, rtemb: Number(cu.id), curso: cu.nome, matriz_id: mz,
      cforn: Number(f.id), fornecedor: f.nome, cuneg: Number(u.id), unidade: u.nome, pedido, ini: ini || null, fim: fim || null, hora: hora || null,
      paga_folga: $id("sc-folga").value === "S" ? "S" : "N", obs: $id("sc-obs").value.trim() || null, datas_opcoes: OPCOES, atualizado_por: eu.nome || eu.email || null };
    if (!EDIT) {
      const aberta = LISTA.find((r) => r.codigo === linha.codigo && r.rtemb === linha.rtemb && ["aguardando_data", "pendente", "rodando"].includes(r.status));
      if (aberta && !(await SMS.confirmar({ titulo: "Já existe uma solicitação aberta", texto: `${c.nome} já tem uma solicitação de ${cu.nome} (${ST[aberta.status][0].toLowerCase()}). Criar outra mesmo assim?`, confirmar: "Criar outra", cancelar: "Não" }))) return;
    }
    const bt = $id("sc-salvar"); bt.disabled = true;
    const querEnviar = COMUNICACAO && $id("sc-enviar").checked;
    try {
      const r = EDIT ? await SB.from("vlp_solicitacoes").update(linha).eq("id", EDIT).select().maybeSingle()
        : await SB.from("vlp_solicitacoes").insert({ ...linha, criado_por: eu.nome || eu.email || null }).select().maybeSingle();
      if (r.error) throw r.error;
      if (!r.data) throw new Error("a solicitação não pode mais ser alterada (o robô já pegou ou foi cancelada)");
      let msg = r.data.status === "pendente" ? "Salva. O robô cria no VLP como Em andamento em até 1 minuto." : "Salva. Fica aguardando a data: preencha o início e o fim quando confirmar com o funcionário.";
      if (r.data.status === "aguardando_data" && querEnviar && futuras(r.data).length && (await enviarEmail(r.data, true)))
        msg = "Salva. O robô manda ao funcionário, por e-mail, as datas da escola e o link para ele escolher (em até 1 minuto).";
      SMS.avisar(msg, "ok");
      limpar(); await recarregar();
    } catch (err) { SMS.avisar("Não consegui salvar: " + (err.message || err), "erro"); }
    finally { bt.disabled = false; }
  }
  async function cancelar(r) {
    if (!(await SMS.confirmar({ titulo: "Cancelar a solicitação?", texto: `A solicitação de ${r.curso} para ${r.nome} não vai para o VLP.`, confirmar: "Cancelar a solicitação", cancelar: "Voltar", perigo: true }))) return;
    const eu = SMS.eu() || {};
    const { data, error } = await SB.from("vlp_solicitacoes").update({ status: "cancelada", atualizado_por: eu.nome || eu.email || null }).eq("id", r.id).select().maybeSingle();
    if (error || !data) { SMS.avisar("Não consegui cancelar: " + ((error && error.message) || "o robô já pegou esta solicitação"), "erro"); }
    else SMS.avisar("Solicitação cancelada.", "ok");
    if (EDIT === r.id) limpar();
    await recarregar();
  }

  /** pede ao robô o e-mail para o funcionário: sai do sistemafcb@fratellicosulich.com.br para o e-mail do cadastro do VLP,
   *  com as datas da escola, o link com código só dele e o pedido de confirmação de leitura */
  async function enviarEmail(r, semPerguntar, teste) {
    const fut = futuras(r);
    if (!fut.length) { SMS.avisar("Guarde antes as datas que a escola tem (datas depois de hoje).", "atencao"); return false; }
    const eu = SMS.eu() || {};
    if (teste) {
      if (!(await SMS.confirmar({ titulo: "Mandar um teste para você?", texto: `Vai para o seu e-mail (${eu.email || "o do seu login"}) o mesmo e-mail que ${r.nome} recebe, com [Teste] no assunto.`,
        nota: "O link do teste só mostra as datas: a escolha não vale. O teste também diz se o funcionário tem e-mail no cadastro do VLP.", confirmar: "Mandar teste", cancelar: "Voltar" }))) return false;
      const { error } = await SB.rpc("vlp_solicitacao_enviar", { p_id: r.id, p_canal: "email", p_por: eu.nome || eu.email || null, p_teste: true });
      if (error) { SMS.avisar("Não consegui pedir o teste: " + (error.message || error), "erro"); return false; }
      SMS.avisar("Pedido feito: o teste chega no seu e-mail em até 1 minuto.", "ok"); await recarregar(true); return true;
    }
    const ja = (ENVIOS.get(r.id) || []).filter((x) => x.status === "ok" && !x.teste).pop();
    if (!semPerguntar && !(await SMS.confirmar({
      titulo: ja ? "Enviar o e-mail de novo?" : "Enviar o link por e-mail?",
      texto: `O robô manda para ${r.nome}, no e-mail do cadastro do VLP, as datas da escola e o link para escolher. Quando ele escolher, a solicitação vai sozinha para o VLP.`,
      detalhes: [["Curso", r.curso], ["Escola", r.fornecedor], ["Datas", fut.map(txtData).join(" · ")], ...(ja ? [["Último envio", `${fmtDH(ja.enviado_em)} para ${ja.destino || "—"}`]] : [])],
      nota: "Sai do sistemafcb@fratellicosulich.com.br, com pedido de confirmação de leitura, em até 1 minuto." + (ja ? " O link do e-mail anterior continua valendo até ele escolher a data." : ""),
      confirmar: ja ? "Enviar de novo" : "Enviar e-mail", cancelar: "Voltar" }))) return false;
    const { error } = await SB.rpc("vlp_solicitacao_enviar", { p_id: r.id, p_canal: "email", p_por: eu.nome || eu.email || null });
    if (error) { SMS.avisar("Não consegui pedir o envio do e-mail: " + (error.message || error), "erro"); return false; }
    if (!semPerguntar) { SMS.avisar("Pedido feito: o robô manda o e-mail em até 1 minuto.", "ok"); await recarregar(true); }
    return true;
  }
  /** situação do último e-mail para o funcionário: [texto, classe] */
  function situacaoEnvio(x) {
    if (!x) return null;
    if (x.status === "pendente") return ["e-mail na fila do robô", ""];
    if (x.status === "rodando") return ["enviando o e-mail…", ""];
    if (x.status === "ok") return [`e-mail enviado em ${fmtDH(x.enviado_em)}${x.lido_em ? " · confirmou a leitura em " + fmtDH(x.lido_em) : ""}`, "ok"];
    if (x.status === "erro") return [`o e-mail não saiu: ${x.resultado || "erro"}`, "erro"];
    return [`envio cancelado: ${x.resultado || ""}`, ""];
  }

  // ------------------------------------------------------------------ lista
  function desenhar() {
    const q = NU(F.q);
    $id("sc-st").innerHTML = ABAS.map(([id, txt, f]) => `<button type="button" data-st="${id}" class="${F.st === id ? "ativa" : ""}" aria-pressed="${F.st === id}">${esc(txt)} <span class="conta">${LISTA.filter((r) => f(r.status)).length}</span></button>`).join("");
    const filtro = (ABAS.find((a) => a[0] === F.st) || ABAS[0])[2];
    const vis = LISTA.filter((r) => filtro(r.status) && (!q || NU(`${r.nome} ${r.codigo} ${r.curso} ${r.fornecedor} ${r.unidade}`).includes(q)));
    if (!vis.length) { $id("sc-corpo").innerHTML = `<tr><td colspan="7"><div class="vazio">${LISTA.length ? "Nenhuma solicitação nesta lista." : "Nenhuma solicitação ainda."}</div></td></tr>`; }
    else $id("sc-corpo").innerHTML = vis.map((r) => {
      const [txt, cls] = ST[r.status] || [r.status, ""];
      const pode = PODE && ["aguardando_data", "pendente", "erro"].includes(r.status);
      const periodo = r.ini ? `${fmtD(r.ini)}${r.fim && r.fim !== r.ini ? " a " + fmtD(r.fim) : ""}${r.hora ? " · " + esc(r.hora) : ""}` : '<span class="suave">aguardando data</span>';
      const opc = COMUNICACAO && !r.ini && Array.isArray(r.datas_opcoes) && r.datas_opcoes.length ? `<div class="fv-sub">datas da escola: ${r.datas_opcoes.map((o) => esc(fmtD(o.ini))).join(", ")}</div>` : "";
      const evs = ENVIOS.get(r.id) || [], reais = evs.filter((x) => !x.teste), ue = reais[reais.length - 1];
      const lks = (LINKS.get(r.id) || []).filter((l) => !l.teste), ul = lks.filter((l) => l.respondido_em || l.aberto_em).pop();
      const sit = situacaoEnvio(ue);
      const lkTxt = !ul ? "" : ul.respondido_em ? `escolheu pelo link em ${fmtDH(ul.respondido_em)}` : `abriu o link em ${fmtDH(ul.aberto_em)}, ainda não escolheu`;
      const lv = !ul && ue && ue.status === "ok" && r.status === "aguardando_data" && lks.some((l) => l.id === ue.link_id && new Date(l.expira_em) < new Date());
      const lk = (sit ? `<div class="fv-sub sc-envio ${sit[1]}">${esc(sit[0])}</div>` : "") + (lkTxt ? `<div class="fv-sub sc-link">${esc(lkTxt)}</div>` : "")
        + (lv ? '<div class="fv-sub sc-envio erro">o link venceu sem resposta: envie de novo</div>' : "");
      const naFila = !!ue && (ue.status === "pendente" || ue.status === "rodando");
      const podeLink = COMUNICACAO && PODE && r.status === "aguardando_data" && futuras(r).length > 0;
      const sub = r.status === "ok" ? `<div class="fv-sub">${esc(r.resultado || "")}</div>` : r.status === "erro" ? `<div class="sc-erro">${esc(r.resultado || "")}</div>` : "";
      const det = ABERTOS.has(r.id) ? `<tr class="sc-det"><td colspan="7"><dl>
          <dt>Pedido por</dt><dd>${esc(r.criado_por || "—")} em ${esc(fmtDH(r.criado_em))}</dd>
          <dt>Data da solicitação</dt><dd>${esc(fmtD(r.pedido))}</dd>
          ${r.obs ? `<dt>Observação</dt><dd>${esc(r.obs)}</dd>` : ""}
          ${Array.isArray(r.passos) && r.passos.length ? `<dt>O que o robô fez</dt><dd>${r.passos.map((p) => esc(p)).join("<br>")}</dd>` : ""}
          ${evs.length ? `<dt>E-mails para o funcionário</dt><dd>${evs.map((x) => esc(`${x.teste ? "TESTE · " : ""}pedido em ${fmtDH(x.pedido_em)}${x.pedido_por ? " por " + x.pedido_por : ""} · `
            + (x.status === "ok" ? `enviado em ${fmtDH(x.enviado_em)} para ${x.destino || "—"}${x.lido_em ? ` · confirmou a leitura em ${fmtDH(x.lido_em)}` : ""}` : (situacaoEnvio(x) || [""])[0]))).join("<br>")}</dd>` : ""}
          ${podeLink ? `<dt>Ver o e-mail</dt><dd><button type="button" class="bt pequeno linha" data-teste="${r.id}">Mandar um teste para mim</button> <span class="suave">o mesmo e-mail que o funcionário recebe, com um link que só mostra as datas</span></dd>` : ""}
          ${(LINKS.get(r.id) || []).length ? `<dt>Links</dt><dd>${(LINKS.get(r.id) || []).map((l) => esc(`${l.teste ? "TESTE · " : ""}criado em ${fmtDH(l.criado_em)}${l.canal === "email" ? " (e-mail)" : ""}` + (l.respondido_em ? ` · escolheu ${txtData(l.escolha || {})} em ${fmtDH(l.respondido_em)}` : l.aberto_em ? ` · aberto em ${fmtDH(l.aberto_em)}` : new Date(l.expira_em) < new Date() ? " · vencido" : ` · vale até ${fmtD((l.expira_em || "").slice(0, 10))}`))).join("<br>")}</dd>` : ""}
          <dt>Última mudança</dt><dd>${esc(fmtDH(r.atualizado_em))}${r.atualizado_por ? " · " + esc(r.atualizado_por) : ""}</dd></dl></td></tr>` : "";
      return `<tr class="sc-linha ${r.status === "cancelada" ? "sc-cancelada" : ""}">
        <td class="forte">${esc(r.nome)}<div class="fv-sub">${esc(r.funcao || "")} · mat. ${esc(r.codigo)}</div></td>
        <td>${esc(r.curso)}</td>
        <td>${esc(r.fornecedor)}<div class="fv-sub">${esc(r.unidade)}</div></td>
        <td><span class="nw">${periodo}</span>${opc}${lk}</td>
        <td><span class="res-selo ${cls}">${esc(txt)}</span>${r.nro_solic ? `<div class="fv-sub">VLP nº ${esc(r.nro_solic)}</div>` : ""}${sub}</td>
        <td class="nw suave">${esc(fmtD((r.criado_em || "").slice(0, 10)))}</td>
        <td class="sc-acoes"><div class="sc-bts">${podeLink ? `<button type="button" class="bt pequeno" data-enviar="${r.id}"${naFila ? " disabled" : ""} title="E-mail do sistemafcb para o funcionário, com as datas da escola e o link para escolher">${naFila ? "E-mail na fila…" : reais.some((x) => x.status === "ok") ? "Enviar de novo" : "Enviar por e-mail"}</button> ` : ""}${pode ? `<button type="button" class="bt pequeno${podeLink ? " linha" : ""}" data-editar="${r.id}">${r.ini ? "Editar" : "Preencher data"}</button> <button type="button" class="bt pequeno linha" data-cancelar="${r.id}">Cancelar</button> ` : ""}<button type="button" class="bt pequeno linha" data-det="${r.id}" aria-expanded="${ABERTOS.has(r.id)}">${ABERTOS.has(r.id) ? "Fechar" : "Detalhes"}</button></div></td></tr>${det}`;
    }).join("");
    const fila = LISTA.filter((r) => r.status === "pendente" || r.status === "rodando").length;
    const filaEmail = [...ENVIOS.values()].flat().filter((x) => x.status === "pendente" || x.status === "rodando").length;
    $id("sc-rodape").textContent = fila || filaEmail ? `${[fila && `${fila} solicitação(ões)`, filaEmail && `${filaEmail} e-mail(s)`].filter(Boolean).join(" e ")} na fila do robô: a lista se atualiza sozinha.`
      : `${LISTA.length} solicitação(ões) no portal.`;
    vigiar(fila + filaEmail > 0);
  }
  function vigiar(liga) {
    if (liga && !timer) timer = setInterval(() => { if (!document.hidden) recarregar(true); }, 10000);
    if (!liga && timer) { clearInterval(timer); timer = null; }
  }
  async function recarregar(silencioso) {
    try { await carregarSolicitacoes(); desenhar(); }
    catch (e) { if (!silencioso) SMS.avisar("Não consegui atualizar a lista: " + (e.message || e), "erro"); }
  }

  /** veio do Faltando no VLP: ?codigo=...&matriz=...&curso=... já preenche o colaborador e o curso */
  function preencherDaUrl() {
    const p = new URLSearchParams(location.search);
    const id = Number(p.get("id")); if (id) { const r = LISTA.find((x) => x.id === id); if (r) { F.st = "todas"; ABERTOS.add(id); desenhar(); if (PODE && ["aguardando_data", "pendente", "erro"].includes(r.status)) editar(r); } return; }
    const cod = p.get("codigo"); if (!cod || !PODE) return;
    const c = COLABS.find((x) => String(x.codigo) === String(cod)); if (c) $id("sc-colab").value = `${c.nome} (${c.codigo})`;
    MATRIZ_ID = p.get("matriz") || null;
    const m = MATRIZ.find((x) => x.id === MATRIZ_ID);
    const nomes = [m && m.curso_vlp, m && m.nome, m && m.abrev, ...((m && m.sinonimos) || []), p.get("curso")].filter(Boolean).map(chave);
    const cu = CURSOS.find((x) => nomes.includes(chave(x.nome))) || CURSOS.find((x) => nomes.some((n) => n.length > 3 && (chave(x.nome).includes(n) || n.includes(chave(x.nome)))));
    if (cu) $id("sc-curso").value = cu.nome;
    mostrarColab();
    (cu ? $id("sc-forn") : $id("sc-curso")).focus();
  }

  // ------------------------------------------------------------------ login do SMS – Gestão (sso-gestao.js)
  async function temSessao() { const { data } = await SB.auth.getSession(); return !!(data && data.session); }
  function semAcesso(msg) { $id("painel").hidden = true; $id("login-sms").hidden = false; $id("ls-msg").textContent = msg || "Não consegui abrir os dados do SMS."; }
  async function abrir(repetindo) {
    $id("login-sms").hidden = true; $id("painel").hidden = false;
    if (repetindo === true || !(await temSessao())) {
      const r = await SSO_GESTAO.entrar(SB);
      if (!r.ok) return semAcesso(r.erro);
    }
    try { await Promise.all([carregarListas(), carregarSolicitacoes()]); }
    catch (e) {
      if (repetindo !== true) return abrir(true);   // a sessão pode ter vencido: pega outra com o login do Portal do SMS e tenta de novo
      return semAcesso("Não consegui ler as solicitações no SMS: " + (e.message || e));
    }
    await SB.rpc("vlp_pode_incluir").then(({ data }) => { PODE = !!data && SMS.podeTarefa("automacao", "anexar"); }).catch(() => { PODE = false; });
    $id("sc-form-cartao").hidden = !PODE; $id("sc-so-ver").hidden = PODE;
    $id("sc-opcoes-caixa").hidden = !COMUNICACAO;
    limpar(); desenhar(); preencherDaUrl();
  }
  async function iniciar() {
    if (!(await SMS.iniciarPagina("solicitacao"))) return;
    $id("sc-form").addEventListener("submit", salvar);
    $id("sc-limpar").addEventListener("click", limpar);
    $id("sc-desistir").addEventListener("click", limpar);
    $id("sc-colab").addEventListener("change", mostrarColab);
    for (const i of ["sc-ini", "sc-fim"]) $id(i).addEventListener("change", () => { if (i === "sc-ini" && $id("sc-ini").value && !$id("sc-fim").value) $id("sc-fim").value = $id("sc-ini").value; dicaPeriodo(); });
    $id("sc-op-add").addEventListener("click", () => {
      const ini = $id("sc-op-ini").value, fim = $id("sc-op-fim").value || ini;
      if (!ini || fim < ini) { SMS.avisar("Informe o início (e o fim, se for mais de um dia) da data que a escola tem.", "atencao"); return; }
      OPCOES.push({ ini, fim }); OPCOES.sort((a, b) => a.ini.localeCompare(b.ini)); $id("sc-op-ini").value = $id("sc-op-fim").value = ""; desenharOpcoes();
    });
    $id("sc-op-lista").addEventListener("click", (e) => {
      const u = e.target.closest("[data-op-usar]"); if (u) { const o = OPCOES[+u.dataset.opUsar]; $id("sc-ini").value = o.ini; $id("sc-fim").value = o.fim || o.ini; dicaPeriodo(); SMS.avisar("Período preenchido. Clique em Salvar para mandar ao VLP.", "ok"); return; }
      const t = e.target.closest("[data-op-tirar]"); if (t) { OPCOES.splice(+t.dataset.opTirar, 1); desenharOpcoes(); }
    });
    $id("sc-st").addEventListener("click", (e) => { const b = e.target.closest("[data-st]"); if (b) { F.st = b.dataset.st; desenhar(); } });
    $id("sc-q").addEventListener("input", (e) => { F.q = e.target.value; desenhar(); });
    $id("sc-atualizar").addEventListener("click", () => recarregar());
    $id("sc-corpo").addEventListener("click", (e) => {
      const tb = e.target.closest("[data-teste]"); if (tb) { const r = LISTA.find((x) => x.id === +tb.dataset.teste); if (r) { tb.disabled = true; enviarEmail(r, false, true).finally(() => { tb.disabled = false; }); } return; }
      const lb = e.target.closest("[data-enviar]"); if (lb) { const r = LISTA.find((x) => x.id === +lb.dataset.enviar); if (r) { lb.disabled = true; enviarEmail(r).finally(() => { lb.disabled = false; }); } return; }
      const ed = e.target.closest("[data-editar]"); if (ed) { const r = LISTA.find((x) => x.id === +ed.dataset.editar); if (r) editar(r); return; }
      const ca = e.target.closest("[data-cancelar]"); if (ca) { const r = LISTA.find((x) => x.id === +ca.dataset.cancelar); if (r) cancelar(r); return; }
      const de = e.target.closest("[data-det]"); if (de) { const id = +de.dataset.det; if (ABERTOS.has(id)) ABERTOS.delete(id); else ABERTOS.add(id); desenhar(); }
    });
    $id("ls-tentar").addEventListener("click", () => abrir(true));
    abrir();
  }
  iniciar();
})();

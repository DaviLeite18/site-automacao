/*
 * SMS Web – peças usadas por todas as páginas.
 * Tudo que vem do banco é mostrado com textContent (nunca como HTML).
 */
(function () {
  "use strict";

  const CFG = window.SMS_CONFIG || {};
  // aceita o endereço copiado com "/rest/v1/" ou "/" no final
  const URL_SB = String(CFG.supabaseUrl || "").trim().replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
  const configurado = URL_SB && !/SEU-PROJETO/.test(URL_SB) && CFG.supabaseAnonKey && !/COLE-AQUI/.test(CFG.supabaseAnonKey);
  const sb = configurado ? window.supabase.createClient(URL_SB, CFG.supabaseAnonKey.trim()) : null;

  const NOMES_ACAO = {
    "reef/buscar": "REEF",
    "reef/regerar": "Ajuste do formulário",
    "reef/enviar": "E-mail para a REEF + lançamento",
    "reef/lancar": "Lançamento no VLP",
    "reef/kemis": "Normativas",
    "reef/cobrar": "Mensagem no VLP",
    "automacao/ler_arquivos": "Leitura de certificados (OCR)",
    "automacao/anexar": "Certificados/declarações → VLP",
    "automacao/procurar_sp": "Procurar no SharePoint (Faltando no VLP)",
    "automacao/executar": "Externos",
    "automacao/ativos": "Ativos sem CBSP/T-HUET",
    "automacao/vencidos": "Vencidos do portal → certificado válido",
    "automacao/a_vencer": "Treinamentos a vencer 30/90 dias – CBSP/T-HUET e outros",
    "automacao/declaracoes": "Declarações CBSP/CPSO → definitivo",
    "automacao/sem_restricao": "Documentos sem restrição → ligar à restrição",
    "automacao/faltando": "Faltando no cadastro → certificado válido",
    "automacao/sem_emissor": "Documentos sem emissor (OCR)",
    "automacao/peat_validade": "PEAT CONTINUADO vencido/vencendo → validade 30/05/2027",
    "automacao/aviso_peat": "Aviso do PEAT CONTINUADO (app do VLP)",
    "automacao/pasta_certificados": "Pasta 50. CERTIFICADOS (OneDrive) → VLP",
  };
  const NOMES_STATUS = { pendente: "Na fila", rodando: "Rodando", concluida: "Concluída", erro: "Erro", cancelada: "Cancelada" };

  // ------------------------------------------------------------------ elementos
  /**
   * Escapa texto para poder entrar em HTML (innerHTML, template string).
   * Esta é a ÚNICA cópia: as telas usam SMS.esc. Não duplique esta função em outro
   * arquivo — uma correção feita em uma cópia e esquecida nas outras vira falha de
   * segurança. Preferir sempre textContent quando não for preciso montar HTML.
   *
   * Cuidado: isto escapa & < > " ' — NÃO valida endereço. Um valor que vá para
   * href/src ainda pode ser "javascript:..." depois de escapado (hoje barrado pelo
   * CSP do site, mas não confie só nisso: confira o esquema antes de usar).
   */
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function el(tag, props, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k.startsWith("on") && typeof v === "function") e.addEventListener(k.slice(2), v);
      else if (k === "dataset") Object.assign(e.dataset, v);
      else if (k in e && typeof v !== "string") e[k] = v;
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const f of filhos.flat()) {
      if (f === null || f === undefined || f === false) continue;
      e.append(f instanceof Node ? f : document.createTextNode(String(f)));
    }
    return e;
  }
  const $ = (sel, raiz) => (raiz || document).querySelector(sel);

  function avisar(msg, tipo) {
    let caixa = $("#avisos");
    if (!caixa) { caixa = el("div", { id: "avisos", role: "status", "aria-live": "polite" }); document.body.append(caixa); }
    const t = el("div", { class: "toast " + (tipo || ""), text: msg });
    caixa.append(t);
    setTimeout(() => t.remove(), tipo === "erro" ? 9000 : 4500);
  }

  // ------------------------------------------------------------------ confirmação (padrão AlertDialog)
  /**
   * Janela de confirmação no lugar do confirm() do navegador. Devolve uma Promise<boolean>.
   * opcoes: { titulo, texto, detalhes: [[rótulo, valor], ...], nota, confirmar, cancelar = "Voltar",
   *           perigo (botão vermelho), icone (nome do ícone do botão de confirmar) }
   * O foco começa no botão de voltar (o seguro); Esc ou clicar fora também volta. Ao fechar, o foco
   * retorna para quem abriu (assim criarTarefa ainda acha o botão que disparou a ação).
   */
  let contaDialogo = 0;
  function confirmar(o) {
    const id = "dlg-" + (++contaDialogo);
    const origem = document.activeElement;
    const btVoltar = el("button", { class: "bt linha", type: "button", value: "nao", text: o.cancelar || "Voltar" });
    const btOk = el("button", { class: "bt " + (o.perigo ? "perigo" : "primario"), type: "button", value: "sim" },
      o.icone ? icone(o.icone) : null, o.confirmar || "Confirmar");
    const dlg = el("dialog", { class: "dialogo", role: "alertdialog", "aria-modal": "true", "aria-labelledby": id + "-t", "aria-describedby": id + "-d" },
      el("h2", { id: id + "-t", text: o.titulo }),
      el("div", { id: id + "-d", class: "dialogo-corpo" },
        o.texto ? el("p", { text: o.texto }) : null,
        o.detalhes && o.detalhes.length ? el("dl", { class: "dialogo-detalhes" },
          ...o.detalhes.flatMap(([k, v]) => [el("dt", { text: k }), el("dd", { text: v })])) : null,
        o.nota ? el("p", { class: "dica", text: o.nota }) : null),
      el("div", { class: "dialogo-botoes" }, btVoltar, btOk));
    document.body.append(dlg);
    return new Promise((resolver) => {
      let feito = false;
      // resolve na hora (o evento "close" do navegador só chega no próximo quadro de tela)
      const terminar = (sim) => {
        if (feito) return;
        feito = true;
        if (dlg.open) dlg.close();
        dlg.remove();
        if (origem && origem.isConnected && origem.focus) origem.focus();
        resolver(sim);
      };
      btVoltar.addEventListener("click", () => terminar(false));
      btOk.addEventListener("click", () => terminar(true));
      dlg.addEventListener("click", (e) => {                                             // clique no véu (fora da caixa)
        if (e.target !== dlg) return;
        const r = dlg.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) terminar(false);
      });
      dlg.addEventListener("cancel", (e) => { e.preventDefault(); terminar(false); });   // Esc
      dlg.addEventListener("close", () => terminar(false));                             // qualquer outro fechamento
      dlg.showModal();
      btVoltar.focus();
    });
  }

  // ------------------------------------------------------------------ dica (padrão Tooltip)
  /**
   * Dica que aparece ao passar o mouse ou ao focar pelo teclado (no lugar do title=, que não funciona
   * com teclado nem no toque). Esc fecha. O texto também vai para o leitor de tela (aria-describedby).
   */
  let balao = null, alvoDica = null, timerDica = null;
  function dica(alvo, texto, opcoes) {
    if (opcoes && opcoes.semFoco) {
      // só com o mouse: para marcas pequenas e numerosas (a informação já está em texto em outro lugar)
      if (!alvo._dicaMouse) {
        alvo._dicaMouse = true;
        alvo.addEventListener("pointerenter", () => mostrarDica(alvo));
        alvo.addEventListener("pointerleave", () => esconderDica(120));
      }
      alvo.dataset.dica = texto;
      return;
    }
    let desc = alvo._descDica;
    if (!desc) {
      desc = el("span", { class: "so-leitor", id: "desc-" + (++contaDialogo) });
      alvo.after(desc);
      alvo._descDica = desc;
      alvo.setAttribute("aria-describedby", desc.id);
      alvo.removeAttribute("title");
      if (!alvo.matches("a[href], button, input, select, textarea, [tabindex]")) alvo.tabIndex = 0;
      alvo.addEventListener("pointerenter", () => mostrarDica(alvo));
      alvo.addEventListener("pointerleave", () => esconderDica(120));
      alvo.addEventListener("focus", () => { if (alvo.matches(":focus-visible") || !alvo.matches("a, button")) mostrarDica(alvo); });
      alvo.addEventListener("blur", () => esconderDica(0));
    }
    desc.textContent = texto;
    alvo.dataset.dica = texto;
    if (alvoDica === alvo && balao && !balao.hidden) balao.textContent = texto;
  }
  function mostrarDica(alvo) {
    clearTimeout(timerDica);
    if (!alvo.dataset.dica) return;
    if (!balao) {
      balao = el("div", { class: "dica-flutuante", "aria-hidden": "true", hidden: true });
      balao.addEventListener("pointerenter", () => clearTimeout(timerDica));   // dá para levar o mouse até a dica
      balao.addEventListener("pointerleave", () => esconderDica(120));
      document.addEventListener("keydown", (e) => { if (e.key === "Escape") esconderDica(0); });
      window.addEventListener("scroll", () => esconderDica(0), { passive: true });
      document.body.append(balao);
    }
    alvoDica = alvo;
    balao.textContent = alvo.dataset.dica;
    balao.hidden = false;
    const r = alvo.getBoundingClientRect(), b = balao.getBoundingClientRect();
    const margem = 8;
    let x = r.left + r.width / 2 - b.width / 2;
    x = Math.max(margem, Math.min(x, innerWidth - b.width - margem));
    let y = r.bottom + margem;
    if (y + b.height > innerHeight - margem) y = r.top - b.height - margem;
    balao.style.left = x + "px";
    balao.style.top = y + "px";
  }
  function esconderDica(atraso) {
    clearTimeout(timerDica);
    timerDica = setTimeout(() => { if (balao) balao.hidden = true; alvoDica = null; }, atraso);
  }

  // ------------------------------------------------------------------ datas
  const pad = (n) => String(n).padStart(2, "0");
  function dataHora(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  function hora(iso) {
    const d = iso ? new Date(iso) : new Date();
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  function isoLocal(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function haQuanto(iso) {
    const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return "agora";
    if (s < 3600) return `há ${Math.round(s / 60)} min`;
    if (s < 86400) return `há ${Math.round(s / 3600)} h`;
    return dataHora(iso);
  }

  // ------------------------------------------------------------------ login e sessão
  async function sessao() {
    if (!sb) return null;
    const { data } = await sb.auth.getSession();
    return data.session;
  }
  async function exigirLogin() {
    const s = await sessao();
    if (!s) { location.replace("index.html"); throw new Error("sem login"); }
    return s;
  }
  /** Confere no servidor se a sessão guardada no navegador ainda vale (pode ter sido encerrada em outro lugar). */
  // administradores: quantos erros do robô estão esperando correção (selo vermelho no item Painel do menu)
  function selarErros(n) {
    const a = document.querySelector('nav.side a.item[data-id="painel"]');
    if (!a) return;
    let selo = a.querySelector(".selo-erros");
    if (!n) { if (selo) selo.remove(); return; }
    if (!selo) { selo = el("span", { class: "selo-erros" }); a.append(selo); }
    selo.textContent = n > 99 ? "99+" : String(n);
    selo.title = n === 1 ? "1 erro do robô para corrigir" : `${n} erros do robô para corrigir`;
    selo.setAttribute("aria-label", selo.title);
  }
  async function contarErros(ativo) {
    if (!ehAdmin()) return;
    if (ativo === "painel") {   // o Painel mostra o quadro completo e acende o selo sozinho
      try { sessionStorage.setItem("sms_erros_avisado", "1"); } catch (e) {}
      return;
    }
    const { data, error } = await sb.rpc("erros_para_corrigir");
    if (error || !Array.isArray(data)) return;
    selarErros(data.length);
    // aviso uma vez por sessão (o quadro completo fica no Painel)
    let avisado = "";
    try { avisado = sessionStorage.getItem("sms_erros_avisado") || ""; sessionStorage.setItem("sms_erros_avisado", "1"); } catch (e) {}
    if (data.length && !avisado)
      avisar(data.length === 1 ? "Há 1 erro do robô para corrigir. Veja no Painel." : `Há ${data.length} erros do robô para corrigir. Veja no Painel.`, "erro");
  }

  async function sessaoValida() {
    if (!(await sessao())) return false;
    const u = await sb.auth.getUser();
    if (!u.error && u.data && u.data.user) return true;
    const r = await sb.auth.refreshSession();
    return !r.error && !!(r.data && r.data.session);
  }
  /** "Sair" encerra a sessão deste navegador no servidor (igual ao Logística: não derruba o mesmo usuário em outro computador). */
  async function sair() {
    try { if (sb) await sb.auth.signOut({ scope: "local" }); } catch (e) { /* já estava fora */ }
    location.replace("index.html");
  }

  // ------------------------------------------------------------------ permissões por tela (igual ao Logística)
  // O banco (01_estrutura.sql) é quem garante: aqui só escondemos o que a pessoa não pode usar.
  const PERMISSOES = ["painel.ver", "painel.controlar", "painel.configurar", "painel.acessos", "central.ver",
    "acompanhamento.ver", "acompanhamento.tratar", "faltando.ver", "solicitacao.ver", "robos_vlp.ver", "atendimento.ver", "atendimento.aso", "gestao.ver", "enfermaria.ver", "reef.ver", "reef.pedir", "automacao.ver", "automacao.pedir",
    "certificados.ver", "certificados.enviar", "admin.usuarios"];
  // atalhos na tela Usuários e acessos (os perfis de antes); ADM = Administrador (tudo)
  const PERFIS = {
    tst: { nome: "TST", perms: ["acompanhamento.ver", "acompanhamento.tratar", "faltando.ver", "solicitacao.ver", "robos_vlp.ver", "atendimento.ver", "gestao.ver", "reef.ver", "reef.pedir", "automacao.ver", "automacao.pedir",
      "certificados.ver", "certificados.enviar"] },
    treinamentos: { nome: "Treinamentos", perms: ["acompanhamento.ver", "acompanhamento.tratar", "faltando.ver", "solicitacao.ver", "robos_vlp.ver", "atendimento.ver", "gestao.ver"] },
    enfermaria: { nome: "Enfermaria", perms: ["atendimento.aso", "enfermaria.ver"] },
  };
  // telas, na ordem do menu (a primeira que a pessoa pode ver é onde ela cai depois do login)
  const PAGINAS = [
    { id: "painel", href: "index.html", txt: "Painel", icone: "painel", pode: "painel.ver" },
    { id: "central", href: "central.html", txt: "Central do robô", icone: "robo", pode: "central.ver", oculto: true },   // fora do menu (a tela continua no ar)
    { id: "acompanhamento", href: "acompanhamento.html", txt: "Acompanhamento", icone: "acompanhamento", pode: "acompanhamento.ver" },
    { id: "faltando", href: "faltando.html", txt: "Faltando no VLP", icone: "certificados", pode: "faltando.ver" },
    { id: "solicitacao", href: "solicitacao.html", txt: "Solicitação de curso", icone: "reef", pode: "solicitacao.ver" },
    { id: "atendimento", href: "atendimento.html", txt: "Atendimento do chat", icone: "acompanhamento", pode: ["atendimento.ver", "atendimento.aso"], oculto: true }, // abre numa guia nova (OUTROS_SISTEMAS)
    { id: "robos", href: "robos.html", txt: "Robôs do VLP", icone: "robo", pode: "robos_vlp.ver" },
    { id: "reef", href: "reef.html", txt: "REEF (manual)", icone: "reef", pode: "reef.ver", grupo: "manuais" },
    { id: "automacao", href: "automacao.html", txt: "Automação (manual)", icone: "automacao", pode: "automacao.ver", grupo: "manuais" },
    { id: "certificados", href: "certificados.html", txt: "Certificados (OCR)", icone: "certificados", pode: "certificados.ver", grupo: "manuais" },
    { id: "usuarios", href: "usuarios.html", txt: "Usuários e acessos", icone: "chave", pode: "admin.usuarios", grupo: "admin" },
  ];
  // outros sistemas da empresa: aparecem para todos os usuários e abrem numa guia nova.
  // "?de=portal" faz o outro sistema mostrar o botão "Voltar ao portal".
  const OUTROS_SISTEMAS = [
    { id: "atendimento", href: "atendimento.html?de=portal", txt: "Atendimento do chat", icone: "acompanhamento", pode: ["atendimento.ver", "atendimento.aso"] },
    { id: "gestao", href: "https://sms.fratellicosulich.tech/?de=portal", txt: "Gestão de Cursos e Treinamentos", icone: "gestao", pode: "gestao.ver" },
    { id: "enfermaria", href: "https://sms.fratellicosulich.tech/?de=portal&visao=enfermaria", txt: "Painel da Enfermaria", icone: "gestao", pode: "enfermaria.ver" },
  ];
  // tarefas e configurações: a mesma regra do banco ("tarefas: pedir" e "config: mudar")
  const TAREFA_PODE = {
    "reef/buscar": ["reef.pedir", "painel.controlar"], "reef/kemis": ["reef.pedir", "painel.controlar"], "reef/cobrar": ["painel.controlar"],
    "reef/regerar": ["reef.pedir"], "reef/enviar": ["reef.pedir"], "reef/lancar": ["reef.pedir"],
    "automacao/executar": ["automacao.pedir", "painel.controlar"], "automacao/ativos": ["painel.controlar"],
    "automacao/ler_arquivos": ["certificados.enviar"], "automacao/anexar": ["certificados.enviar"],
    "automacao/procurar_sp": ["certificados.enviar"],
    "automacao/vencidos": ["painel.controlar"], "automacao/a_vencer": ["painel.controlar"], "automacao/declaracoes": ["painel.controlar"], "automacao/sem_emissor": ["painel.controlar"], "automacao/sem_restricao": ["painel.controlar"], "automacao/faltando": ["painel.controlar"],
    "automacao/peat_validade": ["painel.controlar"], "automacao/aviso_peat": ["painel.controlar"], "automacao/pasta_certificados": ["painel.controlar"],
  };
  const CONFIG_PODE = {
    sistema: ["painel.controlar"], kemis_codigo: ["painel.controlar"], acessos: ["painel.acessos"],
    reef_auto_busca: ["painel.configurar"], reef_auto_kemis: ["painel.configurar"], automacao_auto: ["painel.configurar"],
    reef_auto_prazo: ["painel.configurar"], ativos_auto: ["painel.configurar"], pendencias_auto: ["painel.configurar"], reef_email: ["painel.configurar", "reef.pedir"],
    msg_tratados: ["acompanhamento.tratar", "central.ver"],
  };

  let eu = null;   // { id, email, nome, admin, ativo, troca_senha, permissoes: [...] }
  const pode = (chave) => Array.isArray(chave) ? chave.some((k) => pode(k)) : !!eu && (eu.admin || (eu.permissoes || []).includes(chave)); // aceita lista (22/12)
  const ehAdmin = () => !!eu && !!eu.admin;
  const podeAbrir = (pagina) => { const p = PAGINAS.find((x) => x.id === pagina); return !!p && pode(p.pode); };
  const primeiraPagina = () => (PAGINAS.find((p) => !p.oculto && pode(p.pode)) || {}).href || null;
  const podeTarefa = (sistema, acao) => ehAdmin() || (TAREFA_PODE[`${sistema}/${acao}`] || []).some(pode);
  const podeConfig = (chave) => ehAdmin() || (CONFIG_PODE[chave] || []).some(pode);
  const podePedir = () => ["painel.controlar", "reef.pedir", "automacao.pedir", "certificados.enviar"].some(pode);
  const soLeitura = () => !podePedir();
  /** Nome do acesso: Administrador, um dos perfis (TST, Treinamentos) ou "Acesso personalizado". */
  function nomePerfil(u) {
    u = u || eu;
    if (!u) return "";
    if (u.admin) return "Administrador";
    const tem = [...new Set(u.permissoes || u.perm || [])].sort().join(",");
    if (!tem) return "Sem acesso";
    for (const p of Object.values(PERFIS)) if ([...p.perms].sort().join(",") === tem) return p.nome;
    return "Acesso personalizado";
  }
  function bloqueado(msg) {
    avisar(msg || "Seu acesso não permite fazer isso. Peça a um administrador do portal.", "erro");
    return true;
  }
  /** Lê quem está logado e o que pode fazer. Marca o <html> com as classes pode-* (o portal.css esconde o resto). */
  async function carregarPerfil() {
    const { data, error } = await sb.rpc("meu_perfil");
    if (error) throw error;
    eu = data || null;
    const raiz = document.documentElement;
    for (const c of PERMISSOES) raiz.classList.toggle("pode-" + c.replace(/\./g, "-"), pode(c));
    raiz.classList.toggle("eh-admin", ehAdmin());
    return eu;
  }
  /** Elementos fixos que pedem pelo menos uma de várias permissões: data-pode-algum="a b c". */
  function aplicarPermissoes(raiz) {
    (raiz || document).querySelectorAll("[data-pode-algum]").forEach((e) => {
      e.hidden = !e.dataset.podeAlgum.split(/\s+/).filter(Boolean).some(pode);
    });
  }

  // ------------------------------------------------------------------ senha (igual ao Logística)
  /**
   * Janela "Crie sua senha" (obrigatória no 1º acesso e depois de um reset: não fecha até salvar) ou "Alterar senha".
   * Devolve true quando a senha foi trocada.
   */
  function janelaSenha(obrigatoria) {
    return new Promise((resolver) => {
      const erro = el("p", { class: "erro-senha", role: "alert", hidden: true });
      const nova = el("input", { type: "password", autocomplete: "new-password", minlength: "8", required: true });
      const rep = el("input", { type: "password", autocomplete: "new-password", minlength: "8", required: true });
      const btOk = el("button", { class: "bt-p pri", type: "submit", text: "Salvar senha" });
      const btVoltar = el("button", { class: "bt-p", type: "button", text: obrigatoria ? "Sair" : "Cancelar" });
      const form = el("form", { novalidate: true },
        el("h2", { id: "senha-titulo", text: obrigatoria ? "Crie sua senha" : "Alterar senha" }),
        el("p", { text: obrigatoria
          ? "Primeiro acesso: troque a senha provisória por uma senha sua (mínimo 8 caracteres)."
          : "Digite a nova senha (mínimo 8 caracteres)." }),
        erro,
        el("label", {}, "NOVA SENHA", nova),
        el("label", {}, "REPITA A NOVA SENHA", rep),
        el("div", { class: "acoes" }, btVoltar, btOk));
      const dlg = el("dialog", { class: "senha-dialogo", "aria-labelledby": "senha-titulo", "aria-modal": "true" }, form);
      document.body.append(dlg);
      const fechar = (ok) => { if (dlg.open) dlg.close(); dlg.remove(); resolver(ok); };
      dlg.addEventListener("cancel", (e) => { e.preventDefault(); if (!obrigatoria) fechar(false); });
      btVoltar.addEventListener("click", () => (obrigatoria ? sair() : fechar(false)));
      const falha = (m) => { erro.textContent = m; erro.hidden = false; };
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        erro.hidden = true;
        const a = nova.value, b = rep.value;
        if (a.length < 8) return falha("A senha precisa ter pelo menos 8 caracteres.");
        if (a !== b) return falha("As duas senhas não são iguais.");
        btOk.disabled = true;
        try {
          const { error } = await sb.auth.updateUser({ password: a });
          if (error) {
            return falha(/different from the old|same as/i.test(error.message) ? "A senha nova precisa ser diferente da atual."
              : /weak|short|at least|pwned|leaked|known/i.test(error.message) ? "Senha fraca ou conhecida: use pelo menos 8 caracteres, misturando letras e números."
              : error.message);
          }
          if (obrigatoria) {
            const r = await sb.rpc("senha_trocada");
            if (r.error) return falha("Não consegui liberar o acesso: " + r.error.message);
            if (r.data === false) return falha("A senha nova precisa ser diferente da senha provisória.");
          }
          nova.value = rep.value = "";
          fechar(true);
          avisar("Senha salva.", "ok");
        } finally {
          btOk.disabled = false;
        }
      });
      dlg.showModal();
      nova.focus();
    });
  }

  /** Mensagem no lugar da página quando a pessoa entrou mas não pode ver nada (ou a checagem falhou). */
  function semAcesso(s, erro) {
    const email = (eu && eu.email) || (s && s.user && s.user.email) || "";
    const texto = erro
      ? `Não consegui conferir o seu acesso (${erro.message || erro}). Saia e entre de novo.`
      : !eu ? `O login ${email} não tem cadastro no Portal do SMS. Peça a um administrador do portal para criar o seu acesso.`
        : `O seu usuário (${email}) ainda não tem permissão para nenhuma tela. Peça a um administrador do portal para liberar.`;
    const bt = el("button", { type: "button", class: "bt-p pri", text: "Sair" });
    bt.addEventListener("click", sair);
    return el("div", { class: "sem-acesso" }, el("h1", { text: "Portal do SMS" }), el("p", { text: texto }), bt);
  }
  function mostrarSemAcesso(s, erro) {
    document.body.replaceChildren(semAcesso(s, erro));
  }

  // ------------------------------------------------------------------ usuários (Edge Function admin-usuarios)
  /** Chama a função que cria, muda, reseta e exclui usuários. Devolve a resposta ou lança o erro em português. */
  async function chamarAdmin(corpo) {
    const s = await sessao();
    if (!s) throw new Error("Sua sessão foi encerrada. Entre novamente.");
    const r = await fetch(URL_SB + "/functions/v1/admin-usuarios", {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: String(CFG.supabaseAnonKey || "").trim(), Authorization: "Bearer " + s.access_token },
      body: JSON.stringify(corpo),
    });
    let j = {};
    try { j = await r.json(); } catch (e) { /* resposta sem JSON */ }
    if (!r.ok || j.erro) throw new Error(j.erro || `Não consegui falar com o servidor (${r.status}).`);
    return j;
  }

  // ------------------------------------------------------------------ menu lateral (igual ao Logística)
  function montarMenu(ativo) {
    const item = (p) => el("a", { class: "item" + (p.id === ativo ? " on" : ""), href: p.href, "data-id": p.id, "aria-current": p.id === ativo ? "page" : null },
      icone(p.icone), el("span", { text: p.txt }));
    const vis = PAGINAS.filter((p) => !p.oculto && pode(p.pode));
    const principais = vis.filter((p) => !p.grupo), manuais = vis.filter((p) => p.grupo === "manuais"), admin = vis.filter((p) => p.grupo === "admin");
    const menu = el("div", { class: "menu", id: "menu-itens" });
    if (principais.length) menu.append(el("div", { class: "sec", text: "MENU" }), ...principais.map(item));
    if (manuais.length) {
      // "Telas manuais": grupo que abre e fecha; lembra a escolha e abre sozinho numa tela manual
      let aberto = manuais.some((p) => p.id === ativo);
      if (!aberto) { try { aberto = localStorage.getItem("menu:manuais") !== "0"; } catch (e) { aberto = true; } }
      const itens = el("div", { class: "mod-itens", id: "menu-manuais", hidden: !aberto }, ...manuais.map(item));
      const bt = el("button", { type: "button", "aria-expanded": String(aberto), "aria-controls": "menu-manuais" },
        el("span", { class: "ico" }, icone("ajustes")), el("span", { text: "Telas manuais" }), el("span", { class: "seta" }, icone("chevron")));
      bt.addEventListener("click", () => {
        const abrir = itens.hidden;
        itens.hidden = !abrir;
        bt.setAttribute("aria-expanded", String(abrir));
        try { localStorage.setItem("menu:manuais", abrir ? "1" : "0"); } catch (e) { /* sem armazenamento */ }
      });
      menu.append(el("div", { class: "sec", text: "MÓDULOS" }), el("div", { class: "mod" }, bt, itens));
      manuais.forEach((p, i) => dica(itens.children[i], "Tela manual (avançado). No dia a dia, o automático do Painel faz tudo sozinho."));
    }
    const sistemas = OUTROS_SISTEMAS.filter((p) => !p.pode || pode(p.pode)); // só o que a pessoa pode abrir (21/12/2026)
    if (sistemas.length) {
      menu.append(el("div", { class: "sec", text: "SISTEMAS" }), ...sistemas.map((p) =>
        el("a", { class: "item", href: p.href, target: "_blank", rel: "noopener" },
          icone(p.icone), el("span", { text: p.txt }), el("span", { class: "so-leitor", text: " (abre numa guia nova)" }),
          el("span", { class: "ext" }, icone("externo")))));
    }
    if (admin.length) menu.append(el("div", { class: "sec", text: "ADMINISTRAÇÃO" }), ...admin.map(item));

    // selos do automático e do robô
    const pill = el("span", { class: "robo", tabindex: "0" }, el("i"), el("span", { text: "Robô…" }));
    const pillAuto = pode("painel.ver") ? el("a", { class: "robo", href: "index.html" }, el("i"), el("span", { text: "Automático…" }))
      : el("span", { class: "robo", tabindex: "0" }, el("i"), el("span", { text: "Automático…" }));
    // usuário logado
    // nome curto e iniciais: primeiro e último nome ("Yan do Couto Mauricio Diniz" -> "Yan Diniz", "YD")
    const nome = String((eu && (eu.nome || eu.email)) || "").trim();
    const LIGA = new Set(["da", "de", "do", "das", "dos", "e"]);
    const partes = (nome.includes("@") ? nome.split("@")[0].split(/[._-]+/) : nome.split(/\s+/)).filter((x) => x && !LIGA.has(x.toLowerCase()));
    const ponta = partes.length > 1 ? [partes[0], partes[partes.length - 1]] : partes;
    const iniciais = ponta.map((x) => x[0].toUpperCase()).join("") || "?";
    const curto = nome.includes("@") ? nome : ponta.map((x) => x.charAt(0).toUpperCase() + x.slice(1).toLowerCase()).join(" ");
    const btSenha = el("button", { type: "button", class: "me-senha", text: "Alterar senha" });
    btSenha.addEventListener("click", () => janelaSenha(false));
    const btSair = el("button", { type: "button", class: "me-sair" }, icone("sair"), el("span", { class: "so-leitor", text: "Sair" }));
    btSair.addEventListener("click", sair);
    const btAbrir = el("button", { type: "button", class: "menu-abrir", "aria-expanded": "false", "aria-controls": "menu-itens" },
      icone("menu"), el("span", { text: "Menu" }));
    const nav = el("nav", { class: "side", id: "menu-lateral", "aria-label": "Menu principal" },
      el("a", { class: "brand", href: primeiraPagina() || "index.html" },
        el("img", { src: "assets/img/fratelli-vertical.png", alt: "Fratelli Cosulich", width: "600", height: "198" }),
        el("span", {}, "PORTAL DO SMS", el("br"), "TREINAMENTOS")),
      btAbrir, menu,
      el("div", { class: "selos" }, pillAuto, pill),
      el("div", { class: "me" },
        el("div", { class: "av", "aria-hidden": "true", text: iniciais }),
        el("div", { class: "me-txt" }, el("span", { class: "me-nome", text: curto }), el("span", { class: "me-perfil", text: nomePerfil() }), btSenha),
        btSair));
    btAbrir.addEventListener("click", () => {
      const abrir = !nav.classList.contains("aberto");
      nav.classList.toggle("aberto", abrir);
      btAbrir.setAttribute("aria-expanded", String(abrir));
    });

    // estrutura: menu + conteúdo lado a lado; "Pular para o conteúdo" é o primeiro Tab
    const conteudo = document.querySelector("main");
    const app = el("div", { id: "app" });
    conteudo.before(app);
    app.append(nav, conteudo);
    if (!conteudo.id) conteudo.id = "conteudo";
    conteudo.setAttribute("tabindex", "-1");
    document.body.prepend(el("a", { class: "pular", href: "#" + conteudo.id, text: "Pular para o conteúdo" }));

    dica(btSair, "Sair da conta " + ((eu && eu.email) || ""));
    dica(pill, "Robô no servidor");
    vigiarRobo((info) => {
      pill.className = "robo " + info.estado;
      pill.lastChild.textContent = info.texto;
      dica(pill, info.detalhe);
    });
    vigiarSistema((e) => {
      pillAuto.className = "robo " + ({ ligado: "ligado", erro: "desligado", desligado: "" })[e.estado];
      pillAuto.lastChild.textContent = e.texto;
      dica(pillAuto, e.detalhe + (pode("painel.ver") ? " Iniciar e Parar ficam no Painel." : ""));
    });
  }

  // ------------------------------------------------------------------ automático (Iniciar / Parar)
  const ouvintesSistema = [];
  let sistemaAtual = null;
  function estadoSistema(v) {
    v = v || {};
    const quem = (e) => String(e || "").split("@")[0];   // só o nome, sem o domínio do e-mail
    if (v.ligado) return { estado: "ligado", texto: v.so_conferir ? "Automático ligado – só conferindo" : "Automático ligado", v,
      detalhe: `Ligado${v.ligado_por ? " por " + quem(v.ligado_por) : ""}${v.ligado_em ? " em " + dataHora(v.ligado_em) : ""}.`
        + (v.so_conferir ? " Nada é gravado nem enviado." : "") };
    if (v.parado_por_erro) return { estado: "erro", texto: "Parado por erro", v,
      detalhe: `Parado ${v.parado_em ? "em " + dataHora(v.parado_em) : ""}: ${v.parado_por_erro}` };
    return { estado: "desligado", texto: "Automático desligado", v,
      detalhe: v.desligado_por ? `Desligado por ${quem(v.desligado_por)}${v.desligado_em ? " em " + dataHora(v.desligado_em) : ""}.` : "Clique em Iniciar no Painel." };
  }
  function vigiarSistema(cb) {
    ouvintesSistema.push(cb);
    if (ouvintesSistema.length > 1) { if (sistemaAtual) cb(estadoSistema(sistemaAtual)); return; }
    const avisarTodos = () => ouvintesSistema.forEach((f) => f(estadoSistema(sistemaAtual)));
    const carregar = async () => {
      const { data } = await sb.from("configuracoes").select("valor").eq("chave", "sistema").maybeSingle();
      sistemaAtual = (data && data.valor) || { ligado: false };
      avisarTodos();
    };
    carregar();
    sb.channel("sistema").on("postgres_changes", { event: "UPDATE", schema: "public", table: "configuracoes", filter: "chave=eq.sistema" }, (p) => {
      if (p.new && p.new.valor) { sistemaAtual = p.new.valor; avisarTodos(); }
    }).subscribe();
    setInterval(carregar, 10000);
  }
  async function ligarSistema(ligar, opcoes) {
    if (!pode("painel.controlar") && bloqueado("Seu acesso não liga nem para o automático. Peça a um administrador do portal.")) return false;
    const s = await sessao();
    const quem = s && s.user ? s.user.email : "";
    const valor = ligar
      ? { ligado: true, ligado_por: quem, ligado_em: new Date().toISOString(), parado_por_erro: null, so_conferir: !!(opcoes && opcoes.so_conferir) }
      : { ligado: false, desligado_por: quem, desligado_em: new Date().toISOString(), parado_por_erro: null };
    const { data, error } = await sb.from("configuracoes").update({ valor }).eq("chave", "sistema").select();
    if (error || !data || !data.length) {
      avisar("Não consegui " + (ligar ? "ligar" : "parar") + (error ? ": " + error.message : " (rode o 03_modo_automatico.sql no Supabase)."), "erro");
      return false;
    }
    sistemaAtual = valor;
    ouvintesSistema.forEach((f) => f(estadoSistema(sistemaAtual)));
    avisar(ligar ? (valor.so_conferir ? "Automático ligado em SÓ CONFERIR: nada será gravado no VLP." : "Automático ligado. O robô começa em instantes.")
      : "Automático parado.", ligar ? "ok" : "");
    return true;
  }

  const ouvintesRobo = [];
  let roboAtual = null;
  function estadoRobo(r) {
    if (!r) return { estado: "desligado", texto: "Robô desligado", detalhe: "O robô nunca se conectou. Ligue o INICIAR_ROBO.bat no servidor." };
    const idade = (Date.now() - new Date(r.visto_em).getTime()) / 1000;
    if (idade > 45) return { estado: "desligado", texto: "Robô desligado", detalhe: `Visto pela última vez ${haQuanto(r.visto_em)}. As tarefas ficam na fila até ele ligar.`, r };
    if (r.tarefa) {
      // robô com 4 filas (REEF/Kemis, Automação, Portal: Vencidos e Faltando, Portal: rotinas rápidas)
      const n = r.info && Array.isArray(r.info.tarefas) ? r.info.tarefas.length : 1;
      const detalhe = n > 1 ? `Executando ${n} tarefas ao mesmo tempo (uma por fila). As novas esperam a vez da fila delas.`
        : "Executando uma tarefa. As das outras filas (REEF/Kemis, Automação e as duas do portal) podem começar junto.";
      return { estado: "ocupado", texto: "Robô trabalhando", detalhe, r };
    }
    return { estado: "ligado", texto: "Robô ligado", detalhe: "Pronto para executar.", r };
  }
  function vigiarRobo(cb) {
    ouvintesRobo.push(cb);
    if (ouvintesRobo.length > 1) { cb(estadoRobo(roboAtual)); return; }
    const avisarTodos = () => ouvintesRobo.forEach((f) => f(estadoRobo(roboAtual)));
    const carregar = async () => {
      const { data } = await sb.from("robo_status").select("*").order("visto_em", { ascending: false }).limit(1);
      roboAtual = data && data[0] ? data[0] : null;
      avisarTodos();
    };
    carregar();
    sb.channel("robo").on("postgres_changes", { event: "*", schema: "public", table: "robo_status" }, (p) => {
      if (p.new && p.new.visto_em) { roboAtual = p.new; avisarTodos(); }
    }).subscribe();
    setInterval(carregar, 20000);
  }

  // ------------------------------------------------------------------ tarefas
  /** Trava o botão que disparou a ação enquanto o pedido vai ao banco (evita pedir a mesma tarefa duas vezes). */
  async function comBotaoOcupado(fn) {
    const bt = document.activeElement && document.activeElement.closest ? document.activeElement.closest("button") : null;
    const estava = bt ? bt.disabled : false;
    if (bt) { bt.disabled = true; bt.setAttribute("aria-busy", "true"); }
    try { return await fn(); }
    finally { if (bt) { bt.disabled = estava; bt.removeAttribute("aria-busy"); } }
  }
  async function criarTarefa(sistema, acao, parametros) {
    if (!podeTarefa(sistema, acao)) { bloqueado("Seu acesso não pede essa tarefa. Peça a um administrador do portal."); throw new Error("sem permissão"); }
    return comBotaoOcupado(async () => {
      const { data, error } = await sb.from("tarefas").insert({ sistema, acao, parametros: parametros || {} }).select().single();
      if (error) { avisar("Não consegui pedir a tarefa: " + error.message, "erro"); throw error; }
      avisar("Pedido enviado ao robô.", "ok");
      return data;
    });
  }
  async function cancelarTarefa(id) {
    const { data, error } = await sb.from("tarefas").update({ cancelar: true }).eq("id", id).select("id");
    if (error) avisar("Não consegui cancelar: " + error.message, "erro");
    else if (!data || !data.length) avisar("Seu acesso só cancela as tarefas que você pediu.", "erro");
    else avisar("Cancelamento pedido. O robô para em alguns segundos.");
  }
  async function ultimaTarefa(sistema, acao, filtroStatus) {
    let q = sb.from("tarefas").select("*").eq("sistema", sistema).eq("acao", acao);
    if (filtroStatus) q = q.in("status", filtroStatus);
    const { data } = await q.order("criado_em", { ascending: false }).limit(1);
    return data && data[0] ? data[0] : null;
  }
  async function listarTarefas(sistema, acao, limite) {
    let q = sb.from("tarefas").select("*");
    if (sistema) q = q.eq("sistema", sistema);
    if (acao) q = q.eq("acao", acao);
    const { data } = await q.order("criado_em", { ascending: false }).limit(limite || 10);
    return data || [];
  }
  function nomeAcao(t) { return NOMES_ACAO[`${t.sistema}/${t.acao}`] || `${t.sistema}/${t.acao}`; }
  function resumoCurto(t) {
    const r = t.resumo || {};
    if (t.status === "erro") return t.erro || "erro";
    if (t.status === "cancelada") return t.erro || "cancelada";
    if (t.status === "pendente") return "esperando o robô";
    if (t.status === "rodando") return t.progresso ? `${t.progresso.atual}/${t.progresso.total}` : "rodando…";
    const k = `${t.sistema}/${t.acao}`;
    if (k === "reef/buscar" || k === "reef/regerar") return `${r.no_formulario ?? "?"} no formulário, ${r.retirados ?? "?"} retirados`;
    if (k === "reef/enviar") return `e-mail enviado; ${r.criadas ?? 0} solicitação(ões) criada(s)` + (r.erros ? `, ${r.erros} com erro` : "");
    if (k === "reef/lancar") return (r.criar ? `${r.criadas ?? 0} criada(s)` : `${r.a_lancar ?? 0} para lançar`) + (r.erros ? `, ${r.erros} com erro` : "");
    if (k === "reef/kemis") return `${r.aprovados ?? 0} aprovados, ${r.atualizados ?? 0} → Apto` + (r.erros ? `, ${r.erros} com erro` : "");
    if (k === "automacao/executar" || k === "automacao/anexar" || k === "automacao/ativos") return `${r.gravados ?? 0} gravado(s), ${r.pendentes ?? 0} pendente(s), ${r.erros ?? 0} erro(s)`;
    if (k === "automacao/vencidos") return `${r.lancados ?? 0} lançado(s), ${r.sem_certificado ?? 0} sem certificado válido, ${(r.conferir ?? 0) + (r.fora_do_robo ?? 0)} para conferir, ${r.erros ?? 0} erro(s)`;
    if (k === "automacao/a_vencer") return `${r.no_email ?? 0} sem renovação, ${r.com_solicitacao ?? 0} com data marcada, ${r.lancados ?? 0} lançado(s), ${r.afastados ?? 0} afastado(s) fora` + (r.email ? ` – ${r.email}` : "");
    if (k === "automacao/faltando") return `${r.lancados ?? 0} lançado(s), ${r.sem_certificado ?? 0} sem certificado válido, ${(r.conferir ?? 0) + (r.fora_do_robo ?? 0)} para conferir, ${r.erros ?? 0} erro(s)`;
    if (k === "automacao/sem_restricao") return `${r.vinculados ?? 0} ligado(s), ${r.criadas ?? 0} com restrição criada, ${r.conferir ?? 0} para conferir, ${r.erros ?? 0} erro(s)`;
    if (k === "automacao/declaracoes") return `${r.substituidas ?? 0} substituída(s), ${r.sem_documento ?? 0} sem documento novo, ${r.erros ?? 0} erro(s)`;
    if (k === "automacao/pasta_certificados") return `${r.lancados ?? 0} ${r.conferir_modo ? "a lançar" : "lançado(s)"}, ${r.ja_tratados ?? 0} já atualizado(s), ${r.vencidos ?? 0} vencido(s) na pasta, ${r.conferir ?? 0} para conferir, ${r.erros ?? 0} erro(s)`;
    if (k === "automacao/aviso_peat") return `${r.total ?? 0} PEAT CONTINUADO (${r.vencidos ?? 0} vencido(s), ${r.vencendo ?? 0} vencendo)` + (r.enviados === undefined ? "" : ` – ${r.enviados} ${r.conferir_modo ? "a avisar" : "avisado(s)"} pelo app`) + (r.email ? ` – ${r.email}` : "");
    if (k === "automacao/peat_validade") return `${r.alterados ?? 0} validade(s) ${r.conferir_modo ? "a mudar" : "mudada(s)"}, ${r.ja_tratados ?? 0} já tratado(s), ${r.conferir ?? 0} para conferir, ${r.erros ?? 0} erro(s)`;
    if (k === "automacao/sem_emissor") return `${r.gravados ?? 0} emissor(es), ${(r.divergencias ?? 0) + (r.sem_pdf ?? 0)} divergência(s), ${r.erros ?? 0} erro(s)`;
    if (k === "automacao/procurar_sp") return r.erro_geral || `${r.achados ?? 0} achado(s) de ${r.total ?? 0}; ${r.sem_pasta ?? 0} sem pasta, ${r.sem_arquivo ?? 0} sem arquivo – confira em Faltando no VLP`;
    if (k === "automacao/ler_arquivos") return `${r.total ?? 0} PDF(s) lido(s)` + (r.conferir_leitura ? `, ${r.conferir_leitura} para conferir` : "") + " – confira em Certificados (OCR)";
    if (k === "reef/cobrar") return `${r.datas_acertadas ?? 0} data(s) acertada(s), ${r.cobrados ?? 0} cobrado(s); ${r.lidas ?? 0} leram, ${r.nao_lidas ?? 0} não leram`;
    return "";
  }
  function nomeStatus(status) { return NOMES_STATUS[status] || status; }
  function seloStatus(status) { return el("span", { class: "status " + status, text: NOMES_STATUS[status] || status }); }
  const terminou = (t) => t && ["concluida", "erro", "cancelada"].includes(t.status);

  // ------------------------------------------------------------------ andamento em linguagem simples
  // Cada linha do registro do robô vira um passo para quem não é técnico:
  //   etapa (o que está fazendo agora) · conclui (fecha a etapa atual) · contador (atualiza "3 de 12" na etapa)
  //   ok · atencao · erro · info · resumo · fim · fim-erro   — null = linha técnica, não aparece.
  const SISTEMAS = { "SharePoint (Lighthouse)": "SharePoint da Lighthouse", "SHAREPOINT LIGHTHOUSE": "SharePoint da Lighthouse",
    KEMIS: "Kemis", ASURRE: "Asurre", LIGHTHOUSE: "Lighthouse", VLP: "VLP" };
  // nomes em maiúsculas dos cabeçalhos ("SHAREPOINT FRATELLI") viram "SharePoint da Fratelli"
  const nomeSis = (s) => SISTEMAS[s] || (/^[A-ZÇÃÕÉ ]+$/.test(s)
    ? s.toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase()).replace(/^Sharepoint (\S+)$/, "SharePoint da $1") : s);
  const pl = (n, um, varios) => `${n} ${Number(n) === 1 ? um : varios}`;
  const lista = (s) => s.replace(/, ([^,]+)$/, " e $1");
  const modo = (s) => (/SÓ CONFERIR/i.test(s) ? " (só conferindo, nada é gravado)" : /GRAVA/i.test(s) ? " e gravando no VLP" : "");
  const R = (tipo, texto) => ({ tipo, texto });
  const REGRAS = [
    // linhas técnicas
    [/^(Leitura de PDF|Microsoft: conta escolhida|\(ATENÇÃO|\.\.\. esperando sair|Dados d[ao] |Fornecedores do VLP atualizados|Mensagem do app: \d+ colaborador)/, () => null],
    // cabeçalhos
    [/^=====\s*(?:Automático|Site):\s*(.+?),\s*cursos de (\S+) a (\S+)\s*[–-]\s*(.+?)\s*=====$/, (m) => R("info", `Procurando cursos de ${m[2]} a ${m[3]} em ${lista(m[1])}${modo(m[4])}.`)],
    [/^=====\s*Anexar (\d+) arquivo\(s\) ao VLP\s*[–-]\s*(.+?)\s*=====$/, (m) => R("info", `Anexando ${pl(m[1], "arquivo", "arquivos")} ao VLP${modo(m[2]).replace(" e gravando no VLP", "")}.`)],
    [/^=====\s*(.+?)\s*=====$/, (m) => R("info", m[1].replace(/\s*[–-]\s*(SÓ CONFERIR.*|GRAVA.*)$/i, (x, y) => modo(y)))],
    [/^===\s*(.+?)\s*===$/, (m) => {
      const t = m[1].replace(/\s*\(.*?\)/g, "").replace(/\s*[–-]\s*curso de .*$/, "").replace(/\s*->\s*/g, " → ");
      const k = /^([A-ZÇÃÕÉ ]+):\s*(.+)$/.exec(t);
      return R("etapa", k ? `${nomeSis(k[1].trim())}: ${k[2]}` : t);
    }],
    [/^Começando:/, () => R("info", "O robô pegou a tarefa.")],
    // entrar nos sistemas
    [/^Entrando no (.+?)\.{3}$/, (m) => R("etapa", `Entrando no ${nomeSis(m[1])}`)],
    [/^(VLP|Kemis|Asurre|SharePoint) ok\.?$/, (m) => R("conclui", `Entrou no ${nomeSis(m[1])}`)],
    [/^Aguardando login no (\S+)|Faça o login ou digite o código/, () => R("login", "Precisa de alguém: faça o login na janela que o robô abriu no computador dele.")],
    // contadores
    [/^Kemis:? página (\d+)\/(\d+)/, (m) => R("contador", `página ${m[1]} de ${m[2]}`)],
    [/^\((\d+)\/(\d+)\)/, (m) => R("contador", `${m[1]} de ${m[2]}`)],
    // Kemis → Apto
    [/^Kemis: aprovados de (\S+) a (\S+?)\.*$/, (m) => R("etapa", `Procurando certificados aprovados no Kemis (${m[1]} a ${m[2]})`)],
    [/^(\d+) aprovado\(s\) – conferindo (\d+) no VLP(?: \((\d+) já estavam Apto hoje\))?/, (m) => R("etapa", `Conferindo ${pl(m[2], "certificado", "certificados")} no VLP`)],
    [/^(\d+) certificado\(s\) novo\(s\) – passando para Apto/, (m) => R("etapa", `Passando ${pl(m[1], "colaborador", "colaboradores")} para Apto no VLP`)],
    [/^(.+?) – (NR-[\w/-]+) \([\d/]+\): Atualizada para Apto.*?válido até ([\d/]+)/, (m) => R("ok", `${m[1]} — ${m[2]} agora está Apto (válido até ${m[3]})`)],
    [/^Kemis: (\d+) aprovado\(s\), (\d+) atualizado\(s\) para Apto, (\d+) sem certificado/, (m) => R("resumo", `${pl(m[2], "passou", "passaram")} para Apto · ${m[3]} ainda sem certificado · ${pl(m[1], "aprovado", "aprovados")} no Kemis`)],
    [/^Resultado: (?:\d+ linha\(s\), )?(\d+) gravado\(s\) no VLP, (\d+) pendente\(s\), (\d+) erro\(s\)/, (m) => R("resumo", `${pl(m[1], "gravado", "gravados")} no VLP · ${m[2]} para conferir · ${pl(m[3], "erro", "erros")}`)],
    // automação
    [/^(.+?) \((.+?)\): colaborador desligado em ([\d/]+)/, (m) => R("atencao", `${m[1]} (${m[2]}) foi desligado em ${m[3]}; nada foi criado.`)],
    [/^Nome '(.+?)' não existe no VLP/, (m) => R("atencao", `${m[1]} não foi achado no VLP; confira o nome.`)],
    [/^Cache de datas/, () => null],
    [/^(.+?) \((.+?)\): (\d+\/\d+) (.+?) -> (.+?)(?: \((.+)\))?$/, (m) => R("ok", `${m[1]} — ${m[2]}: passou de ${m[4]} para ${m[5]}${m[6] ? ` (${m[6]})` : ""}`)],
    [/^(.+?) \((.+?)\): criada (\S+)/, (m) => R("ok", `${m[1]} — solicitação ${m[3]} criada (${m[2]})`)],
    [/^(.+?) – (NR-[\w/-]+): criada (\S+)/, (m) => R("ok", `${m[1]} — solicitação ${m[3]} criada (${m[2]})`)],
    [/^(.+?) – (NR-[\w/-]+): Já fez o curso/, (m) => R("info", `${m[1]} já tinha feito o ${m[2]}.`)],
    [/^Conferindo (\d+) arquivo\(s\) do fornecedor/, (m) => R("etapa", `Conferindo ${pl(m[1], "documento", "documentos")} dos fornecedores`)],
    [/^Fornecedor x VLP: (\d+)/, (m) => R("info", m[1] === "0" ? "Todo documento dos fornecedores já tem solicitação no VLP."
      : `${pl(m[1], "pessoa tem", "pessoas têm")} documento do fornecedor e ainda sem solicitação no VLP.`)],
    [/^(.+?) pendentes no VLP(?: \((.+?)\))?: (\d+)$/, (m) => R("info", `${m[3]} de ${m[1]} pendentes no VLP${m[2] ? ` (${nomeSis(m[2])})` : ""}.`)],
    [/^(.+?) pendentes no VLP: (\d+)\s*\|\s*(.+?) aprovados no Asurre: (\d+)/, (m) => R("info", `${m[2]} de ${m[1]} pendentes no VLP · ${m[4]} de ${m[3]} aprovados no Asurre.`)],
    [/^VLP: (\d+) solicitação\(ões\) de (.+?) Em andamento/, (m) => R("info", `${pl(m[1], "solicitação", "solicitações")} de ${m[2]} em aberto no VLP.`)],
    [/^(\d+) registros lidos do Asurre/, (m) => R("info", `${pl(m[1], "registro lido", "registros lidos")} no Asurre.`)],
    [/^(\d+) PDFs encontrados no SharePoint/, (m) => R("info", `${pl(m[1], "arquivo achado", "arquivos achados")} no SharePoint.`)],
    [/^(\d+) aprovados de (.+?) no período/, (m) => R("info", `${pl(m[1], "aprovado", "aprovados")} de ${m[2]} no período.`)],
    [/^(\d+) inscrito\(s\) com data/, (m) => R("info", `${pl(m[1], "inscrito", "inscritos")} com data marcada.`)],
    [/^Lendo (\d+) PDF/, (m) => R("etapa", `Lendo ${pl(m[1], "arquivo", "arquivos")}`)],
    [/^\d+ (.+?\.pdf): (.+)$/i, (m) => R("info", m[2])],
    [/^Leitura pronta: (\d+)/, (m) => R("ok", `${pl(m[1], "arquivo lido", "arquivos lidos")}. Confira na tela e clique em Enviar para o VLP.`)],
    // REEF
    [/^Baixando relatório "(.+?)"/, (m) => R("etapa", `Baixando o relatório "${m[1]}" do VLP`)],
    [/^Kemis: conferindo (\d+) colaborador/, (m) => R("etapa", `Conferindo ${pl(m[1], "colaborador", "colaboradores")} no Kemis`)],
    [/^(.+?): Kemis: (.+)$/, (m) => R("info", `${m[1]}: ${m[2]}`)],
    [/^Preenchendo o formulário/, () => R("etapa", "Preenchendo o formulário da REEF")],
    [/^Gerando relatório/, () => R("etapa", "Montando o relatório")],
    [/^Pronto: (\d+) no formulário, (\d+) retirados/, (m) => R("resumo", `${m[1]} no formulário · ${pl(m[2], "retirado", "retirados")}`)],
    [/^Enviando o formulário por e-mail/, () => R("etapa", "Enviando o formulário por e-mail para a REEF")],
    [/^Enviando pelo Outlook/, () => R("info", "Usando o Outlook deste computador.")],
    [/^Gmail bloqueado/, () => R("info", "O Gmail está bloqueado na rede; vai pelo Outlook.")],
    [/^E-mail enviado/, () => R("ok", "E-mail enviado para a REEF")],
    [/^Criando as solicitações/, () => R("etapa", "Criando as solicitações no VLP")],
    [/^Mensagem do app criada: "(.+?)"\. Adicionando (\d+)/, (m) => R("etapa", `Preparando a mensagem "${m[1]}" no app para ${pl(m[2], "pessoa", "pessoas")}`)],
    [/^Mensagem do app ENVIADA/, () => R("ok", "Mensagem enviada no app")],
    [/^Mensagem (?:do app )?enviada para (\d+)/, (m) => R("ok", `${pl(m[1], "pessoa recebeu", "pessoas receberam")} a mensagem`)],
    [/^Mensagem "(.+?)" de (\S+): (\d+) de (\d+) leram/, (m) => R("info", `"${m[1]}" (${m[2]}): ${m[3]} de ${m[4]} leram.`)],
    [/^Prazo REEF: solicitações Em andamento/, () => R("etapa", "Procurando solicitações da REEF em andamento")],
    [/^(\d+) solicitação\(ões\) REEF Em andamento/, (m) => R("info", `${pl(m[1], "solicitação", "solicitações")} da REEF em andamento.`)],
    [/^Cobrando (\d+) colaborador\(es\) pelo app/, (m) => R("etapa", `Cobrando ${pl(m[1], "pessoa", "pessoas")} pelo app`)],
    [/^Prazo REEF: (.+)$/, (m) => R("resumo", m[1].replace(/\(s\)|\(ões\)/g, ""))],
    // fim, erros e avisos
    [/^Concluída\.?$/, () => R("fim", "Pronto, tarefa terminada.")],
    [/^Terminou com erro/, () => R("fim-erro", "A tarefa parou por causa de um erro.")],
    [/^ERRO:?\s*(.+)$/, (m) => R("erro", m[1])],
    [/^AVISO:?\s*(.+)$/, (m) => R("atencao", m[1])],
  ];
  function traduzirLog(bruta) {
    const t = String(bruta || "").split("\n").map((s) => s.trim()).find(Boolean);
    if (!t) return null;
    for (const [re, fazer] of REGRAS) {
      const m = re.exec(t);
      if (m) return fazer(m);
    }
    return R(/ERRO/.test(t) ? "erro" : "info", t);
  }

  /**
   * Quadro de uma tarefa: situação, barra de progresso, botão Cancelar e o andamento ao vivo.
   * opcoes.resumo(tarefa) -> lista de [texto, valor, classe] para os "chips" do resumo.
   * opcoes.aoTerminar(tarefa) é chamado quando ela termina.
   * opcoes.semLog: não mostra o andamento do robô linha a linha (só situação, barra e resumo).
   */
  let numCanal = 0;
  function QuadroTarefa(container, opcoes) {
    opcoes = opcoes || {};
    const semLog = !!opcoes.semLog;
    const titulo = el("span", { class: "titulo" });
    const selo = el("span");
    const quando = el("span", { class: "quando" });
    const btCancelar = el("button", { class: "bt pequeno linha", type: "button", hidden: true }, icone("fechar"), "Cancelar");
    const barra = el("div");
    const resumo = el("div", { class: "resumo", hidden: true });
    const consoleEl = el("div", { class: "console", role: "log", "aria-live": "off", tabindex: "0" });
    // andamento para leigos: "o que está fazendo agora" + lista de passos; o registro técnico fica guardado num "ver mais"
    const agoraTxt = el("span", { class: "passo-agora-txt" }), agoraConta = el("span", { class: "conta" });
    const agoraEl = el("p", { class: "passo-agora", "aria-live": "polite", hidden: true }, agoraTxt, agoraConta);
    const passosEl = el("ol", { class: "passos", tabindex: "0", "aria-label": "O que o robô fez" });
    const andamento = el("div", { class: "andamento" }, agoraEl, passosEl,
      el("details", { class: "tecnico" }, el("summary", { text: "Ver registro técnico" }), consoleEl));
    const caixa = el("section", { class: "tarefa", hidden: true },
      el("div", { class: "tarefa-cab" }, titulo, selo, quando, btCancelar),
      el("div", { class: "barra" }, barra), resumo, ...(semLog ? [] : [andamento]));
    container.append(caixa);

    let atual = null, canal = null, timer = null, ultimoLog = 0, avisouFim = false;
    let etapa = null, ultimoTexto = "", esperandoLogin = false;

    function linha(texto, em, classe) {
      const perto = consoleEl.scrollHeight - consoleEl.scrollTop - consoleEl.clientHeight < 40;
      consoleEl.append(el("span", { class: "h", text: hora(em) + "  " }), el("span", { class: classe || "", text: texto + "\n" }));
      if (perto) consoleEl.scrollTop = consoleEl.scrollHeight;
      passo(texto, em);
    }
    function item(classe, texto, em) {
      const perto = passosEl.scrollHeight - passosEl.scrollTop - passosEl.clientHeight < 40;
      const li = el("li", { class: "passo " + classe },
        el("span", { class: "passo-txt", text: texto }), el("span", { class: "conta" }), el("time", { class: "passo-hora", text: hora(em) }));
      passosEl.append(li);
      if (perto) passosEl.scrollTop = passosEl.scrollHeight;
      return li;
    }
    function fecharEtapa(estado) {
      if (!etapa) return;
      etapa.classList.replace("p-atual", estado);
      etapa.querySelector(".conta").textContent = "";
      etapa = null;
    }
    function mostrarAgora() {
      const rodando = atual && !terminou(atual);
      agoraEl.hidden = !rodando;
      if (!rodando) return;
      agoraEl.classList.toggle("p-atencao", esperandoLogin);
      agoraTxt.textContent = esperandoLogin ? "Esperando alguém fazer o login na janela do robô"
        : etapa ? etapa.querySelector(".passo-txt").textContent
        : atual.status === "pendente" ? "Na fila, esperando o robô" : "Começando…";
      agoraConta.textContent = !esperandoLogin && etapa ? etapa.querySelector(".conta").textContent : "";
    }
    function passo(bruta, em) {
      const p = traduzirLog(bruta);
      if (!p) return;
      if (p.tipo === "contador") {
        if (etapa) etapa.querySelector(".conta").textContent = p.texto;
        return mostrarAgora();
      }
      if (p.texto === ultimoTexto) return;            // o robô às vezes repete o mesmo aviso
      ultimoTexto = p.texto;
      if (p.tipo === "login") { esperandoLogin = true; item("p-atencao", p.texto, em); return mostrarAgora(); }
      if (p.tipo === "conclui" || p.tipo === "etapa") esperandoLogin = false;
      if (p.tipo === "conclui") {
        if (etapa) { etapa.querySelector(".passo-txt").textContent = p.texto; fecharEtapa("p-ok"); }
        else item("p-ok", p.texto, em);
      } else if (p.tipo === "etapa") {
        fecharEtapa("p-ok");
        const acabou = terminou(atual);
        const li = item("p-etapa " + (acabou ? "p-ok" : "p-atual"), p.texto, em);
        if (!acabou) etapa = li;
      } else {
        if (p.tipo === "fim") fecharEtapa("p-ok");
        if (p.tipo === "fim-erro") fecharEtapa("p-erro");
        item("p-" + p.tipo, p.texto, em);
      }
      mostrarAgora();
    }
    function desenhar(t) {
      atual = t;
      caixa.hidden = false;
      titulo.textContent = nomeAcao(t) + (t.automatica ? " (automático)" : "");
      selo.replaceChildren(seloStatus(t.status));
      quando.textContent = `pedido ${dataHora(t.criado_em)} por ${t.criado_por_email || "—"}` + (t.terminado_em ? `, terminou ${dataHora(t.terminado_em)}` : "");
      // quem controla o automático cancela qualquer uma; os outros, só as que pediram (o banco confere)
      btCancelar.hidden = terminou(t) || t.cancelar || !(pode("painel.controlar") || (eu && t.criado_por === eu.id));
      const p = t.progresso;
      barra.style.width = terminou(t) ? "100%" : (p && p.total ? Math.round((100 * p.atual) / p.total) + "%" : (t.status === "rodando" ? "4%" : "0"));
      const chips = opcoes.resumo && t.resumo ? opcoes.resumo(t) : [];
      if (t.status === "cancelada") chips.unshift(["Cancelada", t.erro || "pelo site", "atencao"]);
      else if (t.erro) chips.unshift(["Erro", t.erro, "erro"]);
      if (t.status === "pendente") chips.unshift(["Na fila", "esperando o robô", "atencao"]);
      resumo.hidden = !chips.length;
      resumo.replaceChildren(...chips.map(([k, v, c]) => el("span", { class: "chip " + (c || "") }, k + ": ", el("b", { text: String(v) }))));
      if (terminou(t)) fecharEtapa(t.status === "erro" ? "p-erro" : "p-ok");
      mostrarAgora();
      if (terminou(t) && !avisouFim) {
        avisouFim = true;
        parar();
        if (opcoes.aoTerminar) opcoes.aoTerminar(t);
      }
    }
    let lendo = null;
    function buscarLogs() {
      if (lendo) return lendo;            // uma leitura por vez (senão repete linhas)
      const id = atual && atual.id;
      if (!id || semLog) return Promise.resolve();
      lendo = (async () => {
        try {
          const { data } = await sb.from("tarefa_logs").select("id,em,linha").eq("tarefa_id", id).gt("id", ultimoLog).order("id").limit(1000);
          if (!atual || atual.id !== id) return;
          for (const l of data || []) {
            if (l.id <= ultimoLog) continue;
            ultimoLog = l.id;
            linha(l.linha, l.em, /ERRO/.test(l.linha) ? "e" : "");
          }
        } finally { lendo = null; }
      })();
      return lendo;
    }
    async function recarregar() {
      const { data } = await sb.from("tarefas").select("*").eq("id", atual.id).single();
      if (data) desenhar(data);
    }
    function parar() {
      if (canal) { sb.removeChannel(canal); canal = null; }
      if (timer) { clearInterval(timer); timer = null; }
      buscarLogs();
    }
    btCancelar.addEventListener("click", async () => {
      if (!atual || !(await confirmar({
        titulo: "Cancelar esta tarefa?",
        texto: "O robô para no próximo passo. O que já foi gravado no VLP continua gravado.",
        confirmar: "Cancelar tarefa", cancelar: "Continuar rodando", perigo: true, icone: "fechar",
      }))) return;
      btCancelar.disabled = true;
      await cancelarTarefa(atual.id);
      btCancelar.disabled = false;
    });

    return {
      async seguir(t) {
        parar();
        avisouFim = false;
        ultimoLog = 0;
        consoleEl.replaceChildren();
        passosEl.replaceChildren();
        etapa = null; ultimoTexto = ""; esperandoLogin = false;
        desenhar(t);
        await buscarLogs();
        if (terminou(t)) return;
        // nome único: dois quadros podem seguir a mesma tarefa na mesma página, e canal repetido dá erro no Supabase
        canal = sb.channel("tarefa-" + t.id + "-" + (++numCanal));
        if (!semLog) canal = canal.on("postgres_changes", { event: "INSERT", schema: "public", table: "tarefa_logs", filter: "tarefa_id=eq." + t.id }, (p) => {
          if (p.new.id > ultimoLog) { ultimoLog = p.new.id; linha(p.new.linha, p.new.em, /ERRO/.test(p.new.linha) ? "e" : ""); }
        });
        canal = canal
          .on("postgres_changes", { event: "UPDATE", schema: "public", table: "tarefas", filter: "id=eq." + t.id }, (p) => desenhar(p.new))
          .subscribe();
        // segurança: se o "ao vivo" falhar (rede/proxy), confere a cada 5 s
        timer = setInterval(() => { buscarLogs(); recarregar(); }, 5000);
      },
      esconder() { parar(); caixa.hidden = true; },
      get tarefa() { return atual; },
    };
  }

  // ------------------------------------------------------------------ tabelas
  /** colunas: [{chave, titulo, num?, fmt?(linha)}]; classeLinha(linha) -> "ok" | "atencao" | ... */
  function tabela(container, colunas, linhas, classeLinha, extraLinha) {
    if (!linhas.length) { container.replaceChildren(el("div", { class: "vazio", text: "Nada para mostrar." })); return; }
    const corpo = el("tbody");
    for (const l of linhas) {
      const tr = el("tr", { class: classeLinha ? classeLinha(l) || "" : "" });
      for (const c of colunas) {
        const v = c.fmt ? c.fmt(l, tr) : l[c.chave];
        tr.append(el("td", { class: [c.num ? "num" : (c.nw ? "nw" : ""), c.classe || ""].join(" ").trim() }, v instanceof Node ? v : (v === null || v === undefined ? "" : String(v))));
      }
      if (extraLinha) extraLinha(tr, l);
      corpo.append(tr);
    }
    container.replaceChildren(el("table", {},
      el("thead", {}, el("tr", {}, ...colunas.map((c) => el("th", { scope: "col", text: c.titulo })))), corpo));
  }
  // regra do SMS: colaborador desligado não aparece (linhas antigas gravadas antes da regra também somem).
  // Exceção: arquivos enviados à mão (origem "Arquivo") – quem enviou precisa ver o retorno.
  function ehDesligado(l) {
    if (!l) return false;
    if (l.origem !== "Arquivo" && /^(Desligado|Colaborador desligado)/.test(l.acao || "")) return true;
    if (/^Desligado/.test(l.motivo || "")) return true;                 // busca da REEF
    if (/^DESLIGADO/.test(l.sit_colab || "")) return true;              // Normativas (Kemis)
    if (/^Desligado/.test(l.situacao || "")) return true;
    return false;
  }
  // tira as linhas de desligados E todas as outras linhas da mesma pessoa (ex.: um "Conferir" de quem é desligado)
  function semDesligados(linhas) {
    const chave = (n) => String(n || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
    const fora = new Set(linhas.filter(ehDesligado).map((l) => chave(l.nome)).filter(Boolean));
    return linhas.filter((l) => !ehDesligado(l) && !(l.origem !== "Arquivo" && fora.has(chave(l.nome))));
  }
  async function linhasDe(tabelaNome, tarefaId, ordem) {
    const { data, error } = await sb.from(tabelaNome).select("*").eq("tarefa_id", tarefaId).order(ordem || "id").limit(5000);
    if (error) avisar(error.message, "erro");
    return semDesligados(data || []);
  }

  // ------------------------------------------------------------------ arquivos e configurações
  async function baixar(caminho) {
    const { data, error } = await sb.storage.from("arquivos").createSignedUrl(caminho, 120, { download: true });
    if (error) return avisar("Não consegui baixar: " + error.message, "erro");
    const a = el("a", { href: data.signedUrl, rel: "noopener" });
    document.body.append(a); a.click(); a.remove();
  }
  // ícone do conjunto (desenhos em tokens.css, seção 4); sempre decorativo, ao lado de um texto
  function icone(nome) {
    return el("span", { class: "icone i-" + nome, "aria-hidden": "true" });
  }
  function botoesArquivos(arquivos) {
    return (arquivos || []).map((a) => el("button", { class: "bt pequeno linha", type: "button", onclick: () => baixar(a.caminho) }, icone("baixar"), a.nome));
  }
  async function lerConfig(chave) {
    const { data } = await sb.from("configuracoes").select("valor,atualizado_em,atualizado_por").eq("chave", chave).maybeSingle();
    return data || { valor: {} };
  }
  async function salvarConfig(chave, valor) {
    if (!podeConfig(chave) && bloqueado()) return false;
    const { data, error } = await comBotaoOcupado(() => sb.from("configuracoes").update({ valor }).eq("chave", chave).select());
    if (error || !data || !data.length) {
      avisar("Não consegui salvar" + (error ? ": " + error.message : " (rode o 01_estrutura.sql e ligue o robô uma vez)."), "erro");
      return false;
    }
    avisar("Salvo.", "ok");
    return true;
  }

  // ------------------------------------------------------------------ abas
  function abas(container, nomes, aoTrocar) {
    const botoes = nomes.map(([id, txt]) => el("button", { type: "button", role: "tab", id: "aba-" + id, "aria-controls": "painel-" + id, dataset: { aba: id }, text: txt }));
    container.replaceChildren(...botoes);
    container.setAttribute("role", "tablist");
    document.querySelectorAll("[data-painel]").forEach((p) => {
      p.id = p.id || "painel-" + p.dataset.painel;
      p.setAttribute("role", "tabpanel");
      p.setAttribute("aria-labelledby", "aba-" + p.dataset.painel);
    });
    function ativar(id) {
      botoes.forEach((b) => {
        const sim = b.dataset.aba === id;
        b.classList.toggle("ativa", sim);
        b.setAttribute("aria-selected", sim);
        b.tabIndex = sim ? 0 : -1;     // Tab entra na aba ativa; as setas andam entre as abas
      });
      document.querySelectorAll("[data-painel]").forEach((p) => { p.hidden = p.dataset.painel !== id; });
      try { sessionStorage.setItem("aba:" + location.pathname, id); } catch (e) { /* sem armazenamento */ }
      if (aoTrocar) aoTrocar(id);
    }
    botoes.forEach((b, i) => {
      b.addEventListener("click", () => ativar(b.dataset.aba));
      b.addEventListener("keydown", (e) => {
        const alvo = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: botoes.length - 1 }[e.key];
        if (alvo === undefined) return;
        e.preventDefault();
        const b2 = botoes[(alvo + botoes.length) % botoes.length];
        ativar(b2.dataset.aba);
        b2.focus();
      });
    });
    let inicial = nomes[0][0];
    try { inicial = sessionStorage.getItem("aba:" + location.pathname) || inicial; } catch (e) { /* idem */ }
    if (!nomes.some(([id]) => id === inicial)) inicial = nomes[0][0];
    ativar(inicial);
    return { ativar };
  }

  // ------------------------------------------------------------------ linha do dia (horário de trabalho; cresce se precisar)
  /**
   * Desenha em `caixa` as tarefas de hoje, uma raia por rotina (REEF, Kemis, Automação), com a próxima execução.
   * Busca sozinha as configurações, o estado do automático e a agenda do robô. Devolve { atualizar() }.
   */
  function linhaDoDia(caixa) {
    const NOME_SIT = { concluida: "concluída", erro: "erro", cancelada: "cancelada", rodando: "rodando", pendente: "na fila" };
    let confs = {}, agenda = {}, ligado = false, deHoje = [];
    const horaDe = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const fracao = (d) => (d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60) / 1440;
    function proxIntervalo(chave, minutos) {
      if (!ligado) return null;
      const ult = agenda[chave], agora = new Date();
      if (!ult) return agora;
      const prox = new Date(new Date(ult).getTime() + Math.max(minutos || 30, 10) * 60000);
      return prox <= agora ? agora : prox;
    }
    function proxBusca(hora) {
      if (!ligado) return null;
      const [h, m] = String(hora || "07:00").split(":").map(Number);
      const alvo = new Date(); alvo.setHours(h || 0, m || 0, 0, 0);
      if (agenda.reef_busca_dia === isoLocal(new Date())) { alvo.setDate(alvo.getDate() + 1); return alvo; }
      return alvo <= new Date() ? new Date() : alvo;
    }
    // semanal (Ativos sem CBSP/T-HUET): dia 1 = segunda ... 7 = domingo; "ativos_semana" = semana ISO já feita
    function semanaIso(d) {
      const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
      t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
      const ini = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
      return `${t.getUTCFullYear()}-S${pad(Math.ceil(((t - ini) / 86400000 + 1) / 7))}`;
    }
    function proxSemanal(dia, hora) {
      if (!ligado) return null;
      const [h, m] = String(hora || "06:00").split(":").map(Number);
      const agora = new Date();
      const alvo = new Date(agora); alvo.setHours(h || 0, m || 0, 0, 0);
      alvo.setDate(alvo.getDate() - ((agora.getDay() || 7) - (dia || 1)));
      if (agenda.ativos_semana === semanaIso(agora) || (agenda.ativos_semana === undefined && alvo <= agora)) alvo.setDate(alvo.getDate() + 7);
      return alvo <= agora ? agora : alvo;
    }
    function textoProx(d) {
      if (!d) return "—";
      const agora = new Date();
      const min = Math.round((d - agora) / 60000);
      if (min < 1) return "em instantes";
      if (min < 60) return `em ${min} min`;
      if (isoLocal(d) === isoLocal(agora)) return `às ${horaDe(d)}`;
      const amanha = new Date(agora); amanha.setDate(amanha.getDate() + 1);
      if (isoLocal(d) === isoLocal(amanha)) return `amanhã às ${horaDe(d)}`;
      return `${["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][d.getDay()]} ${pad(d.getDate())}/${pad(d.getMonth() + 1)} às ${horaDe(d)}`;
    }
    const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
    // o que a marca significa: erro da tarefa, tarefa com colaborador que deu erro, ou tudo certo
    const tipo = (t) => (t.status === "erro" ? "erro" : t.status === "concluida" && ((t.resumo || {}).erros || 0) > 0 ? "atencao"
      : t.status === "concluida" ? "ok" : t.status);
    // junta em grupos as tarefas do mesmo tipo que ficaram perto uma da outra (até `folga` minutos)
    // (com `todas`, uma tarefa de outro tipo no meio também quebra o grupo)
    function agrupar(lista, folga, tipoGrupo, todas) {
      const grupos = [];
      let aberto = false;
      for (const t of todas || lista) {
        if (todas && tipo(t) !== tipoGrupo) { aberto = false; continue; }
        const d = new Date(t.criado_em), g = grupos[grupos.length - 1];
        if (aberto && g && (d - g.fim) / 60000 <= folga) { g.fim = d; g.itens.push(t); } else grupos.push({ ini: d, fim: d, itens: [t] });
        aberto = true;
      }
      return grupos;
    }
    function desenhar() {
      const b = confs.reef_auto_busca || {}, k = confs.reef_auto_kemis || {}, a = confs.automacao_auto || {}, at = confs.ativos_auto || {};
      const agora = new Date();
      const raias = [
        { rotulo: "REEF", inc: b.ligado !== false, prox: proxBusca(b.hora), min: 90, de: (t) => t.sistema === "reef" && t.acao !== "kemis" },
        { rotulo: "Normativas", inc: k.ligado !== false, prox: proxIntervalo("reef_kemis", k.minutos), min: k.minutos || 30, de: (t) => t.sistema === "reef" && t.acao === "kemis" },
        { rotulo: "Externos", inc: a.ligado !== false, prox: proxIntervalo("automacao", a.minutos), min: a.minutos || 30, de: (t) => t.sistema === "automacao" && t.acao !== "ativos" },
        { rotulo: "Ativos", inc: at.ligado !== false, prox: proxSemanal(at.dia || 1, at.hora || "06:00"), min: 90, de: (t) => t.sistema === "automacao" && t.acao === "ativos" },
      ];
      // janela do dia: o horário de trabalho (06h–18h), aumentando se houver tarefa ou próxima execução fora dele
      const horasHoje = deHoje.map((t) => new Date(t.criado_em).getHours())
        .concat(raias.map((r) => r.inc && r.prox && isoLocal(r.prox) === isoLocal(agora) ? r.prox.getHours() + 1 : 6), [agora.getHours() + 1]);
      let h0 = Math.min(6, ...horasHoje), h1 = Math.min(24, Math.max(18, ...horasHoje.map((h) => h + 1)));
      if ((h1 - h0) % 2) h0 = Math.max(0, h0 - 1);
      const passo = h1 - h0 > 14 ? 3 : 2;
      const pos = (d) => Math.min(1, Math.max(0, (fracao(d) * 24 - h0) / (h1 - h0)));
      caixa.style.setProperty("--agora", pos(agora).toFixed(4));
      const horas = [];
      for (let h = h0; h <= h1; h += passo) horas.push(h);
      if (horas[horas.length - 1] !== h1) horas.push(h1);
      const escala = el("div", { class: "dia-escala", "aria-hidden": "true" },
        el("span"),
        el("div", { class: "dia-horas" },
          ...horas.map((h) => el("span", { class: "dia-hora", style: `--x:${(h - h0) / (h1 - h0)}`, text: pad(h) + "h" })),
          el("span", { class: "dia-agora", text: "agora " + horaDe(agora) })),
        el("span", { class: "dia-prox dia-cab", text: "Hoje / próxima" }));

      const linhas = raias.map((r) => {
        const tarefas = deHoje.filter(r.de);
        const conta = { ok: 0, erro: 0, atencao: 0 };
        tarefas.forEach((t) => { const c = tipo(t); conta[c] = (conta[c] || 0) + 1; });
        const trilha = el("div", { class: "trilha" });
        // execuções sem problema: uma faixa verde para cada sequência
        for (const g of agrupar(null, Math.max(75, r.min * 1.6), "ok", tarefas)) {
          const x = pos(g.ini), w = Math.max(pos(g.fim) - x, 0);
          const n = g.itens.length;
          const faixa = el("span", { class: "dia-faixa" + (n === 1 ? " sozinha" : ""), style: `--x:${x.toFixed(4)};--w:${w.toFixed(4)}`, "aria-hidden": "true" },
            n > 1 && w > 0.1 ? el("span", { text: (w > 0.22 && r.min < 90 ? `a cada ${r.min} min · ` : "") + `${n} ok` }) : null);
          dica(faixa, n === 1 ? `Concluída às ${horaDe(g.ini)}` : `${n} concluídas sem problema, de ${horaDe(g.ini)} a ${horaDe(g.fim)}`, { semFoco: true });
          trilha.append(faixa);
        }
        // erros e pendências: marca com o número; clique abre a tarefa no Acompanhamento
        for (const c of ["atencao", "erro"]) {
          for (const g of agrupar(tarefas.filter((t) => tipo(t) === c), 20)) {
            const n = g.itens.length, ult = g.itens[n - 1];
            const txt = c === "erro"
              ? `${plural(n, "tarefa terminou com erro", "tarefas terminaram com erro")} às ${horaDe(g.ini)}${n > 1 ? "–" + horaDe(g.fim) : ""}`
              : `${plural(n, "tarefa concluiu", "tarefas concluíram")} com colaborador com erro às ${horaDe(g.ini)}${n > 1 ? "–" + horaDe(g.fim) : ""}`;
            const m = el("a", { class: "dia-alerta " + c, href: "acompanhamento.html#tarefa=" + encodeURIComponent(ult.id), style: `--x:${pos(g.ini).toFixed(4)}`,
              "aria-label": `${r.rotulo}: ${txt}. Abrir a tarefa.` }, c === "erro" && n === 1 ? el("span", { class: "dia-x", "aria-hidden": "true" }) : String(n));
            dica(m, txt + " – clique para ver", { semFoco: true });
            trilha.append(m);
          }
        }
        // rodando agora / na fila / canceladas
        for (const t of tarefas.filter((t) => ["rodando", "pendente", "cancelada"].includes(t.status))) {
          const m = el("span", { class: "marca-dia " + t.status, style: `--x:${pos(new Date(t.criado_em)).toFixed(4)}`, "aria-hidden": "true" });
          dica(m, `${nomeAcao(t)}: ${NOME_SIT[t.status] || t.status} às ${horaDe(new Date(t.criado_em))}`, { semFoco: true });
          trilha.append(m);
        }
        const prox = r.inc ? r.prox : null;
        if (prox && isoLocal(prox) === isoLocal(agora)) {
          const m = el("span", { class: "marca-dia futura", style: `--x:${pos(prox).toFixed(4)}`, "aria-hidden": "true" });
          dica(m, `Próxima ${r.rotulo}: ${textoProx(prox)}`, { semFoco: true });
          trilha.append(m);
        }
        const partes = [];
        if (conta.ok) partes.push(el("span", { class: "ok", text: `${conta.ok} ok` }));
        if (conta.atencao) partes.push(el("span", { class: "atencao", text: plural(conta.atencao, "parcial", "parciais") }));
        if (conta.erro) partes.push(el("span", { class: "erro", text: plural(conta.erro, "erro", "erros") }));
        if (!tarefas.length) partes.push(el("span", { text: "nada hoje" }));
        else if (!partes.length) partes.push(el("span", { text: plural(tarefas.length, "tarefa", "tarefas") }));
        const quando = !r.inc ? "fora do automático" : (prox ? textoProx(prox) : "desligado");
        const resumoTxt = partes.map((p) => p.textContent).join(", ");
        return el("div", { class: "dia-raia" + (r.inc ? "" : " fora") },
          el("span", { class: "dia-rotulo", text: r.rotulo }),
          trilha,
          el("span", { class: "dia-prox", "aria-hidden": "true" },
            el("span", { class: "dia-conta" }, ...partes.flatMap((p, i) => (i ? [" · ", p] : [p]))),
            el("span", { class: "dia-quando", text: quando })),
          el("span", { class: "so-leitor", text: `${r.rotulo}: hoje ${resumoTxt}; próxima: ${quando}.` }));
      });
      const legenda = el("div", { class: "legenda dia-legenda", "aria-hidden": "true" },
        el("span", { class: "dia-leg faixa", text: "rodou sem problema" }),
        el("span", { class: "dia-leg erro", text: "erro (clique abre a tarefa)" }),
        el("span", { class: "dia-leg atencao", text: "parcial: concluiu, mas algum colaborador deu erro" }),
        el("span", { class: "dia-leg rodando", text: "rodando" }),
        el("span", { class: "dia-leg futura", text: "próxima" }),
        el("span", { class: "dia-leg passado", text: "já passou" }));
      caixa.replaceChildren(escala, ...linhas, legenda);
    }
    async function atualizar() {
      const inicio = new Date(); inicio.setHours(0, 0, 0, 0);
      const [c, t] = await Promise.all([
        sb.from("configuracoes").select("chave,valor").in("chave", ["reef_auto_busca", "reef_auto_kemis", "automacao_auto", "ativos_auto"]),
        sb.from("tarefas").select("id,sistema,acao,status,criado_em,automatica,resumo").gte("criado_em", inicio.toISOString())
          .order("criado_em", { ascending: true }).limit(500),
      ]);
      confs = {};
      for (const x of c.data || []) confs[x.chave] = x.valor || {};
      deHoje = t.data || [];
      desenhar();
    }
    vigiarRobo((info) => { agenda = (info.r && info.r.info && info.r.info.agenda) || {}; desenhar(); });
    vigiarSistema((e) => { ligado = e.estado === "ligado"; desenhar(); });
    atualizar();
    setInterval(desenhar, 30000);   // a agulha anda
    return { atualizar };
  }

  /**
   * Começo de toda página: confere o login no servidor, lê as permissões, pede a senha nova se for o 1º acesso,
   * manda para outra tela se esta não for permitida e monta o menu. Devolve a sessão (ou null se saiu da página).
   */
  async function iniciarPagina(ativo) {
    if (!sb) { location.replace("index.html"); return null; }
    const s = await sessao();
    if (!s) { location.replace("index.html"); return null; }
    if (!(await sessaoValida())) {
      try { await sb.auth.signOut({ scope: "local" }); } catch (e) { /* já estava fora */ }
      location.replace("index.html#sessao");
      return null;
    }
    try { await carregarPerfil(); } catch (e) { mostrarSemAcesso(s, e); return null; }
    if (!eu) { mostrarSemAcesso(s, null); return null; }
    if (!eu.ativo) {
      try { await sb.auth.signOut({ scope: "local" }); } catch (e) { /* idem */ }
      location.replace("index.html#desativado");
      return null;
    }
    if (eu.troca_senha) {
      if (!(await janelaSenha(true))) return null;
      try { await carregarPerfil(); } catch (e) { mostrarSemAcesso(s, e); return null; }
    }
    if (!podeAbrir(ativo)) {
      const outra = primeiraPagina();
      if (outra) location.replace(outra); else mostrarSemAcesso(s, null);
      return null;
    }
    montarMenu(ativo);
    contarErros(ativo);
    aplicarPermissoes();
    // tela manual com acesso só para ver: avisa no alto (os botões que pedem tarefas já sumiram)
    const conteudo = document.querySelector("main");
    if (conteudo && conteudo.dataset.pedir && !pode(conteudo.dataset.pedir)) {
      const aviso = el("p", { class: "aviso", text: "Seu acesso nesta tela é só para ver. Para pedir tarefas, fale com um administrador do portal." });
      const cab = conteudo.querySelector(".cabeca");
      if (cab) cab.after(aviso); else conteudo.prepend(aviso);
    }
    return s;
  }

  // ------------------------------------------------------------------ carrossel
  /**
   * Transforma um .carrossel-trilho (cartões lado a lado) em carrossel: rola de lado com setas e pontos.
   * Cada ponto leva o nome do <legend> do cartão. Se tudo couber na tela, setas e pontos somem.
   */
  function carrossel(trilho) {
    if (trilho.dataset.carrossel) return;
    trilho.dataset.carrossel = "1";
    const cartoes = [...trilho.children];
    const ant = el("button", { type: "button", class: "carrossel-seta ant", "aria-label": "Anterior" });
    const prox = el("button", { type: "button", class: "carrossel-seta prox", "aria-label": "Próximo" });
    const janela = el("div", { class: "carrossel-janela" });
    const caixa = el("div", { class: "carrossel" }, janela);
    trilho.replaceWith(caixa);
    janela.append(ant, trilho, prox);
    const pontos = cartoes.map((c, i) => {
      const nome = ((c.querySelector("legend") || {}).textContent || `Item ${i + 1}`).trim();
      return el("button", { type: "button", title: nome, "aria-label": nome, onclick: () => ir(i) });
    });
    caixa.append(el("div", { class: "carrossel-pontos", role: "group", "aria-label": "Ir para" }, pontos));
    const passo = () => (cartoes.length > 1 ? cartoes[1].offsetLeft - cartoes[0].offsetLeft : trilho.clientWidth) || 1;
    const ir = (i) => trilho.scrollTo({ left: cartoes[i].offsetLeft - cartoes[0].offsetLeft, behavior: "smooth" });
    function atualizar() {
      const p = passo();
      const max = trilho.scrollWidth - trilho.clientWidth;
      const primeiro = Math.round(trilho.scrollLeft / p);
      const cabem = Math.max(1, Math.floor((trilho.clientWidth + 8) / p));
      ant.disabled = trilho.scrollLeft <= 2;
      prox.disabled = trilho.scrollLeft >= max - 2;
      caixa.classList.toggle("cabe-tudo", max <= 2);
      pontos.forEach((b, k) => {
        const visivel = k >= primeiro && k < primeiro + cabem || (prox.disabled && k >= cartoes.length - cabem);
        b.classList.toggle("ativo", visivel);
        b.setAttribute("aria-current", visivel ? "true" : "false");
      });
    }
    ant.addEventListener("click", () => trilho.scrollBy({ left: -passo(), behavior: "smooth" }));
    prox.addEventListener("click", () => trilho.scrollBy({ left: passo(), behavior: "smooth" }));
    let quadro = 0;
    trilho.addEventListener("scroll", () => { cancelAnimationFrame(quadro); quadro = requestAnimationFrame(atualizar); }, { passive: true });
    if (window.ResizeObserver) new ResizeObserver(atualizar).observe(trilho);
    atualizar();
  }
  document.querySelectorAll(".carrossel-trilho").forEach(carrossel);

  // ------------------------------------------------------------------ erros que ninguém tratou
  /*
   * Sem isto, uma falha de JS some sem deixar rastro: a tela fica parada, o usuário não
   * abre o DevTools e o chamado chega sem informação nenhuma. Aqui o erro vira um aviso
   * na tela e fica guardado em SMS.ultimoErro (peça ao usuário para abrir o console e
   * digitar SMS.ultimoErro quando for investigar).
   */
  let ultimoErro = null;
  let ultimoAviso = 0;
  function registrarErro(origem, detalhe, silencioso) {
    ultimoErro = { origem, detalhe: String(detalhe == null ? "" : detalhe).slice(0, 2000), em: new Date().toISOString() };
    if (window.SMS) window.SMS.ultimoErro = ultimoErro;
    if (silencioso) return;
    const agora = Date.now();
    if (agora - ultimoAviso < 10000) return;   // erro em laço não vira chuva de avisos
    ultimoAviso = agora;
    try {
      avisar("Algo falhou nesta tela e a informação pode estar incompleta. Recarregue a página; se continuar, avise o SMS.", "erro");
    } catch (e) { /* se nem o aviso funciona, não há o que fazer daqui */ }
  }
  window.addEventListener("error", (ev) => {
    // erro de recurso (img/script/css que não carregou) não estoura em window: só registra
    if (ev.target && ev.target !== window) {
      return registrarErro("recurso", ev.target.src || ev.target.href || ev.target.tagName, true);
    }
    registrarErro("erro", (ev.error && ev.error.stack) || ev.message);
  }, true);
  window.addEventListener("unhandledrejection", (ev) => {
    registrarErro("promessa", (ev.reason && ev.reason.stack) || (ev.reason && ev.reason.message) || ev.reason);
  });

  // ------------------------------------------------------------------ Trusted Types (fase de observação)
  /*
   * O cabeçalho Content-Security-Policy-Report-Only em web/vercel.json liga
   * require-trusted-types-for 'script' SEM bloquear nada. A cada vez que um innerHTML
   * (ou outro ponto por onde entra HTML) recebe texto puro, o navegador avisa aqui.
   *
   * Para que serve: hoje a proteção contra XSS depende de alguém lembrar de chamar
   * SMS.esc() em cada interpolação. Esquecer uma é silencioso. Com Trusted Types ligado
   * para valer, esquecer vira erro na hora. Esta fase só levanta a lista, sem risco.
   *
   * COMO USAR: navegue pelas telas como sempre e depois, no console do navegador, digite
   *     SMS.violacoes()
   * Sai a lista dos pontos que precisariam ser ajustados, com arquivo e linha, sem repetir.
   *
   * QUANDO LIGAR PARA VALER: só depois que SMS.violacoes() vier vazio nas telas em uso.
   * Aí "require-trusted-types-for 'script'" sai do cabeçalho Report-Only e entra no
   * Content-Security-Policy de verdade (a linha de cima, no mesmo arquivo).
   */
  const violacoes = new Map();
  window.addEventListener("securitypolicyviolation", (ev) => {
    if (!/trusted-types/.test(ev.violatedDirective || "")) return;
    const onde = String(ev.sourceFile || "?").split("/").pop() + ":" + (ev.lineNumber || 0);
    const r = violacoes.get(onde) || {
      onde,
      // ex.: "Element innerHTML|<b>teste</b>" — vem o sink e um trecho do valor.
      // Pode conter dado do banco (nome, matrícula): fica só na memória do navegador
      // de quem está usando a tela, que já está vendo esse dado. Cortado por garantia.
      ponto: String(ev.sample || "").slice(0, 80),
      diretiva: ev.violatedDirective,
      vezes: 0,
    };
    r.vezes++;
    violacoes.set(onde, r);
  });
  function listarViolacoes() {
    const l = [...violacoes.values()].sort((a, b) => b.vezes - a.vezes);
    if (!l.length) return "Nenhuma violação de Trusted Types registrada. Navegue pelas telas antes de conferir.";
    if (console.table) console.table(l);
    return l;
  }

  window.SMS = {
    ultimoErro, violacoes: listarViolacoes,
    sb, configurado, el, $, esc, avisar, dataHora, hora, isoLocal, haQuanto, sessao, exigirLogin, sessaoValida, sair, semAcesso, mostrarSemAcesso,
    iniciarPagina, carregarPerfil, aplicarPermissoes, janelaSenha, chamarAdmin, eu: () => eu, pode, podeTarefa, podeConfig, podePedir, soLeitura,
    ehAdmin, selarErros, nomePerfil, podeAbrir, primeiraPagina, PERMISSOES, PERFIS, PAGINAS, ehDesligado, semDesligados,
    vigiarRobo, vigiarSistema, ligarSistema, estadoSistema, criarTarefa, cancelarTarefa, ultimaTarefa, listarTarefas, nomeAcao, nomeStatus, seloStatus, terminou, resumoCurto, traduzirLog,
    QuadroTarefa, linhaDoDia, tabela, linhasDe, baixar, botoesArquivos, lerConfig, salvarConfig, abas, icone, comBotaoOcupado, confirmar, dica, carrossel,
  };
})();

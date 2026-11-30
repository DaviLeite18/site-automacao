/*
 * SMS Web – DADOS DE EXEMPLO só para a prévia visual (ferramentas/previa). Nada aqui vai para o site real:
 * as páginas de verdade leem tudo do Supabase. Nomes de pessoas são inventados; "Base Rio" e "Base Macaé" são genéricos.
 * Totais saem sempre das linhas; as somas que precisam fechar estão nos console.assert do fim.
 */
(function () {
  "use strict";
  const HOJE = "30/11/2026", AGORA = "14:06";
  const falhas = [];
  // console.assert + guarda a falha (a prévia mostra em ?checar=1)
  const conferir = (ok, msg) => { console.assert(ok, msg); if (!ok) falhas.push(msg); };

  // ---------------------------------------------------------------- tarefas de hoje (Histórico e linha do dia)
  // gravados = certificados gravados no VLP; erros = colaboradores com erro
  const T = (id, hora, sistema, acao, nome, status, extra) => Object.assign({ id, hora, sistema, acao, nome, status, automatica: true, gravados: 0, erros: 0 }, extra);
  const tarefas = [
    T(101, "07:00", "reef", "busca", "Agendamento REEF: busca + e-mail", "concluida", { formulario: 18, duracao: "6 min 40 s" }),
    T(102, "07:00", "reef", "kemis", "Certificados Kemis → VLP", "concluida", { gravados: 2, duracao: "3 min 05 s" }),
    T(103, "08:00", "reef", "kemis", "Certificados Kemis → VLP", "concluida", { gravados: 0, duracao: "1 min 12 s" }),
    T(104, "08:00", "automacao", "executar", "Automação de Treinamentos", "concluida", { gravados: 4, duracao: "5 min 31 s" }),
    T(105, "09:00", "reef", "kemis", "Certificados Kemis → VLP", "concluida", { gravados: 1, duracao: "2 min 20 s" }),
    T(106, "09:00", "reef", "cobrar", "REEF: prazo e cobrança pelo app", "concluida", { cobrados: 3, duracao: "1 min 48 s" }),
    T(107, "10:00", "reef", "kemis", "Certificados Kemis → VLP", "concluida", { gravados: 3, duracao: "3 min 51 s" }),
    T(108, "10:00", "automacao", "executar", "Automação de Treinamentos", "concluida", { gravados: 0, duracao: "2 min 02 s" }),
    T(109, "11:00", "reef", "kemis", "Certificados Kemis → VLP", "concluida", { gravados: 2, erros: 1, duracao: "3 min 14 s" }),
    T(110, "12:00", "reef", "kemis", "Certificados Kemis → VLP", "concluida", { gravados: 0, duracao: "1 min 09 s" }),
    T(111, "12:00", "automacao", "executar", "Automação de Treinamentos", "concluida", { gravados: 2, pendentes: 3, erros: 1, nada: 8, duracao: "4 min 12 s" }),
    T(112, "13:00", "reef", "kemis", "Certificados Kemis → VLP", "concluida", { gravados: 1, duracao: "2 min 33 s" }),
    T(113, "14:00", "reef", "kemis", "Certificados Kemis → VLP", "rodando", {}),
    T(114, "14:00", "automacao", "executar", "Automação de Treinamentos", "pendente", {}),
  ];
  const ao_vivo = { tarefa: 113, conferidos: 23, total: 41, linhas: [
    ["14:00:04", "Kemis: entrando com a conta do SMS."],
    ["14:00:31", "Kemis: 41 aprovados entre 23/11 e 30/11 para conferir."],
    ["14:03:18", "Bruno Henrique Saldanha, NR-35: já está Apto no VLP, nada a fazer."],
    ["14:05:12", "Ana Paula Ribeiro, NR-35: certificado baixado, solicitação passou para Apto."],
    ["14:05:58", "Marcos Vinícius Teixeira, NR-10: conferindo no VLP..."],
  ] };

  // ---------------------------------------------------------------- rotinas do automático (Painel)
  const rotinas = [
    { titulo: "REEF: busca e e-mail", texto: "Todo dia às 07:00, NR-12, NR-20/26 e NR-11/17", inc: true, ultima: 101, prox: "amanhã 07:00" },
    { titulo: "Certificados Kemis", texto: "A cada 60 min, últimos 7 dias", inc: true, ultima: 113, prox: "15:00" },
    { titulo: "Automação", texto: "A cada 120 min, Kemis, Asurre e SharePoint", inc: true, ultima: 111, prox: "16:00" },
    { titulo: "REEF: cobrança no app", texto: "Todo dia às 09:00, cobra a cada 3 dias", inc: false, ultima: 106, prox: "" },
  ];

  // ---------------------------------------------------------------- pessoas (inventadas)
  const P = [
    ["Ana Paula Ribeiro", "Marinheira de Convés", "Base Rio"], ["Marcos Vinícius Teixeira", "Eletricista", "Base Macaé"],
    ["Rafael Nogueira Lima", "Moço de Convés", "Base Rio"], ["Juliana Costa Mendes", "Cozinheira", "Base Macaé"],
    ["Bruno Henrique Saldanha", "Condutor Maquinista", "Base Rio"], ["Camila Duarte Rocha", "Taifeira", "Base Rio"],
    ["Diego Ferraz Monteiro", "Contramestre", "Base Macaé"], ["Eduarda Pires Albuquerque", "Marinheira de Convés", "Base Macaé"],
    ["Felipe Antunes Barreto", "Moço de Convés", "Base Rio"], ["Gabriela Moura Siqueira", "Cozinheira", "Base Rio"],
    ["Henrique Lopes Valadares", "Condutor Maquinista", "Base Macaé"], ["Isabela Freitas Couto", "Taifeira", "Base Macaé"],
    ["João Victor Peixoto", "Marinheiro de Convés", "Base Rio"], ["Karina Tavares Bastos", "Eletricista", "Base Rio"],
    ["Leandro Matos Figueiredo", "Contramestre", "Base Rio"], ["Mariana Cunha Rezende", "Cozinheira", "Base Macaé"],
    ["Nicolas Brandão Leal", "Moço de Convés", "Base Macaé"], ["Otávio Sampaio Godinho", "Condutor Maquinista", "Base Rio"],
    ["Patrícia Vieira Lacerda", "Taifeira", "Base Rio"], ["Renato Prado Cavalcanti", "Marinheiro de Convés", "Base Macaé"],
    ["Sabrina Queiroz Falcão", "Cozinheira", "Base Rio"], ["Thiago Rangel Esteves", "Eletricista", "Base Macaé"],
  ];

  // ---------------------------------------------------------------- REEF: busca de 30/11 07:00 (22 no relatório do VLP)
  const cursosReef = ["NR-12", "NR-12", "NR-20/26", "NR-11/17", "NR-12", "NR-20/26", "NR-12", "NR-20/26", "NR-11/17", "NR-12", "NR-20/26",
    "NR-12", "NR-11/17", "NR-20/26", "NR-12", "NR-20/26", "NR-11/17", "NR-12", "NR-20/26", "NR-11/17", "NR-12", "NR-20/26"];
  const vencimentos = ["14/01/2027", "22/12/2026", "05/02/2027", "18/12/2026", "09/01/2027", "27/01/2027", "02/12/2026", "15/02/2027", "11/01/2027",
    "20/12/2026", "03/01/2027", "25/02/2027", "08/12/2026", "17/01/2027", "29/12/2026", "12/02/2027", "21/01/2027", "06/02/2027", "13/12/2026",
    "28/01/2027", "19/02/2027", "04/01/2027"];
  // retirados: 3 já com certificado no Kemis, 1 já solicitado
  const retirado = { 4: "Já tem certificado no Kemis", 9: "Já tem certificado no Kemis", 15: "Já tem certificado no Kemis", 18: "Já solicitado" };
  const observacao = { 6: "Vencido há 2 dias", 12: "Sem e-mail no VLP" };
  const reef = P.map(([nome, funcao, unidade], i) => ({
    nome, funcao, unidade, curso: cursosReef[i], vencimento: vencimentos[i],
    status: retirado[i] ? "Retirado" : "Incluído", obs: retirado[i] || observacao[i] || "",
  }));
  const busca = { quando: `${HOJE} 07:00`, total: reef.length };
  busca.porCurso = reef.reduce((a, l) => ((a[l.curso] = (a[l.curso] || 0) + 1), a), {});
  busca.retirados = reef.filter((l) => l.status === "Retirado").length;
  busca.noFormulario = reef.filter((l) => l.status === "Incluído").length;
  busca.comObservacao = reef.filter((l) => l.status === "Incluído" && l.obs).length;

  // ---------------------------------------------------------------- REEF: verificações Kemis → VLP (23/11 a 30/11)
  const S = (i, curso, data, sit, obs) => ({ nome: P[i][0], curso, data, sit, obs });
  const verificacoes = [
    S(0, "NR-35", "24/11/2026", "ok", "Atualizada para Apto"), S(1, "NR-10", "25/11/2026", "ok", "Atualizada para Apto"),
    S(4, "NR-35", "23/11/2026", "neutra", "Já estava Apto"), S(7, "NR-12", "26/11/2026", "ok", "Atualizada para Apto"),
    S(10, "NR-20/26", "26/11/2026", "atencao", "Vai atualizar para Apto"), S(13, "NR-10", "27/11/2026", "ok", "Solicitação criada e Apto"),
    S(16, "NR-11/17", "27/11/2026", "atencao", "Vai atualizar para Apto"), S(2, "NR-33", "28/11/2026", "erro", "PDF do certificado ilegível"),
    S(19, "NR-12", "28/11/2026", "ok", "Atualizada para Apto"), S(21, "NR-20/26", "29/11/2026", "ok", "Atualizada para Apto"),
    S(5, "NR-35", "29/11/2026", "atencao", "Vai atualizar para Apto"), S(14, "NR-12", "30/11/2026", "ok", "Atualizada para Apto"),
  ];
  const contaSit = (ls) => ls.reduce((a, l) => ((a[l.sit] = (a[l.sit] || 0) + 1), a), { ok: 0, atencao: 0, neutra: 0, erro: 0 });

  // ---------------------------------------------------------------- Automação: execução de 30/11 12:00 (14 linhas)
  const A = (i, curso, origem, data, sit, obs) => ({ nome: P[i][0], curso, origem, data, sit, obs });
  const execucao = [
    A(3, "CBSP", "Kemis", "21/11/2026", "ok", "Gravado no VLP (Apto)"), A(17, "T-HUET", "Asurre", "24/11/2026", "ok", "Gravado no VLP (Apto)"),
    A(8, "CPSO", "SharePoint", "19/11/2026", "atencao", "Data estimada pelo PDF, conferir"), A(11, "CA-EBS", "Asurre", "22/11/2026", "atencao", "Fornecedor não encontrado, conferir"),
    A(20, "CBSP", "Kemis", "25/11/2026", "atencao", "Duas solicitações abertas, conferir"), A(6, "T-HUET", "SharePoint", "18/11/2026", "erro", "VLP não respondeu ao gravar"),
    A(0, "CBSP", "Kemis", "16/11/2026", "neutra", "Já estava Apto"), A(1, "CPSO", "Kemis", "17/11/2026", "neutra", "Já estava Apto"),
    A(9, "CA-EBS", "Asurre", "18/11/2026", "neutra", "Já estava Apto"), A(12, "T-HUET", "Asurre", "20/11/2026", "neutra", "Já estava Apto"),
    A(15, "CBSP", "SharePoint", "22/11/2026", "neutra", "Já estava Apto"), A(18, "CPSO", "Kemis", "23/11/2026", "neutra", "Já estava Apto"),
    A(19, "CA-EBS", "Kemis", "26/11/2026", "neutra", "Já estava Apto"), A(21, "T-HUET", "SharePoint", "27/11/2026", "neutra", "Já estava Apto"),
  ];
  // anexar: 5 PDFs lidos (3 certificados, 2 declarações); 1 com data estimada
  const pdfs = [
    { arquivo: "cbsp_juliana_mendes.pdf", nome: "Juliana Costa Mendes", curso: "CBSP", tipo: "Certificado", inicio: "17/11/2026", fim: "21/11/2026", aviso: "" },
    { arquivo: "huet_otavio_godinho.pdf", nome: "Otávio Sampaio Godinho", curso: "T-HUET", tipo: "Certificado", inicio: "24/11/2026", fim: "24/11/2026", aviso: "" },
    { arquivo: "cpso_felipe_barreto.pdf", nome: "Felipe Antunes Barreto", curso: "CPSO", tipo: "Declaração", inicio: "18/11/2026", fim: "19/11/2026", aviso: "estimada" },
    { arquivo: "caebs_isabela_couto.pdf", nome: "Isabela Freitas Couto", curso: "CA-EBS", tipo: "Certificado", inicio: "22/11/2026", fim: "22/11/2026", aviso: "" },
    { arquivo: "cbsp_sabrina_falcao.pdf", nome: "Sabrina Queiroz Falcão", curso: "CBSP", tipo: "Declaração", inicio: "24/11/2026", fim: "25/11/2026", aviso: "" },
  ];

  // ---------------------------------------------------------------- detalhe da tarefa 11:00 (Kemis → VLP)
  const detalhe109 = [
    { nome: P[0][0], curso: "NR-35", data: "24/11/2026", sit: "ok", resultado: "Gravado no VLP (Apto)" },
    { nome: P[1][0], curso: "NR-10", data: "25/11/2026", sit: "ok", resultado: "Gravado no VLP (Apto)" },
    { nome: P[2][0], curso: "NR-33", data: "28/11/2026", sit: "erro", resultado: "PDF do certificado ilegível" },
  ];

  // ---------------------------------------------------------------- conferências: o que aparece duas vezes é uma variável só
  const doTipo = (s, a) => tarefas.filter((t) => t.sistema === s && (!a || t.acao === a));
  const kemis = doTipo("reef", "kemis"), auto = doTipo("automacao");
  const soma = (ls, k) => ls.reduce((n, t) => n + (t[k] || 0), 0);
  const resumoHoje = {
    concluidas: tarefas.filter((t) => t.status === "concluida").length,
    rodando: tarefas.filter((t) => t.status === "rodando").length,
    fila: tarefas.filter((t) => t.status === "pendente").length,
    gravadosKemis: soma(kemis, "gravados"), gravadosAuto: soma(auto, "gravados"),
  };
  resumoHoje.gravados = resumoHoje.gravadosKemis + resumoHoje.gravadosAuto;

  conferir(kemis.length === 8 && kemis.filter((t) => t.status === "concluida").length === 7, "Kemis: 7 concluídas + 1 rodando");
  conferir(7 + 1 + 5 === 13, "Kemis: 13 rodadas no dia (07:00 a 19:00)");
  conferir(auto.length === 4 && 3 + 1 + 2 === 6, "Automação: 3 concluídas, 1 na fila, 2 previstas = 6");
  conferir(resumoHoje.concluidas === 12 && resumoHoje.rodando === 1 && resumoHoje.fila === 1 && tarefas.length === 14, "Histórico: 12 + 1 + 1 = 14");
  conferir(resumoHoje.gravadosKemis === 9 && resumoHoje.gravadosAuto === 6 && resumoHoje.gravados === 15, "Gravados hoje: 9 + 6 = 15");
  conferir(Math.round((100 * ao_vivo.conferidos) / ao_vivo.total) === 56, "Ao vivo: 23 de 41 = 56%");
  conferir(busca.total === 22 && busca.porCurso["NR-12"] === 9 && busca.porCurso["NR-20/26"] === 8 && busca.porCurso["NR-11/17"] === 5, "REEF: 9 + 8 + 5 = 22");
  conferir(busca.retirados === 4 && busca.noFormulario === 18 && busca.total - busca.retirados === busca.noFormulario, "REEF: 22 - 4 = 18");
  conferir(busca.comObservacao === 2, "REEF: 2 com observação");
  const cv = contaSit(verificacoes);
  conferir(verificacoes.length === 12 && cv.ok === 7 && cv.atencao === 3 && cv.neutra === 1 && cv.erro === 1, "Kemis: 7 + 3 + 1 + 1 = 12");
  const ce = contaSit(execucao), t111 = tarefas.find((t) => t.id === 111);
  conferir(execucao.length === 14 && ce.ok === t111.gravados && ce.atencao === t111.pendentes && ce.erro === t111.erros && ce.neutra === t111.nada, "Automação 12:00: 2 + 3 + 1 + 8 = 14, igual ao Histórico");
  const t109 = tarefas.find((t) => t.id === 109);
  conferir(detalhe109.filter((l) => l.sit === "ok").length === t109.gravados && detalhe109.filter((l) => l.sit === "erro").length === t109.erros, "Detalhe 11:00 = Histórico 11:00");
  conferir(pdfs.length === 5 && pdfs.filter((p) => p.tipo === "Certificado").length === 3, "Anexar: 5 PDFs, 3 certificados e 2 declarações");

  window.DADOS = { falhas, HOJE, AGORA, tarefas, ao_vivo, rotinas, reef, busca, verificacoes, execucao, pdfs, detalhe109, resumoHoje, contaSit };
})();

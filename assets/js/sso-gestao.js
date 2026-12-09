/* Portal do SMS – acesso às telas "Faltando no VLP" e "Robôs do VLP", cujos dados ficam no SMS – Gestão de Cursos e
 * Treinamentos (projeto Supabase fzugytxlmuccmrwwjzev), só com o login do Portal do SMS.
 * O acesso do Portal do SMS não tem nada a ver com o da Logística: ninguém digita e-mail ou senha da Logística aqui.
 * A Edge Function "sso-portal-sms" confere a sessão do Portal do SMS (cadastro ativo, senha definitiva e a tela liberada)
 * e devolve a sessão de um acesso técnico próprio da pessoa, só com "SMS: ver" (as regras do banco continuam valendo).
 * A sessão fica só na memória da página: não usa o cookie do login da Logística, então não mexe no login de ninguém
 * nos outros sistemas, e cada tela aberta confere de novo o Portal do SMS. */
(function () {
  "use strict";
  const FUNCAO = "https://fzugytxlmuccmrwwjzev.supabase.co/functions/v1/sso-portal-sms";
  const CHAVE = "sb_publishable_1wVKnKVOdawKwxv5lpmDqA_EpRcWUCU";   // chave pública do projeto do SMS – Gestão
  const OPCOES = { auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false } };

  window.SSO_GESTAO = {
    /** Cliente do SMS – Gestão para as telas (sessão só na memória). */
    cliente() { return window.supabase.createClient("https://fzugytxlmuccmrwwjzev.supabase.co", CHAVE, OPCOES); },
    /** Abre a sessão do SMS – Gestão com o login do Portal do SMS. Devolve { ok: true } ou { ok: false, erro }. */
    async entrar(SB) {
      try {
        const s = window.SMS && (await window.SMS.sessao());
        if (!s) return { ok: false, erro: "Sua sessão do Portal do SMS acabou. Entre de novo no portal." };
        const r = await fetch(FUNCAO, {
          method: "POST", headers: { "Content-Type": "application/json", apikey: CHAVE },
          body: JSON.stringify({ acao: "entrar", versao: 3, sms_token: s.access_token }),   // versao 3: sessão só na memória
        });
        const j = await r.json().catch(() => ({}));
        if (j && j.access_token && j.refresh_token) {
          const { error } = await SB.auth.setSession({ access_token: j.access_token, refresh_token: j.refresh_token });
          return error ? { ok: false, erro: "Não consegui abrir os dados do SMS: " + error.message } : { ok: true };
        }
        return { ok: false, erro: (j && j.erro) || "Não consegui abrir os dados do SMS (erro " + r.status + ")." };
      } catch (e) {
        return { ok: false, erro: "Sem conexão com o SMS – Gestão de Cursos. Confira a internet e clique em Tentar de novo." };
      }
    },
  };
})();

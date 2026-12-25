// Out-Time : IA incluse (Supabase Edge Function « ai »).
// L'application envoie une demande (consigne, texte, format JSON attendu) ; la fonction vérifie le compte
// et le quota, appelle Claude avec la clé du service (jamais envoyée aux appareils), note l'usage et
// renvoie la réponse. Les textes envoyés ne sont pas enregistrés : seulement les compteurs (table ai_usage).
//
// Prérequis : supabase/ai.sql exécuté une fois.
// Secrets (Edge Functions → Secrets) :
//   ANTHROPIC_API_KEY   obligatoire : clé du compte Anthropic du service.
//   AI_MODEL            facultatif : modèle Claude (défaut claude-opus-5-5 ; claude-haiku-5-5 coûte bien moins).
//   AI_FREE_MONTHLY     facultatif : demandes par mois en formule gratuite (défaut 20).
//   AI_PREMIUM_MONTHLY  facultatif : demandes par mois en Premium (défaut 300).
//   AI_PER_MINUTE       facultatif : demandes par minute et par utilisateur (défaut 6).
// SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis automatiquement par Supabase.
// Déploiement : « Verify JWT » ACTIVÉ (seuls les utilisateurs connectés peuvent appeler la fonction).

import Anthropic from 'npm:@anthropic-ai/sdk@1';
import { createClient } from 'npm:@supabase/supabase-js@2';

const env = (k: string, d = '') => (Deno.env.get(k) ?? '').trim() || d;
const num = (k: string, d: number) => {
  const raw = env(k);
  if (raw === '') return d; // secret absent : valeur par défaut (Number('') vaudrait 0)
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : d;
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });

// Prix publics ($ par million de jetons : entrée / sortie) pour le suivi des coûts.
const PRICES: Record<string, { input: number; output: number; fallback: boolean }> = {
  'claude-opus-5-5': { input: 4, output: 20, fallback: true },
  'claude-sonnet-5-5': { input: 2, output: 10, fallback: true },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, fallback: false },
};
// Types de demande acceptés et effort associé (la saisie de tâches est simple : effort bas).
const KINDS: Record<string, 'low' | 'medium'> = { tasks: 'low', plan: 'medium', goal: 'medium', milestone: 'medium' };
const MAX_SYSTEM = 12_000; // caractères
const MAX_USER = 40_000;

const monthStart = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
};
const nextMonth = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString();
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée.' }, 405);

  const apiKey = env('ANTHROPIC_API_KEY');
  if (!apiKey) return json({ error: 'IA non configurée sur le serveur (secret ANTHROPIC_API_KEY absent).', code: 'config' }, 500);

  // 1. Utilisateur connecté (jeton de session envoyé par l'application).
  const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth, error: authError } = await admin.auth.getUser(jwt);
  if (authError || !auth?.user) return json({ error: 'Session expirée : reconnectez-vous à votre compte Out-Time.', code: 'auth' }, 401);
  const userId = auth.user.id;

  let body: { kind?: string; system?: string; user?: string; schema?: Record<string, unknown> };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Demande illisible.', code: 'request' }, 400);
  }
  const kind = String(body.kind || 'plan');

  // 2. Formule et quota du mois.
  const { data: planRow } = await admin.from('ai_plans').select('plan, monthly_limit').eq('user_id', userId).maybeSingle();
  const plan = planRow?.plan === 'premium' ? 'premium' : 'free';
  const limit = planRow?.monthly_limit ?? (plan === 'premium' ? num('AI_PREMIUM_MONTHLY', 300) : num('AI_FREE_MONTHLY', 20));
  const { count: used, error: countError } = await admin
    .from('ai_usage')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', monthStart());
  if (countError) return json({ error: 'Table ai_usage absente : exécutez supabase/ai.sql.', code: 'config' }, 500);
  const quota = { plan, used: used ?? 0, limit, resetsAt: nextMonth() };

  if (kind === 'quota') return json({ quota });

  if (!(kind in KINDS)) return json({ error: 'Type de demande inconnu.', code: 'request' }, 400);
  if (quota.used >= limit) {
    return json(
      {
        error:
          plan === 'premium'
            ? `Quota IA du mois atteint (${limit} demandes). Il se renouvelle le 1er du mois.`
            : `Quota IA gratuit du mois atteint (${limit} demandes). Passez en Premium ou attendez le 1er du mois.`,
        code: 'quota',
        quota,
      },
      429,
    );
  }
  const { count: recent } = await admin
    .from('ai_usage')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', new Date(Date.now() - 60_000).toISOString());
  if ((recent ?? 0) >= num('AI_PER_MINUTE', 6)) return json({ error: 'Trop de demandes en une minute : patientez un instant.', code: 'rate', quota }, 429);

  // 3. Contrôle de la demande.
  const system = String(body.system || '');
  const user = String(body.user || '');
  const schema = body.schema;
  if (!user.trim() || !schema || typeof schema !== 'object') return json({ error: 'Demande incomplète.', code: 'request' }, 400);
  if (system.length > MAX_SYSTEM || user.length > MAX_USER) return json({ error: 'Texte trop long : raccourcissez la description.', code: 'request' }, 413);

  // 4. Appel à Claude : sortie JSON structurée ; repli automatique si le modèle refuse (modèles compatibles).
  const model = PRICES[env('AI_MODEL')] ? env('AI_MODEL') : 'claude-opus-5-5';
  const client = new Anthropic({ apiKey, maxRetries: 1 });
  let res;
  try {
    res = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      ...(PRICES[model].fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}),
      output_config: { effort: KINDS[kind], format: { type: 'json_schema', schema } },
      system,
      messages: [{ role: 'user', content: user }],
    });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'Service IA très demandé : réessayez dans une minute.', code: 'rate' }, 503);
    if (e instanceof Anthropic.BadRequestError) return json({ error: `Demande refusée par le service IA : ${String(e.message).slice(0, 160)}`, code: 'request' }, 400);
    if (e instanceof Anthropic.AuthenticationError) return json({ error: 'Clé du service IA refusée (secret ANTHROPIC_API_KEY à vérifier).', code: 'config' }, 500);
    if (e instanceof Anthropic.APIError) return json({ error: `Service IA indisponible (${e.status ?? '?'}) : réessayez plus tard.`, code: 'api' }, 502);
    return json({ error: 'Service IA injoignable : réessayez plus tard.', code: 'api' }, 502);
  }
  if (res.stop_reason === 'refusal') return json({ error: 'Le modèle a refusé de traiter cette demande. Reformulez.', code: 'refusal' }, 422);
  if (res.stop_reason === 'max_tokens') return json({ error: 'Réponse incomplète : relancez, ou simplifiez la description.', code: 'truncated' }, 422);
  const text = res.content
    .filter((b: { type: string }) => b.type === 'text')
    .map((b: { text?: string }) => b.text ?? '')
    .join('');

  // 5. Usage et coût (jamais le texte).
  const u = res.usage || {};
  const price = PRICES[res.model as string] || PRICES[model];
  const inTok = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) * 1.25 + (u.cache_read_input_tokens || 0) * 0.1;
  const cost = (inTok * price.input + (u.output_tokens || 0) * price.output) / 1e6;
  await admin.from('ai_usage').insert({
    user_id: userId,
    kind,
    model: res.model || model,
    input_tokens: u.input_tokens || 0,
    output_tokens: u.output_tokens || 0,
    cost_usd: Number(cost.toFixed(6)),
  });

  return json({ text, model: res.model || model, quota: { ...quota, used: quota.used + 1 } });
});

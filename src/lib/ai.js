// Assistant IA : propose les étapes, leurs dates et les tâches chiffrées d'un objectif, et saisit des tâches.
// - IA Time-Out (incluse) : fonction Supabase « ai » appelée avec la session du compte ; la clé Anthropic
//   reste sur le serveur, qui applique un quota mensuel par compte (voir supabase/functions/ai).
// Sinon, appel direct du navigateur vers le fournisseur choisi, avec la clé de l'utilisateur :
// - Anthropic (Claude) : SDK officiel, sortie JSON structurée ;
// - DeepSeek, Google Gemini, Groq, OpenRouter : API compatible OpenAI (chat/completions, mode JSON).
// Les clés restent sur l'appareil (localStorage, une par fournisseur), ni synchronisées ni sauvegardées.
import Anthropic from '@anthropic-ai/sdk';
import { addDays, diffDays, todayISO } from './dates';
import { getConfig, isConfigured, providerOf } from './sync';
import { getClient } from './supabaseSync';

/** Modèles Claude proposés, avec leur prix public ($ par million de jetons : entrée / sortie). */
export const AI_MODELS = {
  'claude-opus-5-5': { label: 'Claude Opus 5.5 (recommandé, le plus précis)', input: 4, output: 20, fallback: true },
  'claude-sonnet-5-5': { label: 'Claude Sonnet 5.5 (équilibré)', input: 2, output: 10, fallback: true },
  'claude-haiku-5-5': { label: 'Claude Haiku 5.5 (le moins cher)', input: 0.1, output: 0.5, fallback: false },
};
export const DEFAULT_AI_MODEL = 'claude-opus-5-5';

/**
 * Fournisseurs. free : offre gratuite (avec limites de requêtes) ; price : estimation haute $/M jetons (entrée, sortie).
 * defaultModel : proposé tant que la liste des modèles n'a pas été chargée (les noms changent : bouton « Charger les modèles »).
 */
export const PROVIDERS = {
  // IA incluse : passe par la fonction Supabase « ai » (clé du service côté serveur, quota mensuel par compte).
  timeout: { label: 'IA Time-Out (incluse)', note: 'Sans clé · avec votre compte Time-Out connecté', server: true, keyHint: '', defaultModel: 'Time-Out' },
  anthropic: { label: 'Anthropic (Claude)', note: 'Payant · le plus précis', keyUrl: 'https://console.anthropic.com/settings/keys', keyHint: 'sk-ant-…', defaultModel: DEFAULT_AI_MODEL },
  gemini: {
    label: 'Google Gemini',
    note: 'Gratuit (quota quotidien limité)',
    free: true,
    base: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keyUrl: 'https://aistudio.google.com/apikey',
    keyHint: 'AIza…',
    defaultModel: 'gemini-flash-latest',
    pick: (ids) => ids.find((m) => /flash/.test(m) && !/lite|image|tts|audio|live|embed/.test(m)) || ids.find((m) => /flash/.test(m)),
  },
  groq: {
    label: 'Groq (modèles ouverts)',
    note: 'Gratuit (limites par minute et par jour)',
    free: true,
    base: 'https://api.groq.com/openai/v1',
    keyUrl: 'https://console.groq.com/keys',
    keyHint: 'gsk_…',
    defaultModel: 'llama-3.3-70b-versatile',
    pick: (ids) => ids.find((m) => /llama.*70b|gpt-oss-120b|qwen/i.test(m)),
  },
  openrouter: {
    label: 'OpenRouter (modèles « :free »)',
    note: 'Gratuit sur les modèles :free (environ 50 demandes / jour)',
    free: true,
    base: 'https://openrouter.ai/api/v1',
    keyUrl: 'https://openrouter.ai/keys',
    keyHint: 'sk-or-…',
    defaultModel: '',
    filter: (ids) => ids.filter((m) => m.endsWith(':free')),
    pick: (ids) => ids.find((m) => /deepseek/i.test(m)) || ids[0],
  },
  deepseek: {
    label: 'DeepSeek',
    note: 'Très bon marché (≈ 0,001 $ par proposition), crédit prépayé',
    price: { input: 0.3, output: 1.2 },
    base: 'https://api.deepseek.com',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    keyHint: 'sk-…',
    defaultModel: 'deepseek-flash',
    pick: (ids) => ids.find((m) => /flash/.test(m)) || ids.find((m) => /chat/.test(m)) || ids[0],
  },
};
export const DEFAULT_PROVIDER = 'timeout';

// Clé et modèle par fournisseur (l'ancienne clé Anthropic garde son emplacement d'origine).
const keySlot = (p) => (p === 'anthropic' ? 'stepstime-ai-key' : `stepstime-ai-key:${p}`);
const modelSlot = (p) => (p === 'anthropic' ? 'stepstime-ai-model' : `stepstime-ai-model:${p}`);

/** Fournisseur choisi ; sinon Anthropic si une clé existe déjà (anciens réglages), sinon l'IA incluse. */
export const getAiProvider = () => {
  const p = localStorage.getItem('stepstime-ai-provider');
  if (PROVIDERS[p]) return p;
  return localStorage.getItem(keySlot('anthropic')) ? 'anthropic' : DEFAULT_PROVIDER;
};
export const setAiProvider = (p) => localStorage.setItem('stepstime-ai-provider', p);
/** Compte Time-Out (Supabase) connecté sur cet appareil ? */
export const timeoutConnected = () => {
  const cfg = getConfig();
  return providerOf(cfg) === 'supabase' && isConfigured(cfg);
};
/** Clé du fournisseur ; pour l'IA incluse, « compte » si le compte est connecté (pas de clé à saisir). */
export const getAiKey = (p = getAiProvider()) => (p === 'timeout' ? (timeoutConnected() ? 'compte' : '') : localStorage.getItem(keySlot(p)) || '');
export const setAiKey = (k, p = getAiProvider()) => {
  if (p === 'timeout') return;
  if (k) localStorage.setItem(keySlot(p), k.trim());
  else localStorage.removeItem(keySlot(p));
};
export const getAiModel = (p = getAiProvider()) => {
  if (p === 'timeout') return PROVIDERS.timeout.defaultModel;
  const m = localStorage.getItem(modelSlot(p));
  if (p === 'anthropic') return AI_MODELS[m] ? m : DEFAULT_AI_MODEL;
  return m || PROVIDERS[p].defaultModel;
};
export const setAiModel = (m, p = getAiProvider()) => localStorage.setItem(modelSlot(p), m);
export const looksLikeKey = (k, p = getAiProvider()) => {
  const v = (k || '').trim();
  if (p === 'timeout') return true;
  return p === 'anthropic' ? /^sk-ant-[\w-]{20,}$/.test(v) : /^[\w.-]{16,}$/.test(v);
};
export const providerName = (p = getAiProvider()) => PROVIDERS[p]?.label.split(' (')[0] || p;

/** Libellé court du modèle utilisé (affichage du coût). */
export const modelLabel = (model, p = getAiProvider()) => (p === 'timeout' ? 'IA Time-Out' : p === 'anthropic' ? AI_MODELS[model]?.label.split(' (')[0] || model : `${providerName(p)} · ${model}`);

/** Coût estimé en dollars d'une réponse ; 0 pour une offre gratuite. */
export function costOf(usage, model, p = 'anthropic') {
  if (!usage) return null;
  if (p === 'timeout') return 0; // compris dans le compte (quota mensuel)
  if (p !== 'anthropic') {
    if (PROVIDERS[p]?.free) return 0;
    const pr = PROVIDERS[p]?.price || { input: 0, output: 0 };
    return ((usage.prompt_tokens || 0) * pr.input + (usage.completion_tokens || 0) * pr.output) / 1e6;
  }
  const pr = AI_MODELS[model] || AI_MODELS[DEFAULT_AI_MODEL];
  const inTok = (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) * 1.25 + (usage.cache_read_input_tokens || 0) * 0.1;
  return (inTok * pr.input + (usage.output_tokens || 0) * pr.output) / 1e6;
}

/** Modèles disponibles pour la clé (API compatible OpenAI : GET /models). */
export async function listModels(p, apiKey) {
  const P = PROVIDERS[p];
  if (p === 'anthropic') return Object.keys(AI_MODELS);
  if (p === 'timeout') return [PROVIDERS.timeout.defaultModel];
  let res;
  try {
    res = await fetch(`${P.base}/models`, { headers: { Authorization: `Bearer ${apiKey}` } });
  } catch {
    throw new AiError('network', 'Connexion impossible : vérifiez votre accès à Internet.');
  }
  if (!res.ok) throw await httpError(res, p);
  const body = await res.json();
  let ids = (body.data || body.models || []).map((m) => String(m.id || m.name || '').replace(/^models\//, '')).filter(Boolean);
  if (P.filter) ids = P.filter(ids);
  return [...new Set(ids)].sort();
}

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'milestones'],
  properties: {
    summary: { type: 'string', description: "Deux ou trois phrases en français : logique du découpage et conseil principal." },
    milestones: {
      type: 'array',
      description: 'Étapes dans l’ordre chronologique.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'targetDate', 'tasks'],
        properties: {
          title: { type: 'string', description: "Nom court de l'étape, en français." },
          targetDate: { type: 'string', description: 'Date cible de fin de l’étape, format AAAA-MM-JJ.' },
          tasks: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['title', 'minutes', 'recurrence'],
              properties: {
                title: { type: 'string', description: 'Action concrète, verbe à l’infinitif, en français.' },
                minutes: { type: 'integer', description: 'Durée estimée d’une séance, en minutes (multiple de 5).' },
                recurrence: { type: 'string', enum: ['none', 'daily', 'weekly'], description: 'none = à faire une fois ; daily / weekly = répétée jusqu’à la fin de l’étape.' },
              },
            },
          },
        },
      },
    },
  },
};

const SYSTEM = `Tu es un coach de planification pour l'application Time-Out. À partir d'un objectif personnel ou professionnel, tu proposes un découpage réaliste en étapes (jalons) datées, chacune avec des tâches concrètes et une durée estimée par tâche.
Règles :
- Réponds en français.
- 3 à 8 étapes, dans l'ordre, chacune avec 2 à 8 tâches. Les dates cibles sont croissantes, comprises entre la date de début et l'échéance ; la dernière étape se termine à l'échéance.
- Les durées sont celles d'une séance de travail réelle (15 à 240 minutes, multiples de 5). Découpe le travail long en plusieurs tâches.
- Utilise "daily" ou "weekly" seulement pour une pratique répétée (révision, entraînement) ; sinon "none".
- Tiens compte du temps disponible par semaine indiqué : le total du travail doit tenir dans la période. S'il ne tient pas, dis-le clairement dans le résumé et propose quand même le meilleur découpage.`;

/**
 * Demande une proposition au modèle.
 * goal : { title, description, category, startDate, deadline } ; context : { weeklyMinutes, existingSteps }
 * @returns {{ summary, milestones: [{ title, targetDate, tasks: [{ title, minutes, recurrence }] }], cost, model }}
 */
export async function suggestGoalPlan(goal, context = {}, { provider = getAiProvider(), apiKey = getAiKey(provider), model = getAiModel(provider) } = {}) {
  if (!apiKey) throw noKeyError(provider);
  const lines = [
    `Objectif : ${goal.title}`,
    goal.description ? `Description : ${goal.description}` : null,
    goal.category ? `Catégorie : ${goal.category}` : null,
    `Aujourd'hui : ${todayISO()}`,
    `Date de début : ${goal.startDate}`,
    `Échéance : ${goal.deadline} (${diffDays(goal.startDate, goal.deadline) + 1} jours)`,
    context.weeklyMinutes ? `Temps disponible pour les objectifs : environ ${Math.round(context.weeklyMinutes / 60)} h par semaine (à partager avec les autres objectifs).` : null,
    context.existingSteps?.length ? `Étapes déjà envisagées par l'utilisateur (à reprendre ou améliorer) : ${context.existingSteps.join(' ; ')}` : null,
  ].filter(Boolean);

  const { data, cost, model: used } = await callJson({ provider, apiKey, model, system: SYSTEM, user: lines.join('\n'), schema: SCHEMA, kind: 'plan' });
  return { ...normalizePlan(data, goal), cost, model: used };
}

const clientFor = (apiKey) => new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1 });

/** Appel avec sortie JSON : Claude (structured outputs, repli serveur en cas de refus) ou API compatible OpenAI. */
async function callJson({ provider = 'anthropic', apiKey, model, system, user, schema, kind = 'plan' }) {
  if (provider === 'timeout') return callServer({ kind, system, user, schema });
  if (!model) throw new AiError('nomodel', 'Choisissez un modèle dans Paramètres → Assistant IA (bouton « Charger les modèles »).');
  if (provider !== 'anthropic') return callOpenAiCompatible({ provider, apiKey, model, system, user, schema });
  const client = clientFor(apiKey);
  let res;
  try {
    res = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      ...(AI_MODELS[model]?.fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}),
      output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
      system,
      messages: [{ role: 'user', content: user }],
    });
  } catch (e) {
    throw toAiError(e);
  }
  if (res.stop_reason === 'refusal') throw new AiError('refusal', 'Le modèle a refusé de traiter cette demande. Reformulez l’objectif.');
  if (res.stop_reason === 'max_tokens') throw new AiError('truncated', 'Réponse incomplète : relancez, ou simplifiez la description.');
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return { data: parseJson(text), cost: costOf(res.usage, model, 'anthropic'), model: res.model || model };
}

/** Message quand l'assistant n'est pas prêt : compte à connecter (IA incluse) ou clé à saisir. */
export function noKeyError(provider = getAiProvider(), usage = 'l’assistant') {
  if (provider === 'timeout')
    return new AiError('nokey', `Connectez-vous à votre compte Time-Out (Paramètres → Mon compte) pour utiliser ${usage} : l'IA est incluse, sans clé.`);
  return new AiError('nokey', `Ajoutez votre clé API ${providerName(provider)} dans Paramètres → Assistant IA pour utiliser ${usage}.`);
}

/** Dernier quota connu (IA incluse) : { plan, used, limit, resetsAt }. */
let lastQuota = null;
export const lastAiQuota = () => lastQuota;

/** Appel de la fonction Supabase « ai » avec la session du compte ; erreurs traduites en AiError. */
async function invokeAi(body) {
  if (!timeoutConnected()) throw noKeyError('timeout');
  let client;
  try {
    client = await getClient(getConfig());
  } catch {
    throw noKeyError('timeout');
  }
  let data;
  let error;
  try {
    ({ data, error } = await client.functions.invoke('ai', { body }));
  } catch {
    throw new AiError('network', 'Connexion impossible : vérifiez votre accès à Internet.');
  }
  if (error) {
    let info = {};
    const status = error.context?.status || 0;
    try {
      info = (await error.context?.json?.()) || {};
    } catch {
      /* corps illisible */
    }
    if (info.quota) lastQuota = info.quota;
    if (error.name === 'FunctionsFetchError') throw new AiError('network', 'Connexion impossible : vérifiez votre accès à Internet.');
    if (status === 404) throw new AiError('config', "L'IA Time-Out n'est pas encore activée sur le serveur. Choisissez un autre fournisseur dans Paramètres → Assistant IA.");
    if (status === 401) throw new AiError('auth', info.error || 'Session expirée : reconnectez-vous à votre compte Time-Out (Paramètres → Mon compte).');
    if (status === 429) throw new AiError(info.code === 'rate' ? 'rate' : 'quota', info.error || 'Quota IA atteint.');
    throw new AiError(info.code || 'api', info.error || `Erreur du service IA (${status || '?'}) : réessayez plus tard.`);
  }
  if (data?.quota) lastQuota = data.quota;
  return data || {};
}

async function callServer({ kind, system, user, schema }) {
  const out = await invokeAi({ kind, system, user, schema });
  return { data: parseJson(out.text), cost: 0, model: out.model || 'Time-Out', quota: out.quota || null };
}

/** Quota du mois pour l'IA incluse (sans appeler le modèle). */
export async function getAiQuota() {
  const out = await invokeAi({ kind: 'quota' });
  return out.quota || null;
}

/** Extrait l'objet JSON d'une réponse (tolère un bloc ```json ou un raisonnement <think> avant). */
export function parseJson(text) {
  let t = String(text || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) t = fence[1].trim();
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf('{');
    const b = t.lastIndexOf('}');
    if (a >= 0 && b > a) {
      try {
        return JSON.parse(t.slice(a, b + 1));
      } catch {
        /* illisible */
      }
    }
    throw new AiError('format', 'Réponse illisible : relancez, ou choisissez un autre modèle.');
  }
}

async function httpError(res, p) {
  let msg = '';
  try {
    const b = await res.json();
    msg = (Array.isArray(b) ? b[0]?.error?.message : b?.error?.message || b?.message) || '';
  } catch {
    /* corps vide */
  }
  const who = providerName(p);
  if (res.status === 401 || (res.status === 400 && /api key|api_key|invalid key/i.test(msg)))
    return new AiError('auth', `Clé API ${who} refusée : vérifiez-la dans Paramètres → Assistant IA.`);
  if (res.status === 402 || /insufficient|balance|credit/i.test(msg)) return new AiError('credit', `Crédit insuffisant sur votre compte ${who}.`);
  if (res.status === 403) return new AiError('permission', `Accès refusé par ${who}${msg ? ` : ${msg.slice(0, 120)}` : ''}.`);
  if (res.status === 404) return new AiError('model', `Modèle introuvable chez ${who} : rechargez la liste des modèles dans les Paramètres.`);
  if (res.status === 429)
    return new AiError('rate', PROVIDERS[p]?.free ? `Quota gratuit ${who} atteint pour le moment : réessayez plus tard (ou demain), ou changez de modèle.` : 'Trop de demandes : réessayez dans une minute.');
  return new AiError('api', `Erreur ${who} (${res.status})${msg ? ` : ${msg.slice(0, 160)}` : ''}.`);
}

/** chat/completions en mode JSON ; le schéma attendu est décrit dans le message système. */
async function callOpenAiCompatible({ provider, apiKey, model, system, user, schema }) {
  const P = PROVIDERS[provider];
  const body = {
    model,
    messages: [
      {
        role: 'system',
        content: `${system}\n\nFormat de sortie : réponds UNIQUEMENT par un objet JSON valide (json), sans texte autour, conforme à ce schéma JSON :\n${JSON.stringify(schema)}`,
      },
      { role: 'user', content: user },
    ],
    response_format: { type: 'json_object' },
    max_tokens: 8000,
  };
  let res;
  try {
    res = await fetch(`${P.base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        ...(provider === 'openrouter' ? { 'X-Title': 'Time-Out' } : {}),
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AiError('network', 'Connexion impossible : vérifiez votre accès à Internet.');
  }
  if (!res.ok) throw await httpError(res, provider);
  const out = await res.json();
  const choice = out.choices?.[0];
  if (!choice) throw new AiError('format', 'Réponse vide : relancez, ou choisissez un autre modèle.');
  if (choice.finish_reason === 'length') throw new AiError('truncated', 'Réponse incomplète : relancez, ou simplifiez la description.');
  if (choice.finish_reason === 'content_filter') throw new AiError('refusal', 'Le modèle a refusé de traiter cette demande. Reformulez l’objectif.');
  return { data: parseJson(choice.message?.content), cost: costOf(out.usage, model, provider), model: out.model || model };
}

/** Remet la proposition d'aplomb : dates dans la période et croissantes, durées raisonnables, tailles bornées. */
export function normalizePlan(data, goal) {
  const ok = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
  const list = Array.isArray(data?.milestones) ? data.milestones.slice(0, 12) : [];
  const span = Math.max(0, diffDays(goal.startDate, goal.deadline));
  let prev = goal.startDate;
  const milestones = list
    .filter((m) => m && typeof m.title === 'string' && m.title.trim())
    .map((m, i, arr) => {
      let d = ok(m.targetDate) ? m.targetDate : addDays(goal.startDate, Math.round((span * (i + 1)) / arr.length));
      if (d < prev) d = prev;
      if (d > goal.deadline) d = goal.deadline;
      if (i === arr.length - 1) d = goal.deadline;
      prev = d;
      const tasks = (Array.isArray(m.tasks) ? m.tasks : [])
        .slice(0, 12)
        .filter((t) => t && typeof t.title === 'string' && t.title.trim())
        .map((t) => ({
          title: t.title.trim().slice(0, 160),
          minutes: Math.min(480, Math.max(5, Math.round((Number(t.minutes) || 30) / 5) * 5)),
          recurrence: ['daily', 'weekly'].includes(t.recurrence) ? t.recurrence : 'none',
        }));
      return { title: m.title.trim().slice(0, 120), targetDate: d, tasks };
    });
  return { summary: typeof data?.summary === 'string' ? data.summary.trim() : '', milestones };
}

export class AiError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function toAiError(e) {
  if (e instanceof Anthropic.AuthenticationError) return new AiError('auth', 'Clé API Anthropic refusée : vérifiez-la dans Paramètres → Assistant IA.');
  if (e instanceof Anthropic.PermissionDeniedError) return new AiError('permission', "Cette clé n'a pas accès à ce modèle.");
  if (e instanceof Anthropic.RateLimitError) return new AiError('rate', 'Trop de demandes : réessayez dans une minute.');
  if (e instanceof Anthropic.BadRequestError) {
    const msg = String(e.message || '');
    if (/credit|balance|billing/i.test(msg)) return new AiError('credit', 'Crédit insuffisant sur votre compte Anthropic : rechargez-le sur console.anthropic.com (Billing).');
    return new AiError('request', `Requête refusée par l'API : ${msg.slice(0, 160)}`);
  }
  if (e instanceof Anthropic.APIConnectionError) return new AiError('network', 'Connexion impossible : vérifiez votre accès à Internet.');
  if (e instanceof Anthropic.APIError) return new AiError('api', `Erreur de l'API (${e.status ?? '?'}) : réessayez plus tard.`);
  return new AiError('unknown', e?.message || 'Erreur inconnue.');
}

/** Vérifie la clé : liste des modèles (compatible OpenAI) ou petit appel (Anthropic). */
export async function testAiKey(apiKey, model, p = getAiProvider()) {
  if (p === 'timeout') {
    try {
      const quota = await getAiQuota();
      return { ok: true, cost: 0, models: [PROVIDERS.timeout.defaultModel], quota };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }
  if (p !== 'anthropic') {
    try {
      const models = await listModels(p, apiKey);
      return { ok: true, cost: 0, models };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }
  const client = clientFor(apiKey);
  try {
    const res = await client.messages.create({ model: model || DEFAULT_AI_MODEL, max_tokens: 256, output_config: { effort: 'low' }, messages: [{ role: 'user', content: 'Réponds seulement : OK' }] });
    return { ok: true, cost: costOf(res.usage, model, 'anthropic'), models: Object.keys(AI_MODELS) };
  } catch (e) {
    return { ok: false, error: toAiError(e).message };
  }
}

// ── Objectif existant ────────────────────────────────────────────────────────

const TASK_ITEM = SCHEMA.properties.milestones.items.properties.tasks.items;
const STATUS_FR = { todo: 'à faire', in_progress: 'en cours', done: 'terminée' };

/**
 * Description d'un objectif existant pour le modèle : étapes (référencées E1, E2…), avancement,
 * tâches faites / restantes, tâches directes. refs : { E1: milestoneId, … }.
 */
export function describeGoal(goal, idx, today = todayISO()) {
  const ms = idx.milestonesByGoal[goal.id] || [];
  const gs = idx.goalStats[goal.id] || {};
  const refs = {};
  const taskLine = (t) => `${t.title}${t.estimatedMinutes ? ` (${t.estimatedMinutes} min)` : ''}${t.recurrence !== 'none' ? ` [${t.recurrence === 'daily' ? 'chaque jour' : 'chaque semaine'}]` : ''}`;
  const lines = [
    `Objectif : ${goal.title}`,
    goal.description ? `Description : ${goal.description}` : null,
    `Aujourd'hui : ${today}`,
    `Période : du ${goal.startDate} au ${goal.deadline} (échéance)`,
    `Avancement global : ${gs.progress ?? 0} %`,
    ms.length ? 'Étapes existantes :' : 'Aucune étape pour le moment.',
  ];
  ms.forEach((m, i) => {
    const ref = `E${i + 1}`;
    refs[ref] = m.id;
    const ts = idx.tasksByMilestone[m.id] || [];
    const done = ts.filter((t) => t.status === 'done');
    const left = ts.filter((t) => t.status !== 'done');
    lines.push(
      `- ${ref} · ${m.title} · date cible ${m.targetDate}${m.targetDate < today && m.status !== 'done' ? ' (DÉPASSÉE)' : ''} · ${STATUS_FR[m.status] || m.status} · ${idx.milestoneStats[m.id]?.progress ?? 0} %`,
      done.length ? `  faites : ${done.slice(0, 15).map((t) => t.title).join(' ; ')}` : '  faites : aucune',
      left.length ? `  restantes : ${left.slice(0, 15).map(taskLine).join(' ; ')}` : '  restantes : aucune'
    );
  });
  const direct = (idx.directTasksByGoal?.[goal.id] || []).filter((t) => t.status !== 'done');
  if (direct.length) lines.push(`Tâches sans étape restantes : ${direct.slice(0, 15).map(taskLine).join(' ; ')}`);
  return { text: lines.filter(Boolean).join('\n'), refs };
}

const SYSTEM_GOAL = `Tu es un coach de planification pour l'application Time-Out. On te donne un objectif EN COURS, avec ses étapes (référencées E1, E2…), leur avancement et leurs tâches.
Ta mission : compléter le plan pour atteindre l'objectif d'ici l'échéance, sans refaire ce qui existe.
Règles :
- Réponds en français.
- Pour une étape existante qui manque de tâches (ou dont les tâches restantes ne suffisent pas), renvoie-la avec sa référence (ref = "E2"…) et UNIQUEMENT les tâches à AJOUTER. Si sa date cible est dépassée ou irréaliste, propose une nouvelle date cible ; sinon recopie sa date actuelle.
- N'inclus pas une étape existante qui n'a besoin de rien.
- Pour le travail qui manque, crée de nouvelles étapes avec ref = "new".
- Ne propose jamais de tâche déjà faite ou déjà prévue.
- Dates au format AAAA-MM-JJ, entre aujourd'hui et l'échéance, croissantes. Durées de séance réalistes (15 à 240 minutes, multiples de 5). "daily"/"weekly" seulement pour une pratique répétée.
- Tiens compte du temps disponible par semaine ; si l'échéance est intenable, dis-le dans le résumé.`;

/** Propositions pour un objectif existant : { summary, milestones: [{ ref, milestoneId|null, title, targetDate, tasks }] } */
export async function suggestGoalUpdate(goal, idx, context = {}, { provider = getAiProvider(), apiKey = getAiKey(provider), model = getAiModel(provider) } = {}) {
  if (!apiKey) throw noKeyError(provider);
  const today = todayISO();
  const { text, refs } = describeGoal(goal, idx, today);
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['summary', 'milestones'],
    properties: {
      summary: SCHEMA.properties.summary,
      milestones: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['ref', 'title', 'targetDate', 'tasks'],
          properties: {
            ref: { type: 'string', enum: [...Object.keys(refs), 'new'], description: 'Référence de l’étape existante, ou "new" pour une nouvelle étape.' },
            title: { type: 'string' },
            targetDate: { type: 'string', description: 'AAAA-MM-JJ' },
            tasks: { type: 'array', items: TASK_ITEM },
          },
        },
      },
    },
  };
  const user = [
    text,
    context.weeklyMinutes ? `Temps disponible pour les objectifs : environ ${Math.round(context.weeklyMinutes / 60)} h par semaine (à partager avec les autres objectifs).` : null,
    context.instructions ? `Précisions de l'utilisateur : ${context.instructions}` : null,
  ]
    .filter(Boolean)
    .join('\n');
  const { data, cost, model: used } = await callJson({ provider, apiKey, model, system: SYSTEM_GOAL, user, schema, kind: 'goal' });
  const from = goal.startDate > today ? goal.startDate : today;
  const base = normalizePlan(data, { ...goal, startDate: from > goal.deadline ? goal.deadline : from });
  // normalizePlan ne garde pas « ref » : on le recolle dans l'ordre (mêmes filtres de titre).
  const raw = (Array.isArray(data?.milestones) ? data.milestones.slice(0, 12) : []).filter((m) => m && typeof m.title === 'string' && m.title.trim());
  const milestones = base.milestones.map((m, i) => {
    const ref = raw[i]?.ref;
    const milestoneId = ref && ref !== 'new' ? refs[ref] || null : null;
    return { ...m, ref: milestoneId ? ref : 'new', milestoneId, targetDate: ok(raw[i]?.targetDate) ? clampDate(raw[i].targetDate, from, goal.deadline) : m.targetDate };
  });
  return { summary: base.summary, milestones, cost, model: used };
}

const ok = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
const clampDate = (d, a, b) => (d < a ? a : d > b ? b : d);

const SYSTEM_MILESTONE = `Tu es un coach de planification pour l'application Time-Out. On te donne UNE étape d'un objectif, avec ses tâches faites et restantes.
Propose les tâches à AJOUTER pour terminer cette étape (ou, si l'utilisateur demande un redécoupage, la liste complète des tâches qui remplaceront les tâches restantes non commencées), avec une durée réaliste par séance (15 à 240 minutes, multiples de 5). Ne répète pas une tâche déjà faite.
Si la date cible est dépassée ou intenable, propose une nouvelle date (AAAA-MM-JJ, entre aujourd'hui et l'échéance de l'objectif) ; sinon recopie la date actuelle. Réponds en français.`;

/** Propositions pour une étape : { summary, targetDate, tasks } ; replace = redécoupage des tâches restantes. */
export async function suggestMilestoneTasks(goal, milestone, idx, context = {}, { provider = getAiProvider(), apiKey = getAiKey(provider), model = getAiModel(provider) } = {}) {
  if (!apiKey) throw noKeyError(provider);
  const today = todayISO();
  const ts = idx.tasksByMilestone[milestone.id] || [];
  const actual = idx.actualByTask || {};
  const user = [
    `Objectif : ${goal.title}${goal.description ? ` (${goal.description})` : ''}`,
    `Aujourd'hui : ${today} · échéance de l'objectif : ${goal.deadline}`,
    `Étape : ${milestone.title}${milestone.description ? ` (${milestone.description})` : ''} · date cible ${milestone.targetDate}${milestone.targetDate < today ? ' (DÉPASSÉE)' : ''}`,
    `Tâches faites : ${ts.filter((t) => t.status === 'done').map((t) => t.title).join(' ; ') || 'aucune'}`,
    `Tâches restantes : ${
      ts
        .filter((t) => t.status !== 'done')
        .map((t) => `${t.title} (${t.estimatedMinutes || 0} min${actual[t.id] ? `, ${actual[t.id]} min déjà passées` : ''})`)
        .join(' ; ') || 'aucune'
    }`,
    context.replace ? "Demande : REDÉCOUPER — propose la liste complète des tâches qui remplaceront les tâches restantes non commencées (celles avec du temps déjà passé sont conservées)." : 'Demande : compléter avec les tâches manquantes.',
    context.weeklyMinutes ? `Temps disponible pour les objectifs : environ ${Math.round(context.weeklyMinutes / 60)} h par semaine.` : null,
    context.instructions ? `Précisions de l'utilisateur : ${context.instructions}` : null,
  ]
    .filter(Boolean)
    .join('\n');
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['summary', 'targetDate', 'tasks'],
    properties: { summary: SCHEMA.properties.summary, targetDate: { type: 'string', description: 'AAAA-MM-JJ' }, tasks: { type: 'array', items: TASK_ITEM } },
  };
  const { data, cost, model: used } = await callJson({ provider, apiKey, model, system: SYSTEM_MILESTONE, user, schema, kind: 'milestone' });
  const from = today < goal.deadline ? today : goal.deadline;
  const n = normalizePlan({ summary: data?.summary, milestones: [{ title: milestone.title, targetDate: data?.targetDate, tasks: data?.tasks }] }, { ...goal, startDate: from });
  return {
    summary: n.summary,
    targetDate: ok(data?.targetDate) ? clampDate(data.targetDate, from, goal.deadline) : milestone.targetDate,
    tasks: n.milestones[0]?.tasks || [],
    cost,
    model: used,
  };
}

const SYSTEM_TASKS = `Tu es l'assistant de saisie de l'application Time-Out. L'utilisateur décrit, à l'écrit ou à l'oral (texte dicté, parfois sans ponctuation), une ou plusieurs tâches à planifier.
Extrais chaque tâche distincte :
- title : titre court et clair, à l'infinitif ou nominal, sans la date, l'heure ni la durée (ex. « Appeler la banque »).
- date : AAAA-MM-JJ, calculée à partir de la date du jour fournie (« demain », « jeudi », « le 3 », « la semaine prochaine » = lundi prochain) ; "" si aucune date n'est dite.
- startTime : HH:MM sur 24 h (« 3 h de l'après-midi » = 15:00, « ce soir » sans heure = "") ; "" si aucune heure n'est dite.
- estimatedMinutes : durée dite, sinon une estimation réaliste (multiple de 5, entre 5 et 480).
- goalId : l'identifiant de l'objectif de la liste fournie si la tâche s'y rattache clairement, sinon "".
- notes : précisions utiles dites par l'utilisateur (lieu, personne, détail), sinon "".
Ne crée pas de tâche qui n'a pas été demandée. Réponds en français.`;

const TASKS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['tasks'],
  properties: {
    tasks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'date', 'startTime', 'estimatedMinutes', 'goalId', 'notes'],
        properties: {
          title: { type: 'string' },
          date: { type: 'string', description: 'AAAA-MM-JJ ou ""' },
          startTime: { type: 'string', description: 'HH:MM ou ""' },
          estimatedMinutes: { type: 'integer' },
          goalId: { type: 'string' },
          notes: { type: 'string' },
        },
      },
    },
  },
};

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

/**
 * Saisie de tâches en langage naturel (tapé ou dicté) : une ou plusieurs tâches prêtes à ajouter.
 * goals : [{ id, title }] proposés pour le rattachement.
 * @returns {{ tasks: [{ title, date, startTime, estimatedMinutes, goalId, notes }], cost, model }}
 */
export async function suggestTasksFromText(text, goals = [], { provider = getAiProvider(), apiKey = getAiKey(provider), model = getAiModel(provider) } = {}) {
  if (!apiKey) throw noKeyError(provider, 'la saisie par IA');
  const today = todayISO();
  const user = [
    `Aujourd'hui : ${JOURS[new Date(`${today}T12:00:00`).getDay()]} ${today}, il est ${new Date().toTimeString().slice(0, 5)}.`,
    goals.length ? `Objectifs en cours (id : titre) :\n${goals.map((g) => `${g.id} : ${g.title}`).join('\n')}` : 'Aucun objectif en cours.',
    `Texte de l'utilisateur : « ${String(text).trim()} »`,
  ].join('\n');
  const { data, cost, model: used } = await callJson({ provider, apiKey, model, system: SYSTEM_TASKS, user, schema: TASKS_SCHEMA, kind: 'tasks' });
  const ids = new Set(goals.map((g) => g.id));
  const tasks = (Array.isArray(data?.tasks) ? data.tasks : [])
    .filter((x) => x && typeof x.title === 'string' && x.title.trim())
    .slice(0, 20)
    .map((x) => ({
      title: x.title.trim().slice(0, 200),
      date: /^\d{4}-\d{2}-\d{2}$/.test(x.date || '') ? x.date : null,
      startTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(x.startTime || '') ? x.startTime : null,
      estimatedMinutes: Math.min(720, Math.max(5, Math.round((Number(x.estimatedMinutes) || 30) / 5) * 5)),
      goalId: ids.has(x.goalId) ? x.goalId : null,
      notes: typeof x.notes === 'string' ? x.notes.trim() : '',
    }));
  if (!tasks.length) throw new AiError('empty', 'Aucune tâche reconnue : reformulez, par exemple « Appeler la banque demain à 10 h ».');
  return { tasks, cost, model: used };
}

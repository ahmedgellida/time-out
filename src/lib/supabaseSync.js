// Synchronisation via Supabase (alternative au gist GitHub).
//
// • Une seule ligne par utilisateur dans la table `sync_state` : le même instantané chiffré
//   (AES-GCM, phrase secrète) que pour GitHub. Supabase ne voit qu'un texte illisible.
// • Connexion par e-mail + mot de passe (fonctionne avec les e-mails par défaut de Supabase),
//   ou par code à usage unique si le projet a un SMTP personnel (modèles d'e-mail avec {{ .Token }}).
//   Pas de connexion par lien : sur iPhone, un lien s'ouvrirait dans Safari et non dans l'application.
// • Row Level Security : chaque compte ne peut lire et écrire que sa propre ligne
//   (voir supabase/schema.sql).
// • Realtime : une modification faite sur l'autre appareil déclenche aussitôt un échange.
// La bibliothèque est chargée à la demande, uniquement si Supabase est utilisé.

import { SUPABASE_KEY, SUPABASE_URL } from './supabaseConfig';

const TABLE = 'sync_state';
/** Adresse où ramènent les liens reçus par e-mail (confirmation, mot de passe oublié, changement d'adresse). */
export const SITE_URL = 'https://ahmedgellida.github.io/time-out/';
let client = null;
let clientId = '';

/** URL et clé publique : celles intégrées à l'application, sinon celles saisies sur l'appareil. */
export function projectOf(cfg) {
  return { url: (SUPABASE_URL || cfg?.url || '').trim().replace(/\/+$/, ''), key: (SUPABASE_KEY || cfg?.key || '').trim() };
}
export const builtInProject = () => Boolean(SUPABASE_URL && SUPABASE_KEY);
export const builtInUrl = () => Boolean(SUPABASE_URL);

export async function getClient(cfg) {
  const { url, key } = projectOf(cfg);
  if (!/^https:\/\/.+/.test(url) || !key) throw new Error('Renseignez l’URL du projet Supabase et sa clé publique.');
  if (!client || clientId !== `${url}|${key}`) {
    const { createClient } = await import('@supabase/supabase-js');
    client = createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'stepstime-supabase-auth' },
    });
    clientId = `${url}|${key}`;
  }
  return client;
}

function frError(error) {
  const m = String(error?.message || error || '');
  if (/invalid login credentials/i.test(m)) return 'E-mail ou mot de passe incorrect.';
  if (/email not confirmed/i.test(m)) return 'Adresse pas encore confirmée : cliquez sur le lien « Confirm your mail » reçu par e-mail, puis sur « Se connecter ».';
  if (/already registered|already exists/i.test(m)) return 'Ce compte existe déjà : utilisez « Se connecter ».';
  if (/password should be at least|weak password/i.test(m)) return 'Mot de passe trop court ou trop simple (8 caractères minimum conseillés).';
  if (/rate limit|too many|only request this after/i.test(m)) return 'Trop de demandes de code : patientez une minute puis réessayez.';
  if (/expired|invalid/i.test(m) && /otp|token/i.test(m)) return 'Code incorrect ou expiré : demandez un nouveau code.';
  if (/signups not allowed|signup.*disabled/i.test(m)) return 'Les inscriptions sont fermées sur ce projet Supabase (adresse non autorisée).';
  if (/JWT|not authenticated|session/i.test(m)) return 'Session Supabase expirée : reconnectez cet appareil.';
  if (/relation .* does not exist|Could not find the table/i.test(m)) return 'La table sync_state est absente : exécutez supabase/schema.sql dans le projet.';
  if (/same.*password|different from the old/i.test(m)) return 'Le nouveau mot de passe doit être différent de l’actuel.';
  if (/email address .*invalid|invalid.*email/i.test(m)) return 'Adresse e-mail invalide.';
  if (/delete_my_account|Could not find the function/i.test(m)) return 'Suppression du compte pas encore activée sur le serveur (script supabase/account.sql à exécuter une fois). En attendant, utilisez « Supprimer mes données en ligne ».';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Supabase injoignable (connexion internet ou URL du projet).';
  return `Supabase : ${m}`;
}

/** Envoie un code de connexion à l'adresse indiquée (crée le compte la première fois). */
export async function sendCode(cfg, email) {
  const sb = await getClient(cfg);
  const { error } = await sb.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
  if (error) throw new Error(frError(error));
}

/** Connexion par e-mail et mot de passe ; renvoie l'utilisateur. */
export async function signInPassword(cfg, email, password) {
  const sb = await getClient(cfg);
  const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(frError(error));
  return data.user;
}

/**
 * Création du compte. Renvoie l'utilisateur s'il est connecté tout de suite (confirmation d'e-mail
 * désactivée sur le projet), sinon null : il faut d'abord cliquer le lien de confirmation reçu.
 */
export async function signUpPassword(cfg, email, password) {
  const sb = await getClient(cfg);
  const { data, error } = await sb.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: SITE_URL } });
  if (error) throw new Error(frError(error));
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) throw new Error(frError('already registered'));
  return data.session ? data.user : null;
}

/** Vérifie le code reçu ; renvoie l'utilisateur connecté. */
export async function verifyCode(cfg, email, code) {
  const sb = await getClient(cfg);
  const { data, error } = await sb.auth.verifyOtp({ email: email.trim(), token: code.replace(/\s/g, ''), type: 'email' });
  if (error) throw new Error(frError(error));
  return data.user;
}

async function requireUser(sb) {
  const { data, error } = await sb.auth.getSession();
  if (error) throw new Error(frError(error));
  const user = data.session?.user;
  if (!user) throw new Error('Session Supabase expirée : reconnectez cet appareil (Paramètres → Synchronisation).');
  return user;
}

/** Contenu chiffré stocké (null s'il n'y a encore rien). */
export async function pullSupabase(cfg) {
  const sb = await getClient(cfg);
  const user = await requireUser(sb);
  const { data, error } = await sb.from(TABLE).select('content').eq('user_id', user.id).maybeSingle();
  if (error) throw new Error(frError(error));
  return data?.content || null;
}

let lastPushAt = 0;
export async function pushSupabase(cfg, content) {
  const sb = await getClient(cfg);
  const user = await requireUser(sb);
  lastPushAt = Date.now();
  const { error } = await sb.from(TABLE).upsert({ user_id: user.id, content, updated_at: new Date().toISOString() });
  if (error) throw new Error(frError(error));
}

/** Prévient quand l'autre appareil a envoyé des données (ignore l'écho de nos propres envois). */
export async function watchSupabase(cfg, onRemoteChange) {
  const sb = await getClient(cfg);
  const user = await requireUser(sb);
  const channel = sb
    .channel(`sync-${user.id}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: TABLE, filter: `user_id=eq.${user.id}` }, () => {
      if (Date.now() - lastPushAt > 4000) onRemoteChange();
    })
    .subscribe();
  return () => sb.removeChannel(channel);
}

export async function signOutSupabase(cfg) {
  try {
    const sb = await getClient(cfg);
    await sb.auth.signOut({ scope: 'local' });
  } catch {
    /* déconnexion locale quoi qu'il arrive */
  }
}

// ── Gestion du compte ────────────────────────────────────────────────

/** Utilisateur connecté, relu sur le serveur (adresse à jour après un changement confirmé). */
export async function currentUser(cfg) {
  const sb = await getClient(cfg);
  const { data, error } = await sb.auth.getUser();
  if (error) throw new Error(frError(error));
  return data.user;
}

/** Vérifie le mot de passe actuel avant une modification sensible. */
async function checkPassword(sb, email, password) {
  const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(/invalid login/i.test(error.message) ? 'Mot de passe actuel incorrect.' : frError(error));
}

export async function changePassword(cfg, email, current, next) {
  const sb = await getClient(cfg);
  await checkPassword(sb, email, current);
  const { error } = await sb.auth.updateUser({ password: next });
  if (error) throw new Error(frError(error));
}

/** Demande le changement d'adresse : Supabase envoie un lien de confirmation (à l'ancienne et à la nouvelle adresse). */
export async function changeEmail(cfg, email, current, newEmail) {
  const sb = await getClient(cfg);
  await checkPassword(sb, email, current);
  const { error } = await sb.auth.updateUser({ email: newEmail.trim() }, { emailRedirectTo: SITE_URL });
  if (error) throw new Error(frError(error));
}

/** « Mot de passe oublié » : envoie un lien qui ouvre Out-Time pour choisir un nouveau mot de passe. */
export async function sendPasswordReset(cfg, email) {
  const sb = await getClient(cfg);
  const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: SITE_URL });
  if (error) throw new Error(frError(error));
}

/** Retour du lien « mot de passe oublié » : ouvre la session du lien puis enregistre le nouveau mot de passe. */
export async function applyRecovery(cfg, tokens, password) {
  const sb = await getClient(cfg);
  const { error: e1 } = await sb.auth.setSession(tokens);
  if (e1) throw new Error(/expired|invalid/i.test(e1.message) ? 'Lien expiré ou déjà utilisé : demandez un nouveau lien.' : frError(e1));
  const { data, error } = await sb.auth.updateUser({ password });
  if (error) throw new Error(frError(error));
  return data.user;
}

/** Déconnecte le compte sur tous les appareils (les autres devront se reconnecter). */
export async function signOutEverywhere(cfg) {
  const sb = await getClient(cfg);
  const { error } = await sb.auth.signOut({ scope: 'global' });
  if (error) throw new Error(frError(error));
}

/** Efface les données en ligne du compte (synchronisation et rappels programmés) ; le compte reste. */
export async function deleteOnlineData(cfg) {
  const sb = await getClient(cfg);
  const user = await requireUser(sb);
  const r1 = await sb.from(TABLE).delete().eq('user_id', user.id);
  if (r1.error) throw new Error(frError(r1.error));
  // Tables des rappels : absentes si push.sql n'a pas été exécuté, on ignore alors l'erreur.
  await sb.from('push_reminders').delete().eq('user_id', user.id);
  await sb.from('push_devices').delete().eq('user_id', user.id);
}

/** Supprime définitivement le compte (fonction serveur supabase/account.sql). */
export async function deleteAccount(cfg) {
  const sb = await getClient(cfg);
  await requireUser(sb);
  const { error } = await sb.rpc('delete_my_account');
  if (error) throw new Error(frError(error));
  await sb.auth.signOut({ scope: 'local' }).catch(() => {});
}

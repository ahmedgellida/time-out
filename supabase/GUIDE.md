# Passer Time-Out sur Supabase

Durée : environ 15 minutes. Coût : 0 € (offre gratuite).

Vos données restent **chiffrées dans le navigateur** avec votre phrase secrète. Supabase ne stocke qu'un texte illisible : une ligne par compte, dans la table `sync\\\\\\\_state`.

## 1\. Créer le projet

1. Allez sur https://supabase.com, cliquez sur **Start your project** et connectez-vous, par exemple avec votre compte GitHub.
2. Cliquez sur **New project** et remplissez :

   * Name : `stepstime` ;
   * Database password : générez-le et gardez-le, il ne sert pas dans l'application ;
   * Region : **Europe (Paris ou Frankfurt)**, la plus proche du Maroc.
3. Attendez 1 à 2 minutes que le projet soit prêt.

## 2\. Créer la table

1. Dans le menu de gauche, ouvrez **SQL Editor**, puis **New query**.
2. Collez tout le contenu de `supabase/schema.sql` et cliquez sur **Run**. Le résultat attendu est « Success. No rows returned ».

## 3\. Activer la connexion par code e-mail

1. Ouvrez **Authentication → Emails → Templates**.
2. Dans les modèles **Magic Link** et **Confirm signup**, remplacez le texte par :

```html
   <h2>Votre code Time-Out</h2>
   <p>Saisissez ce code dans l'application : <strong>{{ .Token }}</strong></p>
   <p>Il expire dans une heure. Si vous n'avez rien demandé, ignorez ce message.</p>
   ```

Sans `{{ .Token }}`, vous recevriez un lien au lieu d'un code.

3. Dans **Authentication → URL Configuration**, mettez `https://ahmedgellida.github.io/jalons/` comme **Site URL**.

## 4\. Récupérer l'URL et la clé publique

Ouvrez **Project Settings → API Keys**, puis copiez :

* l'**URL du projet**, de la forme `https://xxxx.supabase.co` (aussi visible dans **Project Settings → Data API**) ;
* la **clé publique** : *Publishable key* (`sb\\\\\\\_publishable\\\\\\\_…`) ou, sur les anciens projets, *anon key*.

⚠️ Ne copiez jamais la clé **secret** ni la clé **service\_role**. Elles donnent un accès total.

## 5\. Connecter le PC

Dans Time-Out, ouvrez **Paramètres → Synchronisation PC ↔ téléphone → Supabase**, puis :

1. collez l'URL et la clé publique ;
2. saisissez votre e-mail et cliquez sur **Recevoir le code** ;
3. saisissez le code reçu et choisissez une **phrase secrète** d'au moins 8 caractères ;
4. cliquez sur **Activer la synchronisation**. Les données du PC sont envoyées, chiffrées.

## 6\. Connecter le téléphone

Faites la même chose dans l'application du téléphone, avec **le même e-mail et la même phrase secrète**. Choisissez ensuite **« Récupérer les données synchronisées »**.

## 7\. Fermer les inscriptions (recommandé)

Une fois vos deux appareils connectés, ouvrez **Authentication → Sign In / Providers** et désactivez **Allow new users to sign up**. Personne d'autre ne pourra alors créer de compte sur votre projet. Vous pourrez toujours vous reconnecter avec votre e-mail.

## 8\. Activer l'IA incluse (facultatif)

Avec l'IA incluse, les utilisateurs connectés à leur compte Time-Out utilisent l'assistant **sans clé API**. La fonction `ai` appelle Claude avec **votre** clé Anthropic, qui reste sur le serveur. Chaque compte a un quota de demandes par mois.

1. **Créer la clé Anthropic du service.** Sur [console.anthropic.com](https://console.anthropic.com), ouvrez **Settings → API keys → Create key**. Dans **Settings → Limits**, fixez une **limite de dépense mensuelle** : c'est votre garde-fou si le quota est mal réglé.
2. **Créer les tables.** Dans **SQL Editor → New query**, collez le contenu de `supabase/ai.sql`, puis cliquez sur **Run**. Le script crée deux tables :
   * `ai_usage` compte les demandes. Il ne garde jamais le texte envoyé.
   * `ai_plans` enregistre la formule de chaque compte (gratuite par défaut, ou Premium).
3. **Créer la fonction.** Ouvrez **Edge Functions → Deploy a new function → Via Editor**. Nommez-la exactement `ai`, puis collez le contenu de `supabase/functions/ai/index.ts`. Laissez **Verify JWT** **activé** : seuls les utilisateurs connectés pourront l'appeler. Enfin, cliquez sur **Deploy**.
4. **Ajouter les secrets.** Ouvrez **Edge Functions → Secrets** :

   | Nom | Valeur | Obligatoire |
   | --- | --- | --- |
   | `ANTHROPIC_API_KEY` | la clé créée à l'étape 1 | oui |
   | `AI_MODEL` | `claude-opus-5-5` (par défaut, le plus précis), `claude-sonnet-5-5` ou `claude-haiku-5-5` (environ 40 fois moins cher) | non |
   | `AI_FREE_MONTHLY` | demandes par mois en formule gratuite (20 par défaut) | non |
   | `AI_PREMIUM_MONTHLY` | demandes par mois en Premium (300 par défaut) | non |
   | `AI_PER_MINUTE` | demandes par minute et par compte (6 par défaut) | non |

5. **Vérifier.** Dans l'application, ouvrez **Paramètres → Assistant IA** et choisissez **IA Time-Out (incluse)**. Le quota du mois s'affiche, par exemple « 0 / 20 demandes ». Lancez une **saisie par IA** dans « Nouvelle tâche ».

**Coût indicatif par demande** : environ 0,02 à 0,10 $ avec Opus 5.5, et moins de 0,005 $ avec Haiku 5.5. Pour suivre la dépense du mois, utilisez la requête placée en fin de `ai.sql`.

**Passer un compte en Premium** : ouvrez **Table Editor → ai\_plans** et ajoutez une ligne avec son `user_id` (visible dans **Authentication → Users**) et `premium`. Vous pouvez aussi utiliser l'exemple SQL de `ai.sql`. La colonne `monthly_limit` permet de fixer un quota particulier.

**Si vous ouvrez Time-Out à d'autres utilisateurs**, laissez les inscriptions ouvertes (étape 7). Mentionnez aussi dans votre politique de confidentialité que les textes soumis à l'assistant sont transmis à Anthropic pour produire la réponse. Au Maroc, c'est la loi 09-08 qui s'applique, et la déclaration se fait auprès de la CNDP.

## Bon à savoir

* **Offre gratuite** : 500 Mo de base de données, largement suffisant (Time-Out fait moins de 1 Mo). Un projet **inactif pendant 7 jours est mis en pause** : un usage quotidien l'évite. S'il est en pause, réactivez-le depuis le tableau de bord Supabase. Les données sont conservées.
* **E-mails de code** : le service d'envoi intégré de Supabase est limité à quelques e-mails par heure. Cela suffit pour se connecter une fois par appareil.
* **Phrase secrète oubliée** : les données en ligne sont perdues, car illisibles. Les données de chaque appareil restent intactes. Supprimez la ligne dans **Table Editor → sync\_state**, puis reconnectez-vous avec une nouvelle phrase.
* **Intégrer le projet à l'application** : si l'URL et la clé sont renseignées dans `src/lib/supabaseConfig.js`, les deux premiers champs disparaissent. Il ne reste que l'e-mail, le code et la phrase secrète. La clé publique peut être publiée sans risque, car la sécurité repose sur la Row Level Security du script SQL.
* **Retour à GitHub** : choisissez « Déconnecter cet appareil », puis l'onglet GitHub.


-- Time-Out : IA incluse (fonction Edge « ai »).
-- À exécuter une fois dans Supabase → SQL Editor, après schema.sql.
--
-- ai_usage : une ligne par demande réussie (compteurs uniquement, jamais le texte envoyé).
-- ai_plans : formule de chaque utilisateur (« free » par défaut, sans ligne) et quota mensuel éventuel.
-- La fonction « ai » écrit avec la clé service ; chaque utilisateur peut seulement LIRE ses propres lignes.

create table if not exists public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  kind text not null default 'plan',
  model text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_usd numeric(10, 6) not null default 0
);
create index if not exists ai_usage_user_created on public.ai_usage (user_id, created_at desc);

alter table public.ai_usage enable row level security;
drop policy if exists "ai_usage : lecture de son usage" on public.ai_usage;
create policy "ai_usage : lecture de son usage" on public.ai_usage
  for select using (auth.uid() = user_id);
-- Pas de policy insert / update / delete : seule la fonction (clé service) écrit.

create table if not exists public.ai_plans (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'premium')),
  monthly_limit integer check (monthly_limit is null or monthly_limit >= 0), -- remplace le quota de la formule si renseigné
  updated_at timestamptz not null default now()
);

alter table public.ai_plans enable row level security;
drop policy if exists "ai_plans : lecture de sa formule" on public.ai_plans;
create policy "ai_plans : lecture de sa formule" on public.ai_plans
  for select using (auth.uid() = user_id);
-- La formule est modifiée par vous (Table Editor) ou, plus tard, par le système de paiement (clé service).

-- Exemple : passer un utilisateur en Premium (remplacer l'adresse) :
-- insert into public.ai_plans (user_id, plan)
--   select id, 'premium' from auth.users where email = 'client@exemple.com'
--   on conflict (user_id) do update set plan = excluded.plan, updated_at = now();

-- Suivi des coûts du mois, tous utilisateurs confondus :
-- select count(*) as demandes, round(sum(cost_usd), 2) as cout_usd
--   from public.ai_usage where created_at >= date_trunc('month', now());

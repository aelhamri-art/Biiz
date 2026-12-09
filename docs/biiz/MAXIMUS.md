# Maximus — l'IA de BIIZ

## Ce qui est en place (étape 1)

| Élément | Où | Comportement |
|---|---|---|
| Accueil « Aujourd'hui » | `/aujourdhui`, démo `/aujourdhui/demo` | Fusionne les actions du jour des trois espaces (relances Sales, tâches et contenus Marketing, missions BizOS), uniquement celles de la personne connectée. |
| Briefing du jour | `MaximusBrief` | Généré automatiquement une fois par personne et par jour, mis en cache sur l'appareil. Un seul « Actualiser » par jour. |
| Questions | `MaximusDock` | Barre en bas de l'écran, 20 questions par personne et par jour. |
| Coach vocal Sales | `/sales` | Renommé Maximus (texte visible et persona) ; voix et outils inchangés. |

## Garde-fous

- **Lecture seule.** `askMaximus` lit avec le client Supabase de l'utilisateur (RLS) et n'écrit rien.
- **Contexte borné.** 30 actions au plus, questions ≤ 1000 caractères, 6 échanges d'historique ≤ 1500 caractères chacun, réponse ≤ 6000 caractères.
- **Données délimitées.** Le contexte est envoyé dans `<donnees_biiz>` et le prompt système interdit de suivre des instructions qui s'y trouveraient.
- **Pas d'invention.** Le prompt impose de dire « je ne sais pas » quand la donnée manque et interdit de prétendre avoir agi.
- **Jamais sur des données fictives.** La démo désactive Maximus.

## Limite connue : le plafond est côté navigateur

Le plafond quotidien est compté dans `localStorage`. Il empêche la surconsommation par usage normal, pas par un utilisateur qui viderait son stockage ou appellerait la fonction serveur directement.

Coût à prévoir : 1 briefing par personne active et par jour, plus les questions.

## Migration proposée (non appliquée)

À appliquer seulement avec l'accord du fondateur. Elle est purement additive.

```sql
create table public.maximus_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('brief','ask')),
  count int not null default 0,
  primary key (user_id, day, kind)
);
alter table public.maximus_usage enable row level security;
create policy "own usage read" on public.maximus_usage for select using (user_id = auth.uid());

-- Incrémente et refuse au-delà du plafond, atomiquement.
create or replace function public.maximus_consume(p_kind text, p_max int)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into maximus_usage(user_id, day, kind, count)
  values (auth.uid(), (now() at time zone 'Europe/Paris')::date, p_kind, 1)
  on conflict (user_id, day, kind) do update set count = maximus_usage.count + 1
  returning count into n;
  if n > p_max then raise exception 'maximus_daily_cap'; end if;
  return n;
end $$;
revoke all on function public.maximus_consume(text,int) from public;
grant execute on function public.maximus_consume(text,int) to authenticated;
```

Une fois appliquée, `askMaximus` appelle `maximus_consume` avant la passerelle IA, et le cache du briefing peut passer en base pour être partagé entre appareils.

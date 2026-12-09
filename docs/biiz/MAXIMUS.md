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

## Plafond serveur (migration 0016, appliquée le 9 décembre 2026)

- `public.maximus_usage` : un compteur par personne, par jour (heure de Paris) et par type (`brief`, `ask`). RLS : chacun ne lit que ses compteurs ; aucune écriture directe.
- `public.maximus_consume(p_kind, p_max)` : security definer, incrémente atomiquement et lève `maximus_daily_cap` au-delà du plafond (borné à 50 quoi qu'on passe). Exécutable par `authenticated` uniquement.
- `askMaximus` l'appelle **avant** la passerelle IA : 2 briefings (1 + 1 actualisation) et 20 questions par personne et par jour. Si le compteur est indisponible, Maximus refuse plutôt que de dépenser sans compter.
- Le compteur dans le navigateur reste, uniquement pour éviter des appels inutiles.

Application : la SQL a été exécutée telle quelle par l'agent Lovable, hors outil de migration, parce que cet outil aurait aussi appliqué 0014 et 0015 (toujours en attente, voir ci-dessous). Le fichier est idempotent : le rejouer est sans effet.

## Point ouvert : migrations 0014 et 0015 non appliquées

Elles sont dans le dépôt mais pas en base : `os_apply_probe` (0014, une sonde sans usage) et le bucket `os-procedure-pdfs` (0015, PDF de procédure imprimables de la console). La fonction PDF de la console ne peut donc pas fonctionner en production tant que 0015 n'est pas appliquée.

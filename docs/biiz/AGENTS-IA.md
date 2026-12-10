# Agents IA — piloter BIIZ OS sans usurper personne

Ticket : aelhamri-art/Biiz#10. Migration : `drizzle/migrations/0019_os_agents.sql`.

## Le problème, et pourquoi on ne le contourne pas

L'écriture SQL brute de ChatGPT échouait avec `authentication required` dans `os_private.enforce_task()`. Le blocage est voulu. L'accès SQL passait par le rôle `postgres` de Lovable Cloud, sans aucune identité utilisateur. Sans identité, BizOS ne sait ni qui agit ni si l'acteur a le droit d'agir. Les contournements possibles sont tous refusés :

- désactiver le trigger ou les règles d'accès (RLS) ;
- se faire passer pour le fondateur ;
- utiliser la clé `service_role`.

## La solution

Un agent est une **identité machine** propre :

- c'est une ligne `auth.users` sans mot de passe, bannie de la connexion et marquée `biiz_agent` ;
- elle est rattachée à une seule organisation et à une liste de droits (scopes) ;
- son jeton est affiché une seule fois ; la base n'en garde que l'empreinte SHA-256.

Le circuit d'une requête :

```
ChatGPT (GPT Action) ──HTTPS, Bearer biiz_ag_…──▶ https://biiz.fr/api/agent/v1/<action>
   (ou client MCP ──▶ https://biiz.fr/api/agent/mcp)
        │  clé publishable uniquement, aucun secret serveur
        ▼
public.agent_api(token, action, args, request_id)   SECURITY DEFINER
   1. vérifie l'empreinte du jeton, la révocation et l'expiration
   2. agit le temps de la transaction sous l'identité de l'agent (auth.uid() = agent)
   3. vérifie les droits (scopes), exige une raison sur chaque écriture, applique un plafond de débit
   4. réutilise l'existant : os_replan_task, os_replan_goal, enforce_task, check_execution, audit_task
   5. journalise dans os_agent_journal : agent, action, raison, avant, après, clé d'idempotence
```

Ce qui change dans les fonctions existantes :

- **`os_private.is_owner(org)`** reconnaît aussi un agent actif de cette organisation. Toutes les vérifications « propriétaire » s'appliquent donc à l'agent telles quelles. Un agent révoqué perd ces droits immédiatement.
- **`enforce_task`** garde exactement ses règles, avec deux précisions :
  - le propriétaire de l'organisation est toujours un responsable valide ;
  - un agent ne peut jamais être responsable d'une mission.

L'historique est au nom de l'agent, jamais du fondateur : `os_audit.actor_id`, `os_plan_changes.actor_id` et `os_reports.author_id` contiennent l'identifiant de l'agent.

## Garde-fous métier

| Règle | Effet |
|---|---|
| Raison obligatoire (3 à 2000 caractères) | Chaque écriture porte l'arbitrage DG qui la justifie |
| Pas de doublon | `create_mission`, `create_project` et `create_goal` renvoient l'existant (`duplicate: true`) quand le titre existe déjà, même si l'élément est terminé |
| Mission soumise ou terminée | Ni modifiable ni rouvrable par un agent (`mission_closed`) |
| Échéance déjà fixée | Modification seulement avec `confirm_due_change: true` |
| Validation (submitted → done) | Exige le scope `validate`, désactivé par défaut : la validation reste humaine |
| Équipe | Le scope `team` est désactivé par défaut |
| Idempotence | Avec le même `Idempotency-Key`, l'écriture n'est faite qu'une fois et la requête rejouée renvoie le résultat d'origine |
| Débit | 300 écritures par 10 minutes et par agent au maximum (`agent_rate_limited`) |
| Cloisonnement | Toutes les lectures et écritures sont filtrées sur l'organisation de l'agent |

## Actions

Lecture :
- `context`
- `list_missions`
- `get_mission` : renvoie la mission avec ses preuves, l'historique de ses statuts, ses replanifications et le journal
- `list_decisions`
- `list_reports`
- `journal`

Écriture :
- `create_mission`
- `update_mission`
- `set_mission_status`
- `create_project`
- `update_project`
- `create_goal`
- `update_goal`
- `create_sop`
- `record_decision`
- `capture`
- `upsert_report` : le rapport DG du jour, un par jour
- `invite_member`

Le registre unique est `src/lib/agent-api.ts`. Il produit la documentation OpenAPI, la liste d'outils MCP et la table des statuts HTTP.

| Code HTTP | Cas |
|---|---|
| 401 | Clé absente, inconnue, révoquée ou expirée |
| 403 | Droit (scope) manquant |
| 404 | Élément introuvable ou hors de l'organisation |
| 409 | Mission fermée ou échéance à confirmer |
| 422 | Données invalides ou règle métier violée |
| 429 | Plafond de débit atteint |

## Connecter ChatGPT

C'est la procédure exacte. Elle suppose que la migration 0019 est appliquée et le code déployé.

**1. Créer la clé, côté BIIZ**
1. Ouvre biiz.fr/os, puis Piloter.
2. Va dans **Agents IA** (touche 6), puis clique sur **Nouvel agent**.
3. Garde les droits par défaut : lire, missions, plan, décisions et rapport DG, sans « valider » ni « équipe ».
4. Copie la clé `biiz_ag_…`. Elle ne sera plus jamais affichée.

**2. Brancher la clé dans ChatGPT**
1. Ouvre ChatGPT, puis ton GPT « DG AXIUM ». Il faut un GPT personnalisé : les Actions n'existent que là.
2. Va dans Configurer, puis Actions, puis **Créer une action**.
3. Clique sur « Importer depuis l'URL » et colle `https://biiz.fr/api/agent/v1/openapi.json`.
4. Dans Authentification, choisis **Clé API**, puis le type **Bearer**, et colle la clé.
5. Politique de confidentialité : `https://biiz.fr`.
6. Enregistre.

**3. Tester**
- « Appelle context puis liste les missions P0 ».
- Puis une écriture : « Passe la mission X en P1, raison : test de connexion ».
- Puis la relecture : « Relis la mission X et montre son historique ».

**Les clients compatibles MCP** (Claude, agents maison) utilisent le serveur `https://biiz.fr/api/agent/mcp` avec l'en-tête `Authorization: Bearer biiz_ag_…`.

**Révoquer ou changer la clé :** Agents IA, puis **Révoquer** ou **Nouvelle clé**. L'ancienne clé cesse de fonctionner immédiatement.

**Ne jamais coller la clé dans une conversation**, que ce soit ChatGPT, Claude ou Slack. Elle se colle uniquement dans le champ Authentification de l'Action.

## Tests

- **`tests/sql/run-agent-tests.sh`** : 67 scénarios sur un Postgres 16 jetable, avec un `auth.uid()` identique à celui de Supabase. Ils couvrent les jetons faux, révoqués ou changés, le cloisonnement entre organisations, les doublons, les missions fermées, l'échéance protégée, l'idempotence, l'attribution à l'agent, la non-régression des parcours humains et la ré-exécution de la migration. Lancement :

```bash
PGHOST=<socket> PGPORT=<port> tests/sql/run-agent-tests.sh
```

- **`src/test/agent-api.test.ts`** : le registre, la documentation OpenAPI, les outils MCP, la table des erreurs et l'appel à la passerelle.

## Recette DG du 10/12/2026

Le message à donner à la DG IA, une fois connectée :

> Applique les priorités DG validées le 10/12/2026.
> - Commence par `context` et `list_missions` avec include_done=true.
> - Réutilise les missions existantes : `update_mission`, jamais une recréation.
> - Ne touche pas aux missions terminées.
> - Ne modifie aucune échéance déjà fixée.
> - N'invente aucun encaissement ni aucun mandat.
> - Chaque écriture porte la raison « Priorités DG 10/12/2026 » et une clé d'idempotence `dg-20261210-<mission>`.
> - Puis enregistre la décision avec `record_decision` et publie le rapport avec `upsert_report`.
> - Relis enfin avec `list_missions` priority=P0 : seuls BKS, Bassin Rénovation et Livroum! doivent apparaître.

La correspondance avec les missions existantes est relevée en base le 10/12. Les arbitrages ouverts sont signalés.

| Dossier | Mission existante | Action |
|---|---|---|
| BKS (P0) | Finaliser livrable BKS (P0) | reste P0 |
| BKS (P0) | Lancer acquisition et automatisations convenues (P1) | → P0 : la machine commerciale est dans le périmètre P0 |
| Bassin Renov (P0) | Activer acquisition et apport d'affaires local (P1) | → P0, et le résultat attendu mentionne la commission de 4,5 % du CA apporté |
| Livroum! (P0) | Finaliser Driver, Merchant, Ops et digital ; Auditer prospection ; Lancer campagnes après prérequis | restent P0, conditions de lancement inchangées |
| Goodcar (P1) | Prospecter GOOD CAR (P1) | reste P1, objectif reformulé : signature |
| Alpha Barber (P1) | Vérifier continuité ALPHA Barber/Wash/Teams (P0) | → P1 ⚠ arbitrage |
| Alpha Wash (P1) | ManyChat est terminé ; « Activer le plan de décollage Wash » est en P0 | → P1 ⚠ arbitrage ; contrôle ManyChat = nouvelle mission de contrôle |
| HADAL (P1) | Continuer acquisition locale ALPHA et HADAL (P1) | reste P1 ; le CFA reste en arbitrage, sans mission inventée |
| Le Gabz (P1) | Clôturer transfert Le Gabz (terminée) | ne pas rouvrir ; nouvelle mission « Contrôle final transfert Le Gabz » ⚠ arbitrage |
| AXIUM Intelligence (P2) | aucune mission ; l'arbitrage Data/Labs est le plus proche | ⚠ arbitrage |
| BIIZ OS (P2) | Mettre en usage les SOP et briefing DG (P1) | → P2 |
| AXIMUS (P2) | Cadrer actifs AXIMUS (P2) | reste P2 |
| Veille | CitaFácil (2 missions en P1), 1400 Agency (P2) | → P2 |
| Hors liste | Relancer acquisition AXIUM Studios (P0), Recouvrer Bassin Rénovation 400 € (P0), Recouvrer Hicham 500 € (P0) | ⚠ arbitrage : P0 réservé aux trois dossiers, donc P1 ? |
| En pause | GuestApp | aucune mission ni projet en base, rien à faire |

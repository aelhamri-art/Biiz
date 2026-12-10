# Agents IA — piloter BIIZ OS sans usurper personne

Ticket : aelhamri-art/Biiz#10. Migrations : `drizzle/migrations/0019_os_agents.sql` (identité machine et passerelle) et `0020_os_agents_oauth.sql` (connecteurs OAuth pour ChatGPT et Claude).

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
ChatGPT / Claude (connecteur MCP, OAuth) ──▶ https://biiz.fr/api/agent/mcp
   (scripts : Bearer biiz_ag_… ──▶ /api/agent/mcp ou /api/agent/v1/<action>)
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

## Connecter ChatGPT et Claude (une seule infrastructure)

Une même adresse sert ChatGPT, Claude et les agents maison : **`https://biiz.fr/api/agent/mcp`**. C'est un serveur MCP en Streamable HTTP, sans session. Les GPT personnalisés sont retirés le 11/12/2026 et leurs actions ne sont pas migrées : on ne s'appuie donc pas sur les Actions. L'API REST et sa description OpenAPI (`/api/agent/v1/*`) restent disponibles pour les scripts.

ChatGPT et claude.ai n'acceptent pas qu'on colle une clé : ils se connectent par **OAuth 2.1**. BIIZ joue lui-même le rôle de serveur d'autorisation (migration 0020) :

| Étape | Adresse |
|---|---|
| Découverte | réponse 401 avec `WWW-Authenticate: Bearer resource_metadata=…` → `/.well-known/oauth-protected-resource/api/agent/mcp` → `/.well-known/oauth-authorization-server` |
| Inscription automatique | `POST /api/oauth/register` (RFC 7591, client public). Adresses de retour acceptées : chatgpt.com, chat.openai.com, claude.ai, claude.com en HTTPS, et localhost |
| Consentement | `/oauth/authorize` : le propriétaire, connecté à BIIZ, choisit l'organisation, le nom et les droits, puis clique sur Autoriser |
| Jeton | `POST /api/oauth/token` : authorization_code et PKCE S256. Le code ne sert qu'une fois et expire en 10 minutes |

Le jeton délivré est celui d'un agent 0019 : même passerelle, mêmes garde-fous, même journal. Il apparaît dans Piloter → Agents IA et s'y révoque. Si on reconnecte le même connecteur, l'agent précédent est révoqué automatiquement. Aucun jeton de rafraîchissement n'est émis : le jeton reste valide jusqu'à sa révocation.

**ChatGPT**
1. Ouvre Paramètres, puis Apps et connecteurs (le nom du menu varie selon l'offre ; le mode développeur peut être nécessaire).
2. Choisis Créer. Nom : BIIZ. URL : `https://biiz.fr/api/agent/mcp`. Authentification : OAuth.
3. La page BIIZ s'ouvre. Connecte-toi, choisis Axium, garde les droits par défaut, puis clique sur Autoriser.
4. Dans une conversation, active le connecteur BIIZ, puis demande : « Appelle context ».

**Claude (claude.ai)**
1. Ouvre Paramètres, puis Connecteurs, puis Ajouter un connecteur personnalisé.
2. Indique l'URL `https://biiz.fr/api/agent/mcp`, puis autorise sur la page BIIZ.

**Claude Code** : lance la commande suivante (OAuth via localhost), ou passe l'en-tête `Authorization: Bearer <clé créée dans Agents IA>`.

```bash
claude mcp add --transport http biiz https://biiz.fr/api/agent/mcp
```

**Points à vérifier côté ChatGPT** : je n'ai pas pu lire la documentation officielle d'OpenAI depuis l'environnement de développement.
- **L'offre** : selon certaines sources, les outils d'écriture des serveurs MCP personnalisés sont réservés à certaines offres (Business/Enterprise), et les autres offres n'auraient que la lecture.
- **Le briefing automatique de 7 h** : il faut vérifier qu'une tâche planifiée ChatGPT peut appeler un connecteur personnalisé.

Si l'un des deux bloque, l'infrastructure ne change pas. Le briefing peut alors tourner depuis Claude, une routine planifiée avec le même connecteur, ou depuis n'importe quel agent muni d'une clé.

**Ne jamais coller une clé dans une conversation.**

## GO production : liste de contrôle

1. Appliquer `0019_os_agents.sql`, puis `0020_os_agents_oauth.sql`, via l'agent Lovable, chacune telle quelle. Ne jamais appliquer la 0014.
2. Vérifier en base, en lecture seule :
   - les tables `os_agents`, `os_agent_journal`, `os_reports`, `os_oauth_clients` et `os_oauth_codes` existent ;
   - `agent_api` et `oauth_token` sont exécutables par `anon` ;
   - le jeton n'est lisible ni par `anon` ni par `authenticated` ;
   - les empreintes md5 de `is_owner` et de `enforce_task` correspondent aux nouvelles versions.
3. Publier `main` : Lovable déploie.
4. Vérifier en HTTP :
   - `/.well-known/oauth-authorization-server` répond 200 ;
   - `POST /api/agent/mcp` sans jeton répond 401 avec `WWW-Authenticate`.
5. Le propriétaire connecte ChatGPT, puis : `context`, une écriture avec raison, la relecture par `get_mission`, puis la vérification du journal en base.

## Restauration

Le script est `drizzle/rollback/0019_0020_agents_down.sql`. Il est testé dans `tests/sql/run-agent-tests.sh` et peut être relancé sans risque.

- **Niveau 1, l'interrupteur, en quelques secondes** : `update public.os_agents set revoked_at = now() where revoked_at is null;`. Tous les agents et connecteurs s'arrêtent, et le schéma ne change pas.
- **Niveau 2, le retour fonctionnel** :
  - il remet `is_owner` et `enforce_task` à l'identique de la production au 10/12. Le test compare leurs empreintes md5 : b33ec661… et db8f5781… ;
  - il supprime toutes les fonctions agent et OAuth ;
  - il conserve les tables comme historique : missions, journal et rapports ne sont pas touchés.
- **Le code** : revenir au commit précédent de `main`. Les routes `/api/agent/*`, `/api/oauth/*` et `/.well-known/*` disparaissent, et rien d'autre n'en dépend.
- **Niveau 3, la suppression des données** : non scripté, volontairement.

## Tests

- **`tests/sql/run-agent-tests.sh`** : 98 scénarios, dont 24 pour OAuth (inscription, consentement, PKCE, rejeu, expiration, reconnexion, révocation) et 7 pour la restauration. Les 67 premiers portent sur un Postgres 16 jetable, avec un `auth.uid()` identique à celui de Supabase. Ils couvrent les jetons faux, révoqués ou changés, le cloisonnement entre organisations, les doublons, les missions fermées, l'échéance protégée, l'idempotence, l'attribution à l'agent, la non-régression des parcours humains et la ré-exécution de la migration. Lancement :

```bash
PGHOST=<socket> PGPORT=<port> tests/sql/run-agent-tests.sh
```

- **`src/test/agent-api.test.ts`** et **`src/test/agent-oauth.test.ts`** : le registre, la documentation OpenAPI, les outils MCP, la table des erreurs, la passerelle, les métadonnées OAuth, la validation de `/oauth/authorize` et la liste des adresses de retour autorisées.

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

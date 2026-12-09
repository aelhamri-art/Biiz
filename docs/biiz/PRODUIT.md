# BIIZ — logique produit

## Pour qui, dans quel ordre

1. **Le fondateur d'abord.** Une personne qui mène plusieurs activités à la fois (AXIUM, Livroum, HADAL…), pressée, avec plus d'idées que de temps. Elle ouvre BIIZ pour savoir quoi faire maintenant, pas pour ranger.
2. **Son équipe ensuite.** Chacun voit uniquement ce qu'on lui a confié, avec le résultat attendu et la procédure.
3. **D'autres entreprises plus tard.** Rien n'est codé pour une seule personne : tout passe par l'appartenance aux espaces et par la sécurité de la base (RLS). Ouvrir BIIZ à d'autres revient à ouvrir l'inscription, pas à réécrire.

## Le modèle, en une ligne

**Une personne → ses activités → trois espaces → une seule page « Aujourd'hui » → Maximus.**

| Niveau | Ce que c'est | Où c'est stocké |
|---|---|---|
| Activité | Un projet ou une entreprise (ex. « HADAL Berliner », « Livroum Sales », « AXIUM ») | `workspaces` (avec `app` = sales ou marketing), `os_orgs` |
| Espace | Une intention : **Vendre**, **Faire connaître**, **Piloter** | une route chacun : `/sales`, `/app`, `/os` |
| Aujourd'hui | Tout ce qui demande ton geste, toutes activités confondues | `/aujourdhui`, calculé, rien de stocké |
| Maximus | L'unique IA : lit ce que tu as le droit de voir, propose, ne modifie rien | `askMaximus`, plafond `maximus_usage` |

## Chaque page a une intention et une adresse

| Adresse | Intention | Pour qui |
|---|---|---|
| `/` | Comprendre BIIZ en 10 secondes ; connecté → Aujourd'hui | visiteur |
| `/aujourdhui` | Quoi faire maintenant, briefing Maximus, état des trois espaces | tout le monde |
| `/sales?zone=today\|prospects\|call\|coach\|pipeline\|perf` | **Vendre** : qui appeler, noter l'appel, faire avancer | commerciaux, partenaires |
| `/app?v=synthese` | **Faire connaître** — Synthèse : état du projet, cadence, équipe | marketing |
| `/app?v=planifier` | Campagnes, calendrier | marketing |
| `/app?v=produire` | Contenus, tâches, tournages, stories, script IA, page cuisine | marketing, créatifs |
| `/app?v=diffuser` | Liens & QR, Ads, installation du tracking | marketing |
| `/app?v=mesurer` | Performance, visites, parcours, données | fondateur, marketing |
| `/os` | **Piloter** : objectifs, missions avec preuve, décisions, procédures | fondateur, équipe |
| `/os/console` | Administration de Piloter : équipe, créances, rituels, import/export | fondateur |
| `/hadal-marketing` | Page cuisine de l'équipe HADAL (publique, données réservées aux membres) | équipe créative |
| `/aujourdhui/demo`, `/os/demo` | Démonstrations sur données fictives, signalées comme telles | prospects, tests |

On ajoute `&s=<écran>` pour ouvrir un sous-écran précis, et `&w=<projet>` pour un projet précis. Aujourd'hui s'en sert pour ouvrir l'endroit exact d'une action.

## Loukas : du brief à la mise en ligne (Piloter)

Loukas est le directeur de projets tech de BIIZ, réservé au propriétaire de l'activité. Un projet client suit cinq étapes, chacune débloquée par une preuve :

1. **Cadrage** : à partir du brief en texte libre, Loukas rédige la promesse, les utilisateurs, les fonctionnalités par priorité, la stack, les jalons en jours ouvrés, les critères de recette et les risques.
2. **Maquette** : maquette cliquable de l'écran principal, en aperçu bureau ou mobile, isolée (aucun appel réseau), téléchargeable et redessinable sur consigne.
3. **Construction** : en un clic, la procédure de livraison (SOP imprimable), le projet et ses missions datées sont créés dans Piloter ; la recette n'ouvre que lorsque les missions de construction sont validées avec preuve.
4. **Recette** : chaque critère se coche devant le client.
5. **En ligne** : check-list de mise en ligne selon le type (site, web app, app, automatisation) et adresse HTTPS de production obligatoires ; aperçu du site en production.

Loukas propose et prépare ; il ne déploie rien lui-même. Chaque génération compte dans la limite du jour (8).

## Rôles

| Rôle | Ce qu'il voit |
|---|---|
| Fondateur / propriétaire | Tout ce qu'il possède, y compris les validations et l'avis de direction de Maximus |
| Membre (éditeur, contributeur, lecteur) | Les espaces dont il est membre, avec les droits de son rôle |
| Partenaire Sales | Vendre uniquement |
| Exécutant Piloter | Ses missions seulement |

## Ce qui a été supprimé ou fusionné

- **9 onglets marketing → 5 intentions.** Aucun écran perdu, chacun a désormais son adresse.
- **`/data` (0 visite en 3 mois) → Faire connaître › Mesurer › Données.** L'ancienne adresse redirige.
- **Deux IA (Aximus, avis IA de BizOS) → Maximus.** Un seul nom et un seul plafond.
- **Trois styles visuels → une signature nuit** pour l'accueil, la connexion, Aujourd'hui, Faire connaître et Piloter. Vendre garde son identité noir et jaune : c'est l'outil le plus utilisé et il est déjà soigné.
- **La page publique « module tracking »** est remplacée par la présentation de BIIZ.

## Défauts trouvés et corrigés en route

- **La Page cuisine ne s'affichait plus** depuis le 20 novembre (commit « Ajouté socle BIIZ data V2 »). Elle est rétablie.
- **La migration 0015 n'avait jamais été appliquée.** La fonction PDF de procédure de la console ne pouvait pas marcher. Elle est appliquée.
- **L'avis IA de BizOS n'avait aucun plafond de dépense.** Il compte maintenant dans le quota Maximus.

## Ce qui reste, par ordre de valeur

1. **Piloter absorbe la console.** Équipe, créances, rituels, import/export et replanification avec motif passent dans `/os` ; `/os/console` disparaît ensuite.
2. **Victoire du jour et objectifs chiffrés en base.** Aujourd'hui, la victoire du jour n'est mémorisée que sur l'appareil. Cela demande une petite migration additive.
3. **Mesurer de bout en bout.** Chiffre d'affaires par canal, des ventes jusqu'au contenu qui les a amenées. La synchronisation Meta/Google est prévue par `ad_performance.external_id` et `synced_at`.
4. **Maximus qui agit sur validation.** « Pourquoi ? » sur un chiffre, et des propositions (mission, relance, brouillon) acceptées d'un geste.
5. **Historique des migrations.** 0015 et 0016 ont été appliquées hors de l'outil de migration, et 0014 (une sonde inutile) ne l'est pas. Il faudra réaligner le journal avant la prochaine migration passée par l'outil.

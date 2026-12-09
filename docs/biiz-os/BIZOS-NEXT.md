# BizOS next — tour de contrôle (branche de démonstration)

Routes ajoutées, sans toucher à `/os` :
- `/os/next` (authentifié) : la nouvelle expérience sur les **tables os_* existantes**, mêmes RLS, mêmes règles de transition. Aucune migration.
- `/os/demo` (public, noindex) : même interface sur un bac à sable en mémoire, données fictives, rien n'est envoyé à la base.

## Modèle
Ambition (objectif) → projet → mission → preuve → validation = victoire.
- **Le Pont** : phrase d'état, 4 instruments, victoire du jour, 3 coups du jour (temps disponible), signaux, trajectoires, heatmap des victoires.
- **Signaux** (`src/lib/bizos.ts`, fonctions pures testées) : preuves à valider, blocages, retards, prérequis en attente, objectifs sans plan / qui décrochent / hors délai, projets à l'arrêt, captures à trier. Chaque signal porte sa raison. Aucune IA.
- **Trajectoire** : part de missions validées des projets rattachés vs part du temps écoulé (création → échéance).
- **⌘K** : capture universelle → capture, mission, objectif, décision ; navigation ; recherche.
- **Tri** : chaque capture devient mission, décision actée, ou est classée (la capture n'est close qu'après écriture du résultat).
- **Procédures** : toute SOP publiée génère un modèle vierge HTML (ouvrir / télécharger / imprimer → PDF).
- **Portefeuille** : toutes les activités d'un regard.
- **IA** : avis optionnel (serveur existant `askOs`), consentement explicite, aucune mutation.

## Limites connues
- Victoire du jour : cible mémorisée en localStorage (pas de colonne dédiée).
- Exécutants : les victoires viennent de `updated_at` (os_audit réservé à la direction).
- Équipe, finances, rituels, replanification tracée, import/export restent dans `/os` (lien « Console complète »).
- `/os/next` non testé de bout en bout avec un vrai compte (aucun compte de test disponible) : build, types et tests unitaires seulement.

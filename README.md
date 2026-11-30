# GEM Pilote

Application web (PWA) pour le fonctionnement quotidien des Groupes d'Entraide Mutuelle.
Hébergée sur Cloudflare (Workers, D1, R2).

## Organisation du projet

| Dossier | Rôle |
|---|---|
| `worker/` | Le moteur (API, framework Hono) : contrôle des droits côté serveur |
| `src/` | L'interface (React + Tailwind) |
| `db/` | Le schéma de la base de données (Drizzle) |
| `migrations/` | Les évolutions versionnées de la base de données |
| `test/` | Les tests automatiques |

## Commandes utiles

```sh
npm install --legacy-peer-deps   # installer les outils
npm test                         # lancer les tests automatiques
npm run dev                      # lancer l'application en local
npm run deploy                   # construire et mettre en ligne sur Cloudflare
```

La mise en ligne utilise un jeton Cloudflare (variable `CLOUDFLARE_API_TOKEN`),
qui n'est **jamais** enregistré dans ce dépôt.

## Ressources Cloudflare (test)

| Ressource | Nom | Localisation |
|---|---|---|
| Base de données D1 | `gem-pilote-dev` | verrouillée Union européenne (`eu`) |
| Stockage R2 | `gem-pilote-fichiers-dev` | verrouillé Union européenne (`eu`) |

Ces ressources ne contiennent que des données fictives. La base de production sera créée au jalon 5,
elle aussi avec `--jurisdiction=eu` (ce réglage ne peut être choisi qu'à la création).

## Interface intégrée au moteur

L'interface React est construite dans `dist/client`, puis intégrée au moteur par
`scripts/embarquer-interface.mjs`. La mise en ligne se fait donc en un seul envoi.

## Règles

- Aucune donnée réelle dans ce dépôt ni dans les tests : uniquement des données fictives.
- Aucun champ de santé, de situation sociale ou de diagnostic.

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

## Règles

- Aucune donnée réelle dans ce dépôt ni dans les tests : uniquement des données fictives.
- Aucun champ de santé, de situation sociale ou de diagnostic.

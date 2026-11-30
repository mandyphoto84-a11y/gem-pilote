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

## Secrets (jamais dans ce dépôt)

| Nom | Rôle | Comment le définir |
|---|---|---|
| `CLE_CHIFFREMENT` | Chiffre les secrets de double authentification (32 octets, base64url) | `wrangler secret put CLE_CHIFFREMENT` |

⚠️ Changer `CLE_CHIFFREMENT` rend illisibles les doubles authentifications déjà configurées :
chaque utilisateur concerné devra la reconfigurer. Une clé distincte sera créée pour la production.

## Connexion (jalon 1, étape 4)

- Identifiant (e-mail) + mot de passe (12 caractères minimum), brouillé avec PBKDF2-SHA256 (100 000 itérations).
- Double authentification (code à 6 chiffres, application type Google/Microsoft Authenticator)
  **obligatoire** pour : super-administrateur, administrateur, coordinateur. 8 codes de secours à usage unique.
- Déconnexion après **30 minutes d'inactivité**, et au plus tard après 12 heures.
- Verrouillage 15 minutes après 5 échecs (mot de passe ou code).
- Cookie `__Host-gem_session` : HttpOnly, Secure, SameSite=Strict. Seule une empreinte du jeton est en base.
- Mot de passe oublié : réinitialisé par l'administrateur du GEM (pas d'e-mail automatique) ;
  l'utilisateur doit alors le changer à la connexion suivante.

## Tests de sécurité (jalon 1)

`npm test` lance tous les tests, dans une base locale temporaire avec des données fictives. Ils vérifient notamment :

- **Inventaire** : toute adresse de l'API doit être déclarée dans `test/securite.test.ts` avec ses rôles autorisés ;
  une adresse ajoutée sans déclaration fait échouer les tests.
- **Matrice** : chaque adresse × chaque rôle (autorisé ou refusé), et refus sans connexion.
- **Isolation** : aucun compte du GEM A ne lit ni ne modifie une donnée du GEM B, sur aucune adresse.
- **Connexions** incomplètes, falsifiées, périmées, compte désactivé ou déplacé : coupés immédiatement.
- **Aucune fuite** de mot de passe brouillé, de secret ou de codes de secours dans les réponses.
- **Saisies piégées** : jamais d'erreur interne ni de fuite.

## Interface intégrée au moteur

L'interface React est construite dans `dist/client`, puis intégrée au moteur par
`scripts/embarquer-interface.mjs`. La mise en ligne se fait donc en un seul envoi.

## Règles

- Aucune donnée réelle dans ce dépôt ni dans les tests : uniquement des données fictives.
- Aucun champ de santé, de situation sociale ou de diagnostic.

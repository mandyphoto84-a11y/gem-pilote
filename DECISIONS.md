# Décisions qui complètent ou modifient le cahier des charges

Ce fichier garde la trace des choix faits en cours de développement, avec leur date et leur raison.

## 30/11/2026 – Jalon 1

### Données hébergées dans l'Union européenne
La base de données D1 et le stockage de fichiers R2 sont créés avec la juridiction `eu`
(réglage définitif, choisi à la création). À refaire de la même façon pour la production.

### Déconnexion après 30 minutes d'inactivité
Et au plus tard après 12 heures, même en cas d'activité.

### Un « Compte du GEM » partagé, au lieu de comptes par salarié
**Contexte** : dans un GEM, il y a un salarié ou un binôme ; les adhérents sont les responsables de
l'association. Les salariés forment une seule équipe.

**Décision** : chaque GEM a :
- un **Compte du GEM** (rôle technique `admin`), partagé par le ou les salariés et le président :
  accès complet au GEM (fiches, réglages, comptes) ;
- un compte **Tablette d'accueil** (jalon 3).

Les rôles « coordinateur » et « animateur » du cahier des charges ne sont plus proposés. Le moteur
les connaît encore, pour la phase ultérieure où les droits deviendront configurables par GEM.

**Conséquence acceptée** : le journal d'audit indique « Compte du GEM » sans distinguer les personnes.
Le GEM, responsable de traitement, en est informé.

### Double authentification par code envoyé par e-mail (à venir)
L'application d'authentification (QR code) est jugée trop compliquée pour les équipes.
Elle sera remplacée par un **code à 6 chiffres envoyé à l'adresse e-mail du GEM**, avec
« se souvenir de cet ordinateur 30 jours ».

**Exception à la règle « aucun envoi automatique de message »** : acceptée, **uniquement** pour ce
code de connexion envoyé à l'équipe du GEM. Les messages aux adhérents restent toujours affichés
et validés par un humain, et envoyés seulement aux personnes qui ont donné leur consentement.

Prérequis : un nom de domaine et un service d'envoi d'e-mails (Cloudflare Email Service ou Brevo).

### Mode essai (temporaire)
Tant que l'application ne contient que des **données fictives**, la version de test fonctionne en
**mode essai** : pas de double authentification (`MODE_ESSAI` dans `wrangler.jsonc`).

- Le mode essai n'est actif qu'avec la valeur exacte `oui-donnees-fictives-uniquement` ;
  toute autre valeur, ou son absence, rétablit la sécurité complète.
- Les tests automatiques vérifient la sécurité complète (mode essai désactivé).
- Un bandeau rouge rappelle à l'écran qu'aucune donnée réelle ne doit être saisie.
- **À retirer obligatoirement avant toute donnée réelle** (au plus tard au jalon 5, pilote),
  une fois le code par e-mail en place. La version de production ne doit jamais définir `MODE_ESSAI`.

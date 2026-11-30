// Crée des GEM, comptes et personnes ENTIÈREMENT FICTIFS pour la démonstration.
// Usage : node scripts/comptes-demo.mjs <fichier-sql-de-sortie> <fichier-des-mots-de-passe>
// - Le fichier SQL ne contient que des mots de passe brouillés.
// - Les mots de passe provisoires sont écrits dans un fichier séparé, à NE PAS enregistrer dans le dépôt.
// - Chaque compte devra changer son mot de passe à la première connexion.
import { pbkdf2Sync, randomBytes, randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";

const [sortieSql, sortieMdp] = process.argv.slice(2);
if (!sortieSql || !sortieMdp) {
  console.error("Usage : node scripts/comptes-demo.mjs <sortie.sql> <mots-de-passe.txt>");
  process.exit(1);
}

const b64url = (b) => b.toString("base64url");
const brouiller = (mdp) => {
  const sel = randomBytes(16);
  return `pbkdf2$100000$${b64url(sel)}$${b64url(pbkdf2Sync(mdp, sel, 100000, 32, "sha256"))}`;
};
const ALPHA = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const provisoire = () =>
  Array.from(randomBytes(16), (o) => ALPHA[o % ALPHA.length])
    .join("")
    .replace(/(.{4})(?=.)/g, "$1-");
const q = (v) => (v === null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);

const gems = [
  { id: "demo-tilleuls", nom: "GEM des Tilleuls (fictif)" },
  { id: "demo-port", nom: "GEM du Port (fictif)" },
];
const comptes = [
  { identifiant: "superadmin@demo.gem-pilote.test", nom: "Super-administrateur (démo)", role: "super_admin", gem: null },
  { identifiant: "admin@tilleuls.demo.test", nom: "Marie (démo)", role: "admin", gem: "demo-tilleuls" },
  { identifiant: "coordination@tilleuls.demo.test", nom: "Karim (démo)", role: "coordinateur", gem: "demo-tilleuls" },
  { identifiant: "animation@tilleuls.demo.test", nom: "Lucie (démo)", role: "animateur", gem: "demo-tilleuls" },
  { identifiant: "tablette@tilleuls.demo.test", nom: "Tablette d'accueil (démo)", role: "tablette", gem: "demo-tilleuls" },
  { identifiant: "admin@port.demo.test", nom: "Paul (démo)", role: "admin", gem: "demo-port" },
];
const personnes = [
  ["demo-tilleuls", "Alix", "Exemple"],
  ["demo-tilleuls", "Basile", "Fictif"],
  ["demo-tilleuls", "Chloé", "Imaginaire"],
  ["demo-port", "Dominique", "Inventé"],
  ["demo-port", "Elie", "Exemple"],
];

const sql = [
  "-- Données de démonstration ENTIÈREMENT FICTIVES (générées par scripts/comptes-demo.mjs)",
  ...gems.map((g) => `INSERT OR IGNORE INTO gem (id, nom) VALUES (${q(g.id)}, ${q(g.nom)});`),
];
const lignesMdp = ["Comptes de démonstration GEM Pilote (données fictives) – mots de passe PROVISOIRES", ""];
for (const c of comptes) {
  const mdp = provisoire();
  // Recrée le compte de démonstration (ses anciennes connexions sont supprimées avec lui).
  sql.push(
    `DELETE FROM session WHERE user_id IN (SELECT id FROM user WHERE identifiant = ${q(c.identifiant)});`,
    `DELETE FROM audit_log WHERE user_id IN (SELECT id FROM user WHERE identifiant = ${q(c.identifiant)});`,
    `DELETE FROM user WHERE identifiant = ${q(c.identifiant)};`,
    `INSERT INTO user (id, gem_id, identifiant, nom_affiche, role, mot_de_passe_hash, doit_changer_mot_de_passe) VALUES (${q(randomUUID())}, ${q(c.gem)}, ${q(c.identifiant)}, ${q(c.nom)}, ${q(c.role)}, ${q(brouiller(mdp))}, 1);`,
  );
  lignesMdp.push(`${c.role.padEnd(13)} ${c.identifiant.padEnd(36)} ${mdp}`);
}
sql.push("DELETE FROM person WHERE gem_id IN ('demo-tilleuls', 'demo-port');");
for (const [g, prenom, nom] of personnes) {
  sql.push(`INSERT INTO person (id, gem_id, prenom, nom) VALUES (${q(randomUUID())}, ${q(g)}, ${q(prenom)}, ${q(nom)});`);
}
writeFileSync(sortieSql, sql.join("\n") + "\n");
writeFileSync(sortieMdp, lignesMdp.join("\n") + "\n", { mode: 0o600 });
console.log(`SQL : ${sortieSql}\nMots de passe : ${sortieMdp}`);

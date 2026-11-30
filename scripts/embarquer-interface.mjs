// Intègre l'interface construite (dist/client) dans le moteur, sous forme d'un fichier TypeScript.
// Pourquoi : la mise en ligne se fait en un seul envoi (le moteur), sans téléversement séparé des fichiers.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, extname } from "node:path";

const racine = "dist/client";
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};
const texte = new Set([".html", ".js", ".css", ".json", ".webmanifest", ".svg"]);

function lister(dossier) {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom);
    return statSync(chemin).isDirectory() ? lister(chemin) : [chemin];
  });
}

const fichiers = {};
for (const chemin of lister(racine)) {
  const ext = extname(chemin);
  if (!types[ext]) continue;
  const url = "/" + relative(racine, chemin).split("\\").join("/");
  const contenu = readFileSync(chemin);
  fichiers[url] = texte.has(ext)
    ? { type: types[ext], texte: contenu.toString("utf8") }
    : { type: types[ext], base64: contenu.toString("base64") };
}

writeFileSync(
  "worker/interface-generee.ts",
  "// Fichier généré automatiquement par scripts/embarquer-interface.mjs : ne pas modifier.\n" +
    "export const fichiers: Record<string, { type: string; texte?: string; base64?: string }> = " +
    JSON.stringify(fichiers) +
    ";\n",
);
console.log(`Interface intégrée : ${Object.keys(fichiers).length} fichier(s).`);

// Petit « navigateur » de test : garde le cookie de connexion entre les requêtes.
import { SELF } from "cloudflare:test";
import { ORIGINE } from "./donnees-fictives";

export class Client {
  cookie: string | null = null;
  dernierSetCookie: string | null = null;

  async requete(methode: string, chemin: string, corps?: unknown, options: { sansOrigine?: boolean } = {}) {
    const entetes: Record<string, string> = { "Content-Type": "application/json" };
    if (!options.sansOrigine) entetes.Origin = ORIGINE;
    if (this.cookie) entetes.Cookie = this.cookie;
    const res = await SELF.fetch(ORIGINE + chemin, {
      method: methode,
      headers: entetes,
      body: corps === undefined ? undefined : JSON.stringify(corps),
    });
    const sc = res.headers.get("Set-Cookie");
    if (sc) {
      this.dernierSetCookie = sc;
      const [paire] = sc.split(";");
      const valeur = paire.slice(paire.indexOf("=") + 1);
      this.cookie = valeur ? paire : null;
    }
    const json = (await res.json().catch(() => null)) as Record<string, any> | null;
    return { statut: res.status, json: json ?? {} };
  }

  post(chemin: string, corps?: unknown, options?: { sansOrigine?: boolean }) {
    return this.requete("POST", chemin, corps ?? {}, options);
  }

  get(chemin: string) {
    return this.requete("GET", chemin);
  }

  connexion(id: string, motDePasse: string) {
    return this.post("/api/auth/connexion", { identifiant: `${id}@exemple.test`, motDePasse });
  }
}

/**
 * Connecte complètement un compte de test (mot de passe + double authentification si exigée).
 * Utilise le générateur de codes réel, comme le ferait l'application du téléphone.
 */
export async function connecterComplet(id: string, motDePasse: string): Promise<Client> {
  const { codeTotp, pasActuel } = await import("../../worker/auth/crypto");
  const c = new Client();
  const r = await c.connexion(id, motDePasse);
  if (r.json.etape === "configurer_deux_facteurs") {
    const conf = await c.post("/api/auth/deux-facteurs/configurer");
    await c.post("/api/auth/deux-facteurs/activer", { code: await codeTotp(conf.json.secret, pasActuel()) });
  }
  const etat = await c.get("/api/auth/etat");
  if (etat.json.etape !== "ok") throw new Error(`Connexion incomplète pour ${id} : ${etat.json.etape}`);
  return c;
}

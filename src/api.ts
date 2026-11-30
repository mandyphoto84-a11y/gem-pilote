// Appels au moteur. Le cookie de connexion est géré automatiquement par le navigateur.

export type Etape = "ok" | "deux_facteurs" | "configurer_deux_facteurs" | "changer_mot_de_passe";
export type Role = "super_admin" | "admin" | "coordinateur" | "animateur" | "tablette";
export type Utilisateur = { id: string; nomAffiche: string; role: Role; gemId: string | null; gemNom: string | null };
export type Etat =
  | { connecte: false; modeEssai?: boolean }
  | { connecte: true; etape: Etape; modeEssai?: boolean; utilisateur?: Utilisateur };

export class ErreurApi extends Error {
  constructor(
    public statut: number,
    message: string,
  ) {
    super(message);
  }
}

async function appel<T>(methode: "GET" | "POST", chemin: string, corps?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${chemin}`, {
      method: methode,
      credentials: "same-origin",
      headers: corps === undefined ? undefined : { "Content-Type": "application/json" },
      body: corps === undefined ? undefined : JSON.stringify(corps),
    });
  } catch {
    throw new ErreurApi(0, "Pas de connexion internet. Vérifiez le réseau et réessayez.");
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ErreurApi(res.status, String(json.erreur ?? "Une erreur est survenue."));
  return json as T;
}

export const api = {
  etat: () => appel<Etat>("GET", "/auth/etat"),
  connexion: (identifiant: string, motDePasse: string) =>
    appel<{ etape: Etape }>("POST", "/auth/connexion", { identifiant, motDePasse }),
  deuxFacteurs: (o: { code?: string; codeSecours?: string }) => appel<{ etape: Etape }>("POST", "/auth/deux-facteurs", o),
  configurerDeuxFacteurs: () => appel<{ secret: string; uri: string }>("POST", "/auth/deux-facteurs/configurer"),
  activerDeuxFacteurs: (code: string) =>
    appel<{ etape: Etape; codesSecours: string[] }>("POST", "/auth/deux-facteurs/activer", { code }),
  changerMotDePasse: (actuel: string, nouveau: string) =>
    appel<{ etape: Etape }>("POST", "/auth/mot-de-passe", { actuel, nouveau }),
  deconnexion: () => appel<{ ok: true }>("POST", "/auth/deconnexion"),
  personnes: () => appel<{ id: string; prenom: string; nom: string | null }[]>("GET", "/personnes"),
  comptes: () => appel<Compte[]>("GET", "/comptes"),
  creerCompte: (o: { identifiant: string; nomAffiche: string; role: Role }) =>
    appel<{ id: string; motDePasseProvisoire: string }>("POST", "/comptes", o),
  reinitialiserMotDePasse: (id: string) =>
    appel<{ motDePasseProvisoire: string }>("POST", `/comptes/${encodeURIComponent(id)}/reinitialiser-mot-de-passe`),
  reinitialiserDeuxFacteurs: (id: string) =>
    appel<{ ok: true }>("POST", `/comptes/${encodeURIComponent(id)}/reinitialiser-deux-facteurs`),
  changerActivation: (id: string, actif: boolean) =>
    appel<{ ok: true }>("POST", `/comptes/${encodeURIComponent(id)}/${actif ? "reactiver" : "desactiver"}`),
};

export type Compte = {
  id: string;
  identifiant: string;
  nomAffiche: string;
  role: Role;
  actif: boolean;
  deuxFacteursActive: boolean;
};

export const LIBELLES_ROLES: Record<Role, string> = {
  super_admin: "super-administrateur de la plateforme",
  admin: "compte du GEM (salariés et président)",
  coordinateur: "coordinateur",
  animateur: "animateur",
  tablette: "tablette d'accueil",
};

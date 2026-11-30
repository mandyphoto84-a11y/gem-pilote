import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, ErreurApi, LIBELLES_ROLES, type Compte, type Role, type Utilisateur } from "../api";
import { Bouton, Champ, Message, Page } from "../composants/ui";

const ROLES_PROPOSES: Role[] = ["admin", "tablette"];
const ROLES_AVEC_DEUX_FACTEURS: Role[] = ["admin", "coordinateur"];

/** Encadré qui affiche UNE SEULE FOIS un mot de passe provisoire. */
function MotDePasseProvisoire({ pour, valeur, onFermer }: { pour: string; valeur: string; onFermer: () => void }) {
  return (
    <div className="rounded-xl border-2 border-amber-400 bg-amber-50 dark:bg-amber-950 dark:border-amber-700 p-4 space-y-3" role="status">
      <p className="text-lg">
        Mot de passe provisoire pour <strong>{pour}</strong> :
      </p>
      <p className="font-mono text-2xl text-center select-all bg-white dark:bg-stone-900 rounded-lg py-2">{valeur}</p>
      <p className="text-base">
        Remettez-le <strong>en main propre</strong> (pas par SMS ni par e-mail). Il ne sera plus affiché. La personne
        choisira son propre mot de passe à sa première connexion.
      </p>
      <Bouton variante="secondaire" onClick={onFermer}>
        C'est noté
      </Bouton>
    </div>
  );
}

export function GererComptes({ utilisateur, modeEssai, onRetour, onSessionPerdue }: {
  utilisateur: Utilisateur;
  modeEssai: boolean;
  onRetour: () => void;
  onSessionPerdue: () => void;
}) {
  const [comptes, setComptes] = useState<Compte[] | null>(null);
  const [erreur, setErreur] = useState("");
  const [info, setInfo] = useState("");
  const [provisoire, setProvisoire] = useState<{ pour: string; valeur: string } | null>(null);
  const [formOuvert, setFormOuvert] = useState(false);
  const [identifiant, setIdentifiant] = useState("");
  const [nomAffiche, setNomAffiche] = useState("");
  const [role, setRole] = useState<Role>("admin");

  const gererErreur = useCallback(
    (err: unknown) => {
      if (err instanceof ErreurApi && err.statut === 401) return onSessionPerdue();
      setErreur(err instanceof ErreurApi ? err.message : "Une erreur est survenue.");
    },
    [onSessionPerdue],
  );

  const charger = useCallback(() => api.comptes().then(setComptes, gererErreur), [gererErreur]);
  useEffect(() => {
    charger();
  }, [charger]);

  function action(fn: () => Promise<unknown>, message: string) {
    setErreur("");
    setInfo("");
    fn().then(() => {
      setInfo(message);
      charger();
    }, gererErreur);
  }

  async function creer(e: FormEvent) {
    e.preventDefault();
    setErreur("");
    setInfo("");
    try {
      const r = await api.creerCompte({ identifiant: identifiant.trim(), nomAffiche: nomAffiche.trim(), role });
      setProvisoire({ pour: nomAffiche.trim(), valeur: r.motDePasseProvisoire });
      setIdentifiant("");
      setNomAffiche("");
      setRole("admin");
      setFormOuvert(false);
      charger();
    } catch (err) {
      gererErreur(err);
    }
  }

  return (
    <Page titre="Gérer les comptes">
      <p className="text-lg">Les comptes de connexion de l'équipe du {utilisateur.gemNom ?? "GEM"}.</p>
      {erreur && <Message type="erreur">{erreur}</Message>}
      {info && <Message type="succes">{info}</Message>}
      {provisoire && <MotDePasseProvisoire {...provisoire} onFermer={() => setProvisoire(null)} />}

      {!formOuvert ? (
        <Bouton onClick={() => { setFormOuvert(true); setInfo(""); setErreur(""); }}>+ Créer un compte</Bouton>
      ) : (
        <form onSubmit={creer} className="space-y-4 rounded-xl border-2 border-stone-200 dark:border-stone-700 p-4">
          <h2 className="text-xl font-semibold">Nouveau compte</h2>
          <Champ libelle="Nom affiché (ex. : Équipe du GEM, Tablette accueil)" required maxLength={80} value={nomAffiche} onChange={(e) => setNomAffiche(e.target.value)} />
          <Champ libelle="Adresse e-mail (identifiant)" type="email" required value={identifiant} onChange={(e) => setIdentifiant(e.target.value)} />
          <label className="block">
            <span className="block text-lg font-medium mb-1">Rôle</span>
            <select
              className="w-full rounded-xl border-2 border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-900 px-4 py-3 text-xl"
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
            >
              {ROLES_PROPOSES.map((r) => (
                <option key={r} value={r}>
                  {LIBELLES_ROLES[r]}
                </option>
              ))}
            </select>
          </label>
          <Bouton type="submit">Créer le compte</Bouton>
          <Bouton type="button" variante="secondaire" onClick={() => setFormOuvert(false)}>
            Annuler
          </Bouton>
        </form>
      )}

      {comptes === null && !erreur && <p className="text-lg">Chargement…</p>}
      <ul className="space-y-4">
        {comptes?.map((c) => {
          const soiMeme = c.id === utilisateur.id;
          return (
            <li key={c.id} className={`rounded-xl border-2 p-4 space-y-3 ${c.actif ? "border-stone-200 dark:border-stone-700" : "border-stone-300 bg-stone-100 dark:bg-stone-900 dark:border-stone-600"}`}>
              <div>
                <p className="text-xl font-semibold">
                  {c.nomAffiche} {soiMeme && <span className="text-base font-normal">(vous)</span>}
                </p>
                <p className="text-base text-stone-600 dark:text-stone-400 break-all">{c.identifiant}</p>
                <p className="text-lg">
                  {LIBELLES_ROLES[c.role]}
                  {!c.actif && <strong> · désactivé</strong>}
                  {!modeEssai && ROLES_AVEC_DEUX_FACTEURS.includes(c.role) && !c.deuxFacteursActive && c.actif && " · double authentification à configurer"}
                </p>
              </div>
              {!soiMeme && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {c.actif && (
                    <Bouton
                      variante="secondaire"
                      onClick={() => {
                        if (!confirm(`Créer un nouveau mot de passe provisoire pour ${c.nomAffiche} ? Son mot de passe actuel ne fonctionnera plus.`)) return;
                        setErreur("");
                        setInfo("");
                        api.reinitialiserMotDePasse(c.id).then(
                          (r) => setProvisoire({ pour: c.nomAffiche, valeur: r.motDePasseProvisoire }),
                          gererErreur,
                        );
                      }}
                    >
                      Mot de passe oublié
                    </Bouton>
                  )}
                  {c.actif && c.deuxFacteursActive && (
                    <Bouton
                      variante="secondaire"
                      onClick={() => {
                        if (!confirm(`${c.nomAffiche} a perdu son téléphone ? Sa double authentification sera à reconfigurer à la prochaine connexion.`)) return;
                        action(() => api.reinitialiserDeuxFacteurs(c.id), `Double authentification de ${c.nomAffiche} réinitialisée.`);
                      }}
                    >
                      Téléphone perdu
                    </Bouton>
                  )}
                  <Bouton
                    variante="secondaire"
                    onClick={() => {
                      if (c.actif && !confirm(`Désactiver le compte de ${c.nomAffiche} ? Cette personne ne pourra plus se connecter.`)) return;
                      action(
                        () => api.changerActivation(c.id, !c.actif),
                        c.actif ? `Compte de ${c.nomAffiche} désactivé.` : `Compte de ${c.nomAffiche} réactivé.`,
                      );
                    }}
                  >
                    {c.actif ? "Désactiver" : "Réactiver"}
                  </Bouton>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <Bouton variante="secondaire" onClick={onRetour}>
        ← Retour à l'accueil
      </Bouton>
    </Page>
  );
}

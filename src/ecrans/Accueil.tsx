import { useEffect, useState } from "react";
import { api, ErreurApi, type Role, type Utilisateur } from "../api";
import { Bouton, Message, Page } from "../composants/ui";

const LIBELLES_ROLES: Record<Role, string> = {
  super_admin: "super-administrateur de la plateforme",
  admin: "administrateur",
  coordinateur: "coordinateur",
  animateur: "animateur",
  tablette: "tablette d'accueil",
};

export function Accueil({ utilisateur, onDeconnexion, onSessionPerdue }: {
  utilisateur: Utilisateur;
  onDeconnexion: () => void;
  onSessionPerdue: () => void;
}) {
  const voitPersonnes = utilisateur.role === "admin" || utilisateur.role === "coordinateur";
  const [personnes, setPersonnes] = useState<{ id: string; prenom: string; nom: string | null }[] | null>(null);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    if (!voitPersonnes) return;
    api.personnes().then(setPersonnes, (err) => {
      if (err instanceof ErreurApi && err.statut === 401) onSessionPerdue();
      else setErreur(err instanceof ErreurApi ? err.message : "Une erreur est survenue.");
    });
  }, [voitPersonnes, onSessionPerdue]);

  return (
    <Page titre={`Bonjour ${utilisateur.nomAffiche}`}>
      <p className="text-xl">
        Vous êtes <strong>{LIBELLES_ROLES[utilisateur.role]}</strong>
        {utilisateur.gemNom ? (
          <>
            {" "}du <strong>{utilisateur.gemNom}</strong>.
          </>
        ) : (
          "."
        )}
      </p>

      {voitPersonnes && (
        <section className="space-y-2">
          <h2 className="text-xl font-semibold">Personnes de votre GEM</h2>
          {erreur && <Message type="erreur">{erreur}</Message>}
          {personnes && personnes.length === 0 && <p className="text-lg">Aucune fiche pour le moment.</p>}
          {personnes && personnes.length > 0 && (
            <ul className="divide-y divide-stone-200 dark:divide-stone-700 text-lg">
              {personnes.map((p) => (
                <li key={p.id} className="py-2">
                  {p.prenom} {p.nom}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {!voitPersonnes && utilisateur.role !== "super_admin" && (
        <Message type="info">Les écrans de votre rôle (présences, activités, journée…) arriveront aux prochaines étapes.</Message>
      )}
      {utilisateur.role === "super_admin" && (
        <Message type="info">Vous gérez la plateforme. Vous n'avez accès à aucune fiche de personne.</Message>
      )}

      <Message type="info">Version de démonstration : toutes les données sont fictives.</Message>

      <Bouton variante="secondaire" onClick={onDeconnexion}>
        Se déconnecter
      </Bouton>
    </Page>
  );
}

import { useEffect, useState } from "react";
import { api, ErreurApi, LIBELLES_ROLES, type Utilisateur } from "../api";
import { Bouton, Message, Page } from "../composants/ui";

export function Accueil({ utilisateur, modeEssai, onDeconnexion, onSessionPerdue, onGererComptes }: {
  utilisateur: Utilisateur;
  modeEssai: boolean;
  onDeconnexion: () => void;
  onSessionPerdue: () => void;
  onGererComptes: () => void;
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
        {utilisateur.gemNom ? (
          <>
            Connecté au <strong>{utilisateur.gemNom}</strong>
            <br />
          </>
        ) : null}
        <span className="text-lg text-stone-700 dark:text-stone-300">Compte : {LIBELLES_ROLES[utilisateur.role]}</span>
      </p>

      {modeEssai && (
        <Message type="erreur">
          <strong>Mode essai</strong> : sécurité simplifiée (pas de code de connexion). N'enregistrez{" "}
          <strong>aucune donnée réelle</strong> d'adhérent tant que ce mode est actif.
        </Message>
      )}

      <Message type="info">
        <strong>Version de démonstration du socle</strong> (données fictives). Cette étape vérifie la connexion
        sécurisée et que chacun ne voit que ce qui le concerne. Les outils du quotidien arrivent aux prochaines étapes.
      </Message>

      {utilisateur.role === "admin" && (
        <Bouton onClick={onGererComptes}>Gérer les comptes du GEM</Bouton>
      )}

      {voitPersonnes && (
        <section className="space-y-2">
          <h2 className="text-xl font-semibold">Personnes de votre GEM</h2>
          <p className="text-base text-stone-600 dark:text-stone-400">
            Aperçu en lecture seule : les fiches s'ouvriront et se modifieront à la prochaine étape (fiches, visiteurs,
            cotisations).
          </p>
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

      {(utilisateur.role === "animateur" || utilisateur.role === "coordinateur") && (
        <Message type="info">
          Vos écrans (présences, horaires d'ouverture, journée, activités) arriveront à la prochaine étape.
          {utilisateur.role === "animateur" &&
            " Les fiches des personnes sont réservées à l'administrateur et au coordinateur."}
        </Message>
      )}
      {utilisateur.role === "tablette" && (
        <Message type="info">
          Le mode tablette d'accueil (enregistrer son passage, voir le planning) arrivera à l'étape « activités et
          tablette ».
        </Message>
      )}
      {utilisateur.role === "super_admin" && (
        <Message type="info">Vous gérez la plateforme. Vous n'avez accès à aucune fiche de personne.</Message>
      )}

      <Bouton variante="secondaire" onClick={onDeconnexion}>
        Se déconnecter
      </Bouton>
    </Page>
  );
}

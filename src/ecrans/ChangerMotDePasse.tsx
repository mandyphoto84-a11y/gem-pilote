import { useState, type FormEvent } from "react";
import { api, ErreurApi, type Etape } from "../api";
import { Bouton, Champ, Message, Page } from "../composants/ui";

export function ChangerMotDePasse({ onSuite, onAnnuler }: { onSuite: (e: Etape) => void; onAnnuler: () => void }) {
  const [actuel, setActuel] = useState("");
  const [nouveau, setNouveau] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [erreur, setErreur] = useState("");

  async function valider(e: FormEvent) {
    e.preventDefault();
    setErreur("");
    if (nouveau !== confirmation) return setErreur("Les deux nouveaux mots de passe ne sont pas identiques.");
    if (nouveau.length < 12) return setErreur("Le mot de passe doit contenir au moins 12 caractères.");
    try {
      const r = await api.changerMotDePasse(actuel, nouveau);
      onSuite(r.etape);
    } catch (err) {
      setErreur(err instanceof ErreurApi ? err.message : "Une erreur est survenue.");
    }
  }

  return (
    <Page titre="Choisir votre mot de passe">
      <p className="text-lg">
        Vous utilisez un mot de passe provisoire. Choisissez votre propre mot de passe, d'au moins 12 caractères. Une
        petite phrase est plus facile à retenir, par exemple « le chat dort au soleil ».
      </p>
      <form onSubmit={valider} className="space-y-5">
        <Champ libelle="Mot de passe provisoire" type="password" autoComplete="current-password" required value={actuel} onChange={(e) => setActuel(e.target.value)} />
        <Champ libelle="Nouveau mot de passe" type="password" autoComplete="new-password" required minLength={12} value={nouveau} onChange={(e) => setNouveau(e.target.value)} aide="Au moins 12 caractères." />
        <Champ libelle="Nouveau mot de passe (encore une fois)" type="password" autoComplete="new-password" required value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
        {erreur && <Message type="erreur">{erreur}</Message>}
        <Bouton type="submit">Enregistrer</Bouton>
      </form>
      <Bouton variante="secondaire" onClick={onAnnuler}>
        Annuler
      </Bouton>
    </Page>
  );
}

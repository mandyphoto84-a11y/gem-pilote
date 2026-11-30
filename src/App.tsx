import { useCallback, useEffect, useState } from "react";
import { api, type Etat, type Etape } from "./api";
import { Accueil } from "./ecrans/Accueil";
import { GererComptes } from "./ecrans/GererComptes";
import { ChangerMotDePasse } from "./ecrans/ChangerMotDePasse";
import { ConfigurerDeuxFacteurs } from "./ecrans/ConfigurerDeuxFacteurs";
import { Connexion } from "./ecrans/Connexion";
import { DeuxFacteurs } from "./ecrans/DeuxFacteurs";
import { Page } from "./composants/ui";

export default function App() {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [message, setMessage] = useState<string | undefined>();
  const [vue, setVue] = useState<"accueil" | "comptes">("accueil");

  const actualiser = useCallback(async () => {
    try {
      setEtat(await api.etat());
    } catch {
      setEtat({ connecte: false });
      setMessage("Impossible de joindre GEM Pilote. Vérifiez votre connexion internet.");
    }
  }, []);

  useEffect(() => {
    actualiser();
  }, [actualiser]);

  // Toutes les minutes, vérifie que la connexion est toujours valide (déconnexion après 30 min d'inactivité).
  useEffect(() => {
    if (!etat?.connecte) return;
    const t = setInterval(async () => {
      const e = await api.etat().catch(() => null);
      if (e && !e.connecte) {
        setMessage("Vous avez été déconnecté après 30 minutes d'inactivité.");
        setEtat(e);
      }
    }, 60_000);
    return () => clearInterval(t);
  }, [etat?.connecte]);

  const suite = useCallback(
    (_e: Etape) => {
      setMessage(undefined);
      actualiser();
    },
    [actualiser],
  );

  const deconnexion = useCallback(async () => {
    await api.deconnexion().catch(() => undefined);
    setMessage("Vous êtes déconnecté.");
    setVue("accueil");
    setEtat({ connecte: false });
  }, []);

  const sessionPerdue = useCallback(() => {
    setMessage("Votre connexion a expiré. Merci de vous reconnecter.");
    setVue("accueil");
    setEtat({ connecte: false });
  }, []);

  if (!etat) return <Page titre="Chargement…">{null}</Page>;
  if (!etat.connecte) return <Connexion message={message} onSuite={suite} />;

  switch (etat.etape) {
    case "deux_facteurs":
      return <DeuxFacteurs onSuite={suite} onAnnuler={deconnexion} />;
    case "configurer_deux_facteurs":
      return <ConfigurerDeuxFacteurs onSuite={suite} onAnnuler={deconnexion} />;
    case "changer_mot_de_passe":
      return <ChangerMotDePasse onSuite={suite} onAnnuler={deconnexion} />;
    case "ok":
      if (!etat.utilisateur) return null;
      if (vue === "comptes" && etat.utilisateur.role === "admin") {
        return <GererComptes utilisateur={etat.utilisateur} modeEssai={Boolean(etat.modeEssai)} onRetour={() => setVue("accueil")} onSessionPerdue={sessionPerdue} />;
      }
      return (
        <Accueil
          utilisateur={etat.utilisateur}
          modeEssai={Boolean(etat.modeEssai)}
          onDeconnexion={deconnexion}
          onSessionPerdue={sessionPerdue}
          onGererComptes={() => setVue("comptes")}
        />
      );
  }
}

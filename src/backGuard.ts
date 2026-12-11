/**
 * Bouton « retour » du téléphone : ferme d'abord la fenêtre ouverte au lieu de quitter l'appli.
 * Tant qu'une fenêtre est ouverte, une entrée d'historique « garde » est posée ; le retour la consomme
 * et ferme la fenêtre du dessus. Si la fenêtre se ferme autrement (×, Annuler…), la garde est retirée.
 */
type Handler = () => void;

const stack: Handler[] = [];
let guarded = false;
let removing = false;
let pendingRemoval: ReturnType<typeof setTimeout> | undefined;

function pushGuard() {
  history.pushState({ investorGuard: true }, '', location.href);
  guarded = true;
}

function onPopState() {
  guarded = false;
  if (removing) {
    // Retour déclenché par nous-mêmes pour retirer la garde.
    removing = false;
    if (stack.length) pushGuard();
    return;
  }
  stack[stack.length - 1]?.();
  // S'il reste une fenêtre en dessous, on repose une garde pour elle.
  setTimeout(() => {
    if (stack.length && !guarded && !removing) pushGuard();
  }, 0);
}

let listening = false;

/** Enregistre une fenêtre ouverte ; renvoie la fonction à appeler à sa fermeture. */
export function registerBack(onBack: Handler): () => void {
  if (!listening) {
    window.addEventListener('popstate', onPopState);
    listening = true;
  }
  stack.push(onBack);
  clearTimeout(pendingRemoval);
  if (!guarded && !removing) pushGuard();
  return () => {
    const i = stack.lastIndexOf(onBack);
    if (i >= 0) stack.splice(i, 1);
    if (stack.length || !guarded) return;
    // Différé : une autre fenêtre peut s'ouvrir juste après (ex. confirmation) et réutiliser la garde.
    clearTimeout(pendingRemoval);
    pendingRemoval = setTimeout(() => {
      if (!stack.length && guarded && history.state?.investorGuard) {
        removing = true;
        history.back();
      }
    }, 0);
  };
}

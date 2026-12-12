# Trou en Folie ! · minigolf entre amis

**Jouer :** https://borisdavid.github.io/jeux/golf/
**Écran TV (facultatif) :** bouton « Écran TV » dans la salle ou menu ⋯ (adresse `https://borisdavid.github.io/jeux/golf/tv.html#CODE`)
**Seul :** bouton « Jouer seul » sur l’accueil (sans salle, 3, 6 ou 9 trous).

Jeu original de minigolf vu du dessus, au tour par tour, un téléphone chacun. Demandé par Boris le 12/12 (« un jeu de type Neverputt ») : même genre (on vise en tirant en arrière, force selon la longueur), mais nom, parcours, décor (minigolf de kermesse un soir d’été) et règles propres au jeu. Pas de robots (Boris : « c’est jouable en solo »). Rangé dans « Jeux d’arcade » sur l’accueil.

## Règles

- **Taper** : on pose le doigt n’importe où, on tire en arrière (lance-pierre) et on relâche. Plus on tire, plus c’est fort (pourcentage affiché). Revenir au point de départ annule. Les autres voient la visée en direct.
- **Ordinateur** : glisser à la souris de la même façon, ou ← → (Q D) pour viser, ↑ ↓ (Z S) pour la force, espace ou Entrée pour taper (le premier appui affiche la flèche, pointée vers le trou).
- **Le trou** : la balle tombe si elle passe dessus assez lentement ; trop vite, elle saute par-dessus (et elle est un peu déviée). Tout près et lente, elle est attirée.
- **8 coups au plus** par trou : la balle est alors ramassée et on compte 8. À l’eau : 1 coup de pénalité et on rejoue d’où on était.
- **Chacun son tour** (par défaut) : un coup chacun, à tour de rôle, parmi ceux qui n’ont pas fini ; le meilleur du trou précédent commence. **Tous en même temps** : chacun tape dès que sa balle s’arrête. Les balles ne se gênent pas entre elles.
- Fin du trou : récapitulatif (birdie, par, bogey…) 6 s, puis trou suivant. À la fin, le plus petit total gagne ; carte de score complète. L’hôte peut rejouer ou revenir à la salle.
- Arrivée en cours de partie : on joue à partir du trou en cours, les trous manqués comptent 8. L’hôte peut **passer** le tour de quelqu’un qui ne joue plus (après 40 s) : sa balle est ramassée.
- Parcours : 3 trous ou 6 trous (tirés au hasard, dans l’ordre) ou les 9.

### Les 9 trous (100 × 160 unités chacun)

1. **Premier Pas** (par 2) : couloir avec un bloc en losange au milieu.
2. **Le Coude** (par 3) : virage à droite, deux bacs à sable, un champignon.
3. **Le Moulin** (par 3) : les pales tournent devant l’ouverture de la maison.
4. **Les Champignons** (par 2) : six champignons qui renvoient fort.
5. **La Mare aux Canards** (par 3) : la mare coupe le parcours, un seul pont.
6. **Le Toboggan** (par 3) : zigzag avec des pentes qui poussent la balle.
7. **Le Terrier** (par 2) : deux salles reliées par deux tunnels, un bon et un moins bon.
8. **La Patinoire** (par 3) : glace avec des plots et un bloc qui va et vient devant le trou.
9. **Le Grand Final** (par 4) : mare, sable, moulin à trois pales, champignons.

## Technique

- `golf/jeu.js` : trous, physique, salle. Balle simulée à 120 pas/s de façon **déterministe** : frottement selon le sol (pelouse, sable, glace), pentes, rebonds sur les bordures (segments), champignons, pales et bloc mobiles (selon la phase = heure du coup), tunnels. Arrêt quand elle est presque immobile hors pente et hors de portée d’un obstacle mobile (25 s au plus).
- Un coup = `{ a, p, ph }` arrondis (`shotOf`). Le téléphone qui tape le rejoue dans la transaction (`shoot`) et inscrit le résultat (`balls[id]` : position, coups, `s` = dernier coup avec `at`, `dur`, `res`). Tous les appareils rejouent l’animation avec la même physique (`TFDraw.Replays`) et se recalent sur la position inscrite à la fin. Le tireur voit son coup tout de suite (affichage anticipé).
- Salle : transactions sur `rooms/golf-CODE` ; visée en direct sur `rooms/golf-CODE-c-aim`. En secours MQTT : `golf-v1/CODE/state` et `golf-v1/CODE/c/aim`. Discussion commune : `chat.js` (`rooms/golf-CODE-chat`). Passage au trou suivant fait par n’importe quel appareil (TV comprise) quand l’heure est venue.
- Affichage : le trou est tourné d’un quart de tour quand l’écran est en largeur (téléphone à l’horizontale, TV).
- `botShot` (solveur : carte des distances + essais de coups) ne sert qu’aux tests, pour vérifier que chaque trou se joue.

## Fichiers

`golf/index.html` + `golf/app.js` (téléphone), `golf/tv.html` (écran TV), `golf/jeu.js` (trous, physique, salle), `golf/draw.js` (dessin), `golf/sync.js` (synchro), `tests/golf.test.js`.

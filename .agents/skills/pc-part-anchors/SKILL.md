---
name: pc-part-anchors
description: Ajoute et contrôle les points d'ancrage (plug, slot_cpu, slot_gpu…) dans les modèles 3D GLB de pièces PC du configurateur. À utiliser pour créer, modifier ou exporter un boîtier, une carte mère, un processeur, une barrette de RAM, une carte graphique ou une alimentation en 3D. Pas pour les autres modèles 3D.
---

# Ancrages des pièces PC

Le configurateur assemble les GLB avec des nœuds vides : il pose le `plug` de la pièce sur le `slot_…` du modèle qui la reçoit, position et rotation comprises. Un GLB de pièce PC est terminé quand ses ancrages passent `check` et que `join` montre la pièce au bon endroit.

## Axes et échelle

glTF : mètres, taille réelle, Y vers le haut. Le script affiche et lit des millimètres. Oriente le modèle ainsi avant de poser les ancrages, car leurs rotations en dépendent :

| Type | Axes du modèle |
|---|---|
| `case` | +Y haut, +Z façade avant, -X vitre, sol à y = 0, centré en x et z |
| `motherboard` | à plat : +Y sort de la carte côté composants, +X vers l'avant du boîtier (ports arrière en -X), +Z vers le bas du boîtier, centrée sur le PCB en x et z |
| `cpu` | +Z sort du capot, +Y vers le haut de la carte mère, dessous à z = 0 |
| `ram` | longueur sur X, encoche côté +X, +Y opposé aux contacts, contacts à y = 0 |
| `gpu` | longueur sur X, équerre et sorties vidéo en -X, contacts PCIe vers -Y, ventilateurs vers +Z |
| `psu` | +Y haut (grille du ventilateur), plaque arrière avec la prise secteur en -Z, dessous à y = 0 |

Dans Blender (Z en haut), l'export glTF donne : x = X, y = Z, z = -Y.

## Où poser chaque ancrage

| Type | Ancrage | Point |
|---|---|---|
| `case` | `slot_motherboard` | centre du PCB, sur le dessus des entretoises, avec le cache des ports en face de l'ouverture arrière |
| `case` | `slot_psu` | centre de l'ouverture arrière de l'alimentation, face intérieure du panneau |
| `motherboard` | `plug` | centre du PCB, face arrière |
| `motherboard` | `slot_cpu` | centre du socket, hauteur où repose le dessous du processeur |
| `motherboard` | `slot_ram_1` | 2e port RAM en partant du processeur : milieu de la longueur et de la largeur, bord supérieur du port |
| `motherboard` | `slot_ram_2` | pareil, 4e port |
| `motherboard` | `slot_gpu` | premier port PCIe x16 : centre du détrompeur, milieu de la largeur, bord supérieur du port |
| `cpu` | `plug` | centre du dessous |
| `ram` | `plug` | milieu de la longueur et de l'épaisseur, à la hauteur qui affleure le bord du port (4,8 mm sur les modèles actuels) |
| `gpu` | `plug` | centre de l'encoche du connecteur PCIe, milieu de l'épaisseur de son PCB, haut des contacts dorés |
| `psu` | `plug` | centre de la plaque arrière, sur sa face extérieure, sans compter la prise ni l'interrupteur qui dépassent |

Mesure ces points sur la géométrie du modèle. Ne recopie pas les coordonnées d'une autre pièce : le port PCIe est décalé de 10 mm entre deux cartes mères ATX du site.

Seuls ces types et ces noms sont lus par le site. Pour une autre pièce (ventirad, SSD…), dis-le à l'utilisateur au lieu d'inventer un nom.

## Méthode

`scripts/anchors.mjs` (dans le dossier de ce skill, Node sans dépendance) ajoute les nœuds sans toucher à la géométrie et applique les rotations de la convention :

```bash
node scripts/anchors.mjs measure modele.glb                # taille, ancrages présents, objets
node scripts/anchors.mjs measure modele.glb "pcie|contact"  # morceaux des objets ou matériaux filtrés
node scripts/anchors.mjs add modele.glb modele-anchors.glb motherboard plug=0,-2,0 slot_cpu=6.9,6.4,-64.6 slot_ram_1=… slot_ram_2=… slot_gpu=…
node scripts/anchors.mjs check modele-anchors.glb motherboard
node scripts/anchors.mjs join carte-mere.glb carte-graphique.glb slot_gpu   # où la pièce arrive une fois branchée
```

Si tu génères le modèle par script, tu connais déjà les cotes : pars d'elles. Lance `add` en dernier, après toute optimisation : un outil comme gltf-transform peut supprimer les nœuds vides ou les déplacer. `measure` ne lit pas une géométrie compressée (Draco, meshopt) : mesure avant la compression, puis lance `add` et `check` sur le fichier compressé.

Pour `join`, prends une pièce déjà ancrée du site : son GLB se télécharge depuis sa fiche, dans `/components/<slug>`. Vérifie :

- carte graphique : les contacts entrent dans le port PCIe et l'équerre arrive à l'arrière du boîtier ;
- RAM et processeur : la pièce est dans le port, ni en l'air ni à travers le PCB ;
- alimentation : la plaque arrière touche le panneau et le bloc reste dans le boîtier ;
- carte mère : elle reste dans le boîtier, ports face à l'ouverture.

`join` ne donne que des dimensions : fais aussi un rendu de l'assemblage si tu as un outil pour ça.

Garde le GLB d'origine et livre une copie `-anchors.glb`. Ne commite pas les GLB dans le dépôt du site. Dans ta réponse, donne le fichier, les ancrages avec leurs coordonnées en mm et ce que tu n'as pas pu vérifier.

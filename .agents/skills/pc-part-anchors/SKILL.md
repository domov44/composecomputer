---
name: pc-part-anchors
description: Style, niveau de détail et points d'ancrage (plug, slot_cpu, slot_gpu, détrompeur…) des modèles 3D GLB de pièces PC du configurateur. À utiliser pour créer, modifier ou exporter un boîtier (tour ou serveur rack), une carte mère, un processeur, une barrette de RAM, une carte graphique, une alimentation ou un switch PCIe en 3D. Pas pour les autres modèles 3D.
---

# Ancrages des pièces PC

Le configurateur assemble les GLB avec des nœuds vides : il pose le `plug` de la pièce sur le `slot_…` du modèle qui la reçoit, position et rotation comprises. Un processeur est carré : un second ancrage sur le détrompeur donne son sens. Un GLB de pièce PC est terminé quand ses ancrages passent `check` et que `join` montre la pièce au bon endroit.

## Style et niveau de détail

Avant de modéliser, télécharge la référence du même type et regarde-la sous plusieurs angles (`render.mjs`, plus bas). Le nouveau modèle doit sembler venir de la même série : même style, même niveau de détail.

| Type | Référence | Triangles |
|---|---|---|
| `motherboard` | [Gigabyte B650M D3HP AX](https://www.template.ronanscotet.com/wp-content/uploads/2026/12/gigabyte-b650m-d3hp-ax-all-slots.glb) (micro-ATX) | 14 000 |
| `motherboard` de serveur | [Dell C4130](https://www.template.ronanscotet.com/wp-content/uploads/2026/12/dell-poweredge-c4130-motherboard-anchors.glb) (2 processeurs, 16 barrettes), [ASRock Rack ROMED8-2T](https://www.template.ronanscotet.com/wp-content/uploads/2026/12/asrock-rack-romed8-2t-anchors.glb) (ATX, 7 ports PCIe) | 18 000 à 25 000 |
| `cpu` | [Ryzen 7 9800X3D](https://www.template.ronanscotet.com/wp-content/uploads/2026/12/amd-ryzen-7-9800x3d-anchors.glb) | 12 000 |
| `gpu` | [RTX 5090 FE](https://www.template.ronanscotet.com/wp-content/uploads/2026/12/RTX-5090-FE-v2-anchors.glb), [MSI GTX 1080 Ti GAMING X TRIO](https://www.template.ronanscotet.com/wp-content/uploads/2026/12/msi-geforce-gtx-1080-ti-gaming-x-trio-anchors.glb) (capot à 3 ventilateurs) | 21 000 à 27 000 |
| `ram` | [Trident Z5](https://www.template.ronanscotet.com/wp-content/uploads/2026/12/gskill-trident-z5-ddr5-8000-cl36-cartoon-anchors.glb), [Trident Z5 Neo](https://www.template.ronanscotet.com/wp-content/uploads/2026/12/gskill-trident-z5-neo-ddr5-6000-cl30-1x16gb-anchors.glb) | 800, plus une texture |
| `case` | [Corsair 4000D](https://www.template.ronanscotet.com/wp-content/uploads/2026/12/corsair-4000d-airflow-cartoon-3fans-anchors.glb) | 6 000 |
| `case` rack | [Dell PowerEdge C4130](https://www.template.ronanscotet.com/wp-content/uploads/2026/12/dell-poweredge-c4130-anchors.glb) (1U), [SilverStone RM44](https://www.template.ronanscotet.com/wp-content/uploads/2026/12/silverstone-rm44-anchors.glb) (4U) | 12 000 |
| `psu` | [Corsair RM850x](https://www.template.ronanscotet.com/wp-content/uploads/2026/12/corsair-rm850x-cartoon-anchors.glb) | 7 000, plus des textures |
| `pcie-switch` | [Switch du Dell C4130](https://www.template.ronanscotet.com/wp-content/uploads/2026/12/dell-c4130-gpu-switch-board-anchors.glb) | 8 000 |

Si un lien ne marche plus, prends le GLB actuel dans la fiche de la pièce.

- **Style** : cartoon propre. Volumes simples et nets, arêtes biseautées, couleurs unies avec peu de matériaux, reflets doux. Ni photo plaquée, ni usure, ni bruit. Gris très foncé plutôt que noir pur, qui devient illisible.
- **Détail** : la pièce se reconnaît au premier regard. Modélise ce qui la distingue (forme du capot, ventilateurs, grilles, connecteurs, contacts dorés, vis visibles) et ses vrais logos et textes, lisibles et bien orientés. L'arrière et le dessous comptent aussi. Laisse de côté ce qui ne se voit pas à la taille du configurateur.
- **Poids** : 60 à 450 Ko. Les triangles du tableau donnent un ordre de grandeur, pas un objectif.

Les références servent au style et au détail. La forme et les cotes viennent des photos et de la fiche officielle de la vraie pièce : ne livre pas une référence modifiée.

La scène du site reconnaît certains noms :

| Nom | Effet |
|---|---|
| nœud contenant `glass`, `mesh` ou `grille` | ne projette pas d'ombre ; sur un boîtier, `glass` marque aussi la vitre |
| nœud commençant par `Fan` (carte graphique, boîtier rack) | tourne quand le PC s'allume ; il tourne autour de son axe Z local, donc place son origine au centre du ventilateur |
| matériau `Light` | s'allume en jaune avec le PC, quelle que soit sa couleur |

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
| `pcie-switch` | axes du boîtier rack : longueur sur X, +Y côté composants, +Z façade avant |

Un boîtier rack garde les axes d'une tour, posé à plat : +Y haut, +Z façade avant, dessous à y = 0. Le site le montre vu du dessus : ne modélise pas le capot. Sa carte mère est à plat elle aussi, avec son +X vers la façade et son +Z vers le -X du boîtier.

Dans Blender (Z en haut), l'export glTF donne : x = X, y = Z, z = -Y.

## Où poser chaque ancrage

| Type | Ancrage | Point |
|---|---|---|
| `case` | `slot_motherboard` | centre du PCB, sur le dessus des entretoises, avec le cache des ports en face de l'ouverture arrière |
| `case` | `slot_psu` | centre de l'ouverture arrière de l'alimentation, face intérieure du panneau. Tourné de 180° autour de Z : dans une tour, l'alimentation se monte ventilateur en bas |
| `case` rack | `slot_psu_1`, `slot_psu_2`… | pareil, une baie chacun |
| `case` rack | `slot_gpu_1`, `slot_gpu_2`… | seulement si les cartes graphiques se fixent au châssis : là où arrive le `plug` de chaque carte, avec sa rotation |
| `case` rack | `slot_pcie-switch` | là où arrive le `plug` du switch |
| `motherboard` | `plug` | centre du PCB, face arrière. Pour une carte plus courte que l'ATX, centre d'une carte ATX alignée sur son bord haut : z = 152,5 - hauteur / 2, soit +30,5 en micro-ATX. Pour une carte plus profonde, aligne le bord arrière : x = 122 - profondeur / 2, soit -43 en SSI EEB (330 mm) |
| `motherboard` | `slot_cpu` | centre du socket, hauteur où repose le dessous du processeur |
| `motherboard` | `slot_cpu_pin_1` | centre du triangle du détrompeur (broche 1) sur le socket, à la même hauteur que `slot_cpu` |
| `motherboard` | `slot_ram_1` | 2e port RAM en partant du processeur : milieu de la longueur et de la largeur, bord supérieur du port |
| `motherboard` | `slot_ram_2` | pareil, 4e port |
| `motherboard` | `slot_ram_3`, `slot_ram_4` | pareil, 1er puis 3e port, si la carte a 4 ports |
| `motherboard` | `slot_gpu` | premier port PCIe x16 : centre du détrompeur, milieu de la largeur, bord supérieur du port |
| `motherboard` | `slot_gpu_2`… | pareil, ports x16 suivants, si la carte en a plusieurs |
| `cpu` | `plug` | centre du dessous |
| `cpu` | `plug_pin_1` | centre du triangle doré du détrompeur (broche 1), à z = 0 comme `plug` |
| `ram` | `plug` | milieu de la longueur et de l'épaisseur, à la hauteur qui affleure le bord du port (4,8 mm sur les modèles actuels) |
| `gpu` | `plug` | centre de l'encoche du connecteur PCIe, milieu de l'épaisseur de son PCB, haut des contacts dorés |
| `psu` | `plug` | centre de la plaque arrière, sur sa face extérieure, sans compter la prise ni l'interrupteur qui dépassent |
| `pcie-switch` | `plug` | centre du dessous du PCB |

Mesure ces points sur la géométrie du modèle. Ne recopie pas les coordonnées d'une autre pièce.

### Plusieurs emplacements

Le site remplit les emplacements dans l'ordre des numéros. Une barrette ou une carte en plus sans ancrage est comptée, mais reste invisible en 3D : pose autant d'ancrages que la fiche WordPress annonce de sockets, de barrettes, de ports PCIe x16 et de baies d'alimentation. `slot_cpu`, `slot_gpu` et `slot_psu` sans numéro valent le numéro 1.

Une carte graphique couvre souvent 2 à 4 ports PCIe. Sur une carte mère avec beaucoup de ports x16, numérote-les donc pour écarter les premières cartes. Avec sept ports voisins, en partant du processeur : 1 = 1er port, 2 = 5e, 3 = 3e, 4 = 7e, 5 = 2e, 6 = 6e, 7 = 4e.

Sur une carte mère à plusieurs processeurs :

- nomme les sockets `slot_cpu_1`, `slot_cpu_2`…, chacun avec son détrompeur (`slot_cpu_1_pin_1`…) ;
- numérote la RAM à tour de rôle entre les processeurs, dans l'ordre de remplissage du manuel. Avec deux processeurs : 1 = A1, 2 = B1, 3 = A2, 4 = B2… ;
- numérote aussi les ports PCIe à tour de rôle. Avec un seul processeur sur deux, le site ne remplit que les numéros impairs. L'ordre des sept ports ci-dessus convient à l'ASUS Z10PE-D8 WS, où les ports 1 à 4 dépendent du processeur 1.

Quand un rack tient lui-même les cartes graphiques, numérote ses `slot_gpu_…` d'un côté à l'autre.

Le script applique les rotations d'une tour. Sur un serveur, donne-les toi-même après `@`, en quaternion : `slot_gpu_1=107,38.7,370@0.5,0.5,-0.5,0.5`. `check` ne les contrôle pas : vérifie-les avec `join` et un rendu.

### Carte graphique

Ces cotes, en mm depuis le `plug`, sont celles des cartes du site. Elles tombent juste dans les boîtiers :

- **Équerre** : tôle de x = -61 à -60, patte du haut pliée jusqu'à x = -72, languettes du bas jusqu'à y = -19,7. Les emplacements suivants sont tous les 20,32 mm vers +Z.
- **Contacts PCIe** : x = -11,5 à +72,8, bas du connecteur à y = -6,2.
- **Carrosserie** : elle commence à x = -59 et reste au-dessus de y = 7,8, sinon elle entre dans la carte mère. La longueur officielle se compte depuis l'équerre, la hauteur depuis le bas du connecteur.
- **Ventilateur au dos** (cartes Founders Edition) : tourne son nœud `Fan` de 180° autour de Y, pour que son axe Z sorte de la carte.

Une fois la carte dans une tour, on voit surtout sa tranche du haut et son dos. Regarde ces points sur les rendus, ils sont souvent à reprendre :

- **Fond visible à travers la carte** : les ailettes doivent toucher le cadre, avec une paroi sombre derrière elles, derrière les prises et derrière les grilles de l'équerre.
- **Pales** trop fines, pointues ou trop courbes : relève leur largeur au moyeu, au milieu et au bout sur une photo de face.
- **Ailettes** en code-barres : garde peu de contraste entre elles et le fond.
- **Textes de la tranche** : trait régulier, assez gras pour rester lisible de loin.

### Sens du processeur

Le site tourne le processeur par quarts de tour, jusqu'à ce que `plug_pin_1` tombe dans le même coin que `slot_cpu_pin_1`. Garde le texte du capot à l'endroit dans le modèle, sans tourner la géométrie ni le `plug` : c'est le détrompeur qui donne le sens.

- **Processeur** : regarde où est le triangle quand le texte se lit à l'endroit. Il est en bas à gauche en AM4 (Ryzen 5 5600X) et en haut à gauche en AM5 (Ryzen 7000 et 9000). Une fois monté, un processeur AM4 a donc son texte tourné d'un quart de tour, le haut vers la RAM : c'est normal.
- **Carte mère** : le triangle est en haut à gauche du socket sur toutes les cartes AM4 et AM5 du site. Vérifie-le sur les photos ou le manuel de chaque nouvelle carte. Modélise le triangle s'il est visible, sinon pose l'ancrage dans ce coin, à environ 18,5 mm du centre sur chaque axe.
- **LGA2011-3** : le triangle est en bas à gauche du processeur (Xeon E5 v4). Son coin change selon la carte mère : en bas à droite des sockets du Dell C4130, en haut à droite de ceux de l'ASUS Z10PE-D8 WS.
- **SP3** : le processeur est rectangulaire, avec son grand côté à l'horizontale quand le texte se lit à l'endroit. Le triangle est en bas à gauche du processeur (EPYC 7532), et en haut à droite du socket de l'ASRock Rack ROMED8-2T : une fois monté, le texte est à l'envers.
- **Autre socket** : relève les deux coins sur les photos officielles, ne les déduis pas d'un autre socket.

Sans l'un des deux ancrages, le site pose le processeur sans le tourner.

Contrôle le port PCIe d'une carte mère : les équerres du boîtier sont espacées de 20,32 mm. Par rapport au `plug`, `slot_gpu` doit donc tomber vers z = 10,9 ou 31,2 mm, et `slot_gpu_2` un multiple de 20,32 mm plus bas (92,2 mm sur l'ASRock B450, 112,5 mm sur l'ASUS X870E). Si ce n'est pas le cas, le port est mal placé sur le modèle : corrige sa géométrie, pas seulement l'ancrage. La MSI B650 du site a ce défaut (41 mm), ne la prends pas comme repère.

Seuls ces types et ces noms sont lus par le site. Pour une autre pièce (ventirad, SSD…), dis-le à l'utilisateur au lieu d'inventer un nom.

## Méthode

`scripts/anchors.mjs` (dans le dossier de ce skill, Node sans dépendance) ajoute les nœuds sans toucher à la géométrie et applique les rotations de la convention :

```bash
node scripts/anchors.mjs measure modele.glb                # taille, ancrages présents, objets
node scripts/anchors.mjs measure modele.glb "pcie|contact"  # morceaux des objets ou matériaux filtrés
node scripts/anchors.mjs add modele.glb modele-anchors.glb motherboard plug=0,-2,0 slot_cpu=6.9,6.4,-64.6 slot_cpu_pin_1=-13.5,6.4,-88.1 slot_ram_1=… slot_ram_2=… slot_gpu=…
node scripts/anchors.mjs add cpu.glb cpu-anchors.glb cpu plug=0,0,0 plug_pin_1=-18.4,-18.4,0
node scripts/anchors.mjs check modele-anchors.glb motherboard
node scripts/anchors.mjs join carte-mere.glb carte-graphique.glb slot_gpu   # où la pièce arrive une fois branchée

node scripts/render.mjs 9801 vues.png modele.glb                            # rendu sous 6 angles
node scripts/render.mjs 9801 pc.png hide=glass case=a.glb motherboard=b.glb cpu=c.glb ram=d.glb gpu=e.glb psu=f.glb
node scripts/render.mjs 9801 serveur.png count=cpu:2,ram:16,gpu:4,psu:2 case=… motherboard=… pcie-switch=… …   # tous les emplacements
```

`render.mjs` a besoin de Chrome et des dépendances du projet (`npm install`). Donne un port différent à chaque rendu lancé en parallèle. L'en-tête du script décrit les autres options.

Si tu génères le modèle par script, tu connais déjà les cotes : pars d'elles. Lance `add` en dernier, après toute optimisation : un outil comme gltf-transform peut supprimer les nœuds vides ou les déplacer. `measure` ne lit pas une géométrie compressée (Draco, meshopt) : mesure avant la compression, puis lance `add` et `check` sur le fichier compressé.

Pour `join`, prends une pièce déjà ancrée du site : son GLB se télécharge depuis sa fiche, dans `/components/<slug>`. Vérifie :

- carte graphique : les contacts entrent dans le port PCIe et l'équerre arrive à l'arrière du boîtier ;
- RAM et processeur : la pièce est dans le port, ni en l'air ni à travers le PCB ;
- processeur : la rotation affichée par `join` est la bonne, et les deux triangles sont dans le même coin sur le rendu ;
- plusieurs emplacements : les pièces voisines ne se touchent pas ;
- alimentation : la plaque arrière touche le panneau, l'ouverture est bien percée derrière et le bloc reste dans le boîtier ;
- carte mère : elle reste dans le boîtier, ports face à l'ouverture.

`check` et `join` ne voient ni un port mal placé, ni une paroi qui bouche une ouverture. Fais donc un rendu de la pièce à côté de sa référence, puis de l'assemblage, regarde-les et corrige.

Livre le modèle final dans le dossier `model3d/`, à la racine du projet en cours : `model3d/<slug>-anchors.glb`, avec le slug de la fiche. Crée le dossier s'il n'existe pas, et n'écrase pas un modèle déjà livré sans demande de l'utilisateur. N'y mets que les modèles finis : garde le GLB d'origine, les scripts et les rendus dans ton dossier de travail. Ne commite jamais les GLB, `model3d/` compris. Dans ta réponse, donne le fichier, les ancrages avec leurs coordonnées en mm et ce que tu n'as pas pu vérifier.

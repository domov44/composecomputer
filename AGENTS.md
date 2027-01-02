# Compose Computer

Site qui aide à composer un PC : on assemble les pièces en 3D, puis on voit ce que le PC donne en IA locale. Next.js 16 (App Router), React 19, TypeScript, three.js. Le contenu vient de WordPress.

## Commandes

```bash
npm run dev        # http://localhost:3000
npm test           # calculs et compatibilité (lib/*.test.mjs)
npx tsc --noEmit   # types
npm run lint
npm run build
```

- `.env.local` doit contenir `NEXT_PUBLIC_WORDPRESS_API_URL`, l'adresse GraphQL de WordPress. `WORDPRESS_AUTH_REFRESH_TOKEN` est facultatif, comme `REVALIDATE_SECRET`, le secret que WordPress envoie à `/api/revalidate`. Ces fichiers ne se commitent pas.
- `npm run lint` signale déjà des `any` dans les anciens fichiers (`app/components/`, `lib/requests/`). N'en ajoute pas.

## Où se trouve quoi

| Chemin | Rôle |
|---|---|
| `app/page.tsx` | Accueil : les blocs WordPress |
| `app/build/page.tsx` | Page `/build` : le configurateur. Les anciens liens `/?config=…` y sont redirigés (`next.config.ts`) |
| `app/components/` | Liste et fiche des composants |
| `components/part/` | Liste et fiche d'un composant. `Catalog.tsx` est la liste, avec ses étagères à la même échelle (`COLUMNS`, `ROOM`), et `gallery.ts` dessine ses pièces en 3D, et avec `lit` les ventilateurs s'allument. `Outlines.tsx` donne le dessin au trait de chaque catégorie, montré en attendant la 3D, avec la pose de `components/configurator/stands.ts`. `partScene.ts` est sa scène 3D : la pièce, son dessin coté, puis la nuit, au fil du défilement |
| `components/curtain/` | Transition de page : un rideau en trois pans se ferme au clic sur un lien interne, et s'ouvre quand la page suivante est prête. Il écoute tous les liens de la page : rien à ajouter sur un nouveau `<Link>`. Pour changer de page sans lien, utilise `useCurtain()` au lieu de `router.push` |
| `app/api/revalidate/` | Appelée par WordPress quand son contenu change : vide d'un coup le cache de toutes ses réponses |
| `app/api/wordpress-media/` | Relais pour les GLB, limité aux fichiers envoyés sur notre WordPress |
| `components/adapter/componentAdapter.tsx` | Associe chaque bloc WordPress à son composant React |
| `components/block/` | Les blocs de page |
| `components/lighthouse/` | Scène 3D du hero. `link.js` la relie à la scène sous l'eau (`components/depths/undersea.ts`) : mêmes rochers, même ponton, même caméra, et l'heure et les bateaux du moment. Change ces valeurs là, pour que les deux restent calées |
| `components/depths/` | Suite de l'accueil, sous l'eau, où un poisson vaut toujours 1 Go. `LocalAiIntro` explique l'IA locale (on plonge sous le hero : la carte éclaire seule le fond pour le local, la ville sous verre s'éteint sans Internet pour le cloud ; `undersea.ts` est leur scène 3D). L'eau ne monte sur le hero qu'au défilement : en haut de la page, il ne change pas. `CardDepths` met chaque carte graphique dans un casier, à la profondeur de sa mémoire : sa lumière attire le banc du modèle (`shoals.ts`). `TokenSpeed` compare VRAM et RAM, avec une réponse écrite à la vraie vitesse (`flow.ts`). `DeepBuild` montre un PC complet et son coût. `water.ts` dessine la lumière dans l'eau, `Net.tsx` les casiers et les filets, `lib/depths.ts` donne la place de chacun. Les chiffres viennent des fiches. Les textes et les fiches choisies viennent de champs ACF, sauf pour `TokenSpeed`, encore en dur (`CONTENT`) et ajouté dans `app/page.tsx` en attendant son bloc |
| `components/configurator/Configurator.tsx` | Interface du configurateur : étapes, choix, prix |
| `components/configurator/scene.ts` | Scène 3D du PC, chargée par `BuildStage.tsx` |
| `components/configurator/LocalAi.tsx` | Résultats en IA locale et réglages, une fois le PC allumé. `ModelShelf.tsx` est l'étagère des modèles : un point par Go, en VRAM, en RAM ou en trop |
| `lib/requests/` | Requêtes GraphQL, une par type de contenu |
| `lib/configurator.ts` | Transforme les fiches WordPress en étapes et en pièces, calcule les quantités, lit et écrit la config dans l'URL |
| `lib/compatibility.ts` | Règles de compatibilité entre pièces |
| `lib/specSheet.ts` | Tous les champs affichés sur la fiche d'un composant, avec leur nom en anglais, leur unité et leur section, les dimensions cotées et les valeurs comparées |
| `lib/cluster.ts` | Regroupe sous un cercle numéroté les pièces trop proches sur les lignes de comparaison d'une fiche |
| `lib/shelf.ts` | Filtres et tri des pièces. `FILTERS` donne ceux de chaque catégorie, pour `/components` et pour le configurateur, et sous `ALL` ceux que plusieurs catégories partagent : les choix viennent des fiches, et un filtre qui ne trie rien est caché, comme la mémoire une fois le socket AM4 choisi. Dans le configurateur, les cartes graphiques gardent leurs propres boutons au-delà de 12 pièces. La marque de la puce vient de `gpuArchitecture` : ajoute une nouvelle architecture dans `MAKERS` |
| `lib/search.ts` | Recherche par mots, commune à `/components`, à la fiche d'un composant et au configurateur |
| `lib/localAi.ts` | Estimations de tokens/s, avec leurs sources en commentaire |

`wordpress/acf/blocks.json` est l'export ACF des blocs de page seulement. Les autres champs n'existent que dans WordPress.

## Données WordPress

WordPress est la seule source des données : aucune pièce, aucun prix, aucune caractéristique ni aucun modèle d'IA en dur dans le code. Les champs sont créés avec ACF et lus avec WPGraphQL.

- **Composants** (`components`) : une fiche par pièce, rangée dans une catégorie. Le slug de la catégorie (`case`, `motherboard`, `cpu`, `ram`, `pcie-switch`, `gpu`, `psu`…) est l'identifiant de l'étape. Une étape n'apparaît que si sa catégorie contient au moins une fiche. L'étape `pcie-switch` est facultative, et n'apparaît qu'avec une carte mère dont le format est coché dans la fiche d'un switch.
- **Modèles d'IA** (`aiModels`) : taille, architecture et contexte de chaque modèle. Le site propose des contextes de 4 096 tokens jusqu'au maximum de la fiche.
- Un champ ACF à choix renvoie toujours une liste, même avec un seul choix.
- Une fiche décrit **une seule pièce**, capacité et prix compris : une barrette, une carte graphique, une alimentation. Le site multiplie par la quantité.
- Un prix à 0 veut dire que la pièce est vendue avec une autre : le site affiche « Included ».
- Les textes des fiches (description, notes, détails) s'affichent sur le site : écris-les en anglais.
- Un champ vide reste possible partout. Le site doit marcher sans, et ne jamais inventer de valeur.

Le site garde les réponses de WordPress 5 minutes (`lib/fetchAPI.ts`), et l'accueil, `/components` et les fiches sont des pages statiques refaites au même rythme. Une fiche est créée à sa première visite, pas à la compilation, pour ne pas envoyer trop de requêtes d'un coup à WordPress. `/build` reste dynamique, car elle lit la config dans l'URL. La première visite après ce délai voit encore l'ancienne version et lance la mise à jour. Le thème WordPress peut raccourcir ce délai : à chaque enregistrement, il appelle `/api/revalidate`, et la mise à jour part dès la visite suivante. Si WordPress ne répond plus, le site garde sa dernière bonne réponse, mais `npm run build` échoue.

Le WordPress est celui du site en ligne : toute modification d'une fiche y apparaît en quelques minutes. Ne change rien dedans sans demande de l'utilisateur, et donne la source des caractéristiques et des prix que tu saisis.

### Quantités

Le site laisse remplir tous les emplacements annoncés par les fiches :

| Pièce | Nombre maximum | Si le champ est vide |
|---|---|---|
| Processeur | `motherboardSocketCount` | 1 |
| Barrette | `motherboardDimmCount`, dans la limite de `motherboardMemoryMaxGb` | 2 |
| Carte graphique | `pcieSwitchGpuPorts` avec un switch, sinon `motherboardPcieX16Count`, dans la limite des équerres du boîtier (`caseMaxGpuSlots`) | 1 |
| Alimentation | `casePsuCount` | 1 |

Sur une carte mère à plusieurs processeurs, un socket vide désactive sa part des emplacements RAM et PCIe, donc des équerres du boîtier, et la RAM se répartit à parts égales. L'URL garde les quantités dans `cpus`, `sticks`, `gpus` et `psus`.

### Créer une fiche composant

1. Vérifie dans l'API que la pièce n'existe pas déjà.
2. Si la marque est nouvelle, crée-la et coche ses catégories compatibles. Sinon WordPress refuse d'enregistrer les champs de la fiche, sans message clair.
3. Enregistre d'abord la fiche avec sa catégorie et sa marque : les champs techniques n'apparaissent qu'ensuite. Remplis-les, puis enregistre à nouveau.
4. Prends comme modèle une fiche de la même catégorie. Les prix sont en USD, car le site n'additionne pas deux devises.
5. Relis la fiche par GraphQL. L'introspection est désactivée : les noms des champs sont dans `lib/requests/component.ts`.

Pour un processeur, remplis `cpuBenchmarkName` avec « PassMark », `cpuBenchmarkSingle` avec son « Single Thread Rating », et `cpuBenchmarkSource`. La fiche en tire une estimation de l'IPC : le score divisé par la fréquence boost. Elle ne compare que les processeurs qui ont le même test.

Si la catégorie ou le format de la pièce n'est pas encore géré par le site en ligne, laisse la fiche en brouillon jusqu'au déploiement du code : une catégorie inconnue devient une étape obligatoire.

Sans prix actuel, remplis seulement le prix de lancement (`msrp`) : le site l'affiche à la place.

### Créer une fiche de modèle d'IA

Les valeurs viennent de Hugging Face : le `config.json` du modèle et la taille des fichiers GGUF. Mets les sources et le détail des calculs dans les notes de la fiche. Sans le nombre de paramètres, les couches ou la taille du contexte en mémoire, le site ignore le modèle.

| Champ | À saisir |
|---|---|
| `aiModelQ4SizeGb`, `aiModelQ8SizeGb`, `aiModelFp16SizeGb` | Taille des fichiers en Go. Ne compte pas une table n-gram ou Engram, qui reste sur le SSD, mais note sa taille. Des poids officiels déjà en 4 ou 8 bits servent aussi pour les précisions au-dessus. |
| `aiModelActiveParametersB` | Ce qu'un modèle à experts lit pour chaque token, en milliards. |
| `aiModelLayers` | Les couches calculées pour chaque token. Une couche traversée deux fois compte double, ici et dans les paramètres actifs. |
| `aiModelCacheBytes` | Octets gardés par token de contexte. À remplir quand certaines couches ne gardent pas tout le contexte, sinon remplis `aiModelKvHeads` et `aiModelHeadDim`. |
| `aiModelSparseAttention` | À cocher si le modèle choisit les passages du contexte qu'il relit. |
| `aiModelMtp` | À cocher si les poids officiels ont une partie MTP, qui devine plusieurs tokens d'avance (`mtp` ou `num_nextn_predict_layers` dans le `config.json`). Un modèle d'aide publié à part, comme DFlash, ne compte pas. |
| `aiModelMtpAdvice` | Ce que disent la plupart des tests publiés de ce modèle, avec et sans MTP sur la même machine : `positive`, `mixed` ou `negative`. Laisse vide sans test. Mets les mesures et leurs sources dans les notes. |
| `aiModelMaxContext` | Le plus grand contexte validé par l'éditeur du modèle. Note le réglage qu'il demande, comme YaRN. |

## Ajouter quelque chose

- **Une pièce, un serveur** : suis `.agents/skills/add-pc-parts/SKILL.md`, de la recherche à la publication. Ses scripts remplissent les fiches et essaient les brouillons. Aucun code à écrire si la catégorie est déjà gérée.
- **Une catégorie visible en 3D** : ajoute-la dans `STEPS` (`lib/configurator.ts`) si elle n'y est pas, puis dans `MOUNTS`, `VIEWS` et `RACK_VIEWS` (`scene.ts`). Ajoute aussi sa pose dans `stands.ts` et son dessin dans `Outlines.tsx`, sinon elle prend une boîte neutre. `RACK_VIEWS` a deux séries de vues : `flat` pour un rack de moins de 2U, `tall` au-dessus. Le site choisit avec la hauteur de la fiche.
- **Une règle de compatibilité** : ajoute une entrée dans `RULES`, et un test. Si une donnée manque, la règle renvoie `undefined`, pas une erreur.
- **Un champ WordPress** : ajoute-le dans la requête et dans le type de `lib/requests/`, puis dans `toPart`. Pour la fiche du composant, ajoute seulement une ligne dans `lib/specSheet.ts` : la requête en est tirée.
- **Un bloc de page** : crée le composant, ajoute sa mise en page dans `wordpress/acf/blocks.json`, son fragment GraphQL et son cas dans `componentAdapter.tsx`. Importe `blocks.json` dans WordPress avant de mettre le code en ligne : une requête qui nomme un bloc inconnu est refusée en entier, et la page ne s'affiche plus.

## Modèles 3D

GLB à l'échelle réelle, en mètres. Les pièces s'assemblent avec des nœuds vides placés à la racine de la scène : le `plug` d'une pièce se pose sur le `slot_…` qui la reçoit, position et rotation comprises.

| Modèle | Nœuds |
|---|---|
| Boîtier | `slot_motherboard`, `slot_psu` |
| Boîtier rack | `slot_motherboard`, `slot_psu_1`…, `slot_pcie-switch`, et `slot_gpu_1`… si les cartes graphiques se fixent au châssis |
| Carte mère | `plug`, `slot_cpu`, `slot_cpu_pin_1`, `slot_ram_1` à `slot_ram_4`, `slot_gpu`, `slot_gpu_2`… |
| Carte mère à plusieurs processeurs | `slot_cpu_1`, `slot_cpu_1_pin_1`, `slot_cpu_2`…, avec la RAM et les ports PCIe numérotés à tour de rôle entre les processeurs |
| Processeur | `plug`, `plug_pin_1` |
| RAM, carte graphique, alimentation, switch PCIe | `plug` |

Une pièce en plus sans nœud pour elle est comptée, mais reste invisible en 3D.

`plug_pin_1` et `slot_cpu_pin_1` marquent le détrompeur du processeur et du socket : le processeur tourne jusqu'à ce qu'ils soient dans le même coin.

- Si une pièce est mal placée, corrige les nœuds de son GLB, pas la position dans le code. Les positions de `MOUNTS` ne servent qu'aux modèles sans nœuds.
- Les GLB vivent dans WordPress. Ne les commite jamais.
- La modélisation est confiée à un agent `gpt-6.3-astra` en effort moyen, jamais à un autre modèle. Le skill `add-pc-parts` donne ses réglages.
- Pour créer ou modifier un modèle, cet agent lit `.agents/skills/pc-part-anchors/SKILL.md` : style attendu, modèles de référence, nœuds. Son script `scripts/anchors.mjs` pose et contrôle les nœuds, `scripts/render.mjs` fait des rendus.
- Les modèles finis se livrent dans `model3d/`, ignoré par Git.
- Si tu ajoutes ou renommes un nœud dans `scene.ts`, mets à jour ce skill dans le même commit.

## Estimations

Les tokens/s sont des estimations calées sur des tests publiés. Avant de changer une constante, trouve une mesure, cite-la en commentaire et adapte les tests.

Plusieurs cartes graphiques n'accélèrent un modèle que s'il tient en entier dans leur VRAM. Le gain du switch PCIe est calculé à partir de tests publiés, aucun ne le mesure directement : ne le présente pas comme une mesure.

Chaque carte graphique a son rythme (`CARD_PACES`) : la part de son débit qu'elle atteint, et un temps fixe par couche. Il est choisi avec l'architecture (`gpuArchitecture`) et le type de mémoire (`vramType`) de la fiche. Remplis ces deux champs : sans eux, ou sans test proche, le site compte 60 % du débit. La RAM garde aussi 60 %.

Un modèle à experts prend plus de temps par couche, pour choisir ses experts. Les tests publiés sont rares pour les anciennes cartes NVIDIA et les AMD : le site le dit dans son explication.

Le temps de lecture d'un texte dépend de la puissance de calcul : `shaderUnits` × `gpuBoostFrequencyMhz`, avec un réglage par génération (`PROMPT_PACES`). `gpuCodename` sert à reconnaître les GTX 16, sans Tensor Cores. Le site ne l'affiche que si le modèle tient en entier dans la VRAM et si la carte ressemble à une carte testée.

En RAM, la vitesse dépend du processeur : il lit une barrette par canal, donc des canaux vides le ralentissent. Avec deux barrettes par canal, le site compte la vitesse officielle, plus basse sur les Ryzen (`cpuMemorySpeedTwoPerChannelMts`). Remplis ce champ si le fabricant la donne : les manuels des cartes mères ASRock reprennent les valeurs d'AMD.

Le grand chiffre des tokens/s vaut pour un contexte vide. Le site donne aussi la vitesse une fois le contexte plein, plus basse, car le PC relit le contexte à chaque token : en entier, ou un tiers avec `aiModelSparseAttention`.

La partie « Available optimizations » donne de simples conseils, qui ne changent pas la vitesse affichée :

- **MTP** : si le modèle l'a, avec l'avis de sa fiche, sans condition sur la carte. Son gain change trop avec la carte, le texte et les réglages pour être compté.
- **Contexte compressé** (`compactContext`) : en 8 bits au lieu de 16, s'il libère au moins 1 Go ou s'il fait rentrer le modèle. `aiModelCacheBytes` se saisit donc toujours en 16 bits.
- **Experts en RAM** (`expertsInRam`) : si un modèle à experts dépasse la VRAM, mais tient avec la RAM.
- **Profil XMP ou EXPO** : si une partie du modèle est en RAM et si la fiche de la barrette a `ramXmp` ou `ramExpo`.

Tant que le visiteur n'a pas choisi de modèle, le site propose le plus gros qui écrit plus vite qu'on ne lit sur ce PC (`suggest`).

## Règles de travail

- Tout le site est en anglais : textes, unités (GB, pas Go), dates, nombres, messages d'erreur, `aria-label` et titres d'onglet. Aucun mot français ne doit s'afficher.
- Réponds à l'utilisateur en français, simplement.
- Styles : modules CSS pour les blocs et le configurateur.
- Commentaires en anglais, seulement pour une unité, une source ou une raison que le code ne montre pas.
- Ne coupe et ne réduis aucune animation selon le réglage « Réduire les animations » du système : pas de `prefers-reduced-motion`, ni en CSS ni en JavaScript.
- Vérifie un changement visuel dans le navigateur, sur ordinateur et sur mobile.
- Commit, push et pull request seulement si l'utilisateur le demande. Suis alors `.agents/skills/push/SKILL.md` : messages au format `feat(configurator): …`, pull requests vers `develop`.

---

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Compose Computer

Site qui aide à composer un PC : on assemble les pièces en 3D, puis on voit ce que le PC donne en IA locale et en jeu. Next.js 16 (App Router), React 19, TypeScript, three.js. Le contenu vient de WordPress.

## Commandes

```bash
npm run dev        # http://localhost:3000
npm test           # calculs et compatibilité (lib/*.test.mjs)
npx tsc --noEmit   # types
npm run lint
npm run build
```

- `.env.local` doit contenir `NEXT_PUBLIC_WORDPRESS_API_URL`, l'adresse GraphQL de WordPress. `WORDPRESS_AUTH_REFRESH_TOKEN` est facultatif. Ces fichiers ne se commitent pas.
- `npm run lint` signale déjà des `any` dans les anciens fichiers (`app/components/`, `lib/requests/`). N'en ajoute pas.

## Où se trouve quoi

| Chemin | Rôle |
|---|---|
| `app/page.tsx` | Accueil : blocs WordPress, avec le configurateur juste après le hero |
| `app/components/` | Liste et fiche des composants |
| `app/api/wordpress-media/` | Relais pour les GLB, limité aux fichiers envoyés sur notre WordPress |
| `components/adapter/componentAdapter.tsx` | Associe chaque bloc WordPress à son composant React |
| `components/block/` | Les blocs de page |
| `components/lighthouse/` | Scène 3D du hero |
| `components/configurator/Configurator.tsx` | Interface du configurateur : étapes, choix, prix |
| `components/configurator/scene.ts` | Scène 3D du PC, chargée par `BuildStage.tsx` quand on s'en approche |
| `components/configurator/LocalAi.tsx`, `Gaming.tsx` | Résultats en IA locale et en jeu |
| `lib/requests/` | Requêtes GraphQL, une par type de contenu |
| `lib/configurator.ts` | Transforme les fiches WordPress en étapes et en pièces, lit et écrit la config dans l'URL |
| `lib/compatibility.ts` | Règles de compatibilité entre pièces |
| `lib/localAi.ts`, `lib/gaming.ts` | Estimations de tokens/s et de FPS, avec leurs sources en commentaire |

`wordpress/acf/blocks.json` est l'export ACF des blocs de page seulement. Les autres champs n'existent que dans WordPress.

## Données WordPress

WordPress est la seule source des données : aucune pièce, aucun prix, aucune caractéristique ni aucun modèle d'IA en dur dans le code. Les champs sont créés avec ACF et lus avec WPGraphQL.

- **Composants** (`components`) : une fiche par pièce, rangée dans une catégorie. Le slug de la catégorie (`case`, `motherboard`, `cpu`, `ram`, `gpu`, `psu`…) est l'identifiant de l'étape. Une étape n'apparaît que si sa catégorie contient au moins une fiche.
- **Modèles d'IA** (`aiModels`) : taille, architecture et contexte de chaque modèle.
- Un champ ACF à choix renvoie toujours une liste, même avec un seul choix.
- La fiche RAM décrit **une barrette** : capacité et prix. Le site multiplie par le nombre de barrettes.
- Un champ vide reste possible partout. Le site doit marcher sans, et ne jamais inventer de valeur.

Le WordPress est celui du site en ligne : toute modification d'une fiche est visible aussitôt. Ne change rien dedans sans demande de l'utilisateur, et donne la source des caractéristiques et des prix que tu saisis.

### Créer une fiche composant

1. Vérifie dans l'API que la pièce n'existe pas déjà.
2. Si la marque est nouvelle, crée-la et coche ses catégories compatibles. Sinon WordPress refuse d'enregistrer les champs de la fiche, sans message clair.
3. Enregistre d'abord la fiche avec sa catégorie et sa marque : les champs techniques n'apparaissent qu'ensuite. Remplis-les, puis enregistre à nouveau.
4. Prends comme modèle une fiche de la même catégorie. Les prix sont en USD, car le site n'additionne pas deux devises.
5. Relis la fiche par GraphQL. L'introspection est désactivée : les noms des champs sont dans `lib/requests/component.ts`.

Sans prix actuel, remplis seulement le prix de lancement (`msrp`) : le site l'affiche à la place. Sans mesure de FPS, laisse le champ vide ou signale clairement l'estimation à l'utilisateur.

## Ajouter quelque chose

- **Une pièce** : crée sa fiche dans WordPress (étapes ci-dessus), avec son GLB. Aucun code à écrire si sa catégorie est déjà gérée.
- **Une catégorie visible en 3D** : ajoute-la dans `STEPS` (`lib/configurator.ts`) si elle n'y est pas, puis dans `MOUNTS` et `VIEWS` (`scene.ts`).
- **Une règle de compatibilité** : ajoute une entrée dans `RULES`, et un test. Si une donnée manque, la règle renvoie `undefined`, pas une erreur.
- **Un champ WordPress** : ajoute-le dans la requête et dans le type de `lib/requests/`, puis dans `toPart`.
- **Un bloc de page** : crée le composant, ajoute son fragment GraphQL et son cas dans `componentAdapter.tsx`.

## Modèles 3D

GLB à l'échelle réelle, en mètres. Les pièces s'assemblent avec des nœuds vides placés à la racine de la scène : le `plug` d'une pièce se pose sur le `slot_…` qui la reçoit, position et rotation comprises.

| Modèle | Nœuds |
|---|---|
| Boîtier | `slot_motherboard`, `slot_psu` |
| Carte mère | `plug`, `slot_cpu`, `slot_cpu_pin_1`, `slot_ram_1`, `slot_ram_2`, `slot_gpu` |
| Processeur | `plug`, `plug_pin_1` |
| RAM, carte graphique, alimentation | `plug` |

`plug_pin_1` et `slot_cpu_pin_1` marquent le détrompeur du processeur et du socket : le processeur tourne jusqu'à ce qu'ils soient dans le même coin.

- Si une pièce est mal placée, corrige les nœuds de son GLB, pas la position dans le code. Les positions de `MOUNTS` ne servent qu'aux modèles sans nœuds.
- Les GLB vivent dans WordPress. Ne les commite jamais.
- Pour créer ou modifier un modèle, lis `.agents/skills/pc-part-anchors/SKILL.md` : style attendu, modèles de référence, nœuds. Son script `scripts/anchors.mjs` pose et contrôle les nœuds, `scripts/render.mjs` fait des rendus.
- Les modèles finis se livrent dans `model3d/`, ignoré par Git.
- Si tu ajoutes ou renommes un nœud dans `scene.ts`, mets à jour le skill dans le même commit.

## Estimations

Les tokens/s et les FPS sont des estimations calées sur des tests publiés. Avant de changer une constante, trouve une mesure, cite-la en commentaire et adapte les tests. Les FPS partent de moyennes mesurées, saisies dans la fiche de la carte graphique : ils ne se déduisent pas de ses caractéristiques.

## Règles de travail

- L'accueil et le configurateur sont en anglais, les pages `/components` en français. Réponds à l'utilisateur en français, simplement.
- Styles : modules CSS pour les blocs et le configurateur.
- Commentaires en anglais, seulement pour une unité, une source ou une raison que le code ne montre pas.
- Vérifie un changement visuel dans le navigateur, sur ordinateur et sur mobile.
- Commit et push seulement si l'utilisateur le demande. Messages au format `feat(configurator): …`. Les pull requests visent `develop`.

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

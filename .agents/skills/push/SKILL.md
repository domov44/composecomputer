---
name: push
description: Envoie le travail en cours sur GitHub et ouvre une pull request vers develop, ou complète celle qui existe déjà. À utiliser dès que l'utilisateur demande un commit, un push ou une pull request, même en passant (« fais la PR », « envoie ça », « ajoute-le à la PR »). Seulement à sa demande, jamais de ta propre initiative. Pas pour fusionner une pull request, ni pour mettre le site en ligne.
---

# Envoyer le travail et ouvrir une pull request

Le travail est envoyé quand une pull request vers `develop` contient tous ses commits, que sa description dit ce qui change, et que l'utilisateur a le lien.

La demande de l'utilisateur couvre les commits, le push et cette pull request. Demande avant de fusionner, de supprimer une branche ou de réécrire une branche déjà envoyée (`--force`). La mise en ligne passe par une autre pull request, de `develop` vers `production` : ne l'ouvre que s'il la demande.

Le dépôt est public : tout ce qui part est visible par tout le monde, et reste dans l'historique.

## 1. Regarder ce qui va partir

```bash
git fetch origin
git status -sb
git diff HEAD
git log --oneline origin/develop..HEAD
gh pr list --head "$(git branch --show-current)" --state all
```

Lis aussi les nouveaux fichiers, que `git diff` ne montre pas. N'envoie que le travail demandé : d'autres agents écrivent parfois dans le même dossier. Si tu ne sais pas d'où vient un changement, demande avant de le prendre.

## 2. Choisir la branche

- **La branche a une pull request ouverte** : reste dessus, le push la complète. Si le nouveau sujet n'a rien à voir, demande s'il en faut une autre.
- **Elle n'a pas encore de pull request** : reste dessus.
- **C'est `develop`, `production`, `main` ou une branche déjà fusionnée** : crée une nouvelle branche.

```bash
git switch --no-track -c feat/tall-racks origin/develop
```

Le nom commence par `feat/`, `fix/` ou `docs/`, puis deux ou trois mots en anglais. Les changements pas encore enregistrés suivent. Si Git refuse, mets-les de côté avec `git stash`, puis reprends-les avec `git stash pop`. Des commits absents de `develop` se reprennent avec `git cherry-pick`.

## 3. Vérifier

```bash
npm test
npx tsc --noEmit
npx eslint <fichiers .ts et .tsx modifiés>
```

- Rien à lancer si aucun code n'a changé.
- Corrige ce que ton changement a cassé. Signale ce qui l'était déjà.
- Ne compile pas dans le dépôt : `next build` remplace le dossier `.next` et casse le site que l'utilisateur garde ouvert avec `npm start`. Vercel compile chaque pull request.

## 4. Faire les commits

Un commit par sujet. Ajoute les fichiers par leur nom, puis relis `git diff --staged`. N'envoie jamais un `.env`, une clé, un GLB, ni un lien d'aperçu de brouillon WordPress, qui contient un secret.

Le message est en anglais :

```
feat(configurator): make the reset button stand out

"Start over" looked exactly like "Copy link". It is now "Reset", with an
arrow on a filled background.
```

`feat` pour une nouveauté, `fix` pour une correction, `docs` pour les textes destinés aux agents. Le titre dit ce qui change pour le visiteur. Après une ligne vide, une ou deux phrases disent pourquoi. Si tes instructions demandent une signature, elle vient en dernier.

## 5. Envoyer et ouvrir la pull request

```bash
git push -u origin HEAD
gh pr create --base develop --title "<titre>" --body-file <fichier temporaire>
```

Dans T3 Code, utilise plutôt l'outil `pull_request_create` : il rattache aussi la pull request à la discussion.

Si elle existe déjà, le push suffit pour le code. Ajoute le nouveau changement à sa description avec `gh pr edit <numéro> --body-file <fichier>`, sans toucher au reste.

Le titre suit le format des commits. La description est en anglais, courte, sans section vide :

```markdown
## What changes

**<Le sujet>**

<Ce que le visiteur voit, avant et après. Un tableau si des chiffres changent.>

## WordPress

<Seulement si le code a besoin d'un champ ou d'une fiche : lequel, et s'il existe déjà.>

## Checks

- <Ce que tu as vraiment lancé, avec le résultat, et ce que tu n'as pas pu tester.>
```

## 6. Contrôler et rendre compte

```bash
gh pr view --json url,state,baseRefName,mergeable,statusCheckRollup
```

- **Conflit** : fusionne `origin/develop` dans la branche, corrige, vérifie, puis renvoie. Un rebase obligerait à forcer le push.
- **Vercel en échec** : lis l'erreur et corrige-la. S'il compile encore, dis-le sans attendre.

Réponds court et en français : le lien, ce que contient la pull request, l'état de Vercel. Rappelle que le site en ligne ne change pas tant qu'elle n'est pas fusionnée dans `develop`, puis dans `production`.

## Si gh n'est pas connecté

N'utilise pas `gh auth login --web` : cette connexion ouvre tous les dépôts du compte, organisations comprises. Demande une clé limitée au compte perso (« fine-grained token » : Contents et Commit statuses en lecture, Pull requests en écriture). L'utilisateur la donne dans un champ privé, jamais dans la discussion, et tu la passes à `gh auth login --with-token`.

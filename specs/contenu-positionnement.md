# Plan de test : navigation dans le contenu et test de positionnement

## Application Overview

Contenu public du site Scalar (Nuxt), exploré sur des serveurs E2E lancés à part (site 127.0.0.1:5000, API 5001, admin 5002, base scalar_e2e_contenu du PostgreSQL du compose, via `E2E_SITE_PORT`, `E2E_API_PORT`, `E2E_ADMIN_PORT` et `E2E_DATABASE`). Les valeurs par défaut de playwright.config.ts (4000-4002, scalar_e2e) conviennent aussi. Le contenu vient de la base (`CONTENT_SOURCE=database`, `SEED_ON_EMPTY=true`).

Contenu observé :
- /parcours liste trois parcours : JavaScript (13 chapitres, 13 leçons, 6 exercices, soit « 19 épisodes »), TypeScript (5 chapitres, 6 leçons, 4 exercices, « Conseillé après JavaScript ») et Conception (1 chapitre, 2 leçons, badge « Leçons seulement »). Chaque carte a un lien « Commencer » vers la première leçon. Un groupe radio « Filtrer les parcours » propose Tous, En cours, Non commencés et Terminés.
- La page d'un parcours affiche une barre « Progression du parcours … », un texte « N épisodes sur M · P % », un lien « Commencer : <leçon> » (ou « Reprendre : … », puis « Revoir le parcours ») et des groupes de niveau repliables (boutons « Débutant 7 chapitres », « Intermédiaire … », « Avancé … », « Écosystème … »).
- Les niveaux Avancé et Écosystème sont Premium. Leurs leçons répondent 403 avec « Chapitre réservé aux abonnés Premium ».
- Une leçon est à `/parcours/:track/:chapter/lecon/:lesson`, un exercice à `/parcours/:track/:chapter/:exercise`. En bas de leçon : « Ensuite · Leçon » (ou Exercice), le titre suivant et le bouton « Terminer la leçon et continuer » (« Terminer la leçon et pratiquer » quand la suite est un exercice). Ce bouton devient « Continuer » si la leçon est déjà terminée, et « Terminer le parcours » sous le titre « Vous avez atteint la fin du parcours » pour le dernier épisode.
- La progression vit dans localStorage (`scalar:progress:v4`). Terminer une leçon crée au besoin un apprenant anonyme (POST /api/v1/learners, `scalar:learner:v1`) et envoie POST …/lessons/:lesson/completions.
- /positionnement : 8 questions, une par écran (« Test de positionnement · question i sur 8 »). Il y a cinq choix uniques (expérience, langage, trois questions de connaissance) puis trois exercices de code (ajouter, estPalindrome, factorielle) avec un bouton « Essayer ». « Suivant » est désactivé tant qu'une question à choix n'a pas de réponse ; un exercice peut être laissé de côté. Le dernier bouton s'appelle « Voir mon résultat ». Le résultat affiche « Niveau … », « Score : N sur 100. », « Parcours conseillé : … », un lien « Commencer <parcours> » vers `/parcours/<slug>#<chapitre>`, des remarques, la liste des exercices (« k cas sur n ») et « Recommencer le test ».

Conventions pour tous les scénarios :
- Chaque scénario part d'un contexte vierge (pas de cookies, localStorage vide).
- Ouvrir les pages avec `waitUntil: 'networkidle'` avant de cliquer, pour que l'hydratation soit finie.
- Après « Terminer la leçon et continuer », attendre le nouveau titre de niveau 1 et non seulement l'URL : l'URL change avant le contenu (voir Observations).
- Piston est injoignable dans la config E2E (`PISTON_URL` sur le port 9). « Essayer » répond donc 503. Le résultat reste accessible sans interception : un exercice resté au code de départ n'est pas corrigé et compte comme non réussi.
- Les statuts HTTP (301, 403, 404) se vérifient sur la réponse de `page.goto` ou par `request.get(url, { maxRedirects: 0 })`. Le site rend en SSR, donc le statut vient du serveur.

## Observations (comportements surprenants, bugs possibles)

1. **Corrigé : le test de positionnement était impossible sans moteur d'exécution.** Pour chaque exercice, même laissé de côté, le site envoie le code de départ dans `submissions`. Le serveur le recorrige par Piston et, si Piston ne répond pas, toute la requête échoue en 503 « Le moteur d’exécution est momentanément indisponible. ». Aucun résultat n'est alors possible, même avec les cinq choix remplis. La consigne « il comptera simplement comme non réussi » n'est donc pas tenue. Le serveur ne corrige plus un code identique au code de départ : l'exercice compte comme non réussi sans appeler Piston. Un code modifié reste corrigé, et répond toujours 503 si Piston est absent.
2. **Rechargement en cours de test : tout est perdu.** L'état ne vit qu'en mémoire (useQuestionnaire). Après F5 à la question 3, le test repart à « question 1 sur 8 » sans aucune réponse. De même, le retour arrière du navigateur ne revient pas à la question précédente : il quitte /positionnement, car les questions ne sont pas dans l'URL. Seul le bouton « Précédent » de la page garde les réponses.
3. **Le résultat n'est jamais relu.** Il est enregistré côté serveur (`placementId` dans la réponse), mais /positionnement ne le recharge pas : une nouvelle visite ou un rechargement relance le test à la question 1.
4. **Corrigé : l'API acceptait un questionnaire vide.** Chaque question à choix doit désormais avoir une réponse, sinon 400 « La question N n’a pas de réponse. ». Les exercices peuvent toujours être laissés de côté. Les erreurs sont en revanche claires : « L’option 9 n’appartient pas à la question 1. », « La question 1 a plusieurs réponses. ».
5. **Score dominé par les exercices.** « Je programme régulièrement » avec les trois réponses de connaissance justes et TypeScript choisi donne « Niveau débutant », 40 sur 100, parcours conseillé JavaScript. Les deux remarques affichées sont : « Vous vous estimez plus avancé que ne le montrent les exercices… » et « Ce parcours suppose des bases que le questionnaire n’a pas montrées : commencez par son prérequis. ». C'est cohérent avec des exercices non réussis, mais à confirmer côté produit.
6. **Corrigé : cas de test cachés non annoncés.** Le questionnaire précise maintenant « D’autres cas, cachés, comptent aussi dans le résultat. ». Constat initial : L'exercice « Somme de deux nombres » montre 3 cas, et le résultat dit « 0 cas sur 4 ». Il en va de même pour Palindrome (4 affichés, 6 au total) et Factorielle (3 affichés, 4 au total). La page d'exercice du parcours dit bien « visibles et cachés », le questionnaire non.
7. **Pas un défaut : contenu périmé juste après « Terminer la leçon et continuer ».** C'est le fonctionnement de Nuxt : la page reste affichée pendant le chargement de la suivante. Constat initial : L'URL passe tout de suite à la leçon suivante, mais le titre de niveau 1 reste l'ancien pendant le chargement (observé avec `waitForURL` suivi de la lecture du h1). Un test qui n'attend que l'URL lirait la mauvaise leçon.
8. **Corrigé : fil d’Ariane court.** Il contient maintenant le chapitre, lié à son ancre. Constat initial : Sur une leçon, il ne contient que « Parcours › JavaScript » : ni chapitre, ni leçon. Sur la page du parcours, il affiche « Parcours › JavaScript ».
9. **Corrigé : /parcours/:track/:chapitre-inconnu ne donnait pas 404.** La redirection vérifie maintenant que le chapitre existe. Constat initial : La règle legacy `/parcours/:track/:chapter` → `/parcours/:track#:chapter` (301) s'applique à tout segment, même inexistant : /parcours/javascript/inexistant donne 301 puis 200 sur le parcours. À l'inverse, /parcours/javascript/variables/inexistant (exercice inconnu) donne bien 404.
10. **Redirections legacy /connaissance/** :
    - /connaissance et /connaissance/ donnent 301 vers /parcours ;
    - /connaissance/javascript donne 301 vers /parcours/javascript ;
    - /connaissance/javascript/syntaxe-et-nommage donne 301 vers la leçon dans son chapitre ;
    - /connaissance/javascript/inexistante donne 404 sans redirection ;
    - /connaissance/inconnu donne 301 puis 404 ;
    - /connaissance/a/b/c (quatre segments ou plus) donnait 301 vers /parcours ; corrigé, elle donne 404.
    - /parcours/javascript/lecon/syntaxe-et-nommage (ancien format sans chapitre) donne aussi 301 vers la bonne leçon.
11. **Corrigé : la page 404 n'avait pas de titre** (`document.title` vide). Elle affiche un bloc ludique « 0 cas sur 1 réussi · ouvrir("/…") 404 », puis « Page introuvable », « Voir les parcours » et « Accueil ».
12. **Pas un défaut : l'ancre de chapitre ne fait pas défiler.** Mesuré ensuite : en 1 280 × 720 la page ne dépasse pas l'écran (rien à défiler, le chapitre est visible) ; en mobile elle défile jusqu'en bas et le chapitre est visible. Constat initial : /parcours/javascript#prototypes déplie bien le groupe « Avancé », mais `scrollY` reste à 0. Le lien « Commencer JavaScript » du résultat (`#syntaxe-et-nommage`) n'emmène donc pas visiblement au chapitre.
13. **Corrigé : analytics en 404.** L'envoi vers /events, sans route côté serveur et doublon de l'enregistrement des complétions, est retiré. Constat initial : Pendant la navigation, POST /api/v1/events répond 404 (route absente du backend).
14. **Corrigé : avertissements console en développement.** Un seul chargeur pour la clé `track:<slug>`, `onMounted` enregistré avant le premier await, `apiInternalBase` lu seulement côté serveur. Constat initial : sur les pages de parcours :
    - NUXT_E3004, clé `track:javascript` partagée par deux `useAsyncData` aux handlers différents ;
    - `onMounted` appelé sans instance active ;
    - NUXT_E1003, `apiInternalBase` lu côté client.
    Ce n'est pas bloquant, mais la clé partagée peut servir des données incohérentes.
15. **Libellé « 1 terminé(s) »** dans le filtre « Terminés » de /parcours. Le « (s) » est à accorder.
16. **Liens cassés :** un parcours SSR de /parcours et de toutes les pages de parcours et de leçon (41 adresses internes) ne trouve aucun 404. Seules cinq leçons Premium répondent 403, ce qui est attendu (prototypes, proxy-et-reflect, dotenv, express, tsc-et-tsconfig).
17. **`init-agents` écrase le seed.** `npx playwright init-agents --loop=claude` remplace tests/e2e/seed.spec.ts par un gabarit vide. Il faut restaurer le fichier après chaque réinstallation des agents.

## Test Scenarios

### 1. Catalogue et pages de parcours

**Seed:** `tests/e2e/seed.spec.ts`

#### 1.1. /parcours liste les trois parcours avec leur lien de départ

**File:** `tests/e2e/contenu/catalogue.spec.ts`

**Steps:**
  1. Ouvrir /parcours
    - expect: Le titre de niveau 1 « Parcours » est visible, avec le lien « Faites le test de positionnement » vers /positionnement
    - expect: Les liens « JavaScript », « TypeScript » et « Conception » pointent vers /parcours/javascript, /parcours/typescript et /parcours/conception
    - expect: La carte JavaScript indique « 13 chapitres », « 13 leçons », « 6 exercices » ; TypeScript indique « Conseillé après JavaScript » ; Conception indique « Leçons seulement »
    - expect: Les liens « Commencer » mènent à /parcours/javascript/syntaxe-et-nommage/lecon/syntaxe-et-nommage, /parcours/typescript/pourquoi-typer/lecon/pourquoi-typer et /parcours/conception/bases-de-la-conception/lecon/nommage-et-lisibilite
  2. Cliquer le lien « Commencer » de la carte Conception
    - expect: La page affiche le titre de niveau 1 « Nommage et lisibilité »

#### 1.2. la page d'un parcours montre progression, niveaux et chapitres Premium

**File:** `tests/e2e/contenu/page-parcours.spec.ts`

**Steps:**
  1. Ouvrir /parcours/javascript
    - expect: Le titre « JavaScript » et « 0 épisodes sur 19 · 0 % » sont visibles
    - expect: Le lien « Commencer : Syntaxe et conventions de nommage » pointe vers la première leçon
    - expect: Le bouton « Débutant 7 chapitres » est déplié (aria-expanded="true") et liste les chapitres 1 à 7
    - expect: Le fil d’Ariane contient « Parcours » (lien /parcours) et « JavaScript »
  2. Cliquer le bouton « Avancé 2 chapitres »
    - expect: Les liens « 10 Prototypes … Premium » et « 11 Proxy et Reflect … Premium » apparaissent
  3. Ouvrir /parcours/typescript, puis /parcours/conception
    - expect: « 0 épisodes sur 10 · 0 % » pour TypeScript, « 0 épisodes sur 2 · 0 % » pour Conception
    - expect: Conception affiche « Leçons seulement : pas de langage de programmation, donc pas d’exercice »

#### 1.3. une leçon Premium répond 403 avec l'offre

**File:** `tests/e2e/contenu/lecon-premium.spec.ts`

**Steps:**
  1. Ouvrir /parcours/javascript/prototypes/lecon/prototypes
    - expect: La réponse a le statut 403
    - expect: Le texte « Chapitre réservé aux abonnés Premium » est visible, avec « Voir l’offre Premium » et « Se connecter »

### 2. Leçons, enchaînement et complétion

**Seed:** `tests/e2e/seed.spec.ts`

#### 2.1. terminer une leçon passe à la suivante et enregistre la complétion

**File:** `tests/e2e/contenu/terminer-lecon.spec.ts`

**Steps:**
  1. Ouvrir /parcours/javascript/syntaxe-et-nommage/lecon/syntaxe-et-nommage
    - expect: Le titre de niveau 1 « Syntaxe et conventions de nommage » et « Chapitre 1 · Syntaxe et nommage · épisode 1 sur 1 » sont visibles
    - expect: Le fil d’Ariane contient les liens « Parcours » (/parcours) et « JavaScript » (/parcours/javascript)
    - expect: Le bas de page annonce « Ensuite · Leçon » et « Variables et types primitifs »
  2. Cliquer « Terminer la leçon et continuer »
    - expect: POST /api/v1/learners répond 201, puis POST /api/v1/tracks/javascript/chapters/syntaxe-et-nommage/lessons/syntaxe-et-nommage/completions répond 200
    - expect: L'URL devient /parcours/javascript/variables/lecon/variables-et-types-primitifs et le titre de niveau 1 devient « Variables et types primitifs » (attendre le titre, pas seulement l'URL)
    - expect: « Chapitre 2 · Variables · épisode 1 sur 3 » est visible
    - expect: localStorage `scalar:progress:v4` contient `lesson:syntaxe-et-nommage:syntaxe-et-nommage` et `chapter:syntaxe-et-nommage` pour javascript ; `scalar:learner:v1` existe
  3. Ouvrir /parcours/javascript, puis recharger la page
    - expect: « 1 épisode sur 19 · 5 % » est affiché avant et après rechargement
    - expect: Le lien d'action devient « Reprendre : Variables et types primitifs »
  4. Revenir à la première leçon
    - expect: Le bouton du bas s'appelle « Continuer » (leçon déjà terminée)
  5. Ouvrir /parcours et choisir le filtre « En cours »
    - expect: Seule la carte JavaScript reste affichée

#### 2.2. la leçon suivante peut être un exercice

**File:** `tests/e2e/contenu/lecon-vers-exercice.spec.ts`

**Steps:**
  1. Ouvrir /parcours/javascript/variables/lecon/variables-et-types-primitifs et cliquer « Terminer la leçon et pratiquer »
    - expect: L'URL devient /parcours/javascript/variables/echanger-valeurs
    - expect: Le titre « Échanger deux valeurs » et « Exercice Chapitre 2 · épisode 2 sur 3 » sont visibles, avec les onglets « Consigne », « Leçon » et « Indices · 0/2 »

#### 2.3. terminer le dernier épisode marque le parcours terminé

**File:** `tests/e2e/contenu/terminer-parcours.spec.ts`

**Steps:**
  1. Ouvrir /parcours/conception/bases-de-la-conception/lecon/nommage-et-lisibilite et cliquer « Terminer la leçon et continuer »
    - expect: La page passe à …/lecon/architecture-mvc avec le titre « L’architecture MVC »
    - expect: Le bas de page affiche « Vous avez atteint la fin du parcours » et le bouton « Terminer le parcours »
  2. Cliquer « Terminer le parcours »
    - expect: La page va sur /parcours/conception
    - expect: « 2 épisodes sur 2 · 100 % » et le lien « Revoir le parcours » sont visibles ; le chapitre est marqué « Terminé »
  3. Ouvrir /parcours et choisir le filtre « Terminés »
    - expect: Seule la carte Conception est affichée, avec « Revoir le parcours »

#### 2.4. le retour arrière du navigateur ramène à la leçon précédente

**File:** `tests/e2e/contenu/retour-arriere-lecon.spec.ts`

**Steps:**
  1. Depuis la première leçon JavaScript, cliquer « Terminer la leçon et continuer » et attendre le titre « Variables et types primitifs »
  2. Faire page.goBack()
    - expect: L'URL est la première leçon et le titre « Syntaxe et conventions de nommage » est visible

#### 2.5. aucun lien interne du contenu n'est cassé

**File:** `tests/e2e/contenu/liens-internes.spec.ts`

**Steps:**
  1. Depuis /parcours, collecter les href internes (hors /_nuxt, /api et ancres) de chaque page /parcours/… visitée, et les demander avec `request.get(url, { maxRedirects: 0 })`
    - expect: Aucune adresse ne répond 404 ou 5xx
    - expect: Les seuls 403 sont les cinq leçons Premium connues (prototypes, proxy-et-reflect, dotenv, express, tsc-et-tsconfig)

### 3. Adresses legacy et pages introuvables

**Seed:** `tests/e2e/seed.spec.ts`

#### 3.1. les anciennes adresses /connaissance redirigent en 301

**File:** `tests/e2e/contenu/redirections-legacy.spec.ts`

**Steps:**
  1. Demander sans suivre les redirections : /connaissance, /connaissance/, /connaissance/javascript, /connaissance/javascript/syntaxe-et-nommage, /parcours/javascript/lecon/syntaxe-et-nommage, /parcours/javascript/variables
    - expect: Chaque réponse a le statut 301
    - expect: Les en-têtes Location sont respectivement /parcours, /parcours, /parcours/javascript, /parcours/javascript/syntaxe-et-nommage/lecon/syntaxe-et-nommage, la même leçon, et /parcours/javascript#variables
  2. Ouvrir /connaissance/javascript/syntaxe-et-nommage dans le navigateur
    - expect: La page finale est la leçon, titre « Syntaxe et conventions de nommage »

#### 3.2. un parcours, un chapitre, une leçon ou un exercice inexistants donnent 404

**File:** `tests/e2e/contenu/introuvable.spec.ts`

**Steps:**
  1. Ouvrir successivement /parcours/inconnu, /parcours/javascript/syntaxe-et-nommage/lecon/inexistante, /parcours/javascript/inexistant/lecon/syntaxe-et-nommage, /parcours/javascript/variables/lecon/syntaxe-et-nommage (leçon d'un autre chapitre), /parcours/javascript/variables/inexistant, /connaissance/javascript/inexistante
    - expect: Chaque réponse a le statut 404
    - expect: « Page introuvable » et « Cette adresse ne mène à aucune page. » sont visibles, avec les liens « Voir les parcours » et « Accueil »
  2. Ouvrir /connaissance/inconnu
    - expect: La redirection 301 aboutit sur /parcours/inconnu, qui répond 404

### 4. Test de positionnement

**Seed:** `tests/e2e/seed.spec.ts`

#### 4.1. répondre au test jusqu'au résultat et suivre le parcours conseillé

**File:** `tests/e2e/positionnement/resultat.spec.ts`

**Steps:**
  1. Ouvrir /positionnement
    - expect: « Test de positionnement · question 1 sur 8 » et le titre « Où en êtes-vous en programmation ? » sont visibles
    - expect: Le bouton « Suivant » est désactivé et « Précédent » est absent
  2. Choisir « Je programme régulièrement, au travail ou en projet », puis Suivant ; « TypeScript », puis Suivant ; « 3 », « Une ReferenceError », « "object" », Suivant après chacun
    - expect: À la question 6, le titre est « Somme de deux nombres », avec l'éditeur « Code de la fonction ajouter », le bouton « Essayer » et « Vous pouvez laisser cet exercice de côté… »
    - expect: « Suivant » est actif sans rien écrire
  3. Cliquer Suivant deux fois, puis « Voir mon résultat »
    - expect: La requête envoyée contient les 5 choix et 3 soumissions de code
    - expect: « Votre résultat », « Niveau débutant » et « Score : 40 sur 100. » sont visibles
    - expect: « Parcours conseillé : JavaScript » et « Commencez au chapitre « Syntaxe et nommage ». » sont visibles
    - expect: Les exercices sont listés : « Somme de deux nombres 0 cas sur 4 », « Palindrome 0 cas sur 6 », « Factorielle 0 cas sur 4 »
  4. Cliquer « Commencer JavaScript »
    - expect: L'URL devient /parcours/javascript#syntaxe-et-nommage et le titre « JavaScript » est visible

#### 4.2. « Recommencer le test » efface les réponses

**File:** `tests/e2e/positionnement/recommencer.spec.ts`

**Steps:**
  1. Répondre « Je n’ai jamais programmé », « JavaScript », « 2 », « Elle affiche 2 », « "null" », passer les exercices et cliquer « Voir mon résultat »
    - expect: « Niveau débutant » et « Score : 0 sur 100. » sont visibles, parcours conseillé JavaScript
  2. Cliquer « Recommencer le test »
    - expect: « question 1 sur 8 » est affiché, aucun radio n'est coché, « Suivant » est désactivé

#### 4.3. une question à choix sans réponse bloque « Suivant »

**File:** `tests/e2e/positionnement/reponse-manquante.spec.ts`

**Steps:**
  1. Ouvrir /positionnement
    - expect: « Suivant » est désactivé
  2. Choisir « J’ai suivi quelques tutoriels »
    - expect: « Suivant » devient actif
  3. Cliquer Suivant
    - expect: « question 2 sur 8 », titre « Quel langage voulez-vous apprendre ? », « Suivant » de nouveau désactivé

#### 4.4. « Précédent » garde les réponses déjà données

**File:** `tests/e2e/positionnement/precedent.spec.ts`

**Steps:**
  1. Répondre à la question 1 (« J’ai suivi quelques tutoriels ») et passer à la question 2
  2. Cliquer « Précédent »
    - expect: « question 1 sur 8 » est affiché, un seul radio est coché (« J’ai suivi quelques tutoriels »), « Suivant » est actif
  3. Cliquer Suivant
    - expect: Retour à la question 2

#### 4.5. recharger la page en cours de test repart de zéro

**File:** `tests/e2e/positionnement/rechargement.spec.ts`

**Steps:**
  1. Répondre aux questions 1 et 2, arriver à la question 3
  2. Recharger la page
    - expect: « question 1 sur 8 » est affiché, aucun radio n'est coché, « Suivant » est désactivé (comportement actuel : voir Observation 2)

#### 4.6. sans moteur d'exécution, « Essayer » échoue mais le résultat reste accessible

**File:** `tests/e2e/positionnement/moteur-indisponible.spec.ts`

**Steps:**
  1. Répondre aux cinq questions à choix, arriver à la question 6 et cliquer « Essayer »
    - expect: POST /api/v1/questionnaire/exercises/6/verifications répond 503
    - expect: L'alerte « Le moteur d’exécution est momentanément indisponible. » est visible
  2. Cliquer Suivant deux fois puis « Voir mon résultat »
    - expect: POST /api/v1/questionnaire/results répond 200 et porte un en-tête X-Learner-Id
    - expect: « Votre résultat » est visible, avec les exercices à « 0 cas sur n »

#### 4.7. l'API refuse une réponse invalide ou incomplète

**File:** `tests/e2e/positionnement/api-resultats.spec.ts`

**Steps:**
  1. POST /api/v1/questionnaire/results avec `{"choices":[{"questionId":1,"optionId":9}],"submissions":[]}`
    - expect: Réponse en échec, erreur « L’option 9 n’appartient pas à la question 1. »
  2. POST avec deux choix pour la question 1
    - expect: Réponse en échec, erreur « La question 1 a plusieurs réponses. »
  3. POST avec `{"choices":[],"submissions":[]}`
    - expect: Statut 400, erreur « La question 1 n’a pas de réponse. »

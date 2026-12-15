# Plan de test : inscription, progression anonyme et connexion

## Application Overview

Parcours compte apprenant du site Scalar (Nuxt), exploré sur les serveurs E2E de playwright.config.ts (site 127.0.0.1:4000, API 4001, admin 4002, base scalar_e2e du PostgreSQL du compose). Le formulaire est partagé (composant AccountForm) : champs « Adresse email » et « Mot de passe » (description « 8 caractères au moins. » en inscription), bouton « Créer mon compte » ou « Se connecter ». Le formulaire a `novalidate` : toute la validation vient de l'API, et le message s'affiche dans un élément role="alert". Après succès, la page suit `?redirect=` (chemin du site seulement), sinon elle va à « / ». L'en-tête affiche alors l'email du compte et un bouton « Se déconnecter » (aria-label). La progression locale vit dans localStorage (`scalar:progress:v4`), l'apprenant anonyme dans `scalar:learner:v1`. Ce dernier est envoyé en en-tête X-Learner-Id à l'inscription et à la connexion, puis effacé.

Conventions pour tous les scénarios :
- Chaque scénario part d'un contexte vierge (pas de cookies, localStorage vide). Il utilise un email unique, par exemple `e2e-<scénario>-${Date.now()}@scalar.test`, car la base persiste.
- Attendre la fin de l'hydratation avant de soumettre un formulaire, par exemple avec `goto(..., { waitUntil: 'networkidle' })` ou en attendant la réponse GET /api/v1/auth/me. Sinon le clic part en soumission HTML native (voir Observations).
- La progression anonyme passe par une leçon (POST …/lessons/:lesson/completions, enregistré côté serveur sans Piston) et non par un exercice. Une vérification d'exercice simulée par page.route n'atteint jamais le serveur, donc elle ne prouverait pas le transfert vers le compte.

## Observations (comportements surprenants, bugs possibles)

1. **Mot de passe dans l'URL avant hydratation.** Le `<form>` n'a ni `method` ni `action`, et son `@submit.prevent` n'existe qu'une fois Vue monté. Un clic sur « Créer mon compte » ou « Se connecter » avant l'hydratation (connexion lente, JS en retard) déclenche un GET natif vers `/inscription?email=…&password=…`. Le mot de passe se retrouve alors en clair dans l'URL, l'historique et les logs. Correctif simple : `method="post"` sur le formulaire. C'est ce qui a bloqué la première exploration automatique.
2. **Aucune validation côté client** (`novalidate`). Un formulaire vide ne renvoie que « Adresse email invalide. », jamais l'erreur du mot de passe : une seule erreur s'affiche à la fois.
3. **Mot de passe de 8 espaces accepté à l'inscription** (201). La règle ne compte que la longueur (8 à 128 caractères).
4. **Connexion avec un email mal formé** (`pas-un-email`) : 401 « Email ou mot de passe incorrect. ». Un email vide donne au contraire 400 « Adresse email invalide. ». C'est incohérent, mais sans risque (pas d'énumération).
5. **Email normalisé** : espaces retirés et passage en minuscules, à l'inscription comme à la connexion. L'inscription en majuscules d'un email existant donne bien 409.
6. **Message d'email déjà pris explicite** (409 « Un compte existe déjà avec cette adresse email. »). Il permet de savoir si une adresse est inscrite, alors que la connexion reste générique. C'est un choix produit à confirmer.
7. **La déconnexion laisse la progression dans le navigateur.** `scalar:progress:v4` reste dans localStorage. Après « Se déconnecter », le parcours JavaScript affiche toujours « Terminé » pour la leçon du compte précédent, et un autre utilisateur du même poste la voit.
8. **La déconnexion ne redirige pas.** Depuis /compte, on reste sur /compte, qui affiche « Connectez-vous pour gérer votre compte. » avec un lien « Se connecter ».
9. **/connexion et /inscription restent accessibles une fois connecté**, sans redirection.
10. **La marque de chapitre terminé n'est pas reprise du serveur.** En anonyme, terminer la seule leçon de « Syntaxe et nommage » enregistre `lesson:…` et `chapter:syntaxe-et-nommage` en local. Après connexion sur un navigateur vierge, la synchronisation ne remet que `lesson:…` : la clé de chapitre n'est pas reconstruite. À vérifier : effet visible sur les badges ou les certificats.
11. **/compte n'affiche aucune progression** : seulement l'email et la double authentification. La progression se voit sur /parcours/javascript (« 1 épisode sur 19 · 5 % »).
12. **Environnement** : pendant l'exploration, le conteneur scalar-postgres-1 a été supprimé par un tiers. L'API renvoyait alors 500 après environ 15 s à chaque POST /auth/register, sans message clair côté site. Le site affichait le repli « La création du compte a échoué. Réessayez. ».

## Test Scenarios

### 1. Inscription et progression anonyme

**Seed:** `tests/e2e/seed.spec.ts`

#### 1.1. un visiteur crée son compte depuis /inscription et arrive connecté sur l'accueil

**File:** `tests/e2e/compte/inscription-reussie.spec.ts`

**Steps:**
  1. Ouvrir /inscription et attendre la fin de l'hydratation
    - expect: Le titre de niveau 1 « Créer un compte » est visible
    - expect: Les champs « Adresse email » et « Mot de passe » sont visibles, ainsi que l'aide « 8 caractères au moins. »
    - expect: Le lien « Se connecter » pointe vers /connexion
  2. Saisir un email unique et le mot de passe « motdepasse123 », puis cliquer « Créer mon compte »
    - expect: POST /api/v1/auth/register répond 201
    - expect: La page va sur « / »
    - expect: L'en-tête affiche l'email du compte et le bouton « Se déconnecter » ; « Se connecter » a disparu
  3. Ouvrir /compte
    - expect: Le titre « Mon compte » et l'email du compte sont visibles
    - expect: La section « Double authentification » indique « Inactive »

#### 1.2. la leçon terminée en anonyme passe au compte à l'inscription

**File:** `tests/e2e/compte/progression-anonyme-vers-compte.spec.ts`

**Steps:**
  1. Dans un contexte vierge, ouvrir /parcours/javascript/syntaxe-et-nommage/lecon/syntaxe-et-nommage
    - expect: Le titre « Syntaxe et conventions de nommage » est visible
  2. Cliquer « Terminer la leçon et continuer »
    - expect: POST …/lessons/syntaxe-et-nommage/completions répond 200 avec un en-tête X-Learner-Id
    - expect: La page passe à /parcours/javascript/variables/lecon/variables-et-types-primitifs
    - expect: localStorage contient scalar:learner:v1 et scalar:progress:v4, avec la leçon terminée
  3. Ouvrir /inscription, s'inscrire avec un email unique
    - expect: La requête POST /auth/register porte le même X-Learner-Id
    - expect: Après l'inscription, scalar:learner:v1 a disparu du localStorage
  4. Lire GET /api/v1/learners/{id du compte}/progress (id depuis /api/v1/auth/me)
    - expect: La liste lessons contient track « javascript », chapter « syntaxe-et-nommage », lesson « syntaxe-et-nommage »
  5. Ouvrir /parcours/javascript
    - expect: « 1 épisode sur 19 » est affiché et le chapitre « Syntaxe et nommage » est marqué « Terminé »

#### 1.3. l'inscription garde l'adresse de retour ?redirect=

**File:** `tests/e2e/compte/inscription-redirect.spec.ts`

**Steps:**
  1. Ouvrir /inscription?redirect=/compte et s'inscrire avec un email unique
    - expect: La page va sur /compte et affiche l'email du compte
  2. Dans un nouveau contexte, ouvrir /inscription?redirect=//evil.example et s'inscrire
    - expect: La page va sur « / » et non vers un autre domaine

### 2. Déconnexion et connexion

**Seed:** `tests/e2e/seed.spec.ts`

#### 2.1. se déconnecter puis se reconnecter depuis /connexion retrouve la progression

**File:** `tests/e2e/compte/deconnexion-connexion.spec.ts`

**Steps:**
  1. Préparer un compte : terminer en anonyme la leçon syntaxe-et-nommage puis s'inscrire (comme le scénario précédent)
    - expect: L'en-tête affiche l'email
  2. Ouvrir /compte et cliquer le bouton « Se déconnecter » de l'en-tête
    - expect: POST /api/v1/auth/logout réussit
    - expect: L'en-tête affiche « Se connecter »
    - expect: La page reste sur /compte et affiche « Connectez-vous pour gérer votre compte. »
  3. Vider cookies et localStorage (nouvel appareil), ouvrir /connexion, saisir l'email et le mot de passe, cliquer « Se connecter »
    - expect: POST /api/v1/auth/login répond 200
    - expect: La page va sur « / » et l'en-tête affiche l'email
  4. Ouvrir /parcours/javascript
    - expect: « 1 épisode sur 19 · 5 % » est affiché : la leçon terminée avant l'inscription est retrouvée depuis le serveur

#### 2.2. la connexion suit ?redirect= et refuse un autre domaine

**File:** `tests/e2e/compte/connexion-redirect.spec.ts`

**Steps:**
  1. Ouvrir /connexion?redirect=/compte et se connecter avec un compte existant
    - expect: La page va sur /compte
  2. Se déconnecter, ouvrir /connexion?redirect=//evil.example et se connecter
    - expect: La page va sur « / »

#### 2.3. l'email est insensible à la casse à la connexion

**File:** `tests/e2e/compte/connexion-casse-email.spec.ts`

**Steps:**
  1. Se connecter avec l'email d'un compte existant écrit en majuscules
    - expect: POST /auth/login répond 200 et l'en-tête affiche l'email en minuscules

### 3. Cas d'erreur

**Seed:** `tests/e2e/seed.spec.ts`

#### 3.1. mauvais mot de passe : message générique, pas de connexion

**File:** `tests/e2e/compte/erreur-mauvais-mot-de-passe.spec.ts`

**Steps:**
  1. Sur /connexion, saisir l'email d'un compte existant et « mauvaismotdepasse », cliquer « Se connecter »
    - expect: POST /auth/login répond 401
    - expect: L'alerte (role=alert) affiche « Email ou mot de passe incorrect. »
    - expect: La page reste sur /connexion et l'en-tête affiche toujours « Se connecter »
  2. Recommencer avec un email inconnu
    - expect: Le même message « Email ou mot de passe incorrect. » s'affiche (pas d'indice sur l'existence du compte)

#### 3.2. email déjà pris à l'inscription

**File:** `tests/e2e/compte/erreur-email-deja-pris.spec.ts`

**Steps:**
  1. Créer un compte, se déconnecter (ou nouveau contexte), puis s'inscrire de nouveau avec le même email et un autre mot de passe
    - expect: POST /auth/register répond 409
    - expect: L'alerte affiche « Un compte existe déjà avec cette adresse email. »
    - expect: La page reste sur /inscription
  2. Recommencer avec le même email en majuscules
    - expect: Même réponse 409 et même message

#### 3.3. champs invalides à l'inscription

**File:** `tests/e2e/compte/erreur-champs-inscription.spec.ts`

**Steps:**
  1. Sur /inscription, cliquer « Créer mon compte » avec les deux champs vides
    - expect: POST /auth/register répond 400 (aucune validation navigateur)
    - expect: L'alerte affiche « Adresse email invalide. »
  2. Saisir « pas-un-email » et « motdepasse123 », soumettre
    - expect: L'alerte affiche « Adresse email invalide. »
  3. Saisir un email valide unique et « 1234567 » (7 caractères), soumettre
    - expect: L'alerte affiche « Le mot de passe doit contenir entre 8 et 128 caractères. »
    - expect: Aucun compte n'est créé et la page reste sur /inscription

#### 3.4. champs invalides à la connexion

**File:** `tests/e2e/compte/erreur-champs-connexion.spec.ts`

**Steps:**
  1. Sur /connexion, soumettre les deux champs vides
    - expect: POST /auth/login répond 400 et l'alerte affiche « Adresse email invalide. »
  2. Saisir « pas-un-email » et un mot de passe, soumettre
    - expect: Réponse 401 et alerte « Email ou mot de passe incorrect. » (comportement actuel, voir Observations)

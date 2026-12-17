# Backend Scalar

API REST (Express 5, Prisma, PostgreSQL) servie sous `http://localhost:8080/api/v1`
derrière Traefik. Le code des apprenants est exécuté par Piston, isolé et sans réseau.

Toutes les réponses ont la même forme : `{ "success": bool, "data": …, "error": "message" | null }`.

## Lancer

```bash
docker compose up -d                                         # depuis la racine du dépôt
curl http://localhost:8080/api/v1/health                     # {"status":"ok",…,"database":"connected"}
```

Au premier démarrage, le backend applique les migrations et charge le contenu si la base
est vide. Pour repartir d'un contenu propre (avant une démo, ou après une modification de
`src/content/`) :

```bash
docker compose exec backend npm run db:seed --workspace backend
```

Si le backend répond `502` après l'ajout d'une dépendance, l'image est périmée :

```bash
docker compose up -d --build --renew-anon-volumes backend
```

## Organisation du code

```
src/
  controllers/   une classe par ressource, qui monte ses routes (`buildRouter()`) et appelle les services
  services/      la logique ; chaque service reçoit le `PrismaClient` et interroge la base directement
  models/        types dérivés de ceux de Prisma (`Pick`, `Omit`) et leurs contrôles (JSON des cas de test)
  middlewares/   authentification, rôle admin, Premium, accès apprenant, limites de débit, en-têtes
  utils/         enveloppe des réponses, erreurs, cookie de session, Swagger
  http/          WebSocket des verdicts en direct
  database/      client Prisma, migrations au démarrage, seed, CLI
  content/       contenu du site, chargé en base par le seed
```

Pas de couche « repository » : les types des tables viennent de `@prisma/client`, les services
écrivent leurs requêtes avec Prisma. Chaque dossier expose un `index.ts` ; on importe depuis le
dossier, sauf entre fichiers d'un même dossier.

## Documentation de l'API (OpenAPI)

La spécification complète (corps, réponses, codes d'erreur) est dans
[`openapi.yaml`](openapi.yaml). Hors production, Swagger UI la sert sur
<http://localhost:8080/api/v1/docs/> (brut : `/api/v1/docs/openapi.json`, pour générer un client).

Toute route ajoutée ou retirée doit l'être aussi dans `openapi.yaml` :
`tests/unit/backend/src/utils/api-docs.test.ts` échoue sinon, dans les deux sens.

## Routes

| Méthode | Route                                                  | Rôle                                                           |
| ------- | ------------------------------------------------------ | -------------------------------------------------------------- |
| GET     | `/health`                                              | état de l'API, de la base                                      |
| GET     | `/tracks`                                              | parcours                                                       |
| GET     | `/tracks/:track`                                       | un parcours et ses chapitres                                   |
| GET     | `/tracks/:track/chapters/:chapter/lessons/:lesson`     | une leçon                                                      |
| GET     | `/tracks/:track/chapters/:chapter/exercises/:exercise` | un exercice, sans sa solution                                  |
| POST    | `…/exercises/:exercise/verifications`                  | corrige un code : verdict par cas de test                      |
| POST    | `/executions`                                          | exécute un code JavaScript ou TypeScript                       |
| GET     | `/questionnaire`                                       | questionnaire de positionnement                                |
| POST    | `/questionnaire/exercises/:questionId/verifications`   | essaie un exercice du questionnaire                            |
| POST    | `/questionnaire/results`                               | calcule le niveau, propose un parcours, enregistre le résultat |
| POST    | `/learners`                                            | crée un apprenant anonyme et renvoie son `id`                  |
| GET     | `/learners/:id/progress`                               | dernier positionnement, exercices tentés, certificats          |
| POST    | `/learners/:id/certificates`                           | délivre le certificat d'un parcours entièrement réussi         |
| GET     | `/certificates/:code`                                  | vérification publique d'un certificat                          |
| POST    | `/auth/register`                                       | crée un compte (reprend l'apprenant de `X-Learner-Id`)         |
| POST    | `/auth/login`                                          | ouvre une session (cookie)                                     |
| POST    | `/auth/logout`                                         | ferme la session et révoque tous les jetons du compte          |
| GET     | `/auth/me`                                             | le compte de la session                                        |
| POST    | `/billing/checkout`                                    | ouvre une page de paiement Stripe (`monthly` ou `yearly`)      |
| POST    | `/billing/portal`                                      | ouvre le portail Stripe : gérer ou résilier l'abonnement       |
| GET     | `/billing/subscription`                                | l'abonnement du compte, et s'il ouvre le Premium               |
| POST    | `/billing/webhook`                                     | appelé par Stripe seulement (corps brut signé)                 |
| GET     | `/admin/tracks`                                        | admin : tous les parcours, brouillons compris                  |
| POST    | `/admin/tracks`                                        | admin : crée un parcours (en brouillon)                        |
| GET     | `/admin/tracks/:trackId`                               | admin : un parcours                                            |
| PATCH   | `/admin/tracks/:trackId`                               | admin : modifie ou publie un parcours                          |
| DELETE  | `/admin/tracks/:trackId`                               | admin : supprime un parcours jamais publié et vide             |
| GET     | `/admin/tracks/:trackId/chapters`                      | admin : ses chapitres, brouillons compris                      |
| POST    | `/admin/tracks/:trackId/chapters`                      | admin : crée un chapitre (en brouillon)                        |
| GET     | `/admin/tracks/:trackId/chapters/:chapterId`           | admin : un chapitre                                            |
| PATCH   | `/admin/tracks/:trackId/chapters/:chapterId`           | admin : modifie, change de niveau ou publie un chapitre        |
| DELETE  | `/admin/tracks/:trackId/chapters/:chapterId`           | admin : supprime un chapitre jamais publié et vide             |
| GET     | `/admin/chapters/:chapterId/lessons`                   | admin : ses leçons, brouillons compris                         |
| POST    | `/admin/chapters/:chapterId/lessons`                   | admin : crée une leçon (en brouillon)                          |
| GET     | `/admin/lessons/:lessonId`                             | admin : une leçon                                              |
| PATCH   | `/admin/lessons/:lessonId`                             | admin : modifie ou publie une leçon                            |
| DELETE  | `/admin/lessons/:lessonId`                             | admin : supprime une leçon jamais publiée                      |
| GET     | `/admin/chapters/:chapterId/exercises`                 | admin : ses exercices, avec solution et cas cachés             |
| POST    | `/admin/chapters/:chapterId/exercises`                 | admin : crée un exercice (en brouillon) et ses cas de test     |
| POST    | `/admin/chapters/:chapterId/exercises/generate`        | admin : l'IA rédige un brouillon, sa solution est vérifiée     |
| GET     | `/admin/exercises/:exerciseId`                         | admin : un exercice                                            |
| PATCH   | `/admin/exercises/:exerciseId`                         | admin : modifie ou publie un exercice                          |
| DELETE  | `/admin/exercises/:exerciseId`                         | admin : supprime un exercice jamais publié                     |
| POST    | `/admin/exercises/:exerciseId/solution-check`          | admin : passe la solution dans ses cas de test                 |
| POST    | `/admin/exercises/:exerciseId/verifications`           | admin : essaie un code comme un apprenant, rien d'enregistré   |
| GET     | `/admin/users?email=&subscription=`                    | admin : comptes inscrits, leur abonnement, recherche et filtre |
| GET     | `/admin/metrics`                                       | admin : métriques globales du tableau de bord                  |

Les sept routes `POST` qui exécutent du code partagent une limite : `EXECUTION_RATE_LIMIT`
requêtes par minute et par adresse IP (30 par défaut), puis `429` avec `Retry-After`.
`POST /learners` a son propre compteur : `LEARNER_CREATION_RATE_LIMIT` (10 par défaut).

### Exercices générés par l'IA

`POST /admin/chapters/:chapterId/exercises/generate` avec `{ "topic": "…", "level"?: "…" }` :
le modèle choisi dans l'onglet **Paramètres** du backoffice (par défaut : OpenRouter,
`meta/muse-ember-1.1:free`, gratuit ; ou Claude) rédige consigne, code de départ, solution,
indices et cas de test. Fournisseur et modèle sont relus à chaque génération ; avant tout
enregistrement, `AI_PROVIDER` et `AI_MODEL` donnent les valeurs par défaut. Le backend revalide cette sortie avec les règles d'une saisie admin,
l'enregistre en **brouillon** marqué `generatedByAi`, puis vérifie aussitôt la solution avec le
moteur (`solutionCheck`, `null` si Piston est injoignable). Rien n'est publié sans l'admin.

Les clés `OPENROUTER_API_KEY` et `ANTHROPIC_API_KEY` sont facultatives et ne quittent jamais le
backend ; elles ne se règlent pas depuis le backoffice. Sans celle du fournisseur choisi, hors
production, un faux générateur rend un exercice d'exemple fixe (gratuit, hors ligne : utile pour
essayer l'admin ou faire la démo sans réseau) ; en production, la route répond `503`. Une sortie inexploitable donne `502`.

Une vérification ou un questionnaire envoyé avec l'en-tête `X-Learner-Id: <id>` est
enregistré pour cet apprenant ; sans l'en-tête, il l'est pour le compte connecté, sinon pour
personne.

### Compte

La session tient dans deux cookies `HttpOnly` (illisibles par le JavaScript de la page, donc
pas volés par un XSS) et `SameSite=Strict` (jamais envoyés depuis un autre site, donc pas de
CSRF). Mot de passe haché avec argon2id.

- `scalar_access` : jeton d'accès, un JWT valable 15 minutes.
- `scalar_refresh` : jeton de rafraîchissement, aléatoire et opaque, valable 7 jours depuis la
  connexion, sans prolongation. La base n'en garde que l'empreinte SHA-256 (table
  `refresh_tokens`).

Quand le jeton d'accès a expiré, le serveur en pose un nouveau grâce au jeton de
rafraîchissement, dans la même requête : le site n'a rien à faire. `POST /auth/logout`
incrémente `tokenVersion` et supprime les jetons de rafraîchissement du compte : tous ses
appareils sont déconnectés.

`POST /auth/register` avec `X-Learner-Id` donne un email et un mot de passe à cet apprenant
anonyme : même identifiant, progression, positionnement et certificats conservés.

Un apprenant anonyme reste accessible par son seul identifiant. Une fois inscrit, ses routes
(`/learners/:id/…`, `X-Learner-Id`) exigent sa session : `401` sans session, `403` avec
celle d'un autre compte.

Connexions et inscriptions ratées, sur 15 minutes, puis `429` (une réussite ne compte pas) :
trois compteurs qui s'appliquent ensemble.

| Variable                      | Compte les échecs                           | Défaut | Contre                              |
| ----------------------------- | ------------------------------------------- | ------ | ----------------------------------- |
| `AUTH_ATTEMPTS_LIMIT`         | d'une adresse IP sur un email               | 10     | l'essai de mots de passe            |
| `AUTH_IP_ATTEMPTS_LIMIT`      | d'une adresse IP, tous emails confondus     | 30     | le _password spraying_              |
| `AUTH_ACCOUNT_ATTEMPTS_LIMIT` | sur un email, toutes adresses IP confondues | 20     | une attaque depuis de nombreuses IP |

Le compteur par email permet à un attaquant de bloquer un compte visé pendant 15 minutes au
plus : c'est le prix d'une protection contre une attaque distribuée.

Variables : `JWT_SECRET` (obligatoire, 32 caractères au moins), `AUTH_COOKIE_SECURE`
(`true` par défaut ; `false` pour un site servi en http, comme le compose).

Un certificat n'est délivré (`201`) que si tous les exercices publiés du parcours sont réussis,
et à un compte Premium, sauf dans une formation dont tous les chapitres sont gratuits (`403`
sinon). Redemandé, il est renvoyé tel quel (`200`) : le nom affiché est figé.

### Administration

Toute route `/admin/*` exige la session d'un compte `admin` : `401` sans session, `403` pour
un apprenant. L'API ne donne jamais ce rôle ; on promeut un compte déjà inscrit :

```bash
docker compose exec backend npm run admin:promote --workspace backend -- admin@scalar.local
```

Les routes admin désignent parcours, chapitres, leçons et exercices par leur `id` (le slug peut changer tant que
le contenu n'est pas publié). Règles :

- création toujours en brouillon, placée à la fin (des parcours, ou du niveau du chapitre) ;
- un chapitre qui change de niveau passe à la fin de son nouveau niveau ;
- `"status": "published"` date la première publication ; dès lors le slug est figé (`409`)
  et la suppression interdite (`409` : on archive) ;
- suppression refusée tant que du contenu, un certificat ou un positionnement en dépend
  (`409`) ;
- champ invalide ou inconnu : `400` qui le nomme ; slug déjà pris : `409`.

Leçons, en plus de ces règles :

- `body` est le cours en Markdown ; une leçon publiée reste modifiable (titre, résumé, cours) ;
- `lastReviewedAt` est posée à la création, puis chaque fois que `body` change ; renvoyer le
  même cours, ou changer seulement le titre ou le résumé, ne la change pas. Elle ne s'envoie
  pas (`400`), pas plus que `position` ;
- une leçon se crée toujours à la fin de son chapitre ; un chapitre qui a encore une leçon ne
  se supprime pas (`409`).

Exercices, en plus de ces règles :

- `testCases` fait partie de l'exercice : la liste envoyée remplace toute la liste, son ordre
  donne les positions ;
- changer `functionName`, `starterCode`, `solutionCode` ou `testCases` remet
  `solutionCheckStatus` à `not_checked` ; renvoyer les mêmes valeurs ne change rien ;
- ces champs sont figés tant que l'exercice est publié (`409`) : on le repasse en brouillon
  d'abord, le titre, la consigne et les indices restent modifiables ;
- `POST …/solution-check` répond `200` avec `passed` et le détail par cas, cas cachés compris,
  et enregistre `passed` ou `failed` ; `409` sans cas de test, `503` si le moteur est
  indisponible (statut inchangé) ;
- `POST …/verifications` avec `{ "code" }` essaie un exercice comme l'apprenant, brouillon
  compris : même verdict que la route publique (cas cachés masqués), rien n'est enregistré ;
  `400` sur un code vide ou un TypeScript illisible, `409` sans cas de test ;
- publication refusée (`409`) tant que le statut n'est pas `passed` ;
- un parcours sans `programmingLanguage` ne peut pas avoir d'exercice (`409`).

`npm run db:seed` remplace tout le contenu, modifications de l'admin comprises.

### Verdict en temps réel (WebSocket)

`ws://…/api/v1/ws` corrige un exercice comme `POST …/verifications`, mais pousse le verdict étape
par étape. Le client envoie, autant de fois qu'il veut sur la même connexion :

```json
{
  "type": "verify",
  "track": "javascript",
  "chapter": "variables",
  "exercise": "aire-rectangle",
  "code": "function area(w, h) { return w * h }",
  "learnerId": "facultatif"
}
```

Le serveur répond, dans l'ordre : `{ "type": "received" }`, `{ "type": "running" }` (juste avant
l'appel à Piston), un `{ "type": "check", "index", "total", "check" }` par vérification, puis
`{ "type": "verdict", "result" }`, le même objet que la route HTTP. Un refus arrive à la place sous
la forme `{ "type": "error", "status", "error" }`, avec les statuts de la route HTTP : `400`, `401`,
`403` (accès, Premium), `404`, `429`, `503`, et `409` si une vérification tourne déjà sur la
connexion. La connexion reste ouverte après une erreur.

Les règles sont celles de la route HTTP : session lue dans le cookie de la poignée de main,
apprenant dans `learnerId` (un navigateur ne peut pas ajouter `X-Learner-Id` à un WebSocket),
verrou Premium, enregistrement de la progression, `EXECUTION_RATE_LIMIT` par minute et par IP
(compteur à part de celui du HTTP). Piston rend tous les cas d'un coup : les `check` arrivent à la
suite, juste après l'exécution, pas pendant. Le front peut s'en passer : la route HTTP reste le
repli. En dev, Vite sert le HTTP ; le plugin `scalar-realtime` de `vite.config.ts` lui passe les
poignées de main de `/api/v1/ws`.

Essai depuis la console du navigateur, sur `http://localhost:8080` :

```js
const ws = new WebSocket('ws://localhost:8080/api/v1/ws')
ws.onmessage = (e) => console.log(JSON.parse(e.data))
ws.onopen = () =>
  ws.send(
    JSON.stringify({
      type: 'verify',
      track: 'javascript',
      chapter: 'variables',
      exercise: 'aire-rectangle',
      code: 'function area(w, h) { return w * h }',
    }),
  )
```

### Parcours adapté et badges

`GET /learners/:id/progress` ajoute `path` et `badges`, calculés à chaque lecture (sans table).

- `path` suit le parcours du dernier positionnement (sinon celui de la dernière tentative).
  Les chapitres sous le niveau trouvé sont `acquired` : un intermédiaire a déjà les chapitres
  débutants, un avancé aussi les intermédiaires, jamais l'écosystème. Ils sont affichés comme
  connus et sautés par le conseil, mais ne valent pas pour le certificat.
- `path.nextExercise` est le premier exercice non réussi hors des chapitres acquis. Il est
  conseillé même dans un chapitre Premium, avec `free: false` : le front y montre l'offre.
- `badges` : premier exercice réussi, chapitre terminé, parcours terminé, datés de la réussite
  qui les a débloqués. Une réussite n'étant jamais effacée, un badge ne se perd pas.

### Premium (Stripe, mode test)

Les chapitres de niveau débutant et intermédiaire sont ouverts à tous ; ceux de niveau avancé et
écosystème sont réservés au Premium (`PREMIUM_CHAPTER_LEVELS`, dans `src/constants.ts`).
Dans ces chapitres, leçons, exercices et vérifications répondent `403` sans Premium ; `GET /tracks/:track`
l'annonce par `free` sur chaque chapitre. Le certificat est lui aussi réservé au Premium, sauf
dans une formation sans aucun chapitre Premium. Est
Premium un compte dont l'abonnement est `active` et dont la période n'est pas finie, ou un
admin. Un impayé (`past_due`) reverrouille aussitôt, sans délai de grâce.

Le paiement passe par Stripe Checkout : `POST /billing/checkout` renvoie l'URL où envoyer le
navigateur, puis Stripe revient sur `FRONTEND_URL/premium?checkout=success`. Le Premium
s'ouvre au webhook (`customer.subscription.created`, `.updated`, `.deleted`). Le backend vérifie
sa signature, puis relit l'abonnement chez Stripe. Un événement rejoué, ou arrivé dans le
désordre, recopie donc le même état : le webhook est idempotent sans mémoriser les événements.
Un compte a un seul abonnement (table `subscription`) ; le suivant remplace le précédent.

Sans les quatre variables `STRIPE_*`, les routes de paiement et le webhook répondent `503` ;
le verrou s'applique toujours. Mise en route, en mode test :

1. Sur le tableau de bord Stripe (mode test), créer un produit « Premium » avec deux prix
   récurrents, mensuel et annuel. Noter leurs `price_…`.
2. Dans `.env.local` à la racine (ou `backend/.env` hors Docker) : `STRIPE_SECRET_KEY`
   (`sk_test_…`), `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_YEARLY`.
3. Faire suivre les webhooks au backend local avec la CLI Stripe, puis copier le secret
   `whsec_…` qu'elle affiche dans `STRIPE_WEBHOOK_SECRET`. Depuis la CLI 1.55, `--events` est
   obligatoire :

   ```bash
   stripe listen --forward-to localhost:8080/api/v1/billing/webhook \
     --events customer.subscription.created,customer.subscription.updated,customer.subscription.deleted
   ```

4. Redémarrer le backend. Payer avec la carte de test `4242 4242 4242 4242` (date future,
   CVC au choix). La résiliation se fait depuis le portail (`POST /billing/portal`).

## Démonstration

`demo/scenario.http` rejoue l'API dans l'ordre de la démo : contenu, correction d'un
exercice, isolation du moteur, questionnaire, erreurs, progression d'un apprenant, certificat,
compte, administration. Il s'ouvre avec l'extension VS Code « REST Client » (« Send Request »
au-dessus de chaque requête) : les requêtes 18 à 39 et 67 à 81 réutilisent l'apprenant créé
en 17. Avant la requête 41, promouvoir le compte admin (commande de la section
Administration). Les requêtes 82 à 86 montrent le tableau de bord et les comptes, en admin.
Les requêtes 22 et 25 à 28 montrent le verrou Premium. Les requêtes 67 à 81
font payer Ada (section Premium : `stripe listen` doit tourner), puis terminer le parcours et
obtenir son certificat.

Limitation de débit, en une commande (30 fois `200`, puis `429`) :

```bash
for i in $(seq 1 31); do
  curl -s -o /dev/null -w '%{http_code} ' -X POST http://localhost:8080/api/v1/executions \
    -H 'content-type: application/json' -d '{"code":"1"}'
done
```

Ce scénario est une vérification manuelle. Les mêmes comportements sont vérifiés
automatiquement par les tests (`npm test --workspace backend`, voir `tests/README.md`).

# Scalar

Plateforme d'apprentissage du développement web.

Un test de niveau à l'inscription situe l'apprenant, un parcours lui est
attribué en conséquence, ses exercices sont validés par l'exécution réelle de
son code dans un environnement isolé, et un parcours achevé donne lieu à une
certification vérifiable.

## État

Le monorepo tourne sous `docker compose`. L'API couvre le parcours de
l'apprenant de bout en bout, et le back-office permet d'écrire et de publier le
contenu.

Ce qui existe aujourd'hui côté apprenant :

- **Parcours** (`/parcours`) : JavaScript et TypeScript, en chapitres et
  exercices numérotés, avec énoncé, cas de test, indices et exécution du code ;
- **Connaissance** (`/connaissance`) : des cours par langage (Débutant,
  Intermédiaire, Avancé, Écosystème) et des cours communs (Conception), reliés
  aux chapitres dans les deux sens ;
- un bac à sable `/exercices` où l'on colle un script Node.js ;
- `POST /api/v1/executions`, qui valide la soumission, retire les types d'un
  code TypeScript, puis la délègue au moteur ;
- la correction automatique d'un exercice (`POST …/verifications`) : un verdict
  par cas de test, les valeurs attendues ne quittant jamais le serveur ;
- l'exécution isolée par [Piston](https://github.com/engineer-man/piston), avec
  réseau coupé, plafond de durée et plafond de sortie ;
- un apprenant anonyme, puis un compte (inscription, connexion, cookie
  HttpOnly) qui reprend sa progression ;
- le questionnaire de positionnement et la progression, enregistrés en base ;
- un certificat délivré à la fin d'un parcours, vérifiable publiquement par son
  code ;
- des limites de débit sur les exécutions, la création d'apprenants et les
  essais de connexion.

Côté back-office (`/admin`, réservé au rôle admin) : parcours, chapitres,
exercices et cas de test en brouillon, vérification de la solution par le
moteur, puis publication (refusée tant que la solution n'est pas vérifiée).

Les routes, la démo pas à pas et les règles métier sont détaillées dans
`backend/README.md` et `backend/demo/scenario.http`.

Ce qui n'existe pas encore : vérification des types TypeScript, édition des
leçons depuis le back-office, double authentification. Le frontend apprenant
n'est pas encore branché sur les comptes, la progression et les certificats :
sa progression vit toujours dans le navigateur.

Architecture : un monorepo npm workspaces réunissant une API Node/Express sur
PostgreSQL, un exécuteur de code conteneurisé et isolé, et un frontend Nuxt,
servis sous une origine unique derrière un reverse proxy.

## Documents

- `Scalar_Presentation.docx` — présentation du produit

## Démarrage

```bash
docker compose up -d      # frontend, admin, backend, postgres, traefik et piston
```

Le produit est accessible sur :

- Frontend : http://localhost:8080/
- Admin : http://localhost:8080/admin
- API Backend : http://localhost:8080/api/v1
- Santé : http://localhost:8080/api/v1/health

Pour se connecter à l'admin en local, définir `ADMIN_EMAIL` et `ADMIN_PASSWORD`
dans un fichier `.env.local` à la racine (ignoré par git) : le backend crée ce
compte admin, ou le remet à niveau, à chaque démarrage, jamais en production.

Plus rapide au quotidien, sans construire d'image :

```bash
npm run dev               # postgres et piston sous Docker, le reste sur l'hôte
```

Les conteneurs `traefik`, `frontend`, `admin` et `backend` sont arrêtés pour
libérer leurs ports. Le site est sur http://localhost:3000/, l'admin sur
http://localhost:3002/admin/ et l'API sur http://localhost:3001/api/v1. La
configuration du backend est lue dans `backend/.env`, créé depuis
`backend/.env.example` s'il manque : le compte admin local s'y définit aussi.

Au premier démarrage, le service `piston-setup` installe le runtime Node dans le
moteur d'exécution : la première exécution n'est possible qu'une fois ce service
terminé (voir « Moteur d'exécution »).

## Base de données

Le backend applique les migrations au démarrage, puis charge le contenu
(parcours, chapitres, exercices, cours) si la base est vide : `docker compose up`
suffit sur un dépôt fraîchement cloné.

Le contenu est rédigé dans le dépôt, dans `backend/src/content/*.ts`.
Après l'avoir modifié :

```bash
npm run db:seed --workspace backend   # remplace tout le contenu de la base
```

Le seed vérifie d'abord chaque exercice (la solution passe ses cas, le code de
départ non) et n'écrit rien si l'un d'eux est incohérent.

Le backend n'a pas de mode sans base : ses services interrogent PostgreSQL
directement, par Prisma. Le schéma, ses règles de nommage et ses contraintes sont
décrits dans `backend/prisma/schema.prisma` et
`backend/prisma/migrations/20261018014232_init/migration.sql`.

> **Après l'ajout d'une dépendance npm**, un `npm install` sur la machine ne
> suffit pas : les conteneurs montent `/app/node_modules` en volume anonyme figé
> à la construction de l'image. Le service redémarre alors en
> `ERR_MODULE_NOT_FOUND` et Traefik répond `502`. Reconstruire en renouvelant ce
> volume :
>
> ```bash
> docker compose up -d --build --renew-anon-volumes backend
> ```

## Moteur d'exécution

Le code soumis par un utilisateur est exécuté par Piston, déclaré comme service
dans `compose.yaml`. Rien ne s'installe sur la machine. Le moteur n'est
joignable que depuis le réseau du compose : Traefik ne l'expose pas, et le
navigateur ne l'appelle jamais.

**L'image Piston n'embarque aucun langage.** Le service `piston-setup`
(`piston/setup.sh`) installe le runtime Node à chaque `docker compose up` s'il
manque ; le volume `piston-packages` le conserve ensuite, y compris après un
`docker compose down`.

Si `piston-setup` échoue (`docker compose logs piston-setup`), l'installation se
fait à la main :

```bash
# 1. Lister les paquets disponibles. Attention : le paquet s'appelle « node »,
#    pas « javascript ».
curl http://127.0.0.1:2000/api/v2/packages

# 2. Installer la version déclarée dans compose.yaml (PISTON_NODE_VERSION)
curl -X POST http://127.0.0.1:2000/api/v2/packages \
  -H 'Content-Type: application/json' \
  -d '{"language":"node","version":"20.11.1"}'

# 3. Vérifier que le runtime est exposé
curl http://127.0.0.1:2000/api/v2/runtimes
```

L'étape 3 doit renvoyer une entrée dont le `language` est **`javascript`** :
c'est sous ce nom, et non `node`, que le runtime est ensuite adressable — le
backend l'appelle ainsi. Tant que la liste est vide, toute soumission échoue, et
le backend le signale par un avertissement à son démarrage.

La version installée doit être **exactement** celle que porte
`PISTON_NODE_VERSION` dans `compose.yaml` : Piston refuse en `400` une version
qu'il ne connaît pas, sans rapport apparent avec le code soumis.

De même, `PISTON_RUN_TIMEOUT` et `PISTON_RUN_CPU_TIME` dans `compose.yaml`
doivent rester alignés sur les limites que le backend demande
(`RUN_TIMEOUT_MS` dans `backend/src/constants.ts`) : Piston
refuse en `400` toute limite supérieure à sa propre configuration, il ne la
rabote pas.

### Pré-requis de l'hôte

Piston isole les exécutions avec `isolate`, qui exige du noyau **cgroup v2
actif et cgroup v1 désactivé** — c'est pourquoi le service est déclaré
`privileged`. Sous Windows, WSL 2.5.1 et au-delà satisfont ce pré-requis par
défaut (`wsl --version` pour le vérifier). Sur une version antérieure, ajouter
dans `%USERPROFILE%\.wslconfig` puis `wsl --shutdown` :

```ini
[wsl2]
kernelCommandLine = cgroup_no_v1=all systemd.unified_cgroup_hierarchy=1
```

`privileged: true` rend ce conteneur équivalent-root sur l'hôte. C'est `isolate`
qui fait bac à sable, pas Docker : le service ne partage aucun volume avec
PostgreSQL et son port n'est lié qu'à la boucle locale. À réexaminer avant toute
mise en ligne.

## Tests

Les trois vérifications tournent sur tous les espaces (`frontend`, `admin`,
`backend`, `packages/*`) depuis la racine, et ce sont exactement celles que la
CI lance :

```bash
npm run lint        # eslint (frontend, admin, backend)
npm run typecheck   # tsc, ou nuxt typecheck côté frontend et admin
npm run test        # vitest dans chaque espace qui a des tests
```

`.github/workflows/ci.yml` les rejoue sur chaque pull request et chaque push vers
`main` ou `dev`, avec un PostgreSQL de service pour les tests sur base, puis
construit les trois images de production et les analyse avec Trivy.

Un espace à la fois, quand seul celui-là a bougé :

```bash
npm run test --workspace backend
npm run typecheck --workspace backend
```

Les tests de bout en bout (Playwright, `tests/e2e/`) sont à part, hors CI :

```bash
docker compose up -d postgres
npx playwright install chromium   # une seule fois
npm run test:e2e
```

Ils démarrent eux-mêmes backend, site et backoffice en mode dev sur les ports
4000 à 4002, sur la base `scalar_e2e`. Le site sert le backoffice sous `/admin/`
et l'API sous `/api/v1`, sur la même origine. Piston y est simulé.

Tous les tests sont rangés dans `tests/` (`unit/` et `integration/`). Ceux
d'intégration tournent sur une vraie base PostgreSQL, celle du compose
(`docker compose up -d postgres`) : voir `tests/README.md`. L'exécution réelle
par Piston n'est pas testée automatiquement ; elle se vérifie à la main, pile
démarrée :

```bash
curl -X POST http://localhost:8080/api/v1/executions \
  -H 'Content-Type: application/json' \
  -d '{"code":"console.log(2 + 3)"}'
```

## Déploiement

La production tourne sur un VPS en **Docker Swarm**, derrière **Nginx** :
https://scalar.changrui.fr. Chaque version est un tag Git `v*` ; le workflow
`.github/workflows/release.yml` la teste, la publie puis la déploie.

```
tag v1.2.0 → CI → images ghcr.io:v1.2.0 → approbation → SSH → docker stack deploy → test de fumée
```

| Fichier             | Rôle                                                                                                     |
| ------------------- | -------------------------------------------------------------------------------------------------------- |
| `compose.prod.yaml` | stack Swarm : Nginx, site, backoffice et backend (2 copies chacun)                                       |
| `deploy/infra.yaml` | PostgreSQL, Piston, Umami et GlitchTip, hors Swarm (Piston exige `privileged`)                           |
| `deploy/nginx.conf` | `/api/v1` → backend, `/admin` → backoffice, le reste → site ; `umami.<domaine>` et `glitchtip.<domaine>` |
| `deploy/smoke.sh`   | vérifie un déploiement : `sh deploy/smoke.sh <domaine>`                                                  |
| `deploy/README.md`  | détail des commandes du serveur et des secrets GitHub                                                    |

### Publier une version

1. **Fusionner dans `main` par pull request.** La protection de branche exige
   une CI verte (`quality`, `docker (frontend)`, `docker (admin)`,
   `docker (backend)`).
2. **Poser le tag sur `main`** :
   ```bash
   git checkout main && git pull
   git tag -a v1.2.0 -m "Description de la version"
   git push origin v1.2.0
   ```
   Numérotation : `v1.2.1` pour une correction, `v1.3.0` pour une
   fonctionnalité, `v2.0.0` pour un changement incompatible.
3. **Suivre le workflow** dans l'onglet _Actions_ → _Release_ : le tag doit
   pointer sur un commit de `main`, puis la CI repasse et les trois images
   partent sur `ghcr.io/changrui-zhang/scalar/<app>:v1.2.0`.
4. **Approuver le déploiement** : _Review deployments_ → cocher `production` →
   _Approve and deploy_.
5. **Laisser Swarm mettre à jour** : chaque copie est remplacée l'une après
   l'autre, la nouvelle démarrant avant l'arrêt de l'ancienne. Le site reste en
   ligne. Si une nouvelle copie ne démarre pas, Swarm revient seul à la version
   précédente et le workflow échoue.
6. **Vérifier** : le workflow lance `deploy/smoke.sh` (HTTPS, API et base,
   site, backoffice, Swagger caché, exécution par Piston, HSTS) et résume la
   version déployée.

### Revenir à une version précédente

- Relancer le workflow _Release_ du tag précédent (_Re-run all jobs_) : son
  image et son secret existent toujours.
- Ou, sur le serveur, pour un seul service :
  `docker service rollback scalar_backend`.

### Mettre en place un nouveau serveur

Une seule fois, en root, sur un Ubuntu avec Docker, ports 80 et 443 libres et
des enregistrements DNS `A` du domaine, de `umami.<domaine>` et de
`glitchtip.<domaine>` vers le serveur :

1. **Swarm et réseau partagé**, sur une plage d'adresses à part (la plage par
   défaut de Swarm peut déjà être prise par les réseaux de Docker) :
   ```bash
   docker swarm init --advertise-addr <IP> --default-addr-pool 10.20.0.0/16
   docker network create --driver overlay --attachable scalar
   ```
2. **Compte de déploiement**, réservé à GitHub Actions (groupe `docker`, clé
   SSH dédiée) :
   ```bash
   adduser --disabled-password --gecos '' deploy
   usermod -aG docker deploy
   install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
   echo '<clé publique>' >> /home/deploy/.ssh/authorized_keys
   chown deploy:deploy /home/deploy/.ssh/authorized_keys
   ```
3. **Certificat HTTPS** :
   ```bash
   apt install -y certbot && mkdir -p /var/www/certbot
   certbot certonly --standalone -d <domaine> -d umami.<domaine> \
     -d glitchtip.<domaine> -m <email> --agree-tos -n
   ```
4. **GitHub** (_Settings → Environments → production_) : approbation
   obligatoire, tags `v*` seulement, variables `SSH_HOST`, `SSH_USER`,
   `DOMAIN`, secrets `SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS`, `POSTGRES_PASSWORD`,
   `JWT_SECRET`, `UMAMI_APP_SECRET`, `GLITCHTIP_SECRET_KEY` (et, facultatifs, les clés Stripe, `OPENROUTER_API_KEY` et `ANTHROPIC_API_KEY`) :
   voir `deploy/README.md`.
5. **Premier tag**, puis, une fois le site en ligne, renouvellement du
   certificat à travers Nginx :
   ```bash
   certbot reconfigure --cert-name <domaine> --webroot -w /var/www/certbot \
     --deploy-hook 'docker exec $(docker ps -q -f name=scalar_nginx) nginx -s reload'
   ```
6. **Comptes des outils** : Umami (`https://umami.<domaine>`) s'ouvre avec
   `admin` / `umami`, à changer à la première connexion ; GlitchTip
   (`https://glitchtip.<domaine>`) n'accepte pas d'inscription, le premier
   compte se crée sur le serveur :
   `docker compose -f ~/scalar/deploy/infra.yaml exec glitchtip ./manage.py createsuperuser`.

### Sur le serveur

```bash
docker service ls                        # copies et version de chaque service
docker service ps scalar_backend         # historique des mises à jour
docker service logs -f scalar_backend
docker compose -f ~/scalar/deploy/infra.yaml ps
```

# Déploiement (Docker Swarm)

```
tag v1.2.0 → CI → images ghcr.io:v1.2.0 → approbation → SSH → docker stack deploy → test de fumée
```

| Fichier                         | Rôle                                                                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `compose.prod.yaml`             | stack Swarm : Nginx, site, backoffice, backend (2 copies chacun, rolling update, rollback automatique)                   |
| `deploy/infra.yaml`             | hors Swarm : PostgreSQL et Piston (Piston exige `privileged`, que Swarm ignore), Umami et GlitchTip                      |
| `deploy/nginx.conf`             | reverse proxy : `/api/v1` → backend, `/admin` → backoffice, le reste → site ; `umami.<domaine>` et `glitchtip.<domaine>` |
| `deploy/smoke.sh`               | vérifie un déploiement : `sh deploy/smoke.sh <domaine>`                                                                  |
| `.github/workflows/release.yml` | publie et déploie à chaque tag `v*`                                                                                      |

## 1. Préparer le serveur (une seule fois)

Ubuntu 24.04 avec Docker, ports 80 et 443 libres, des enregistrements DNS `A` du domaine, de `umami.<domaine>` et de `glitchtip.<domaine>` vers le serveur.

```bash
# Swarm, sur une plage d'adresses à part : celle par défaut peut déjà être prise par docker0
docker swarm init --advertise-addr <IP-du-serveur> --default-addr-pool 10.20.0.0/16

# Compte utilisé par GitHub Actions
adduser --disabled-password --gecos '' deploy
usermod -aG docker deploy
mkdir -p /home/deploy/.ssh
echo '<clé publique de déploiement>' >> /home/deploy/.ssh/authorized_keys
chown -R deploy:deploy /home/deploy/.ssh && chmod 700 /home/deploy/.ssh

# Certificat HTTPS (Nginx ne le demande pas lui-même)
apt install -y certbot
mkdir -p /var/www/certbot
certbot certonly --standalone -d <domaine> -d umami.<domaine> -d glitchtip.<domaine> -m <email> --agree-tos -n
```

Après le premier déploiement, faire renouveler le certificat à travers Nginx, sans l'arrêter :

```bash
certbot reconfigure --cert-name <domaine> --webroot -w /var/www/certbot \
  --deploy-hook 'docker exec $(docker ps -q -f name=scalar_nginx) nginx -s reload'
```

Un certificat déjà émis pour le seul domaine s'étend aux sous-domaines à travers Nginx, sans l'arrêter :
`certbot certonly --webroot -w /var/www/certbot --expand --cert-name <domaine> -d <domaine> -d umami.<domaine> -d glitchtip.<domaine>`.
Nginx ne démarre pas tant que le certificat ne couvre pas les trois noms.

Comptes des outils, après le premier déploiement :

- Umami (`https://umami.<domaine>`) : `admin` / `umami`, mot de passe à changer à la première connexion.
- GlitchTip (`https://glitchtip.<domaine>`) : inscription fermée, premier compte créé sur le serveur :
  `docker compose -f ~/scalar/deploy/infra.yaml exec glitchtip ./manage.py createsuperuser`

## 2. Configurer GitHub

Settings → Environments → `production` : approbation obligatoire, tags `v*` seulement.

| Type                | Nom                                                                                                                                    | Valeur                                                                        |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Variable            | `SSH_HOST`                                                                                                                             | IP du serveur                                                                 |
| Variable            | `SSH_USER`                                                                                                                             | `deploy`                                                                      |
| Variable            | `DOMAIN`                                                                                                                               | domaine du site, sans `https://`                                              |
| Secret              | `SSH_PRIVATE_KEY`                                                                                                                      | clé privée de déploiement                                                     |
| Secret              | `SSH_KNOWN_HOSTS`                                                                                                                      | sortie de `ssh-keyscan <IP-du-serveur>`                                       |
| Secret              | `POSTGRES_PASSWORD`                                                                                                                    | `openssl rand -hex 32` (hexadécimal : placé tel quel dans l'URL de connexion) |
| Secret              | `JWT_SECRET`                                                                                                                           | `openssl rand -hex 32`                                                        |
| Secret              | `UMAMI_APP_SECRET`                                                                                                                     | `openssl rand -hex 32`                                                        |
| Secret              | `GLITCHTIP_SECRET_KEY`                                                                                                                 | `openssl rand -hex 32`                                                        |
| Secret (facultatif) | `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_YEARLY` | vides : génération par IA et paiement répondent 503                           |
| Secret (facultatif) | `GLITCHTIP_DSN`                                                                                                                        | DSN du projet GlitchTip du backend ; vide : erreurs seulement journalisées    |

Les paquets ghcr.io restent privés : le serveur s'y connecte à chaque déploiement avec le jeton du workflow.

## 3. Publier une version

```bash
git checkout main && git pull
git tag v1.2.0 && git push origin v1.2.0
```

Swarm remplace les copies une par une (`start-first`) : le site reste en ligne. Si une nouvelle copie ne
démarre pas, Swarm revient seul à la version précédente et le workflow échoue.

## 4. Commandes utiles sur le serveur

```bash
docker service ls                          # copies et versions
docker service ps scalar_backend           # historique des tâches
docker service logs -f scalar_backend
docker service rollback scalar_backend     # retour manuel à la version précédente
docker compose -f ~/scalar/deploy/infra.yaml ps
```

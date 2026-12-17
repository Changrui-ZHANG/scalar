# Tests

Chaque sous-dossier reproduit l'arborescence du projet, limitée à ce que ce type de test couvre :
le test de `backend/src/services/track.service.ts` est dans `integration/backend/src/services/`.

- `unit/` : tests **unitaires**, sans base ni réseau (backend, admin, frontend, `packages/shared`, `packages/ui`) :
  calculs, analyse des requêtes, jetons, hachage, générateurs d'IA.
- `integration/` : tests d'**intégration** du backend sur PostgreSQL, lancés un par un car ils
  partagent la base de test. Les services interrogent Prisma directement : tout test qui lit
  ou écrit des données est ici. Seul Piston y est simulé.
- `fixtures/` : helpers partagés par les deux (jeux de données, faux hacheur, base de test).

Un test sur base appelle `useTestDatabase()` (migre la base de test, ferme la connexion à la fin)
puis `resetDatabase(prisma)` : base vidée et rechargée avec le contenu du dépôt, ou avec
`resetDatabase(prisma, { tracks, chapters, … })` pour un jeu de données à lui.

Les types des modèles (`backend/src/models/`) ne se testent pas ; leurs fonctions de contrôle, si.

```bash
npm test                                        # tout le monorepo
npm run test:unit --workspace backend           # unitaires backend, sans base
npm run test:integration --workspace backend    # intégration backend, avec base
npm test --workspace admin                      # unitaires admin (idem frontend, packages/shared, packages/ui)
npm run test:watch --workspace backend          # relance à chaque modification
npm run test:coverage --workspace backend       # couverture
DATABASE_URL_TEST=... npm test --workspace backend   # autre base de test (défaut : scalar_test du compose, VIDÉE)
```

Les tests d'intégration demandent le PostgreSQL du compose (`docker compose up -d postgres`).
La base de test n'a pas à exister : `prisma migrate deploy`, lancé au démarrage des tests, la crée.

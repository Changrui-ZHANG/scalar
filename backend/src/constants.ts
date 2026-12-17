import type { Prisma } from '@prisma/client'
import type { ChapterLevel, ProgrammingLanguage } from '@scalar/shared/enums'

export const PISTON_LANGUAGE = 'javascript'

export const MAX_CODE_BYTES = 64 * 1024

// L'echappement JSON grossit un octet jusqu'a 6 (\u0001) : en dessous, un code valide est refuse en 413 avant d'atteindre son controle de taille.
export const MAX_BODY_BYTES = 6 * MAX_CODE_BYTES + 1024

// Doit rester egal a PISTON_RUN_TIMEOUT et PISTON_RUN_CPU_TIME (compose.yaml) : au-dela, Piston refuse toutes les executions en 400.
export const RUN_TIMEOUT_MS = 5_000

// Fenetre des limites *_RATE_LIMIT : elles se lisent « par minute et par adresse IP ».
export const RATE_LIMIT_WINDOW_MS = 60_000

// Identifiant d'apprenant anonyme : sans lui, une verification n'est pas enregistree.
export const LEARNER_HEADER = 'x-learner-id'

// Niveaux de chapitre reserves au Premium : le langage s'apprend gratuitement
// (debutant et intermediaire), l'avance et l'ecosysteme sont pour les abonnes.
export const PREMIUM_CHAPTER_LEVELS: readonly ChapterLevel[] = ['advanced', 'ecosystem']

export const PROGRAMMING_LANGUAGES = [
  'javascript',
  'typescript',
] as const satisfies readonly ProgrammingLanguage[]

export const EXECUTION_STATUS_LABELS = {
  OK: 'Terminé',
  TO: 'Temps dépassé',
  OL: 'Sortie tronquée',
  EL: 'Sortie d’erreur tronquée',
  RE: 'Erreur d’exécution',
  SG: 'Interrompu par un signal',
  XX: 'Erreur interne du moteur',
} as const

export const FUNCTION_NAME_PATTERN = /^[A-Za-z_$][\w$]*$/

export const PUBLISHED = 'published' as const

export const ORDER_BY_POSITION = { position: 'asc' } as const

// Un enum PostgreSQL se trie dans l'ordre de declaration de ses valeurs.
export const CHAPTER_ORDER: Prisma.ChapterOrderByWithRelationInput[] = [
  { level: 'asc' },
  ORDER_BY_POSITION,
]

// Ordre de l'enum en base.
export const CHAPTER_LEVELS: readonly ChapterLevel[] = [
  'beginner',
  'intermediate',
  'advanced',
  'ecosystem',
]

// Minuscules, chiffres et tirets isoles : le slug finit dans l'URL publique.
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export const QUESTIONNAIRE_QUESTION_KINDS = ['experience', 'language', 'knowledge', 'code'] as const

// La somme doit rester 1 : le score final est sur 100.
export const QUESTIONNAIRE_WEIGHTS = { declared: 0.2, knowledge: 0.2, practical: 0.6 } as const

export const QUESTIONNAIRE_THRESHOLDS = { intermediate: 40, advanced: 75 } as const

// Exercices quasi tous echoues : debutant, quelle que soit l'auto-evaluation. Sur 100, compare au sous-score arrondi affiche.
export const QUESTIONNAIRE_PRACTICAL_FLOOR = 20

// Part des cas qu'une reponse constante peut atteindre (verifie par le test du contenu) : seuls les cas au-dela rapportent des points.
export const QUESTIONNAIRE_CHANCE_RATIO = 0.5

export const QUESTIONNAIRE_SELF_ASSESSMENT_GAP = 0.35

// Noms SQL bruts : "testCase" a une majuscule, sans guillemets PostgreSQL chercherait testcase.
export const CONTENT_TABLES = [
  '"testCase"',
  'option',
  'question',
  'exercise_test_cases',
  'exercises',
  'lessons',
  'chapters',
  'tracks',
] as const

export const ACCESS_COOKIE = 'scalar_access'

export const REFRESH_COOKIE = 'scalar_refresh'

// Jeton d'acces court : une fuite ne sert que quelques minutes.
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60

// Jeton de rafraichissement : fixe depuis la connexion, il n'est jamais prolonge.
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60

export const PASSWORD_MIN_LENGTH = 8

// argon2 hache toute la chaine : sans plafond, un mot de passe geant coute cher a chaque connexion.
export const PASSWORD_MAX_LENGTH = 128

export const AUTH_ATTEMPTS_WINDOW_MS = 15 * 60 * 1000

export const MESSAGES = {
  contentUnavailable: 'Le contenu est momentanément indisponible.',
  engineUnavailable: 'Le moteur d’exécution est momentanément indisponible.',
  aiUnavailable:
    'L’IA est momentanément indisponible : réessayez, ou écrivez l’exercice vous-même.',
  aiOutputInvalid: 'L’IA a rendu un exercice inutilisable : relancez la génération.',
  tooManyExecutions: 'Trop d’exécutions : réessayez dans une minute.',
  verificationInProgress: 'Une vérification est déjà en cours : attendez son verdict.',
  tooManyLearners: 'Trop de créations d’apprenant : réessayez dans une minute.',
  invalidRequest: 'Requête invalide.',
  internalError: 'Erreur interne du serveur.',
  routeNotFound: 'Route introuvable.',
  trackNotFound: 'Parcours introuvable.',
  lessonNotFound: 'Cours introuvable.',
  exerciseNotFound: 'Exercice introuvable.',
  questionNotFound: 'Question introuvable.',
  learnerNotFound: 'Apprenant introuvable.',
  learnerRequired: 'Apprenant requis : en-tête X-Learner-Id ou session.',
  certificateNotFound: 'Certificat introuvable.',
  trackNotCompleted: 'Parcours pas encore terminé : tous ses exercices doivent être réussis.',
  invalidEmail: 'Adresse email invalide.',
  invalidPassword: `Le mot de passe doit contenir entre ${PASSWORD_MIN_LENGTH} et ${PASSWORD_MAX_LENGTH} caractères.`,
  blankPassword: 'Le mot de passe ne peut pas contenir que des espaces.',
  emailTaken: 'Un compte existe déjà avec cette adresse email.',
  learnerAlreadyRegistered: 'Cet apprenant a déjà un compte : connectez-vous.',
  invalidCredentials: 'Email ou mot de passe incorrect.',
  totpRequired: 'Saisissez le code à 6 chiffres de votre application d’authentification.',
  invalidTotpCode: 'Code de double authentification incorrect.',
  totpAlreadyEnabled: 'La double authentification est déjà active.',
  totpNotStarted: 'Affichez d’abord le QR code, puis saisissez le code de l’application.',
  totpNotEnabled: 'La double authentification n’est pas active.',
  unauthenticated: 'Authentification requise.',
  forbidden: 'Accès refusé.',
  premiumRequired: 'Contenu réservé aux abonnés Premium.',
  invalidPlan: 'Le champ « plan » doit valoir « monthly » ou « yearly ».',
  alreadyPremium: 'Ce compte est déjà abonné à Premium.',
  noSubscription: 'Ce compte n’a jamais été abonné à Premium.',
  billingUnavailable: 'Le paiement est momentanément indisponible.',
  invalidWebhookSignature: 'Signature du webhook Stripe invalide.',
  invalidSubscriptionFilter:
    'Le filtre « subscription » doit valoir active, past_due, canceled ou none.',
  tooManyAuthAttempts: 'Trop de tentatives : réessayez dans quelques minutes.',
  invalidField: 'Champ invalide ou inconnu :',
  chapterNotFound: 'Chapitre introuvable.',
  slugTaken: 'Ce slug est déjà utilisé.',
  slugLocked: 'Slug figé : ce contenu a déjà été publié, son URL ne doit plus changer.',
  prerequisiteNotFound: 'Parcours prérequis introuvable.',
  ownPrerequisite: 'Un parcours ne peut pas être son propre prérequis.',
  publishedNotDeletable: 'Déjà publié : archivez-le plutôt que de le supprimer.',
  contentInUse: 'Encore utilisé : supprimez d’abord ce qui en dépend.',
  exerciseLocked:
    'Exercice publié : repassez-le en brouillon pour modifier son code ou ses cas de test.',
  solutionNotChecked: 'Publication refusée : la solution doit d’abord réussir la vérification.',
  trackWithoutLanguage: 'Ce parcours n’a pas de langage : il ne peut pas avoir d’exercice.',
  noTestCases: 'Aucun cas de test : ajoutez-en avant de vérifier la solution.',
  solutionCheckOutdated: 'L’exercice a changé pendant la vérification : relancez-la.',
  placementOverestimatedBeginner:
    'Vous vous estimez plus avancé que ne le montrent les exercices : le parcours commence par consolider les bases.',
  placementOverestimated:
    'Vous vous estimez plus avancé que ne le montrent les exercices : le niveau proposé s’appuie d’abord sur eux.',
  placementUnderestimated:
    'Vos exercices en montrent plus que votre auto-évaluation : vous pouvez démarrer plus loin que prévu.',
  placementPrerequisite:
    'Ce parcours suppose des bases que le questionnaire n’a pas montrées : commencez par son prérequis.',
} as const

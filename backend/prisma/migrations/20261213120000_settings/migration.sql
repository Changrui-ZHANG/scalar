-- Reglages du backoffice (onglet Parametres) : une seule ligne.
CREATE TABLE "settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "ai_provider" TEXT NOT NULL,
    "ai_model" TEXT NOT NULL,
    "execution_rate_limit" INTEGER NOT NULL,
    "learner_creation_rate_limit" INTEGER NOT NULL,
    "auth_attempts_limit" INTEGER NOT NULL,
    "auth_ip_attempts_limit" INTEGER NOT NULL,
    "auth_account_attempts_limit" INTEGER NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("id"),
    -- Une seule ligne de reglages.
    CONSTRAINT "settings_single_row" CHECK ("id" = 1),
    CONSTRAINT "settings_ai_provider" CHECK ("ai_provider" IN ('openrouter', 'anthropic')),
    CONSTRAINT "settings_limits_positive" CHECK (
        "execution_rate_limit" > 0 AND "learner_creation_rate_limit" > 0
        AND "auth_attempts_limit" > 0 AND "auth_ip_attempts_limit" > 0
        AND "auth_account_attempts_limit" > 0
    )
);

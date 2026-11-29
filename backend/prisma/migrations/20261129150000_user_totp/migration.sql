-- Double authentification par application (Google Authenticator) : secret TOTP du compte.
ALTER TABLE "users" ADD COLUMN "totp_secret" TEXT,
ADD COLUMN "totp_enabled" BOOLEAN NOT NULL DEFAULT false;

-- Une 2FA active a toujours son secret.
ALTER TABLE "users"
  ADD CONSTRAINT "users_totp_has_secret" CHECK (NOT "totp_enabled" OR "totp_secret" IS NOT NULL);

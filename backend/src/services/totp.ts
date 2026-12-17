import { Secret, TOTP } from 'otpauth'
import QRCode from 'qrcode'

// Double authentification par application (Google Authenticator, etc.) : norme TOTP,
// un code a 6 chiffres qui change toutes les 30 secondes, calcule a partir d'un secret partage.

const ISSUER = 'Scalar'

export interface TotpSetup {
  /** Secret en base32, a saisir a la main si le QR code ne se lit pas. */
  readonly secret: string
  /** Adresse otpauth:// que l'application lit dans le QR code. */
  readonly uri: string
  /** Image du QR code, en data URL (PNG). */
  readonly qrCode: string
}

function totpFor(secret: string, email: string): TOTP {
  return new TOTP({ issuer: ISSUER, label: email, secret: Secret.fromBase32(secret) })
}

/** Nouveau secret aleatoire de 20 octets (160 bits, la taille conseillee par la norme). */
export function createTotpSecret(): string {
  return new Secret({ size: 20 }).base32
}

export async function totpSetup(secret: string, email: string): Promise<TotpSetup> {
  const uri = totpFor(secret, email).toString()
  const qrCode = await QRCode.toDataURL(uri)
  return { secret, uri, qrCode }
}

export function isValidTotpCode(secret: string, code: string): boolean {
  // window 1 : accepte aussi le code des 30 secondes d'avant ou d'apres (horloge du telephone decalee).
  const delta = totpFor(secret, '').validate({ token: code, window: 1 })
  return delta !== null
}

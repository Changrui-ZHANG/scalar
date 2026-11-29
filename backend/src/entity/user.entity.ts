import type { UserRole } from '@scalar/shared/enums'

export interface User {
  id: string
  // Nuls ensemble : apprenant anonyme.
  email: string | null
  passwordHash: string | null
  tokenVersion: number
  role: UserRole
  // Secret de la double authentification ; il ne compte qu'une fois totpEnabled vrai.
  totpSecret: string | null
  totpEnabled: boolean
  createdAt: Date
}

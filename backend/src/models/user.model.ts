import type { User } from '@prisma/client'

/** Un compte inscrit : email et mot de passe ne sont jamais nuls ici. */
export type NewUser = { readonly [K in 'email' | 'passwordHash']: NonNullable<User[K]> }

import type { Subscription } from '@prisma/client'

/** Ce que Stripe nous apprend d'un abonnement ; la base ajoute id et dates. */
export type NewSubscription = Omit<Subscription, 'id' | 'createdAt' | 'updatedAt'>

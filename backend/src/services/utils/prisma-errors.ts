import { Prisma } from '@prisma/client'

/**
 * Code de l'erreur levee par Prisma, null pour toute autre erreur. P2002 : unicite ;
 * P2003 : cle etrangere ; P2025 : aucune ligne visee ; 23001 : ON DELETE RESTRICT, que
 * Prisma ne traduit pas en code P.
 */
export function prismaErrorCode(error: unknown): string | null {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code
  }
  if (
    error instanceof Prisma.PrismaClientUnknownRequestError &&
    /code: "23001"/.test(error.message)
  ) {
    return '23001'
  }
  return null
}

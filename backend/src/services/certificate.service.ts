import { randomInt } from 'node:crypto'

import type { Certificate, PrismaClient } from '@prisma/client'
import { z } from 'zod'

import { PUBLISHED } from '../constants.ts'
import { isUuid } from './utils/uuid.ts'
import type { TrackLink } from './track.service.ts'
import { toTrackLink } from './track.service.ts'

// Sans 0/O ni 1/I/L : un code recopie a la main reste juste. 31^10 codes possibles.
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
const CODE_LENGTH = 10

export const certificateRequestSchema = z.object({
  track: z.string('Le champ « track » est requis.').min(1, 'Le champ « track » est requis.'),
  holderName: z
    .string('Le champ « holderName » est requis.')
    .trim()
    .min(1, 'Le nom affiché sur le certificat est vide.')
    .max(100, 'Le nom affiché sur le certificat dépasse 100 caractères.'),
})

export type CertificateRequest = z.infer<typeof certificateRequestSchema>

/** Sans l'id de l'apprenant : la page de verification est publique. */
export interface CertificateView {
  readonly code: string
  readonly holderName: string
  readonly track: TrackLink | null
  readonly issuedAt: Date
}

export type IssueOutcome =
  | { readonly status: 'issued' | 'existing'; readonly certificate: CertificateView }
  | { readonly status: 'learner-not-found' | 'track-not-found' | 'not-completed' }

export function generateCertificateCode(): string {
  const chars = Array.from(
    { length: CODE_LENGTH },
    () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
  )
  return `${chars.slice(0, 5).join('')}-${chars.slice(5).join('')}`
}

export class CertificateService {
  private readonly prisma: PrismaClient

  constructor(prisma: PrismaClient) {
    this.prisma = prisma
  }

  async issue(learnerId: string, request: CertificateRequest): Promise<IssueOutcome> {
    if (!isUuid(learnerId) || !(await this.prisma.user.findUnique({ where: { id: learnerId } }))) {
      return { status: 'learner-not-found' }
    }
    const track = await this.prisma.track.findFirst({
      where: { slug: request.track, status: PUBLISHED },
    })
    if (!track) {
      return { status: 'track-not-found' }
    }
    const userTrack = { userId: learnerId, trackId: track.id }
    const existing = await this.prisma.certificate.findUnique({
      where: { certificates_user_track_key: userTrack },
    })
    if (existing) {
      return { status: 'existing', certificate: await this.toView(existing) }
    }
    if (!(await this.hasCompleted(learnerId, track.id))) {
      return { status: 'not-completed' }
    }
    // upsert : deux demandes simultanees ne delivrent qu'un certificat, renvoye aux deux.
    const issued = await this.prisma.certificate.upsert({
      where: { certificates_user_track_key: userTrack },
      create: {
        ...userTrack,
        code: generateCertificateCode(),
        holderName: request.holderName,
        issuedAt: new Date(),
      },
      update: {},
    })
    return { status: 'issued', certificate: await this.toView(issued) }
  }

  async verify(code: string): Promise<CertificateView | null> {
    const certificate = await this.prisma.certificate.findUnique({
      where: { code: code.toUpperCase() },
    })
    return certificate && this.toView(certificate)
  }

  /** Du plus ancien au plus recent. */
  async listForLearner(learnerId: string): Promise<readonly CertificateView[]> {
    const certificates = await this.prisma.certificate.findMany({
      where: { userId: learnerId },
      orderBy: [{ issuedAt: 'asc' }, { id: 'asc' }],
    })
    return Promise.all(certificates.map((c) => this.toView(c)))
  }

  // Exercices publies seulement : un brouillon ajoute plus tard ne retire pas un certificat delivre.
  private async hasCompleted(learnerId: string, trackId: number): Promise<boolean> {
    const required = await this.prisma.exercise.findMany({
      where: { status: PUBLISHED, chapter: { trackId, status: PUBLISHED } },
      select: { id: true },
    })
    if (required.length === 0) {
      return false
    }
    const passed = new Set(
      (
        await this.prisma.exerciseProgress.findMany({
          where: { userId: learnerId, firstPassedAt: { not: null } },
          select: { exerciseId: true },
        })
      ).map((p) => p.exerciseId),
    )
    return required.every((e) => passed.has(e.id))
  }

  private async toView(certificate: Certificate): Promise<CertificateView> {
    const track = await this.prisma.track.findFirst({
      where: { id: certificate.trackId, status: PUBLISHED },
    })
    return {
      code: certificate.code,
      holderName: certificate.holderName,
      // Parcours depublie depuis : le certificat reste valable.
      track: track ? toTrackLink(track) : null,
      issuedAt: certificate.issuedAt,
    }
  }
}

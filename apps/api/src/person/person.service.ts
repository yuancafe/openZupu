import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@openzupu/database';

@Injectable()
export class PersonService {
  constructor(private prisma: PrismaService) {}

  async create(data: Prisma.PersonUncheckedCreateInput) {
    return this.prisma.person.create({
      data,
    });
  }

  async findAll(projectId?: string, userId?: string, isSystemAdmin = false) {
    const include = {
      nativePlace: true,
      residencePlace: true,
      ancestralPlace: true,
    };
    if (!isSystemAdmin && !userId) throw new ForbiddenException();
    return this.prisma.person.findMany({
      where: {
        projectId,
        project: isSystemAdmin
          ? undefined
          : {
              OR: [{ ownerId: userId }, { members: { some: { userId } } }],
            },
      },
      include,
    });
  }

  async findOne(id: string) {
    const person = await this.prisma.person.findUnique({
      where: { id },
      include: {
        nativePlace: true,
        ancestralPlace: true,
        residencePlace: true,
      },
    });
    if (!person) return null;

    const projectId = person.projectId;
    const [occupations, statusRecords, socialAssociations, customFields] =
      await Promise.all([
        this.prisma.officeOccupation.findMany({
          where: { personId: id, projectId },
        }),
        this.prisma.statusRecord.findMany({
          where: { personId: id, projectId },
        }),
        this.prisma.socialAssociation.findMany({
          where: { projectId, OR: [{ fromId: id }, { toId: id }] },
        }),
        this.prisma.customField.findMany({
          where: { entityType: 'PERSON', entityId: id },
        }),
      ]);

    return {
      ...person,
      occupations,
      statusRecords,
      socialAssociations,
      customFields,
    };
  }

  async update(id: string, data: Prisma.PersonUncheckedUpdateInput) {
    return this.prisma.person.update({
      where: { id },
      data,
    });
  }

  async remove(id: string) {
    return this.prisma.person.delete({
      where: { id },
    });
  }

  async findGeneticMatches(
    personId: string,
    userId: string,
    isSystemAdmin = false,
  ) {
    const person = await this.prisma.person.findUnique({
      where: { id: personId },
    });
    if (!person) {
      throw new NotFoundException('Person not found');
    }

    if (!isSystemAdmin) {
      // Enforce project visibility access
      const hasAccess = await this.prisma.projectMember.findFirst({
        where: {
          projectId: person.projectId,
          userId,
        },
      });
      const isOwner = await this.prisma.project.findFirst({
        where: {
          id: person.projectId,
          ownerId: userId,
        },
      });
      if (!hasAccess && !isOwner) {
        throw new ForbiddenException('You do not have access to this person');
      }
    }

    // If target has no DNA markers or haplogroups, return empty list
    if (
      !person.patrilinealDna &&
      !person.matrilinealDna &&
      !person.dnaMarkers
    ) {
      return [];
    }

    // Restrict both the visibility scope and the columns fetched for matching.
    const candidates = await this.prisma.person.findMany({
      where: {
        id: { not: personId },
        project: isSystemAdmin
          ? undefined
          : {
              OR: [{ ownerId: userId }, { members: { some: { userId } } }],
            },
      },
      select: {
        id: true,
        surname: true,
        givenName: true,
        sex: true,
        patrilinealDna: true,
        matrilinealDna: true,
        dnaMarkers: true,
      },
    });

    const matches: {
      person: Omit<(typeof candidates)[number], 'dnaMarkers'>;
      score: number;
      reasons: string[];
    }[] = [];

    for (const c of candidates) {
      let score = 0;
      const reason: string[] = [];

      // 1. Patrilineal DNA (Y-DNA Haplogroup) Match (Weight: 50)
      if (person.patrilinealDna && c.patrilinealDna) {
        if (
          person.patrilinealDna.trim().toLowerCase() ===
          c.patrilinealDna.trim().toLowerCase()
        ) {
          score += 50;
          reason.push('Patrilineal Y-DNA haplogroup match');
        }
      }

      // 2. Matrilineal DNA (mtDNA Haplogroup) Match (Weight: 50)
      if (person.matrilinealDna && c.matrilinealDna) {
        if (
          person.matrilinealDna.trim().toLowerCase() ===
          c.matrilinealDna.trim().toLowerCase()
        ) {
          score += 50;
          reason.push('Matrilineal mtDNA haplogroup match');
        }
      }

      // 3. DNA STR/SNP markers overlap (Weight: 50)
      if (person.dnaMarkers && c.dnaMarkers) {
        const parseMarkers = (markerStr: string): Map<string, string[]> => {
          const m = new Map<string, string[]>();
          // fall back to comma if semicolon is not used to separate pairs
          const delimiter = markerStr.includes(';') ? ';' : ',';
          const splitPairs = markerStr.split(delimiter);
          for (const pair of splitPairs) {
            const parts = pair.split('=');
            if (parts.length === 2) {
              const locus = parts[0].trim().toLowerCase();
              const alleles = parts[1]
                .split('/')
                .flatMap((v) => v.split(','))
                .map((a) => a.trim());
              m.set(locus, alleles);
            } else {
              const val = pair.trim().toLowerCase();
              if (val) {
                m.set(val, [val]);
              }
            }
          }
          return m;
        };

        const mapA = parseMarkers(person.dnaMarkers);
        const mapB = parseMarkers(c.dnaMarkers);

        let sharedLoci = 0;
        let matchingLoci = 0;

        for (const [locus, allelesA] of mapA.entries()) {
          if (mapB.has(locus)) {
            sharedLoci++;
            const allelesB = mapB.get(locus)!;
            const hasSharedAllele = allelesA.some((a) => allelesB.includes(a));
            if (hasSharedAllele) {
              matchingLoci++;
            }
          }
        }

        if (sharedLoci > 0) {
          const matchPercent = matchingLoci / sharedLoci;
          const markerPoints = Math.round(matchPercent * 50);
          score += markerPoints;
          reason.push(
            `DNA STR Markers match: ${matchingLoci}/${sharedLoci} matching loci (${Math.round(matchPercent * 100)}%)`,
          );
        }
      }

      if (score > 0) {
        matches.push({
          person: {
            id: c.id,
            surname: c.surname,
            givenName: c.givenName,
            sex: c.sex,
            patrilinealDna: c.patrilinealDna,
            matrilinealDna: c.matrilinealDna,
          },
          score,
          reasons: reason,
        });
      }
    }

    // Sort by match score descending
    return matches.sort((a, b) => b.score - a.score);
  }
}

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@openzupu/database';
import { PrismaService } from '../prisma/prisma.service';
import { CreateKinshipRelationDto } from './dto/create-kinship-relation.dto';
import { UpdateKinshipRelationDto } from './dto/update-kinship-relation.dto';
import { parentFirst, relationKey, validateLineage } from './lineage';

interface Actor {
  userId: string;
  role: string;
}

const projectAccess = (
  userId: string,
  write: boolean,
): Prisma.ProjectWhereInput => ({
  OR: [
    { ownerId: userId },
    {
      members: {
        some: {
          userId,
          ...(write ? { role: { in: ['EDITOR', 'ADMIN', 'OWNER'] } } : {}),
        },
      },
    },
  ],
});

@Injectable()
export class KinshipRelationService {
  constructor(private prisma: PrismaService) {}

  private async validate(
    tx: Prisma.TransactionClient,
    data: CreateKinshipRelationDto,
    actor: Actor,
    editingId?: string,
  ) {
    const { projectId, fromPersonId, toPersonId } = data;
    validateLineage([data]);
    const endpoints = await tx.person.findMany({
      where: {
        id: { in: [fromPersonId, toPersonId] },
        ...(actor.role === 'ADMIN'
          ? {}
          : { project: projectAccess(actor.userId, true) }),
      },
      select: { id: true, projectId: true, sex: true },
    });
    if (
      endpoints.length !== 2 ||
      !endpoints.some((p) => p.projectId === projectId)
    ) {
      throw new ForbiddenException(
        'Both people must be editable and one must belong to this project',
      );
    }

    const normalized = parentFirst(
      data,
      endpoints.find((p) => p.id === toPersonId)?.sex,
    );
    const existing = await tx.kinshipRelation.findMany({
      where: {
        projectId: { in: endpoints.map((p) => p.projectId) },
        ...(editingId ? { id: { not: editingId } } : {}),
      },
      select: { fromPersonId: true, toPersonId: true, relationType: true },
    });
    const key = relationKey(normalized);
    if (existing.some((r) => relationKey(r) === key))
      throw new ConflictException('This relationship already exists');
    validateLineage([...existing, normalized]);
    return normalized;
  }

  async create(data: CreateKinshipRelationDto, actor: Actor) {
    return this.prisma.$transaction(
      async (tx) => {
        const normalized = await this.validate(tx, data, actor);
        return tx.kinshipRelation.create({ data: normalized });
      },
      { isolationLevel: 'Serializable' },
    );
  }

  private async read(
    where: Prisma.KinshipRelationWhereInput,
    actor: Actor,
    withPeople = false,
  ) {
    if (actor.role !== 'ADMIN') {
      const project = projectAccess(actor.userId, false);
      Object.assign(where, {
        project,
        fromPerson: { project },
        toPerson: { project },
      });
    }
    const select = {
      id: true,
      surname: true,
      givenName: true,
      projectId: true,
      sex: true,
    };
    const records = await this.prisma.kinshipRelation.findMany({
      where,
      include: { fromPerson: { select }, toPerson: { select } },
    });
    return records.map(({ fromPerson, toPerson, ...row }) => {
      const normalized = parentFirst(row, toPerson.sex);
      if (!withPeople) return normalized;
      return normalized.fromPersonId === fromPerson.id
        ? { ...normalized, fromPerson, toPerson }
        : { ...normalized, fromPerson: toPerson, toPerson: fromPerson };
    });
  }

  async findAll(
    projectId: string | undefined,
    personId: string | undefined,
    actor: Actor,
  ) {
    const where: Prisma.KinshipRelationWhereInput = {};
    if (projectId) where.projectId = projectId;
    if (personId)
      where.OR = [{ fromPersonId: personId }, { toPersonId: personId }];
    return this.read(where, actor, Boolean(personId));
  }

  async findOne(id: string, actor: Actor) {
    const [record] = await this.read({ id }, actor);
    if (!record) throw new NotFoundException('Relationship not found');
    return record;
  }

  async update(id: string, data: UpdateKinshipRelationDto, actor: Actor) {
    return this.prisma.$transaction(
      async (tx) => {
        const record = await tx.kinshipRelation.findUniqueOrThrow({
          where: { id },
          select: {
            projectId: true,
            fromPersonId: true,
            toPersonId: true,
            relationType: true,
            toPerson: { select: { sex: true } },
          },
        });
        if (
          data.projectId !== undefined &&
          data.projectId !== record.projectId
        ) {
          throw new BadRequestException(
            'Relationships cannot be moved between projects',
          );
        }
        const { toPerson, ...original } = record;
        const normalized = await this.validate(
          tx,
          { ...parentFirst(original, toPerson.sex), ...data },
          actor,
          id,
        );
        return tx.kinshipRelation.update({ where: { id }, data: normalized });
      },
      { isolationLevel: 'Serializable' },
    );
  }

  async remove(id: string) {
    return this.prisma.kinshipRelation.delete({ where: { id } });
  }
}

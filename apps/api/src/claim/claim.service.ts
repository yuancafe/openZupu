import { projectSubjects } from '../project/project-subjects';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@openzupu/database';

@Injectable()
export class ClaimService {
  constructor(private prisma: PrismaService) {}

  async create(data: Prisma.ClaimUncheckedCreateInput) {
    return this.prisma.claim.create({ data });
  }

  async findAll(subjectType?: string, subjectId?: string, projectId?: string) {
    const where: Prisma.ClaimWhereInput = { subjectId };
    if (subjectType)
      where.subjectType = { equals: subjectType, mode: 'insensitive' };
    if (projectId) {
      const subjects = await projectSubjects(this.prisma, projectId);
      where.OR = subjects.map(({ type, ids }) => ({
        subjectType: { equals: type, mode: 'insensitive' },
        subjectId: { in: ids },
      }));
    }
    return this.prisma.claim.findMany({ where });
  }

  async findOne(id: string) {
    return this.prisma.claim.findUnique({ where: { id } });
  }

  async update(id: string, data: Prisma.ClaimUncheckedUpdateInput) {
    return this.prisma.claim.update({ where: { id }, data });
  }

  async remove(id: string) {
    return this.prisma.claim.delete({ where: { id } });
  }
}

import { projectSubjects } from '../project/project-subjects';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@openzupu/database';

@Injectable()
export class CustomFieldService {
  constructor(private prisma: PrismaService) {}

  async create(data: Prisma.CustomFieldUncheckedCreateInput) {
    return this.prisma.customField.create({ data });
  }

  async findAll(entityType?: string, entityId?: string, projectId?: string) {
    const where: Prisma.CustomFieldWhereInput = { entityId };
    if (entityType)
      where.entityType = { equals: entityType, mode: 'insensitive' };
    if (projectId) {
      const subjects = await projectSubjects(this.prisma, projectId);
      where.OR = subjects.map(({ type, ids }) => ({
        entityType: { equals: type, mode: 'insensitive' },
        entityId: { in: ids },
      }));
    }
    return this.prisma.customField.findMany({ where });
  }

  async findOne(id: string) {
    return this.prisma.customField.findUnique({ where: { id } });
  }

  async update(id: string, data: Prisma.CustomFieldUncheckedUpdateInput) {
    return this.prisma.customField.update({ where: { id }, data });
  }

  async remove(id: string) {
    return this.prisma.customField.delete({ where: { id } });
  }
}

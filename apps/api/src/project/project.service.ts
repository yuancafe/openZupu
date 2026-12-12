/* eslint-disable */
import {
  Injectable,
  ConflictException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@openzupu/database';

@Injectable()
export class ProjectService {
  constructor(private prisma: PrismaService) {}

  async checkProjectAccess(
    projectId: string,
    userId: string,
    minRole?: string,
  ) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
    });
    if (!project) {
      throw new NotFoundException('Project not found');
    }
    if (project.ownerId === userId) {
      return true;
    }
    const member = await this.prisma.projectMember.findUnique({
      where: {
        projectId_userId: { projectId, userId },
      },
    });
    if (!member) {
      throw new ForbiddenException('You do not have access to this project');
    }
    if (minRole) {
      const roleHierarchy = ['VIEWER', 'EDITOR', 'ADMIN', 'OWNER'];
      const userRoleIndex = roleHierarchy.indexOf(member.role);
      const requiredRoleIndex = roleHierarchy.indexOf(minRole);
      if (userRoleIndex < requiredRoleIndex) {
        throw new ForbiddenException(
          'Insufficient permissions in this project',
        );
      }
    }
    return true;
  }

  async create(data: Prisma.ProjectUncheckedCreateInput) {
    const ownerId = data.ownerId;
    return this.prisma.$transaction(async (tx) => {
      const project = await tx.project.create({
        data,
      });
      if (ownerId) {
        await tx.projectMember.create({
          data: {
            projectId: project.id,
            userId: ownerId,
            role: 'OWNER',
          },
        });
      }
      return project;
    });
  }

  async findAll(userId: string, isSystemAdmin = false) {
    return this.prisma.project.findMany({
      where: isSystemAdmin ? undefined : {
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
        ],
      },
      include: {
        _count: { select: { persons: true, sources: true, kinshipRelations: true } },
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    });
  }

  async findOne(id: string) {
    return this.prisma.project.findUnique({
      where: { id },
    });
  }

  async update(
    id: string,
    data: Prisma.ProjectUpdateInput,
    userId?: string,
    isSystemAdmin = false,
  ) {
    if (userId && !isSystemAdmin) {
      await this.checkProjectAccess(id, userId, 'OWNER');
    }
    return this.prisma.project.update({
      where: { id },
      data,
    });
  }

  async remove(id: string, userId?: string, isSystemAdmin = false) {
    if (userId && !isSystemAdmin) {
      await this.checkProjectAccess(id, userId, 'OWNER');
    }
    // Every new project owns a membership row. Drop memberships only when
    // the entire removal can commit; never cascade-delete genealogy records.
    return this.prisma.$transaction(async (tx) => {
      const where = { projectId: id };
      const counts = await Promise.all([
        tx.institution.count({ where }),
        tx.institutionRelation.count({ where }),
        tx.socialAssociation.count({ where }),
        tx.officeOccupation.count({ where }),
        tx.statusRecord.count({ where }),
        tx.oCRTask.count({ where }),
      ]);
      if (counts.some((count) => count > 0)) {
        throw new ConflictException('Only empty projects can be deleted');
      }
      await tx.projectMember.deleteMany({ where });
      // FK constraints still protect persons, relations, events, sources,
      // branches and generations. A failed delete rolls back memberships.
      return tx.project.delete({ where: { id } });
    }, { isolationLevel: 'Serializable' });
  }
}

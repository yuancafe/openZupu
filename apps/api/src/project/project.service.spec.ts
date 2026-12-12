import { Test, TestingModule } from '@nestjs/testing';
import { ProjectService } from './project.service';
import { PrismaService } from '../prisma/prisma.service';

describe('ProjectService', () => {
  let service: ProjectService;
  const prisma = {
    project: { findMany: jest.fn(), findUnique: jest.fn() },
    projectMember: { findUnique: jest.fn() },
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectService,
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    service = module.get<ProjectService>(ProjectService);
  });

  it.each([true, false])(
    'returns scoped dashboard counts (admin=%s)',
    async (admin) => {
      await service.findAll('me', admin);
      expect(prisma.project.findMany).toHaveBeenCalledWith({
        where: admin
          ? undefined
          : {
              OR: [{ ownerId: 'me' }, { members: { some: { userId: 'me' } } }],
            },
        include: {
          _count: {
            select: { persons: true, sources: true, kinshipRelations: true },
          },
        },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      });
    },
  );

  describe('checkProjectAccess', () => {
    it('should grant access to the owner of the project directly', async () => {
      const mockProject = { id: 'proj-1', ownerId: 'owner-123' };
      prisma.project.findUnique.mockResolvedValue(mockProject);

      const result = await service.checkProjectAccess(
        'proj-1',
        'owner-123',
        'ADMIN',
      );
      expect(result).toBe(true);
    });

    it('should grant access to a project member with sufficient role', async () => {
      const mockProject = { id: 'proj-1', ownerId: 'owner-123' };
      const mockMember = {
        projectId: 'proj-1',
        userId: 'user-456',
        role: 'ADMIN',
      };
      prisma.project.findUnique.mockResolvedValue(mockProject);
      prisma.projectMember.findUnique.mockResolvedValue(mockMember);

      const result = await service.checkProjectAccess(
        'proj-1',
        'user-456',
        'EDITOR',
      );
      expect(result).toBe(true);
    });

    it('should throw ForbiddenException if project member has insufficient role', async () => {
      const mockProject = { id: 'proj-1', ownerId: 'owner-123' };
      const mockMember = {
        projectId: 'proj-1',
        userId: 'user-456',
        role: 'VIEWER',
      };
      prisma.project.findUnique.mockResolvedValue(mockProject);
      prisma.projectMember.findUnique.mockResolvedValue(mockMember);

      await expect(
        service.checkProjectAccess('proj-1', 'user-456', 'EDITOR'),
      ).rejects.toThrow('Insufficient permissions');
    });

    it('should throw ForbiddenException if user is not a member of the project', async () => {
      const mockProject = { id: 'proj-1', ownerId: 'owner-123' };
      prisma.project.findUnique.mockResolvedValue(mockProject);
      prisma.projectMember.findUnique.mockResolvedValue(null);

      await expect(
        service.checkProjectAccess('proj-1', 'external-user', 'VIEWER'),
      ).rejects.toThrow('You do not have access');
    });

    it('should throw NotFoundException if the project does not exist', async () => {
      prisma.project.findUnique.mockResolvedValue(null);

      await expect(
        service.checkProjectAccess('missing-proj', 'user-123', 'VIEWER'),
      ).rejects.toThrow('Project not found');
    });
  });
});

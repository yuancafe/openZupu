import { TreeService } from './tree.service';
import { PrismaService } from '../prisma/prisma.service';

describe('TreeService', () => {
  const mockPrisma = {
    person: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'root-1', givenName: 'John', surname: 'Doe' },
        { id: 'child-1', givenName: 'Jimmy', surname: 'Doe' },
      ]),
    },
    kinshipRelation: { findMany: jest.fn() },
  };
  const service = new TreeService(mockPrisma as unknown as PrismaService);
  beforeEach(() => {
    mockPrisma.kinshipRelation.findMany.mockResolvedValue([
      {
        fromPersonId: 'root-1',
        toPersonId: 'child-1',
        relationType: 'BIOLOGICAL_FATHER_OF',
      },
    ]);
  });
  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should recursively fetch descendant tree structure correctly', async () => {
    const result = await service.getTraditionalTree('project-1', 'root-1', 3);

    expect(result.treeType).toBe('traditional');
    expect(result.root.id).toBe('root-1');
    expect(result.root.children).toHaveLength(1);
    expect(result.root.children[0].id).toBe('child-1');
    expect(result.root.children[0].children).toHaveLength(0);
  });

  it('deduplicates legacy inverse links and stops a pre-existing cycle', async () => {
    mockPrisma.kinshipRelation.findMany.mockResolvedValue([
      {
        fromPersonId: 'child-1',
        toPersonId: 'root-1',
        relationType: 'BIOLOGICAL_CHILD_OF',
      },
      {
        fromPersonId: 'root-1',
        toPersonId: 'child-1',
        relationType: 'BIOLOGICAL_MOTHER_OF',
      },
      {
        fromPersonId: 'child-1',
        toPersonId: 'root-1',
        relationType: 'ADOPTIVE_FATHER_OF',
      },
    ]);
    const result = await service.getTraditionalTree('p', 'root-1', 5);
    expect(result.root.children).toHaveLength(1);
    expect(result.root.children[0].children).toEqual([]);
    expect(
      (await service.getTraditionalTree('p', 'root-1', 1)).root.children,
    ).toEqual([]);
  });

  it('rejects invalid depth and unknown roots', async () => {
    await expect(
      service.getTraditionalTree('p', 'root-1', NaN),
    ).rejects.toThrow('Depth');
    await expect(service.getTraditionalTree('p', 'missing')).rejects.toThrow(
      'Root',
    );
  });
});

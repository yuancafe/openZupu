import { KinshipRelationService } from './kinship-relation.service';
import { PrismaService } from '../prisma/prisma.service';
import { validateLineage } from './lineage';

describe('KinshipRelationService', () => {
  const person = { findMany: jest.fn() };
  const kinshipRelation = {
    findMany: jest.fn<Promise<unknown[]>, [unknown]>(),
    create: jest.fn(),
    update: jest.fn(),
    findUniqueOrThrow: jest.fn(),
  };
  const tx = { person, kinshipRelation };
  const $transaction = jest.fn((fn: (db: typeof tx) => Promise<unknown>) =>
    fn(tx),
  );
  const service = new KinshipRelationService({
    ...tx,
    $transaction,
  } as unknown as PrismaService);
  const actor = { userId: 'editor', role: 'USER' };
  const mom = { id: 'a', projectId: 'p', sex: 'FEMALE' };
  const child = { id: 'b', projectId: 'p' };
  const link = {
    projectId: 'p',
    fromPersonId: 'b',
    toPersonId: 'a',
    relationType: 'BIOLOGICAL_CHILD_OF',
  };
  const expected = {
    projectId: 'p',
    fromPersonId: 'a',
    toPersonId: 'b',
    relationType: 'BIOLOGICAL_MOTHER_OF',
  };
  beforeEach(() => {
    jest.clearAllMocks();
    person.findMany.mockResolvedValue([mom, child]);
    kinshipRelation.findMany.mockResolvedValue([]);
  });

  it('normalizes inverse links on creation', async () => {
    await service.create(link, actor);
    expect(kinshipRelation.create).toHaveBeenCalledWith({ data: expected });
  });

  it('checks access to both endpoint projects and keeps profile names in sync with legacy links', async () => {
    kinshipRelation.findMany.mockResolvedValue([
      { ...link, fromPerson: child, toPerson: mom },
    ]);
    const result = await service.findAll(undefined, 'a', actor);
    expect(result).toEqual([{ ...expected, fromPerson: mom, toPerson: child }]);
    const { where } = kinshipRelation.findMany.mock.calls[0][0] as {
      where: {
        project: unknown;
        fromPerson: { project: unknown };
        toPerson: { project: unknown };
      };
    };
    expect(where.fromPerson.project).toEqual(where.project);
    expect(where.toPerson.project).toEqual(where.project);
  });

  it('rejects inaccessible endpoints, duplicates, self links and indirect cycles', async () => {
    person.findMany.mockResolvedValueOnce([mom]);
    await expect(service.create(link, actor)).rejects.toThrow('editable');
    await expect(
      service.create({ ...link, fromPersonId: 'a' }, actor),
    ).rejects.toThrow('distinct');
    kinshipRelation.findMany.mockResolvedValueOnce([expected]);
    await expect(service.create(link, actor)).rejects.toThrow('exists');
    kinshipRelation.findMany.mockResolvedValueOnce([
      { ...expected, fromPersonId: 'b', toPersonId: 'c' },
      {
        ...expected,
        fromPersonId: 'c',
        toPersonId: 'a',
        relationType: 'ADOPTIVE_MOTHER_OF',
      },
    ]);
    await expect(service.create(link, actor)).rejects.toThrow('cycle');
    expect(kinshipRelation.create).not.toHaveBeenCalled();
  });

  it('allows shared descendants and protects against project reassignment on patch', async () => {
    expect(() =>
      validateLineage([expected, { ...expected, fromPersonId: 'c' }]),
    ).not.toThrow();
    kinshipRelation.findUniqueOrThrow.mockResolvedValue({
      ...expected,
      toPerson: child,
    });
    await expect(
      service.update('rel', { projectId: 'unrelated' }, actor),
    ).rejects.toThrow('moved');
    expect(kinshipRelation.update).not.toHaveBeenCalled();
  });
});

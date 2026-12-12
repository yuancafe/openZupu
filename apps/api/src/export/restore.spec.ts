import { PrismaService } from '../prisma/prisma.service';
import { ExportService } from './export.service';

const store = () => ({
  findMany: jest.fn().mockResolvedValue([]),
  upsert: jest.fn(),
  update: jest.fn(),
  createMany: jest.fn(),
});

describe('project archive', () => {
  const tx = {
    person: store(),
    kinshipRelation: store(),
    source: store(),
    generation: store(),
    branch: store(),
    institution: store(),
    name: store(),
    event: store(),
    place: store(),
    claim: store(),
    evidence: store(),
    project: { findUniqueOrThrow: jest.fn<Promise<unknown>, [unknown]>() },
  };
  const $transaction = jest.fn((fn: (db: typeof tx) => Promise<unknown>) =>
    fn(tx),
  );
  const service = new ExportService({
    ...tx,
    $transaction,
  } as unknown as PrismaService);
  beforeEach(() => jest.clearAllMocks());

  it('restores dependent records in one scoped transaction and ignores input project assignments', async () => {
    const archive = {
      persons: [
        {
          id: 'ancestor',
          givenName: 'Nil',
          projectId: 'prior',
          branchId: 'b',
          names: [{ nameType: 'PRIMARY_NAME', nameValue: 'Nil' }],
        },
        { id: 'descendant', givenName: 'Child' },
      ],
      kinshipRelations: [
        {
          fromPersonId: 'ancestor',
          toPersonId: 'descendant',
          relationType: 'BIOLOGICAL_FATHER_OF',
        },
      ],
      branches: [{ id: 'b', name: 'Root', founderId: 'ancestor' }],
      generations: [{ generationNumber: 1, character: '永' }],
      events: [{ eventType: 'BIRTH', title: 'Recorded' }],
      sources: [
        {
          id: 'src',
          sourceType: 'book',
          title: 'Book',
          evidences: [{ id: 'ev', originalText: 'original' }],
        },
      ],
      claims: [
        {
          subjectType: 'PERSON',
          subjectId: 'ancestor',
          sourceId: 'src',
          evidenceId: 'ev',
          predicate: 'name',
        },
      ],
    };
    await expect(service.importJson('target', archive)).resolves.toEqual({
      success: true,
      importedCount: 2,
      relationsCount: 1,
    });
    expect($transaction).toHaveBeenCalledTimes(1);
    expect(tx.person.upsert).toHaveBeenCalledWith({
      where: { id: 'ancestor', projectId: 'target' },
      create: {
        id: 'ancestor',
        givenName: 'Nil',
        projectId: 'target',
        branchId: 'b',
      },
      update: {
        id: 'ancestor',
        givenName: 'Nil',
        projectId: 'target',
        branchId: 'b',
      },
    });
    expect(tx.branch.update).toHaveBeenCalledWith({
      where: { id: 'b', projectId: 'target' },
      data: { founderId: 'ancestor' },
    });
    for (const model of [
      tx.name,
      tx.source,
      tx.evidence,
      tx.claim,
      tx.generation,
      tx.event,
      tx.kinshipRelation,
    ]) {
      expect(model.upsert).toHaveBeenCalledTimes(1);
    }
  });

  it('rejects foreign references, nested operations and lineage cycles before the first write', async () => {
    const p = { id: 'p' };
    const q = { id: 'q' };
    const link = {
      fromPersonId: 'p',
      toPersonId: 'q',
      relationType: 'ADOPTIVE_FATHER_OF',
    };
    await expect(
      service.importJson('proj', { persons: [p], kinshipRelations: [link] }),
    ).rejects.toThrow('Reference');
    await expect(
      service.importJson('proj', {
        persons: [{ ...p, surname: { set: 'Bad' } }],
      }),
    ).rejects.toThrow('Invalid');
    await expect(
      service.importJson('proj', {
        persons: [p, q],
        kinshipRelations: [
          link,
          { ...link, fromPersonId: 'q', toPersonId: 'p' },
        ],
      }),
    ).rejects.toThrow('cycle');
    expect(tx.person.upsert).not.toHaveBeenCalled();
  });

  it('captures direct claims, shared places and project-local edges from a consistent snapshot', async () => {
    const snapshot = {
      persons: [{ id: 'p', nativePlaceId: 'place' }],
      events: [],
    };
    tx.project.findUniqueOrThrow.mockResolvedValue(snapshot);
    tx.claim.findMany.mockResolvedValueOnce([{ subjectId: 'p' }]);
    tx.place.findMany.mockResolvedValueOnce([{ id: 'place' }]);
    await expect(service.exportJson('p')).resolves.toMatchObject({
      claims: [{ subjectId: 'p' }],
      places: [{ id: 'place' }],
    });
    expect(tx.project.findUniqueOrThrow.mock.calls[0][0]).toMatchObject({
      include: {
        kinshipRelations: {
          where: {
            fromPerson: { projectId: 'p' },
            toPerson: { projectId: 'p' },
          },
        },
      },
    });
  });

  it('quotes CSV values, guards leading whitespace and rejects invalid export names', async () => {
    tx.person.findMany.mockResolvedValueOnce([
      { id: 'p', surname: ' =X', givenName: 'a,"b"' },
    ]);
    const text = await service.exportCsv('project', 'persons');
    expect(text).toContain(`"' =X","a,""b"""`);
    await expect(
      service.exportCsv('project', 'bad' as 'persons'),
    ).rejects.toThrow('Unknown CSV');
  });

  it('declares GraphML attributes and omits inaccessible external endpoints', async () => {
    tx.person.findMany.mockResolvedValueOnce([{ id: 'p' }]);
    tx.kinshipRelation.findMany.mockResolvedValueOnce([
      { fromPersonId: 'p', toPersonId: 'x' },
    ]);
    const text = await service.exportGraphML('project');
    expect(text).toContain('<key id="name" for="node"');
    expect(text).not.toContain('<edge ');
  });
});

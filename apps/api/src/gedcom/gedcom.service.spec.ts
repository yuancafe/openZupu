import type { Prisma } from '@openzupu/database';
import { GedcomService } from './gedcom.service';
import { PrismaService } from '../prisma/prisma.service';

describe('GedcomService with parse-gedcom', () => {
  const person = {
    createMany: jest.fn<void, [{ data: Prisma.PersonCreateManyInput[] }]>(),
    findMany: jest.fn(),
  };
  const kinshipRelation = {
    createMany: jest.fn<
      void,
      [{ data: Prisma.KinshipRelationCreateManyInput[] }]
    >(),
    findMany: jest.fn(),
  };
  const tx = { person, kinshipRelation };
  const $transaction = jest.fn((fn: (db: typeof tx) => Promise<unknown>) =>
    fn(tx),
  );
  const service = new GedcomService({
    ...tx,
    $transaction,
  } as unknown as PrismaService);
  beforeEach(() => jest.clearAllMocks());

  it('imports CRLF, BOM, UUID xrefs, names, dates and family links', async () => {
    const ged = [
      '0 @I1-aaa@ INDI',
      '1 NAME John /Doe/',
      '1 SEX M',
      '1 BIRT',
      '2 DATE 1900-01-01',
      '0 @I2@ INDI',
      '1 NAME Jane /Smith/',
      '1 SEX F',
      '1 DEAT',
      '2 DATE 1980-05-05',
      '0 @I3@ INDI',
      '1 NAME /李/华',
      '0 @F1@ FAM',
      '1 HUSB @I1-aaa@',
      '1 WIFE @I2@',
      '1 CHIL @I3@',
      '1 CHIL @I3@',
    ].join('\r\n');
    const result = await service.importGedcom('project', '\uFEFF' + ged);
    expect(result).toEqual({
      success: true,
      importedCount: 3,
      relationsCount: 3,
    });
    expect(person.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          givenName: 'John',
          surname: 'Doe',
          birthDate: '1900-01-01',
          isLiving: true,
        }),
        expect.objectContaining({
          givenName: 'Jane',
          surname: 'Smith',
          deathDate: '1980-05-05',
          isLiving: false,
        }),
        expect.objectContaining({ givenName: '华', surname: '李' }),
      ],
    });
  });

  it.each([
    '',
    'invalid',
    '0 HEAD\n0 TRLR',
    '0 @I1@ INDI\n0 @I1@ INDI',
    '0 @I1@ INDI\n0 @F1@ FAM\n1 HUSB @I1@\n1 CHIL @I3@',
    '0 @I1@ INDI\n0 @F1@ FAM\n1 HUSB @I1@\n1 CHIL @I1@',
  ])('rejects invalid records before writing', async (input) => {
    await expect(service.importGedcom('project', input)).rejects.toThrow();
    expect($transaction).not.toHaveBeenCalled();
  });

  it('round trips remarriage, adoption and death without a date; skips cross-project pointers', async () => {
    const people = ['father', 'mother', 'second', 'child', 'adopted'].map(
      (id, i) => ({
        id,
        givenName: id,
        surname: 'Zhang',
        sex: i === 0 ? 'MALE' : 'Female',
        isLiving: i !== 0,
      }),
    );
    person.findMany.mockResolvedValue(people);
    kinshipRelation.findMany.mockResolvedValue(
      [
        ['mother', 'father', 'SPOUSE_OF'],
        ['father', 'second', 'SPOUSE_OF'],
        ['child', 'father', 'BIOLOGICAL_CHILD_OF'],
        ['mother', 'child', 'BIOLOGICAL_MOTHER_OF'],
        ['father', 'adopted', 'ADOPTIVE_FATHER_OF'],
        ['child', 'adopted', 'SIBLING_OF'],
        ['external', 'child', 'BIOLOGICAL_MOTHER_OF'],
      ].map(([fromPersonId, toPersonId, relationType]) => ({
        fromPersonId,
        toPersonId,
        relationType,
      })),
    );
    const text = await service.exportGedcom('project');
    expect(text).toContain('1 FAMC');
    expect(text).not.toContain('external');
    const result = await service.importGedcom('project', text);
    expect(result.relationsCount).toBe(6);
    const saved = person.createMany.mock.calls[0][0].data;
    expect(saved[0].isLiving).toBe(false);
    const rows = kinshipRelation.createMany.mock.calls[0][0].data;
    expect(rows).toContainEqual(
      expect.objectContaining({
        fromPersonId: saved[1].id,
        toPersonId: saved[3].id,
        relationType: 'BIOLOGICAL_MOTHER_OF',
      }),
    );
    expect(rows).toContainEqual(
      expect.objectContaining({
        fromPersonId: saved[0].id,
        toPersonId: saved[4].id,
        relationType: 'ADOPTIVE_FATHER_OF',
      }),
    );
    expect(rows).not.toContainEqual(
      expect.objectContaining({
        fromPersonId: saved[2].id,
        toPersonId: saved[3].id,
      }),
    );
  });
});

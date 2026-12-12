import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@openzupu/database';
import { randomUUID } from 'node:crypto';
import { validateLineage } from '../kinship-relation/lineage';
import { ImportJsonDto } from './dto/import-json.dto';

type RowTypes = {
  Person: Prisma.PersonCreateManyInput;
  Branch: Prisma.BranchCreateManyInput;
  Source: Prisma.SourceCreateManyInput;
  Event: Prisma.EventCreateManyInput;
  KinshipRelation: Prisma.KinshipRelationCreateManyInput;
  Generation: Prisma.GenerationCreateManyInput;
  Place: Prisma.PlaceCreateManyInput;
  Name: Prisma.NameCreateManyInput;
  Evidence: Prisma.EvidenceCreateManyInput;
  Claim: Prisma.ClaimCreateManyInput;
  Institution: Prisma.InstitutionCreateManyInput;
};

function record(input: unknown): Record<string, unknown> {
  if (!input || Array.isArray(input) || typeof input !== 'object') {
    throw new BadRequestException('Expected a JSON record');
  }
  return input as Record<string, unknown>;
}

// Only scalar columns may reach Prisma. In particular, a backup cannot
// supply a nested write, a field operation, an owner or a different project.
function rows<K extends keyof RowTypes>(
  model: K,
  input: unknown[] = [],
  projectId: string,
) {
  const columns = Prisma.dmmf.datamodel.models
    .find((m) => m.name === model)!
    .fields.filter(
      (f) =>
        f.kind === 'scalar' &&
        !['createdAt', 'updatedAt', 'createdById', 'reviewedById'].includes(
          f.name,
        ),
    );
  const ids = new Set<string>();
  return input.map((item) => {
    const raw = record(item);
    const values: Record<string, unknown> = {};
    for (const field of columns) {
      const key = field.name;
      const value =
        key === 'projectId'
          ? projectId
          : key === 'id'
            ? (raw.id ?? randomUUID())
            : raw[key];
      if (value === undefined && (!field.isRequired || field.hasDefaultValue))
        continue;
      if (value === null && !field.isRequired) {
        values[key] = null;
        continue;
      }
      if (
        (field.type === 'String' && typeof value !== 'string') ||
        (field.type === 'Int' && !Number.isSafeInteger(value)) ||
        (field.type === 'Float' && !Number.isFinite(value)) ||
        (field.type === 'Boolean' && typeof value !== 'boolean')
      )
        throw new BadRequestException('Invalid ' + model + '.' + key);
      values[key] = value;
    }
    const id = values.id as string;
    if (!id.trim() || ids.has(id))
      throw new BadRequestException('Missing or duplicate ' + model + ' ID');
    ids.add(id);
    return values as unknown as RowTypes[K] & { id: string };
  });
}

function nested(input: unknown, key: string) {
  if (input === undefined) return [];
  if (!Array.isArray(input))
    throw new BadRequestException('Expected an array of ' + key);
  return input.map(record);
}

function verifyReference(allowed: Set<string>, id?: string | null) {
  if (id != null && !allowed.has(id))
    throw new BadRequestException('Reference does not belong to this project');
}

export async function restoreProject(
  tx: Prisma.TransactionClient,
  projectId: string,
  data: ImportJsonDto,
) {
  const persons = rows('Person', data.persons ?? [], projectId);
  const sources = rows('Source', data.sources ?? [], projectId);
  const branches = rows('Branch', data.branches ?? [], projectId);
  const events = rows('Event', data.events ?? [], projectId);
  const generations = rows('Generation', data.generations ?? [], projectId);
  const links = rows('KinshipRelation', data.kinshipRelations ?? [], projectId);
  const institutions = rows('Institution', data.institutions ?? [], projectId);
  const places = rows('Place', data.places ?? [], projectId);
  const names = rows(
    'Name',
    persons.flatMap((p, i) =>
      nested(record(data.persons![i]).names, 'names').map((n) => ({
        ...n,
        personId: p.id,
      })),
    ),
    projectId,
  );
  const legacyClaims: unknown[] = [];
  const evidence = rows(
    'Evidence',
    sources.flatMap((s, i) =>
      nested(record(data.sources![i]).evidences, 'evidences').map((e) => {
        const id = e.id ?? randomUUID();
        for (const claim of nested(e.claims, 'claims'))
          legacyClaims.push({ ...claim, evidenceId: id });
        return { ...e, id, sourceId: s.id };
      }),
    ),
    projectId,
  );
  const claims = rows(
    'Claim',
    [...(data.claims ?? []), ...legacyClaims],
    projectId,
  );

  if (
    ![
      persons,
      sources,
      branches,
      events,
      generations,
      links,
      institutions,
      claims,
    ].some((group) => group.length)
  ) {
    throw new BadRequestException('No project records found');
  }
  const query = { where: { projectId }, select: { id: true } };
  const ids = (...groups: { id: string }[][]) =>
    new Set(groups.flat().map((r) => r.id));
  const people = ids(persons, await tx.person.findMany(query));
  const branchIds = ids(branches, await tx.branch.findMany(query));
  const sourceIds = ids(sources, await tx.source.findMany(query));
  const eventIds = ids(events, await tx.event.findMany(query));
  const repositories = ids(institutions, await tx.institution.findMany(query));
  const evidenceIds = ids(
    evidence,
    await tx.evidence.findMany({
      where: { source: { projectId } },
      select: { id: true },
    }),
  );
  const subjectWhere: Prisma.ClaimWhereInput[] = [
    {
      subjectType: { equals: 'PERSON', mode: 'insensitive' },
      subjectId: { in: [...people] },
    },
    {
      subjectType: { equals: 'EVENT', mode: 'insensitive' },
      subjectId: { in: [...eventIds] },
    },
  ];
  const claimIds = ids(
    claims,
    await tx.claim.findMany({
      where: { OR: subjectWhere },
      select: { id: true },
    }),
  );
  for (const p of persons) verifyReference(branchIds, p.branchId);
  for (const b of branches) {
    verifyReference(people, b.founderId);
    verifyReference(branchIds, b.parentBranchId);
  }
  for (const s of sources) verifyReference(repositories, s.repositoryId);
  for (const name of names) verifyReference(sourceIds, name.sourceId);
  for (const entry of [...links, ...events]) {
    verifyReference(sourceIds, entry.sourceId);
    verifyReference(claimIds, entry.claimId);
  }
  for (const link of links) {
    verifyReference(people, link.fromPersonId);
    verifyReference(people, link.toPersonId);
  }
  if (links.length) {
    const current = await tx.kinshipRelation.findMany({
      where: { projectId, id: { notIn: links.map((r) => r.id) } },
    });
    validateLineage([...current, ...links]);
  }
  for (const claim of claims) {
    const type = claim.subjectType.toUpperCase();
    if (type !== 'PERSON' && type !== 'EVENT')
      throw new BadRequestException('Invalid claim subject');
    verifyReference(type === 'PERSON' ? people : eventIds, claim.subjectId);
    verifyReference(sourceIds, claim.sourceId);
    verifyReference(evidenceIds, claim.evidenceId);
  }

  // Place is a shared dictionary. Never overwrite entries in use elsewhere.
  if (places.length)
    await tx.place.createMany({ data: places, skipDuplicates: true });
  // Scope every update to the target. An ID collision outside it must fail
  // rather than move the original record into this project.
  for (const row of institutions)
    await tx.institution.upsert({
      where: { id: row.id, projectId },
      create: row,
      update: row,
    });
  for (const row of sources)
    await tx.source.upsert({
      where: { id: row.id, projectId },
      create: row,
      update: row,
    });
  for (const row of evidence)
    await tx.evidence.upsert({
      where: { id: row.id, source: { projectId } },
      create: row,
      update: row,
    });
  // Branches and people can reference each other. Resolve founders last.
  for (const row of branches) {
    const base = { ...row, founderId: undefined, parentBranchId: undefined };
    await tx.branch.upsert({
      where: { id: row.id, projectId },
      create: base,
      update: base,
    });
  }
  for (const row of persons)
    await tx.person.upsert({
      where: { id: row.id, projectId },
      create: row,
      update: row,
    });
  for (const row of names)
    await tx.name.upsert({
      where: { id: row.id, person: { projectId } },
      create: row,
      update: row,
    });
  for (const row of branches)
    await tx.branch.update({
      where: { id: row.id, projectId },
      data: { founderId: row.founderId, parentBranchId: row.parentBranchId },
    });
  for (const row of generations)
    await tx.generation.upsert({
      where: { id: row.id, projectId },
      create: row,
      update: row,
    });
  for (const row of events)
    await tx.event.upsert({
      where: { id: row.id, projectId },
      create: row,
      update: row,
    });
  for (const row of claims)
    await tx.claim.upsert({
      where: { id: row.id, OR: subjectWhere },
      create: row,
      update: row,
    });
  for (const row of links)
    await tx.kinshipRelation.upsert({
      where: { id: row.id, projectId },
      create: row,
      update: row,
    });
  return {
    success: true,
    importedCount: persons.length,
    relationsCount: links.length,
  };
}

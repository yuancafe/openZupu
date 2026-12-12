import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '@openzupu/database';
import { randomUUID } from 'node:crypto';
import { parse } from 'parse-gedcom';
import { PrismaService } from '../prisma/prisma.service';
import {
  parentFirst,
  relationKey,
  validateLineage,
  type Relation,
} from '../kinship-relation/lineage';

// These links have no unambiguous GEDCOM 5.5.1 family role.
// Use a custom pointer so OpenZupu can read them back without guessing sex.
const extensionLinks = new Set([
  'BIOLOGICAL_PARENT_OF',
  'SIBLING_OF',
  'ADOPTED_OUT_TO',
]);

interface GedRecord {
  type: string;
  value?: string;
  data: { xref_id?: string; pointer?: string };
  children: GedRecord[];
}

function parseRecords(text: string): GedRecord[] {
  if (typeof text !== 'string' || !text.trim()) {
    throw new BadRequestException('Select a GEDCOM text file');
  }
  // The parser rejects hyphens in references. Older OpenZupu exports used
  // UUIDs, so renumber pointers locally before parsing, including FAM links.
  const pointers = new Map<string, string>();
  const normalized = text
    .trim()
    .replace(/\r\n?/g, '\n')
    .replace(
      /^(\d+ (?:[A-Z_]+ )?)(@[^@\s]+@)(?= |$)/gm,
      (_match, prefix: string, id: string) => {
        if (!pointers.has(id))
          pointers.set(id, '@X' + (pointers.size + 1) + '@');
        return prefix + pointers.get(id);
      },
    );
  try {
    return parse(normalized).children as unknown as GedRecord[];
  } catch {
    throw new BadRequestException('Malformed GEDCOM file');
  }
}

const field = (node: GedRecord | undefined, name: string) =>
  node?.children.find((child) => child.type === name);

function nameParts(name?: GedRecord) {
  const [first, family, last] = (name?.value ?? '').split('/');
  const surname = (field(name, 'SURN')?.value ?? family ?? '').trim();
  const givenName = (
    field(name, 'GIVN')?.value ??
    (first || last || '')
  ).trim();
  return { surname, givenName: givenName || (surname ? '' : 'Unknown') };
}

function lineValue(value?: string | null) {
  return (value ?? '').replace(/[\r\n]+/g, ' ').trim();
}

@Injectable()
export class GedcomService {
  constructor(private readonly prisma: PrismaService) {}

  async importGedcom(projectId: string, gedcomData: string) {
    const records = parseRecords(gedcomData);
    const ids = new Map<string, string>();
    const adoptions = new Set<string>();
    const persons: Prisma.PersonCreateManyInput[] = [];
    const relations = new Map<string, Prisma.KinshipRelationCreateManyInput>();

    for (const person of records.filter((r) => r.type === 'INDI')) {
      const pointer = person.data.xref_id;
      if (!pointer || ids.has(pointer))
        throw new BadRequestException(
          'Missing or duplicate individual reference',
        );
      const id = randomUUID();
      ids.set(pointer, id);
      const sex = field(person, 'SEX')?.value;
      const death = field(person, 'DEAT');
      persons.push({
        id,
        projectId,
        ...nameParts(field(person, 'NAME')),
        sex: sex === 'M' ? 'Male' : sex === 'F' ? 'Female' : 'Unknown',
        birthDate: field(field(person, 'BIRT'), 'DATE')?.value ?? null,
        deathDate: field(death, 'DATE')?.value ?? null,
        isLiving: !death || death.value === 'N',
        privacyLevel: 'Private',
      });
      for (const link of person.children.filter(
        (item) => item.type === 'FAMC',
      )) {
        if (field(link, 'PEDI')?.value?.toLowerCase() === 'adopted') {
          adoptions.add(link.data.pointer + ':' + id);
        }
      }
    }
    if (!persons.length)
      throw new BadRequestException('No individual records found');

    const resolve = (pointer?: string) => {
      const id = pointer && ids.get(pointer);
      if (!id)
        throw new BadRequestException(
          'Family contains an unresolved individual reference',
        );
      return id;
    };
    const add = (
      fromPersonId: string,
      toPersonId: string,
      relationType: string,
    ) => {
      const row = {
        projectId,
        fromPersonId,
        toPersonId,
        relationType,
        status: 'CONFIRMED',
      };
      relations.set(relationKey(row), row);
    };

    for (const family of records.filter((r) => r.type === 'FAM')) {
      const husband = field(family, 'HUSB');
      const wife = field(family, 'WIFE');
      const father = husband && resolve(husband.data.pointer);
      const mother = wife && resolve(wife.data.pointer);
      if (father && mother) add(father, mother, 'SPOUSE_OF');
      for (const child of family.children.filter((c) => c.type === 'CHIL')) {
        const id = resolve(child.data.pointer);
        const kind = adoptions.has(family.data.xref_id + ':' + id)
          ? 'ADOPTIVE'
          : 'BIOLOGICAL';
        if (father) add(father, id, kind + '_FATHER_OF');
        if (mother) add(mother, id, kind + '_MOTHER_OF');
      }
    }
    for (const person of records.filter((r) => r.type === 'INDI')) {
      for (const link of person.children.filter((r) => r.type === '_OZ_REL')) {
        const type = field(link, 'TYPE')?.value;
        if (type && extensionLinks.has(type))
          add(resolve(person.data.xref_id), resolve(link.data.pointer), type);
      }
    }
    validateLineage([...relations.values()]);

    return this.prisma.$transaction(async (tx) => {
      await tx.person.createMany({ data: persons });
      if (relations.size)
        await tx.kinshipRelation.createMany({ data: [...relations.values()] });
      return {
        success: true,
        importedCount: persons.length,
        relationsCount: relations.size,
      };
    });
  }

  async exportGedcom(projectId: string) {
    const [persons, relations] = await Promise.all([
      this.prisma.person.findMany({ where: { projectId } }),
      this.prisma.kinshipRelation.findMany({ where: { projectId } }),
    ]);
    const people = new Map(
      persons.map((p, i) => [
        p.id,
        { ...p, pointer: '@I' + (i + 1) + '@', links: new Set<string>() },
      ]),
    );
    type Family = {
      pointer: string;
      husband?: string;
      wife?: string;
      children: Map<string, boolean>;
    };
    const families = new Map<string, Family>();
    const family = (husband?: string, wife?: string) => {
      const key = JSON.stringify([husband, wife]);
      let item = families.get(key);
      if (!item) {
        const pointer = '@F' + (families.size + 1) + '@';
        item = { pointer, husband, wife, children: new Map() };
        families.set(key, item);
        for (const id of [husband, wife]) {
          if (id) people.get(id)!.links.add('1 FAMS ' + pointer);
        }
      }
      return item;
    };

    const parents = new Map<string, Relation[]>();
    for (const input of relations) {
      const {
        fromPersonId: from,
        toPersonId: to,
        relationType: type,
      } = parentFirst(input, people.get(input.toPersonId)?.sex);
      const a = people.get(from);
      const b = people.get(to);
      if (!a || !b || a === b) continue; // Never reference an individual outside this file.
      if (type === 'SPOUSE_OF') {
        if (
          a.sex?.toUpperCase() === 'FEMALE' ||
          b.sex?.toUpperCase() === 'MALE'
        )
          family(to, from);
        else family(from, to);
      } else if (/^(BIOLOGICAL|ADOPTIVE)_(FATHER|MOTHER)_OF$/.test(type)) {
        const links = parents.get(to) ?? [];
        links.push({ fromPersonId: from, toPersonId: to, relationType: type });
        parents.set(to, links);
      } else if (extensionLinks.has(type)) {
        a.links.add('1 _OZ_REL ' + b.pointer + '\n2 TYPE ' + type);
      }
    }

    // A remarriage does not make every spouse a parent. Match only explicit
    // parent pairs. Without a confirmed spouse link use single-parent FAMs.
    for (const [child, links] of parents) {
      for (const kind of ['BIOLOGICAL', 'ADOPTIVE']) {
        const fathers = new Set(
          links
            .filter((r) => r.relationType === kind + '_FATHER_OF')
            .map((r) => r.fromPersonId),
        );
        const mothers = new Set(
          links
            .filter((r) => r.relationType === kind + '_MOTHER_OF')
            .map((r) => r.fromPersonId),
        );
        const adopted = kind === 'ADOPTIVE';
        for (const father of fathers) {
          const mother = [...mothers].find((id) =>
            families.has(JSON.stringify([father, id])),
          );
          family(father, mother).children.set(child, adopted);
          if (mother) mothers.delete(mother);
        }
        for (const mother of mothers)
          family(undefined, mother).children.set(child, adopted);
      }
    }

    const familyLines: string[] = [];
    for (const item of families.values()) {
      familyLines.push('0 ' + item.pointer + ' FAM');
      if (item.husband)
        familyLines.push('1 HUSB ' + people.get(item.husband)!.pointer);
      if (item.wife)
        familyLines.push('1 WIFE ' + people.get(item.wife)!.pointer);
      for (const [id, adopted] of item.children) {
        const child = people.get(id)!;
        familyLines.push('1 CHIL ' + child.pointer);
        child.links.add(
          '1 FAMC ' + item.pointer + (adopted ? '\n2 PEDI adopted' : ''),
        );
      }
    }
    const lines = [
      '0 HEAD',
      '1 SOUR OpenZupu',
      '1 GEDC',
      '2 VERS 5.5.1',
      '2 FORM LINEAGE-LINKED',
      '1 CHAR UTF-8',
    ];
    for (const p of people.values()) {
      lines.push(
        '0 ' + p.pointer + ' INDI',
        '1 NAME ' + lineValue(p.givenName) + ' /' + lineValue(p.surname) + '/',
      );
      const sex = p.sex?.toUpperCase();
      lines.push(
        '1 SEX ' + (sex === 'MALE' ? 'M' : sex === 'FEMALE' ? 'F' : 'U'),
      );
      if (p.birthDate) lines.push('1 BIRT', '2 DATE ' + lineValue(p.birthDate));
      if (p.deathDate) lines.push('1 DEAT', '2 DATE ' + lineValue(p.deathDate));
      else if (p.isLiving === false) lines.push('1 DEAT Y');
      lines.push(...p.links);
    }
    return lines.concat(familyLines, '0 TRLR', '').join('\n');
  }
}

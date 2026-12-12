import { BadRequestException, ConflictException } from '@nestjs/common';

export interface Relation {
  fromPersonId: string;
  toPersonId: string;
  relationType: string;
}

export const parentTypes = [
  'BIOLOGICAL_FATHER_OF',
  'BIOLOGICAL_MOTHER_OF',
  'BIOLOGICAL_PARENT_OF',
  'ADOPTIVE_FATHER_OF',
  'ADOPTIVE_MOTHER_OF',
];

export function parentFirst<T extends Relation>(
  relation: T,
  parentSex?: string | null,
): T {
  if (relation.relationType !== 'BIOLOGICAL_CHILD_OF') return relation;
  const sex = parentSex?.toUpperCase();
  return {
    ...relation,
    fromPersonId: relation.toPersonId,
    toPersonId: relation.fromPersonId,
    relationType:
      sex === 'FEMALE'
        ? 'BIOLOGICAL_MOTHER_OF'
        : sex === 'MALE'
          ? 'BIOLOGICAL_FATHER_OF'
          : 'BIOLOGICAL_PARENT_OF',
  };
}

export function relationKey(input: Relation) {
  const { fromPersonId, toPersonId, relationType } = parentFirst(input);
  const pair = [fromPersonId, toPersonId];
  if (['SPOUSE_OF', 'SIBLING_OF'].includes(relationType)) pair.sort();
  const type =
    relationType.startsWith('BIOLOGICAL_') && parentTypes.includes(relationType)
      ? 'BIOLOGICAL_PARENT_OF'
      : relationType;
  return JSON.stringify([type, ...pair]);
}

// An iterative topological sort works equally well for deep trees and shared ancestors.
export function validateLineage(relations: Relation[]) {
  const children = new Map<string, string[]>();
  const indegree = new Map<string, number>();
  for (const input of relations) {
    const {
      fromPersonId: parent,
      toPersonId: child,
      relationType,
    } = parentFirst(input);
    if (
      !parent ||
      !child ||
      parent === child ||
      typeof relationType !== 'string' ||
      !relationType.trim()
    ) {
      throw new BadRequestException(
        'A relationship requires two distinct people and a type',
      );
    }
    if (!parentTypes.includes(relationType)) continue;
    const siblings = children.get(parent) ?? [];
    siblings.push(child);
    children.set(parent, siblings);
    if (!indegree.has(parent)) indegree.set(parent, 0);
    indegree.set(child, (indegree.get(child) ?? 0) + 1);
  }
  const roots = [...indegree.keys()].filter((id) => indegree.get(id) === 0);
  for (const id of roots) {
    for (const child of children.get(id) ?? []) {
      const remaining = indegree.get(child)! - 1;
      indegree.set(child, remaining);
      if (!remaining) roots.push(child);
    }
  }
  if (roots.length !== indegree.size)
    throw new ConflictException(
      'The parent relationships contain an ancestry cycle',
    );
}

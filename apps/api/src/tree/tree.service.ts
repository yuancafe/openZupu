import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { parentFirst, parentTypes } from '../kinship-relation/lineage';
import type { Person } from '@openzupu/database';

type TreeNode = Person & { children: TreeNode[] };

@Injectable()
export class TreeService {
  constructor(private prisma: PrismaService) {}

  async getTraditionalTree(projectId: string, rootPersonId: string, depth = 5) {
    if (!Number.isInteger(depth) || depth < 1 || depth > 64) {
      throw new BadRequestException(
        'Depth must be an integer between 1 and 64',
      );
    }
    const [persons, relations] = await Promise.all([
      this.prisma.person.findMany({ where: { projectId } }),
      this.prisma.kinshipRelation.findMany({
        where: {
          projectId,
          relationType: { in: [...parentTypes, 'BIOLOGICAL_CHILD_OF'] },
        },
        select: { fromPersonId: true, toPersonId: true, relationType: true },
      }),
    ]);

    const personMap = new Map(persons.map((p) => [p.id, p]));
    if (!personMap.has(rootPersonId))
      throw new NotFoundException('Root person not found');
    const children = new Map<string, Set<string>>();
    for (const relation of relations) {
      const { fromPersonId, toPersonId } = parentFirst(relation);
      const ids = children.get(fromPersonId) ?? new Set<string>();
      ids.add(toPersonId);
      children.set(fromPersonId, ids);
    }

    // A child can legitimately appear in multiple branches, but never on its own ancestry path.
    const path = new Set<string>();
    let rendered = 0;
    const buildNode = (
      personId: string,
      currentDepth: number,
    ): TreeNode | null => {
      const person = personMap.get(personId);
      if (!person || currentDepth <= 0 || path.has(personId)) return null;
      if (++rendered > 10000)
        throw new BadRequestException('Tree too large, please reduce depth');
      path.add(personId);
      const descendants: TreeNode[] = [];
      for (const childId of children.get(personId) ?? []) {
        const child = buildNode(childId, currentDepth - 1);
        if (child) descendants.push(child);
      }
      path.delete(personId);
      return { ...person, children: descendants };
    };

    return { treeType: 'traditional', root: buildNode(rootPersonId, depth)! };
  }
}

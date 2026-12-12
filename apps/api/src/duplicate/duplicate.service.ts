import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DuplicateService {
  constructor(private prisma: PrismaService) {}

  async findDuplicates(projectId: string) {
    const persons = await this.prisma.person.findMany({ where: { projectId } });

    const duplicates = [];
    const map = new Map<string, typeof persons>();

    for (const p of persons) {
      if (!p.surname && !p.givenName) continue;
      const key = `${p.surname}|${p.givenName}`;
      const group = map.get(key) ?? [];
      group.push(p);
      map.set(key, group);
    }

    for (const [key, group] of map.entries()) {
      if (group.length > 1) {
        duplicates.push({ key, persons: group });
      }
    }

    return duplicates;
  }
}

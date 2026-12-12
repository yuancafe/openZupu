import { ReplacePoemDto } from './dto/replace-poem.dto';
import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@openzupu/database';

@Injectable()
export class GenerationService {
  constructor(private prisma: PrismaService) {}

  async create(data: Prisma.GenerationUncheckedCreateInput) {
    return this.prisma.generation.create({ data });
  }

  async replacePoem({ projectId, poem, startGeneration = 1 }: ReplacePoemDto) {
    // Array.from keeps supplementary-plane characters (e.g. rare family names) intact.
    const characters = Array.from(poem.replace(/[\s\p{P}]/gu, ''));
    if (
      !characters.length ||
      characters.length > 512 ||
      !characters.every((c) => /^[\p{L}\p{N}]$/u.test(c))
    ) {
      throw new BadRequestException(
        'Enter 1–512 generation characters separated by punctuation or spaces.',
      );
    }
    const data = characters.map((character, index) => ({
      projectId,
      generationNumber: startGeneration + index,
      character,
      poem: poem.trim(),
    }));
    return this.prisma.$transaction(
      async (tx) => {
        await tx.generation.deleteMany({ where: { projectId } });
        await tx.generation.createMany({ data });
        return tx.generation.findMany({
          where: { projectId },
          orderBy: { generationNumber: 'asc' },
        });
      },
      { isolationLevel: 'Serializable' },
    );
  }

  async findAll(projectId?: string) {
    if (projectId) {
      return this.prisma.generation.findMany({
        where: { projectId },
        orderBy: { generationNumber: 'asc' },
      });
    }
    return this.prisma.generation.findMany();
  }

  async findOne(id: string) {
    return this.prisma.generation.findUnique({ where: { id } });
  }

  async update(id: string, data: Prisma.GenerationUncheckedUpdateInput) {
    const fields = { ...data };
    delete fields.projectId;
    return this.prisma.generation.update({ where: { id }, data: fields });
  }

  async remove(id: string) {
    return this.prisma.generation.delete({ where: { id } });
  }
}

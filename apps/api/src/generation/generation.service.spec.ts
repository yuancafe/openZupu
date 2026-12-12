import { GenerationService } from './generation.service';
import { PrismaService } from '../prisma/prisma.service';

describe('GenerationService', () => {
  const generation = {
    deleteMany: jest.fn(),
    createMany: jest.fn(),
    findMany: jest.fn(),
  };
  const $transaction = jest.fn(
    (fn: (tx: { generation: typeof generation }) => Promise<unknown>) =>
      fn({ generation }),
  );
  const service = new GenerationService({
    $transaction,
  } as unknown as PrismaService);

  beforeEach(() => jest.clearAllMocks());

  it('validates the poem before touching previous generations', async () => {
    await expect(
      service.replacePoem({
        projectId: 'p',
        poem: '、，。 ',
        startGeneration: 1,
      }),
    ).rejects.toThrow();
    expect($transaction).not.toHaveBeenCalled();
  });

  it('replaces in one transaction, accounting for rare characters and offset', async () => {
    const poem = '𠮷，祥、安\n康';
    await service.replacePoem({ projectId: 'p', poem, startGeneration: 11 });
    expect($transaction).toHaveBeenCalledTimes(1);
    expect(generation.deleteMany).toHaveBeenCalledWith({
      where: { projectId: 'p' },
    });
    expect(generation.createMany).toHaveBeenCalledWith({
      data: ['𠮷', '祥', '安', '康'].map((character, i) => ({
        projectId: 'p',
        character,
        poem,
        generationNumber: 11 + i,
      })),
    });
  });
});

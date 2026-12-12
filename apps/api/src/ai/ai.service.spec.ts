import { BadRequestException } from '@nestjs/common';
import { recognize } from 'tesseract.js';
import { PrismaService } from '../prisma/prisma.service';
import { AiService } from './ai.service';

jest.mock('tesseract.js', () => ({ recognize: jest.fn() }));

describe('OCR uploads', () => {
  const oCRTask = {
    create: jest.fn().mockResolvedValue({ id: 'job' }),
    update: jest.fn(),
  };
  const service = new AiService({ oCRTask } as unknown as PrismaService);
  const png =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each([
    'file.png',
    'https://example.invalid/scan.png',
    'data:image/jpeg;base64,YWJj',
    'data:image/png;base64,***',
  ])('rejects invalid input before creating a job', async (input) => {
    await expect(service.processOcr('book', input)).rejects.toThrow(
      BadRequestException,
    );
    expect(oCRTask.create).not.toHaveBeenCalled();
    expect(recognize).not.toHaveBeenCalled();
  });

  it('passes bytes to the recognizer and saves the recognized text', async () => {
    (recognize as jest.Mock).mockResolvedValueOnce({ data: { text: '族譜' } });
    await service.processOcr('book', png);
    expect(recognize).toHaveBeenCalledWith(expect.any(Buffer), 'chi_tra');
    expect(oCRTask.update).toHaveBeenCalledWith({
      where: { id: 'job' },
      data: {
        status: 'COMPLETED',
        result: JSON.stringify({ extractedText: '族譜' }),
      },
    });
  });

  it('keeps internal recognizer diagnostics out of persisted task results', async () => {
    (recognize as jest.Mock).mockRejectedValueOnce(
      new Error('internal diagnostic'),
    );
    await service.processOcr('book', png);
    expect(oCRTask.update).toHaveBeenCalledWith({
      where: { id: 'job' },
      data: {
        status: 'FAILED',
        result: JSON.stringify({ error: 'Image recognition failed' }),
      },
    });
  });
});

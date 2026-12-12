import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import * as Tesseract from 'tesseract.js';

const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex');
const maxBytes = 3 * 1024 * 1024;

function decodeUpload(input: string): Buffer {
  if (typeof input !== 'string' || input.length > (maxBytes * 4) / 3 + 32) {
    throw new BadRequestException('Upload a PNG or JPEG of up to 3 MiB');
  }
  const upload = /^data:image\/(png|jpeg);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(
    input,
  );
  if (!upload || upload[2].length % 4 !== 0) {
    throw new BadRequestException('Expected a PNG or JPEG data URI');
  }
  const bytes = Buffer.from(upload[2], 'base64');
  const valid =
    upload[1] === 'png'
      ? bytes.length >= 33 &&
        bytes.subarray(0, 8).equals(pngSignature) &&
        bytes.toString('ascii', 12, 16) === 'IHDR'
      : bytes.length >= 12 &&
        bytes.readUInt16BE(0) === 0xffd8 &&
        bytes[2] === 0xff &&
        bytes.readUInt16BE(bytes.length - 2) === 0xffd9;
  if (!valid || bytes.length > maxBytes) {
    throw new BadRequestException('Invalid or oversized image');
  }
  return bytes;
}

@Injectable()
export class AiService {
  constructor(private prisma: PrismaService) {}

  async processOcr(projectId: string, imageUrl: string) {
    // A string is interpreted by the OCR library as a possible path or URL.
    // Pass only validated upload bytes, never a client-provided location.
    const image = decodeUpload(imageUrl);
    const task = await this.prisma.oCRTask.create({
      data: { projectId, imageUrl, status: 'PROCESSING' },
    });
    let text: string;
    try {
      const result = await Tesseract.recognize(image, 'chi_tra');
      text = result.data.text;
    } catch {
      return this.prisma.oCRTask.update({
        where: { id: task.id },
        data: {
          status: 'FAILED',
          result: JSON.stringify({ error: 'Image recognition failed' }),
        },
      });
    }
    return this.prisma.oCRTask.update({
      where: { id: task.id },
      data: {
        status: 'COMPLETED',
        result: JSON.stringify({ extractedText: text }),
      },
    });
  }
}

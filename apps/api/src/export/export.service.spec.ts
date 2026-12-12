import { ExportService } from './export.service';
import { PrismaService } from '../prisma/prisma.service';

describe('ExportService', () => {
  const mockPrisma = {
    person: { findMany: jest.fn() },
    kinshipRelation: { findMany: jest.fn() },
  };
  const service = new ExportService(mockPrisma as unknown as PrismaService);
  describe('exportGraphML', () => {
    it('should successfully escape XML special characters in person names to prevent XML injection', async () => {
      const mockPerson = {
        id: 'person-123',
        givenName: 'John <script>alert("hack")</script>',
        surname: 'Doe & Sons',
        sex: 'Male',
        birthDate: '1990-01-01',
        deathDate: '2020-01-01',
      };

      mockPrisma.person.findMany.mockResolvedValue([mockPerson]);
      mockPrisma.kinshipRelation.findMany.mockResolvedValue([]);

      const xml = await service.exportGraphML('proj-1');

      // The special characters must be properly escaped
      expect(xml).toContain(
        '<data key="name">John &lt;script&gt;alert(&quot;hack&quot;)&lt;/script&gt; Doe &amp; Sons</data>',
      );
      expect(xml).not.toContain('<script>');
      expect(xml).not.toContain('& Sons');
    });
  });
});

import { restoreProject } from './restore';
import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ImportJsonDto } from './dto/import-json.dto';

function escapeXml(str: string | null | undefined): string {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeCsv(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return '';
  let str = String(val);
  // Escapes Excel formula injection: prefixing with single quote
  if (/^\s*[=+@-]/.test(str) || /^[\t\r\n]/.test(str)) {
    str = `'${str}`;
  }
  // Escape quotes for CSV field quoting
  str = str.replace(/"/g, '""');
  return str;
}

@Injectable()
export class ExportService {
  constructor(private prisma: PrismaService) {}

  async exportGraphML(projectId: string) {
    const persons = await this.prisma.person.findMany({
      where: { projectId },
    });
    const relations = await this.prisma.kinshipRelation.findMany({
      where: { projectId },
    });

    let graphml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    graphml += `<graphml xmlns="http://graphml.graphdrawing.org/xmlns">\n`;
    graphml += `  <key id="name" for="node" attr.name="name" attr.type="string"/>\n`;
    graphml += `  <key id="type" for="edge" attr.name="type" attr.type="string"/>\n`;
    graphml += `  <graph id="G" edgedefault="directed">\n`;

    // Nodes
    for (const p of persons) {
      graphml += `    <node id="${escapeXml(p.id)}">\n`;
      graphml += `      <data key="name">${escapeXml(p.givenName)} ${escapeXml(p.surname)}</data>\n`;
      graphml += `    </node>\n`;
    }

    // GraphML cannot refer to absent nodes in other projects.
    const ids = new Set(persons.map((p) => p.id));
    for (const r of relations) {
      if (!ids.has(r.fromPersonId) || !ids.has(r.toPersonId)) continue;
      graphml += `    <edge source="${escapeXml(r.fromPersonId)}" target="${escapeXml(r.toPersonId)}">\n`;
      graphml += `      <data key="type">${escapeXml(r.relationType)}</data>\n`;
      graphml += `    </edge>\n`;
    }

    graphml += `  </graph>\n`;
    graphml += `</graphml>`;

    return graphml;
  }

  async exportJson(projectId: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const project = await tx.project.findUniqueOrThrow({
          where: { id: projectId },
          include: {
            persons: { include: { names: true } },
            kinshipRelations: {
              where: { fromPerson: { projectId }, toPerson: { projectId } },
            },
            events: true,
            sources: { include: { evidences: true } },
            branches: true,
            generations: true,
          },
        });
        const claims = await tx.claim.findMany({
          where: {
            OR: [
              {
                subjectType: { equals: 'PERSON', mode: 'insensitive' },
                subjectId: { in: project.persons.map((p) => p.id) },
              },
              {
                subjectType: { equals: 'EVENT', mode: 'insensitive' },
                subjectId: { in: project.events.map((e) => e.id) },
              },
            ],
          },
        });
        const institutions = await tx.institution.findMany({
          where: { projectId },
        });
        const ids = [
          ...project.persons.flatMap((p) => [
            p.nativePlaceId,
            p.ancestralPlaceId,
            p.residencePlaceId,
          ]),
          ...project.events.map((e) => e.placeId),
          ...institutions.map((i) => i.locationId),
        ].filter((id): id is string => Boolean(id));
        const places = await tx.place.findMany({
          where: { id: { in: [...new Set(ids)] } },
        });
        return { ...project, claims, institutions, places };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async importJson(projectId: string, data: ImportJsonDto) {
    return this.prisma.$transaction(
      (tx) => restoreProject(tx, projectId, data),
      { isolationLevel: 'Serializable', timeout: 60000 },
    );
  }

  async exportCsv(
    projectId: string,
    type: 'persons' | 'relations',
  ): Promise<string> {
    const BOM = '\ufeff';
    if (type !== 'persons' && type !== 'relations')
      throw new BadRequestException('Unknown CSV type');
    if (type === 'persons') {
      const persons = await this.prisma.person.findMany({
        where: { projectId },
      });
      let csv = 'id,surname,givenName,sex,birthDate,deathDate,isLiving\r\n';
      for (const p of persons) {
        const isLivingStr = p.isLiving ? 'true' : 'false';
        csv += `"${escapeCsv(p.id)}","${escapeCsv(p.surname)}","${escapeCsv(p.givenName)}","${escapeCsv(p.sex)}","${escapeCsv(p.birthDate)}","${escapeCsv(p.deathDate)}","${escapeCsv(isLivingStr)}"\r\n`;
      }
      return BOM + csv;
    } else {
      const relations = await this.prisma.kinshipRelation.findMany({
        where: {
          projectId,
          fromPerson: { projectId },
          toPerson: { projectId },
        },
      });
      let csv = 'id,fromPersonId,toPersonId,relationType,status,confidence\r\n';
      for (const r of relations) {
        csv += `"${escapeCsv(r.id)}","${escapeCsv(r.fromPersonId)}","${escapeCsv(r.toPersonId)}","${escapeCsv(r.relationType)}","${escapeCsv(r.status)}","${escapeCsv(r.confidence)}"\r\n`;
      }
      return BOM + csv;
    }
  }
}

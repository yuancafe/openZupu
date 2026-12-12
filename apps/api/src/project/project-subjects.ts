import { PrismaService } from '../prisma/prisma.service';

// Claim and CustomField refer to different tables by a type/ID pair.
// When listing a whole project, constrain both halves of each pair.
export async function projectSubjects(
  prisma: PrismaService,
  projectId: string,
) {
  const query = { where: { projectId }, select: { id: true } };
  const [people, events] = await Promise.all([
    prisma.person.findMany(query),
    prisma.event.findMany(query),
  ]);
  return [
    { type: 'PERSON', ids: people.map((p) => p.id) },
    { type: 'EVENT', ids: events.map((event) => event.id) },
  ];
}

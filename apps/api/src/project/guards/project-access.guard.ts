import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { ProjectService } from '../project.service';
import { PrismaService } from '../../prisma/prisma.service';

type Input = Record<string, unknown>;
type GuardRequest = {
  method: string;
  path: string;
  params: Record<string, string>;
  query?: Input;
  body?: Input;
  user?: { userId: string; username?: string; role: string };
};

// IDs accepted as fields of create/update DTOs. A reference must not silently
// attach data from another project, even when the caller owns both projects.
// Kinship endpoints have their own cross-project authorization in the service.
const references: Record<string, Record<string, string>> = {
  persons: { branchId: 'branches' },
  'kinship-relation': { sourceId: 'sources', claimId: 'claims' },
  branches: { parentBranchId: 'branches', founderId: 'persons' },
  names: { personId: 'persons', sourceId: 'sources' },
  events: { sourceId: 'sources', claimId: 'claims' },
  sources: { repositoryId: 'institutions' },
  evidences: { sourceId: 'sources' },
  claims: { sourceId: 'sources', evidenceId: 'evidences' },
  'institution-relations': {
    personId: 'persons',
    institutionId: 'institutions',
  },
  'status-records': { personId: 'persons' },
  'office-occupations': { personId: 'persons' },
  'social-associations': { fromId: 'persons', toId: 'persons' },
};

@Injectable()
export class ProjectAccessGuard implements CanActivate {
  constructor(
    private readonly projectService: ProjectService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<GuardRequest>();
    const { method, path, params, user } = request;
    const query = request.query ?? {};
    const body = request.body ?? {};
    const route = path
      .toLowerCase()
      .replace(/^\/api(?=\/|$)/, '')
      .replace(/\/$/, '');
    const [, resource, , action] = route.split('/');
    const read = method === 'GET' || method === 'HEAD';

    // The demo account remains read-only even on endpoints without a project
    // (new projects, profile changes) and RPCs that use POST for reads.
    if (
      process.env.DEMO_MODE === 'true' &&
      user?.username === 'guest' &&
      !read &&
      resource !== 'auth'
    ) {
      const readOnlyCall =
        route === '/mcp/call' &&
        typeof body.name === 'string' &&
        [
          'list_projects',
          'search_persons',
          'get_person_details',
          'find_duplicates',
          'export_graphml',
        ].includes(body.name);
      if (!readOnlyCall) return false;
    }

    // The global JWT guard runs first. MCP authorizes each tool separately.
    if (
      !route ||
      resource === 'auth' ||
      resource === 'mcp' ||
      route === '/federation/search'
    ) {
      return true;
    }
    if (!user?.userId) return false;
    const admin = user.role === 'ADMIN';

    // System resources must never acquire project privileges via a query parameter.
    if (resource === 'users') return admin || params.id === user.userId;
    if (resource === 'revisions') return admin && read;
    if (resource === 'federation') return admin;
    if (resource === 'places') {
      // Place names form a shared dictionary. Only administrators may mutate
      // existing entries. Editors may contribute new ones from their project.
      if (read || admin) return true;
      if (method !== 'POST') return false;
    }
    if (route === '/projects') return read || method === 'POST';

    const input = read ? query : body;
    const links = references[resource] ?? {};
    const fields = Object.keys(links).filter((key) => body[key] != null);
    const subject = resource === 'claims' || resource === 'custom-fields';
    const subjectType = resource === 'claims' ? 'subjectType' : 'entityType';
    const subjectId = resource === 'claims' ? 'subjectId' : 'entityId';
    const hasSubject =
      subject &&
      (input[subjectType] !== undefined || input[subjectId] !== undefined);

    if (
      admin &&
      (read || (!fields.length && !hasSubject && body.projectId === undefined))
    ) {
      return true;
    }

    // Resolve the stored resource first; the caller's projectId is never an
    // alternative to a missing record or to a different stored project.
    let projectId: unknown;
    if (params.projectId) {
      projectId = params.projectId;
    } else if (params.id) {
      projectId = await this.resolveProjectId(resource, params.id);
    } else if (hasSubject || (subject && !read)) {
      projectId = await this.resolveSubject(
        input[subjectType],
        input[subjectId],
      );
    } else if (resource === 'names' && input.personId !== undefined) {
      projectId = await this.resolveProjectId('persons', input.personId);
    } else if (resource === 'evidences' && input.sourceId !== undefined) {
      projectId = await this.resolveProjectId('sources', input.sourceId);
    } else if (
      resource === 'kinship-relation' &&
      read &&
      query.personId &&
      !query.projectId
    ) {
      projectId = await this.resolveProjectId('persons', query.personId);
    } else {
      // Never authorize a list using a request body the controller won't use.
      projectId = read ? query.projectId : (body.projectId ?? query.projectId);
    }

    if (typeof projectId !== 'string' || !projectId.trim()) {
      throw new BadRequestException(
        'A valid project or parent record is required',
      );
    }
    if (
      (query.projectId !== undefined && query.projectId !== projectId) ||
      (body.projectId !== undefined && body.projectId !== projectId)
    ) {
      throw new BadRequestException('Project does not match this resource');
    }

    const ownerOnly =
      resource === 'projects' && (params.id || action === 'members');
    if (!admin) {
      const minRole = read ? 'VIEWER' : ownerOnly ? 'OWNER' : 'EDITOR';
      await this.projectService.checkProjectAccess(
        projectId,
        user.userId,
        minRole,
      );
    }

    if (!read) {
      if (
        params.id &&
        hasSubject &&
        (await this.resolveSubject(body[subjectType], body[subjectId])) !==
          projectId
      ) {
        throw new BadRequestException(
          'Subject does not belong to this project',
        );
      }
      for (const key of fields) {
        // On creation these parent IDs have already supplied the project above.
        if (
          !params.id &&
          ((resource === 'names' && key === 'personId') ||
            (resource === 'evidences' && key === 'sourceId'))
        )
          continue;
        if (
          (await this.resolveProjectId(links[key], body[key])) !== projectId
        ) {
          throw new BadRequestException(
            key + ' does not belong to this project',
          );
        }
      }
    }
    return true;
  }

  private resolveSubject(type: unknown, id: unknown) {
    if (typeof type === 'string') {
      if (type.toUpperCase() === 'PERSON')
        return this.resolveProjectId('persons', id);
      if (type.toUpperCase() === 'EVENT')
        return this.resolveProjectId('events', id);
    }
    throw new BadRequestException('Expected a PERSON or EVENT subject');
  }

  private async resolveProjectId(
    resource: string,
    id: unknown,
  ): Promise<string | undefined> {
    if (typeof id !== 'string' || !id)
      throw new BadRequestException('Invalid record ID');
    const lookup = { where: { id }, select: { projectId: true } };
    switch (resource) {
      case 'projects':
        return id;
      case 'persons':
        return (await this.prisma.person.findUnique(lookup))?.projectId;
      case 'branches':
        return (await this.prisma.branch.findUnique(lookup))?.projectId;
      case 'kinship-relation':
        return (await this.prisma.kinshipRelation.findUnique(lookup))
          ?.projectId;
      case 'ocr-tasks':
        return (await this.prisma.oCRTask.findUnique(lookup))?.projectId;
      case 'institution-relations':
        return (await this.prisma.institutionRelation.findUnique(lookup))
          ?.projectId;
      case 'status-records':
        return (await this.prisma.statusRecord.findUnique(lookup))?.projectId;
      case 'social-associations':
        return (await this.prisma.socialAssociation.findUnique(lookup))
          ?.projectId;
      case 'sources':
        return (await this.prisma.source.findUnique(lookup))?.projectId;
      case 'office-occupations':
        return (await this.prisma.officeOccupation.findUnique(lookup))
          ?.projectId;
      case 'institutions':
        return (await this.prisma.institution.findUnique(lookup))?.projectId;
      case 'events':
        return (await this.prisma.event.findUnique(lookup))?.projectId;
      case 'generations':
        return (await this.prisma.generation.findUnique(lookup))?.projectId;
      case 'evidences': {
        const row = await this.prisma.evidence.findUnique({
          where: { id },
          select: { source: { select: lookup.select } },
        });
        return row?.source.projectId;
      }
      case 'names': {
        const row = await this.prisma.name.findUnique({
          where: { id },
          select: { person: { select: lookup.select } },
        });
        return row?.person.projectId;
      }
      case 'custom-fields': {
        const row = await this.prisma.customField.findUnique({
          where: { id },
          select: { entityType: true, entityId: true },
        });
        return row
          ? this.resolveSubject(row.entityType, row.entityId)
          : undefined;
      }
      case 'claims': {
        const row = await this.prisma.claim.findUnique({
          where: { id },
          select: { subjectType: true, subjectId: true },
        });
        return row
          ? this.resolveSubject(row.subjectType, row.subjectId)
          : undefined;
      }
      default:
        return undefined;
    }
  }
}

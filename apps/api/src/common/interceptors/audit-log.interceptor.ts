/* eslint-disable */
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, defer } from 'rxjs';
import { concatMap } from 'rxjs/operators';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class AuditLogInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const { method, path, params, user } = request;

    if (!user || !['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      return next.handle();
    }

    const entityType = this.getEntityType(path);
    if (!entityType) {
      return next.handle();
    }

    const userId = user.userId;
    const resourceId = params?.id || params?.memberId || params?.peerId;
    const modelName = this.getModelName(entityType);

    // Prisma executes lazily, so await the snapshot before subscribing to
    // the mutation. A failed audit must not make a completed edit look failed.
    return defer(async () => {
      if (
        !resourceId ||
        !['PATCH', 'PUT', 'DELETE'].includes(method) ||
        !modelName
      ) {
        return null;
      }
      try {
        return await (this.prisma as any)[modelName].findUnique({
          where: { id: resourceId },
        });
      } catch {
        return null;
      }
    }).pipe(
      concatMap((before) =>
        next.handle().pipe(
          concatMap(async (response) => {
            const entityId = resourceId || response?.id;
            if (!entityId) return response;
            const action =
              method === 'DELETE'
                ? 'DELETE'
                : method === 'POST'
                  ? 'CREATE'
                  : 'UPDATE';
            try {
              const changes = JSON.stringify(
                {
                  action,
                  before,
                  after: action === 'DELETE' ? null : response,
                },
                (key, value) => (this.redacted.has(key) ? undefined : value),
              );
              await this.prisma.revision.create({
                data: { entityType, entityId, changes, userId },
              });
            } catch (e) {
              console.error('Audit logging failed:', e);
            }
            return response;
          }),
        ),
      ),
    );
  }

  private readonly redacted = new Set([
    'password',
    'passwordHash',
    'token',
    'accessToken',
    'access_token',
    'refreshToken',
    'refresh_token',
    'apiKey',
    'avatarUrl',
    'imageUrl',
    'dnaMarkers',
    'dnaSampleId',
    'patrilinealDna',
    'matrilinealDna',
  ]);

  private getEntityType(path: string): string | null {
    const pathLower = path.toLowerCase();
    if (pathLower.includes('/federation/peers')) return 'FEDERATION_PEER';
    if (pathLower.includes('/members')) return 'PROJECT_MEMBER';
    if (pathLower.endsWith('/cross-check')) return null;
    if (pathLower.endsWith('/ai/ocr')) return 'OCR_TASK';
    if (pathLower.includes('/persons')) return 'PERSON';
    if (pathLower.includes('/branches')) return 'BRANCH';
    if (pathLower.includes('/kinship-relation')) return 'KINSHIP_RELATION';
    if (pathLower.includes('/ocr-tasks')) return 'OCR_TASK';
    if (pathLower.includes('/evidences')) return 'EVIDENCE';
    if (pathLower.includes('/institution-relations'))
      return 'INSTITUTION_RELATION';
    if (pathLower.includes('/status-records')) return 'STATUS_RECORD';
    if (pathLower.includes('/social-associations')) return 'SOCIAL_ASSOCIATION';
    if (pathLower.includes('/custom-fields')) return 'CUSTOM_FIELD';
    if (pathLower.includes('/sources')) return 'SOURCE';
    if (pathLower.includes('/office-occupations')) return 'OFFICE_OCCUPATION';
    if (pathLower.includes('/institutions')) return 'INSTITUTION';
    if (pathLower.includes('/names')) return 'NAME';
    if (pathLower.includes('/places')) return 'PLACE';
    if (pathLower.includes('/events')) return 'EVENT';
    if (pathLower.includes('/generations')) return 'GENERATION';
    if (pathLower.includes('/claims')) return 'CLAIM';
    if (
      pathLower.includes('/projects') &&
      !pathLower.includes('/export') &&
      !pathLower.includes('/gedcom')
    )
      return 'PROJECT';
    return null;
  }

  private getModelName(entityType: string): string | null {
    const mapping: { [key: string]: string } = {
      FEDERATION_PEER: 'federationPeer',
      PROJECT_MEMBER: 'projectMember',
      PERSON: 'person',
      BRANCH: 'branch',
      KINSHIP_RELATION: 'kinshipRelation',
      OCR_TASK: 'oCRTask',
      EVIDENCE: 'evidence',
      INSTITUTION_RELATION: 'institutionRelation',
      STATUS_RECORD: 'statusRecord',
      SOCIAL_ASSOCIATION: 'socialAssociation',
      CUSTOM_FIELD: 'customField',
      SOURCE: 'source',
      OFFICE_OCCUPATION: 'officeOccupation',
      INSTITUTION: 'institution',
      NAME: 'name',
      PLACE: 'place',
      EVENT: 'event',
      GENERATION: 'generation',
      CLAIM: 'claim',
      PROJECT: 'project',
    };
    return mapping[entityType] || null;
  }
}

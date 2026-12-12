import { Module } from '@nestjs/common';
import { McpController } from './mcp.controller';
import { McpService } from './mcp.service';
import { PrismaModule } from '../prisma/prisma.module';
import { KinshipRelationModule } from '../kinship-relation/kinship-relation.module';
import { ProjectModule } from '../project/project.module';

@Module({
  imports: [PrismaModule, ProjectModule, KinshipRelationModule],
  controllers: [McpController],
  providers: [McpService],
})
export class McpModule {}

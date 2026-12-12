import { ApiTags } from '@nestjs/swagger';
import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  Query,
  Request,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { KinshipRelationService } from './kinship-relation.service';
import { CreateKinshipRelationDto } from './dto/create-kinship-relation.dto';
import { UpdateKinshipRelationDto } from './dto/update-kinship-relation.dto';

type AuthenticatedRequest = { user: { userId: string; role: string } };

@Controller('kinship-relation')
@ApiTags('KinshipRelation')
@UseGuards(AuthGuard('jwt'))
export class KinshipRelationController {
  constructor(
    private readonly kinshipRelationService: KinshipRelationService,
  ) {}

  @Post()
  create(
    @Request() req: AuthenticatedRequest,
    @Body() createDto: CreateKinshipRelationDto,
  ) {
    return this.kinshipRelationService.create(createDto, req.user);
  }

  @Get()
  findAll(
    @Request() req: AuthenticatedRequest,
    @Query('projectId') projectId?: string,
    @Query('personId') personId?: string,
  ) {
    return this.kinshipRelationService.findAll(projectId, personId, req.user);
  }

  @Get(':id')
  findOne(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.kinshipRelationService.findOne(id, req.user);
  }

  @Patch(':id')
  update(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() updateDto: UpdateKinshipRelationDto,
  ) {
    return this.kinshipRelationService.update(id, updateDto, req.user);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.kinshipRelationService.remove(id);
  }
}

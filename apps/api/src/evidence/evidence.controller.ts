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
import { EvidenceService } from './evidence.service';
import { CreateEvidenceDto } from './dto/create-evidence.dto';
import { UpdateEvidenceDto } from './dto/update-evidence.dto';
import { AuthGuard } from '@nestjs/passport';

@Controller('evidences')
@ApiTags('Evidence')
@UseGuards(AuthGuard('jwt'))
export class EvidenceController {
  constructor(private readonly service: EvidenceService) {}

  @Post()
  create(@Body() createDto: CreateEvidenceDto) {
    return this.service.create(createDto);
  }

  @Get()
  findAll(
    @Query('projectId') projectId?: string,
    @Query('sourceId') sourceId?: string,
  ) {
    return this.service.findAll(projectId, sourceId);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateDto: UpdateEvidenceDto) {
    return this.service.update(id, updateDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}

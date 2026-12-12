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
import { CustomFieldService } from './custom-field.service';
import { CreateCustomFieldDto } from './dto/create-custom-field.dto';
import { UpdateCustomFieldDto } from './dto/update-custom-field.dto';
import { AuthGuard } from '@nestjs/passport';

@Controller('custom-fields')
@ApiTags('CustomField')
@UseGuards(AuthGuard('jwt'))
export class CustomFieldController {
  constructor(private readonly service: CustomFieldService) {}

  @Post()
  create(@Body() createDto: CreateCustomFieldDto) {
    return this.service.create(createDto);
  }

  @Get()
  findAll(
    @Query('entityType') entityType?: string,
    @Query('entityId') entityId?: string,
    @Query('projectId') projectId?: string,
  ) {
    return this.service.findAll(entityType, entityId, projectId);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateDto: UpdateCustomFieldDto) {
    return this.service.update(id, updateDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}

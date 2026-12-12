import { IsArray, IsOptional } from 'class-validator';

export class ImportJsonDto {
  @IsArray()
  @IsOptional()
  persons?: unknown[];

  @IsArray()
  @IsOptional()
  kinshipRelations?: unknown[];

  @IsArray()
  @IsOptional()
  events?: unknown[];

  @IsArray()
  @IsOptional()
  sources?: unknown[];

  @IsArray()
  @IsOptional()
  branches?: unknown[];

  @IsArray()
  @IsOptional()
  generations?: unknown[];

  @IsArray()
  @IsOptional()
  claims?: unknown[];

  @IsArray()
  @IsOptional()
  institutions?: unknown[];

  @IsArray()
  @IsOptional()
  places?: unknown[];
}

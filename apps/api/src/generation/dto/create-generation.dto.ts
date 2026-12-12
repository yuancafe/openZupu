import { IsString, IsInt, Min, Matches, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateGenerationDto {
  @ApiProperty({ required: true })
  @IsString()
  projectId: string;

  @ApiProperty({ required: true })
  @IsInt()
  @Min(1)
  generationNumber: number;

  @ApiProperty({ required: true })
  @IsString()
  @Matches(/\S/)
  character: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  poem?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  notes?: string;
}

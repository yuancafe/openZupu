import {
  IsInt,
  IsNotEmpty,
  IsString,
  MaxLength,
  Max,
  Min,
} from 'class-validator';

export class ReplacePoemDto {
  @IsString()
  @IsNotEmpty()
  projectId: string;

  @IsString()
  @MaxLength(4096)
  poem: string;

  @IsInt()
  @Min(1)
  @Max(100000)
  startGeneration = 1;
}

import { Type } from 'class-transformer';
import {
  IsString,
  IsUrl,
  IsOptional,
  IsInt,
  Min,
  Max,
  IsNotEmpty,
} from 'class-validator';

export class CreatePeerDto {
  @IsString()
  name: string;

  @IsUrl({ protocols: ['https'], require_tld: true })
  url: string;

  @IsString()
  @IsOptional()
  apiKey?: string;

  @IsString()
  @IsOptional()
  remoteProjectId?: string;

  @IsString()
  @IsOptional()
  notes?: string;
}

export class FederatedSearchQueryDto {
  @IsString()
  @IsNotEmpty()
  projectId: string;

  @IsString()
  @IsOptional()
  surname?: string;

  @IsString()
  @IsOptional()
  givenName?: string;

  @IsString()
  @IsOptional()
  sex?: string;

  @Type(() => Number)
  @IsInt()
  @IsOptional()
  birthYear?: number;

  @IsString()
  @IsOptional()
  generationCharacter?: string;

  @Type(() => Number)
  @IsInt()
  @IsOptional()
  generationNumber?: number;

  @IsString()
  @IsOptional()
  ancestralPlace?: string;

  @Type(() => Number)
  @IsInt()
  @IsOptional()
  @Min(1)
  @Max(50)
  take?: number;
}

export class LinkFederatedDto {
  @IsString()
  federatedId: string;

  @IsUrl()
  externalLink: string;
}

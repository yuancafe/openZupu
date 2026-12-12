import { IsString, IsOptional, IsIn } from 'class-validator';

export class AddProjectMemberDto {
  @IsString()
  @IsOptional()
  userId?: string;

  @IsString()
  @IsOptional()
  username?: string;

  @IsString()
  @IsOptional()
  email?: string;

  @IsIn(['OWNER', 'ADMIN', 'EDITOR', 'VIEWER'])
  role: string;
}

export class UpdateProjectMemberDto {
  @IsIn(['OWNER', 'ADMIN', 'EDITOR', 'VIEWER'])
  role: string;
}

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export const MEDIA_KINDS = ['VIDEO', 'IMAGE', 'DOCUMENT'] as const;
export const MEDIA_STATUSES = [
  'PENDING',
  'ANALYZING',
  'PROCESSING',
  'AVAILABLE',
  'FAILED',
  'QUARANTINED',
] as const;

export class CreateUploadDto {
  @ApiProperty({ enum: MEDIA_KINDS }) @IsIn(MEDIA_KINDS) kind!: (typeof MEDIA_KINDS)[number];
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(160) title!: string;
  @ApiProperty({ description: 'Nom d’origine (affichage seulement)' })
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  fileName!: string;
  @ApiProperty({ description: 'Type MIME déclaré par le navigateur' })
  @IsString()
  @Matches(/^[a-z]+\/[a-z0-9.+-]+$/)
  @MaxLength(100)
  contentType!: string;
  @ApiProperty({ description: 'Taille exacte en octets' })
  @IsInt()
  @Min(1)
  size!: number;
}

export class MediaListQueryDto {
  @ApiPropertyOptional({ enum: MEDIA_KINDS })
  @IsOptional()
  @IsIn(MEDIA_KINDS)
  kind?: (typeof MEDIA_KINDS)[number];
  @ApiPropertyOptional({ enum: MEDIA_STATUSES })
  @IsOptional()
  @IsIn(MEDIA_STATUSES)
  status?: (typeof MEDIA_STATUSES)[number];
  @ApiPropertyOptional({ enum: ['mine', 'all'] })
  @IsOptional()
  @IsIn(['mine', 'all'])
  scope?: 'mine' | 'all';
}

export class UpdateMediaDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(160) title!: string;
}

export class ChapterDto {
  @ApiProperty() @IsInt() @Min(0) @Max(86400) startSeconds!: number;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(120) title!: string;
}

export class ChaptersDto {
  @ApiProperty({ type: [ChapterDto] })
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ChapterDto)
  chapters!: ChapterDto[];
}

export const SUBTITLE_LANG = /^[a-z]{2,3}(-[A-Z]{2})?$/;

export class SubtitleDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(60) label!: string;
  @ApiProperty({ description: 'Contenu WebVTT (512 Ko max)' })
  @IsString()
  @MaxLength(512 * 1024)
  vtt!: string;
}

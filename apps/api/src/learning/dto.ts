import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { SLUG_PATTERN } from '@itcamp/content';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class EnrollDto {
  @Matches(SLUG_PATTERN) @MaxLength(80) courseSlug!: string;
}

export class ProgressDto {
  @IsOptional() @IsInt() @Min(0) @Max(100) readPercent?: number;
  @IsOptional() @IsInt() @Min(0) @Max(86400) videoSeconds?: number;
  /** true : leçon terminée ; false : remise « en cours ». Absent : inchangé. */
  @IsOptional() @IsBoolean() completed?: boolean;
}

export class NoteQueryDto {
  @IsOptional() @Matches(SLUG_PATTERN) @MaxLength(80) course?: string;
  @IsOptional() @Matches(SLUG_PATTERN) @MaxLength(80) lesson?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100000) offset?: number;
}

export class NoteExportQueryDto {
  @IsOptional() @Matches(SLUG_PATTERN) @MaxLength(80) course?: string;
  @IsOptional() @IsIn(['json', 'markdown']) format?: 'json' | 'markdown';
}

export class CreateNoteDto {
  @Matches(SLUG_PATTERN) @MaxLength(80) courseSlug!: string;
  @IsOptional() @Matches(SLUG_PATTERN) @MaxLength(80) lessonSlug?: string;
  @IsOptional() @Matches(/^[A-Za-z0-9_-]{1,40}$/) blockId?: string;
  @IsOptional() @IsInt() @Min(0) @Max(86400) videoSeconds?: number;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(5000) body!: string;
}

export class UpdateNoteDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(5000) body!: string;
}

export class CollectionDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(80) name!: string;
}

export class CreateBookmarkDto {
  @Matches(SLUG_PATTERN) @MaxLength(80) courseSlug!: string;
  @IsOptional() @Matches(SLUG_PATTERN) @MaxLength(80) lessonSlug?: string;
  @IsOptional() @IsUUID('4') collectionId?: string;
}

export class MoveBookmarkDto {
  /** null : retirer de la collection. */
  @ValidateIf((_o, v) => v !== null) @IsUUID('4') collectionId!: string | null;
}

export class SearchQueryDto {
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(100) q!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit?: number;
}

export class GrantEnrollmentDto {
  @Transform(trim) @IsEmail() @MaxLength(254) email!: string;
}

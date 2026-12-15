import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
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
  ValidateNested,
} from 'class-validator';
import {
  COURSE_LEVELS,
  COURSE_STATUSES,
  COURSE_VISIBILITIES,
  SLUG_PATTERN,
  type CourseLevel,
  type CourseStatus,
  type CourseVisibility,
} from '@itcamp/content';

const SLUG_MESSAGE = 'slug : minuscules, chiffres et tirets';

export class ExpectedVersionDto {
  @ApiProperty({ description: 'Version connue du client (détection de conflits)' })
  @IsInt()
  @Min(1)
  expectedVersion!: number;
}

export class CreateCourseDto {
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(160) title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(SLUG_PATTERN, { message: SLUG_MESSAGE })
  @MaxLength(80)
  slug?: string;
}

export class UpdateCourseDto extends ExpectedVersionDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(160) title?: string;
  @IsOptional() @Matches(SLUG_PATTERN, { message: SLUG_MESSAGE }) @MaxLength(80) slug?: string;
  @IsOptional() @IsString() @MaxLength(255) subtitle?: string;
  @IsOptional() @IsString() @MaxLength(10000) description?: string;
  @IsOptional() @IsIn(COURSE_LEVELS) level?: CourseLevel;
  @IsOptional() @Matches(/^[a-z]{2}(-[A-Z]{2})?$/) language?: string;
  @IsOptional() @IsIn(COURSE_VISIBILITIES) visibility?: CourseVisibility;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100000) estimatedMinutes?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(300, { each: true })
  objectives?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(300, { each: true })
  prerequisites?: string[];

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID('4')
  domainId?: string | null;

  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsUUID('4', { each: true }) categoryIds?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsUUID('4', { each: true }) tagIds?: string[];
}

export class CreateModuleDto {
  @IsString() @MinLength(1) @MaxLength(160) title!: string;
}

export class UpdateModuleDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(160) title?: string;
  @IsOptional() @IsString() @MaxLength(1000) summary?: string;
}

export class CreateLessonDto {
  @IsString() @MinLength(1) @MaxLength(160) title!: string;
}

export class UpdateLessonDto extends ExpectedVersionDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(160) title?: string;
  @IsOptional() @Matches(SLUG_PATTERN, { message: SLUG_MESSAGE }) @MaxLength(80) slug?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(10000) estimatedMinutes?: number;

  @ApiPropertyOptional({ description: 'Blocs, validés par le schéma @itcamp/content' })
  @IsOptional()
  @IsArray()
  content?: unknown[];
}

export class StructureModuleDto {
  @IsUUID('4') id!: string;
  @IsArray() @ArrayMaxSize(200) @IsUUID('4', { each: true }) lessonIds!: string[];
}

export class UpdateStructureDto extends ExpectedVersionDto {
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => StructureModuleDto)
  modules!: StructureModuleDto[];
}

export class TransitionDto {
  @ApiProperty({ enum: COURSE_STATUSES }) @IsIn(COURSE_STATUSES) to!: CourseStatus;
  @IsOptional() @IsString() @MaxLength(2000) comment?: string;
  @ApiPropertyOptional({ description: 'Date de publication (programmation)' })
  @IsOptional()
  @IsDateString({ strict: true })
  publishAt?: string;
}

export class AuthoringListQueryDto {
  @IsOptional() @IsIn(COURSE_STATUSES) status?: CourseStatus;
  @IsOptional() @IsIn(['mine', 'all']) scope?: 'mine' | 'all';
}

export class CatalogQueryDto {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Matches(SLUG_PATTERN) domain?: string;
  @IsOptional() @Matches(SLUG_PATTERN) category?: string;
  @IsOptional() @Matches(SLUG_PATTERN) tag?: string;
  @IsOptional() @IsIn(COURSE_LEVELS) level?: CourseLevel;
  @IsOptional() @Matches(/^[a-z]{2}(-[A-Z]{2})?$/) language?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(10000) offset?: number;
}

export class ExportQueryDto {
  @IsOptional() @IsIn(['json', 'markdown']) format?: 'json' | 'markdown';
}

// --- Taxonomie et parcours (administration) ---

export class TaxonomyItemDto {
  @IsString() @MinLength(1) @MaxLength(120) name!: string;
  @Matches(SLUG_PATTERN, { message: SLUG_MESSAGE }) @MaxLength(80) slug!: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
}

export class DomainDto extends TaxonomyItemDto {
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsUUID('4') parentId?: string | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(10000) position?: number;
}

export class UpdateTaxonomyItemDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(120) name?: string;
  @IsOptional() @Matches(SLUG_PATTERN, { message: SLUG_MESSAGE }) @MaxLength(80) slug?: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
}

export class UpdateDomainDto extends UpdateTaxonomyItemDto {
  @IsOptional() @IsUUID('4') parentId?: string | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(10000) position?: number;
}

export class PathDto {
  @IsString() @MinLength(3) @MaxLength(160) title!: string;
  @Matches(SLUG_PATTERN, { message: SLUG_MESSAGE }) @MaxLength(80) slug!: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsOptional() @IsUUID('4') domainId?: string | null;
  @IsOptional() @IsBoolean() isPublished?: boolean;
}

export class UpdatePathDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(160) title?: string;
  @IsOptional() @Matches(SLUG_PATTERN, { message: SLUG_MESSAGE }) @MaxLength(80) slug?: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsOptional() @IsUUID('4') domainId?: string | null;
  @IsOptional() @IsBoolean() isPublished?: boolean;
}

export class PathCoursesDto {
  @IsArray() @ArrayMaxSize(100) @IsUUID('4', { each: true }) courseIds!: string[];
}

export class RoadmapNodeDto {
  @IsUUID('4') courseId!: string;
  @IsInt() @Min(-100000) @Max(100000) x!: number;
  @IsInt() @Min(-100000) @Max(100000) y!: number;
}

export class RoadmapEdgeDto {
  @IsUUID('4') from!: string;
  @IsUUID('4') to!: string;
}

export class RoadmapDto {
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => RoadmapNodeDto)
  nodes!: RoadmapNodeDto[];

  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => RoadmapEdgeDto)
  edges!: RoadmapEdgeDto[];
}

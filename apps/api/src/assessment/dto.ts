import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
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
  ASSIGNMENT_KINDS,
  DIFFICULTIES,
  QUESTION_TYPES,
  REVEAL_POLICIES,
  type AssignmentKind,
  type Difficulty,
  type QuestionType,
  type RevealPolicy,
} from '@itcamp/content';

/** Définition d'une question : `spec` est validé par le schéma strict de @itcamp/content (zod). */
export class QuestionDto {
  @ApiProperty({ enum: QUESTION_TYPES }) @IsIn(QUESTION_TYPES) type!: QuestionType;
  @ApiPropertyOptional({ enum: DIFFICULTIES })
  @IsOptional()
  @IsIn(DIFFICULTIES)
  difficulty?: Difficulty;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(5000) prompt!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(5000) explanation?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(100) points?: number;
  @ApiProperty({ type: Object }) @IsObject() spec!: Record<string, unknown>;
  @ApiPropertyOptional() @IsOptional() @IsUUID('4') lessonId?: string | null;
}

export class UpdateQuestionDto extends QuestionDto {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() archived?: boolean;
}

export class QuestionQueryDto {
  @IsOptional() @IsIn(QUESTION_TYPES) type?: QuestionType;
  @IsOptional() @IsIn(DIFFICULTIES) difficulty?: Difficulty;
  @IsOptional() @IsIn(['true', 'false']) archived?: 'true' | 'false';
}

export class QuizDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(160) title!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(600) timeLimitMinutes?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(100) maxAttempts?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() shuffleQuestions?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() shuffleOptions?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(100) passPercent?: number;
  @ApiPropertyOptional({ enum: REVEAL_POLICIES })
  @IsOptional()
  @IsIn(REVEAL_POLICIES)
  revealPolicy?: RevealPolicy;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() requiredForCertificate?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isPublished?: boolean;
}

export class UpdateQuizDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(160) title?: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsOptional() @IsInt() @Min(1) @Max(600) timeLimitMinutes?: number | null;
  @IsOptional() @IsInt() @Min(1) @Max(100) maxAttempts?: number | null;
  @IsOptional() @IsBoolean() shuffleQuestions?: boolean;
  @IsOptional() @IsBoolean() shuffleOptions?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(100) passPercent?: number;
  @IsOptional() @IsIn(REVEAL_POLICIES) revealPolicy?: RevealPolicy;
  @IsOptional() @IsBoolean() requiredForCertificate?: boolean;
  @IsOptional() @IsBoolean() isPublished?: boolean;
}

export class QuizQuestionsDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID('4', { each: true })
  questionIds!: string[];
}

export class AnswerDto {
  @ApiProperty({ description: 'Réponse au format du type de question' })
  @IsObject()
  answer!: Record<string, unknown>;
}

export class GradeItemDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,40}$/) itemKey!: string;
  @IsNumber() @Min(0) @Max(100) points!: number;
  @IsOptional() @IsString() @MaxLength(5000) feedback?: string;
}

export class GradeAttemptDto {
  @ApiProperty({ type: [GradeItemDto] })
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => GradeItemDto)
  grades!: GradeItemDto[];
}

export class AttemptQueryDto {
  @IsOptional() @IsIn(['IN_PROGRESS', 'PENDING_REVIEW', 'GRADED']) status?: string;
}

export class AssignmentDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(160) title!: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(20_000) instructions!: string;
  @ApiPropertyOptional({ enum: ASSIGNMENT_KINDS })
  @IsOptional()
  @IsIn(ASSIGNMENT_KINDS)
  kind?: AssignmentKind;
  @IsOptional() @IsBoolean() allowFile?: boolean;
  @IsOptional() @IsBoolean() allowLink?: boolean;
  @ApiProperty({ type: [Object] }) @IsArray() @ArrayMaxSize(20) rubric!: unknown[];
  @IsOptional() @IsInt() @Min(0) @Max(100) passPercent?: number;
  @IsOptional() @IsDateString() dueAt?: string | null;
  @IsOptional() @IsBoolean() isPublished?: boolean;
}

export class UpdateAssignmentDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(160) title?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(20_000) instructions?: string;
  @IsOptional() @IsIn(ASSIGNMENT_KINDS) kind?: AssignmentKind;
  @IsOptional() @IsBoolean() allowFile?: boolean;
  @IsOptional() @IsBoolean() allowLink?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(20) rubric?: unknown[];
  @IsOptional() @IsInt() @Min(0) @Max(100) passPercent?: number;
  @IsOptional() @IsDateString() dueAt?: string | null;
  @IsOptional() @IsBoolean() isPublished?: boolean;
}

export class SubmissionUploadDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(255) fileName!: string;
  @ApiProperty()
  @IsString()
  @Matches(/^[a-z]+\/[a-z0-9.+-]+$/)
  @MaxLength(100)
  contentType!: string;
  @ApiProperty() @IsInt() @Min(1) size!: number;
}

export class SubmitDto {
  @IsOptional() @IsString() @MaxLength(300) githubUrl?: string;
  @IsOptional() @IsUUID('4') mediaId?: string;
  @IsOptional() @IsString() @MaxLength(2000) comment?: string;
}

export class ReviewDto {
  @ApiProperty({ enum: ['ACCEPTED', 'CHANGES_REQUESTED'] })
  @IsIn(['ACCEPTED', 'CHANGES_REQUESTED'])
  decision!: 'ACCEPTED' | 'CHANGES_REQUESTED';
  @ApiProperty({ description: 'Points par critère de la grille' })
  @IsObject()
  scores!: Record<string, number>;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(10_000) feedback!: string;
}

export class DeckDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(80) name!: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @ApiPropertyOptional({ description: 'Cours associé (slug)' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  courseSlug?: string | null;
}

export class UpdateDeckDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(80) name?: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
}

export class CardDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(2000) front!: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(5000) back!: string;
}

export class ReviewCardDto {
  @ApiProperty({ minimum: 1, maximum: 4 }) @IsInt() @Min(1) @Max(4) rating!: 1 | 2 | 3 | 4;
}

export class ReviewQueueQueryDto {
  @IsOptional() @IsUUID('4') deck?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class CertificateRequestDto {
  @ApiProperty() @IsString() @MaxLength(80) courseSlug!: string;
  @ApiProperty({ description: 'Nom imprimé (écriture latine)' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  holderName!: string;
}

export class CertificateSettingDto {
  @ApiProperty() @IsBoolean() enabled!: boolean;
}

export class RevokeCertificateDto {
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(500) reason!: string;
}

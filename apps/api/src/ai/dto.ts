import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  AI_LANGUAGES,
  AI_LEVELS,
  DIFFICULTIES,
  type AiLanguage,
  type AiLevel,
  type Difficulty,
} from '@itcamp/content';

const MODES = ['ASK', 'SUMMARY', 'EXERCISES', 'EXPLAIN_ERROR', 'REVISION_PLAN'] as const;
const DRAFT_KINDS = ['QUESTION', 'FLASHCARD'] as const;

export class AskDto {
  @ApiProperty({ enum: MODES }) @IsIn(MODES) mode!: (typeof MODES)[number];
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(6000) question?: string;
  @ApiProperty({ enum: AI_LANGUAGES }) @IsIn(AI_LANGUAGES) language!: AiLanguage;
  @ApiProperty({ enum: AI_LEVELS }) @IsIn(AI_LEVELS) level!: AiLevel;
  @ApiPropertyOptional() @IsOptional() @IsUUID('4') conversationId?: string;
  /** Portée d'une nouvelle conversation ; ignorée si `conversationId` est fourni. */
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) courseSlug?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) lessonSlug?: string;
}

class GenerateDto {
  @ApiProperty() @IsInt() @Min(1) @Max(10) count!: number;
  @ApiProperty({ enum: AI_LANGUAGES }) @IsIn(AI_LANGUAGES) language!: AiLanguage;
}

export class GenerateQuestionsDto extends GenerateDto {
  @ApiProperty() @IsUUID('4') lessonId!: string;
  @ApiPropertyOptional({ enum: DIFFICULTIES })
  @IsOptional()
  @IsIn(DIFFICULTIES)
  difficulty?: Difficulty;
}

export class GenerateFlashcardsDto extends GenerateDto {
  @ApiProperty() @IsString() @MaxLength(80) courseSlug!: string;
  @ApiProperty() @IsString() @MaxLength(80) lessonSlug!: string;
}

export class DraftQueryDto {
  @ApiProperty({ enum: DRAFT_KINDS }) @IsIn(DRAFT_KINDS) kind!: (typeof DRAFT_KINDS)[number];
  @ApiPropertyOptional() @IsOptional() @IsUUID('4') courseId?: string;
}

export class AcceptDraftDto {
  /** Deck de destination (flashcards seulement). */
  @ApiPropertyOptional() @IsOptional() @IsUUID('4') deckId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(1) @MaxLength(2000) front?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(1) @MaxLength(5000) back?: string;
}

export class AiSettingsDto {
  @ApiProperty() @IsBoolean() enabled!: boolean;
}

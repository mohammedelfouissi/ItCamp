import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthContext } from '../auth/auth.types';
import { CurrentAuth, RequirePermissions } from '../auth/decorators';
import { requestContext } from '../common/request-context';
import {
  ChaptersDto,
  CreateUploadDto,
  MediaListQueryDto,
  SUBTITLE_LANG,
  SubtitleDto,
  UpdateMediaDto,
} from './dto';
import { MediaService, mediaNotFound } from './media.service';

const uuid = () => new ParseUUIDPipe({ version: '4' });
const HLS = 'application/vnd.apple.mpegurl';

function parseLang(file: string, ext: string): string {
  const lang = file.endsWith(ext) ? file.slice(0, -ext.length) : '';
  if (!SUBTITLE_LANG.test(lang)) throw mediaNotFound();
  return lang;
}

/** Médiathèque (FR-MED) : téléversement présigné, analyse asynchrone, lecture contrôlée. */
@ApiTags('media')
@Controller({ path: 'media', version: '1' })
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Post('uploads')
  @RequirePermissions('media:upload')
  createUpload(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: CreateUploadDto,
    @Req() req: Request,
  ) {
    return this.media.createUpload(auth, dto, requestContext(req));
  }

  @Post(':id/complete')
  @HttpCode(200)
  @RequirePermissions('media:upload')
  complete(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.media.complete(auth, id);
  }

  @Get()
  @RequirePermissions('media:upload')
  list(@CurrentAuth() auth: AuthContext, @Query() query: MediaListQueryDto) {
    return this.media.list(auth, query);
  }

  @Get(':id')
  detail(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.media.detail(auth, id);
  }

  @Patch(':id')
  rename(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateMediaDto,
  ) {
    return this.media.rename(auth, id, dto.title);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Req() req: Request,
  ) {
    await this.media.remove(auth, id, requestContext(req));
  }

  @Put(':id/chapters')
  chapters(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Body() dto: ChaptersDto,
  ) {
    return this.media.setChapters(auth, id, dto);
  }

  @Put(':id/subtitles/:lang')
  putSubtitle(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('lang') lang: string,
    @Body() dto: SubtitleDto,
  ) {
    return this.media.putSubtitle(auth, id, lang, dto);
  }

  @Delete(':id/subtitles/:lang')
  @HttpCode(204)
  async deleteSubtitle(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('lang') lang: string,
  ) {
    await this.media.deleteSubtitle(auth, id, lang);
  }

  @Get(':id/playback')
  @Header('Cache-Control', 'no-store')
  playback(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.media.playback(auth, id);
  }

  @Get(':id/access')
  @Header('Cache-Control', 'no-store')
  access(@CurrentAuth() auth: AuthContext, @Param('id', uuid()) id: string) {
    return this.media.access(auth, id);
  }

  @Get(':id/hls/:file')
  @Header('Content-Type', HLS)
  @Header('Cache-Control', 'no-store')
  playlist(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('file') file: string,
  ) {
    if (file === 'master.m3u8') return this.media.masterPlaylist(auth, id);
    const match = /^(\d{1,4})\.m3u8$/.exec(file);
    if (!match) throw mediaNotFound();
    return this.media.renditionPlaylist(auth, id, Number(match[1]));
  }

  @Get(':id/subtitles/:file')
  @Header('Content-Type', 'text/vtt; charset=utf-8')
  @Header('Cache-Control', 'private, max-age=300')
  subtitle(
    @CurrentAuth() auth: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('file') file: string,
  ) {
    return this.media.subtitle(auth, id, parseLang(file, '.vtt'));
  }
}

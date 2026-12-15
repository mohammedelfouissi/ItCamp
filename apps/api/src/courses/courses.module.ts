import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module';
import { AuthoringService } from './authoring.service';
import { CatalogService } from './catalog.service';
import {
  AuthoringController,
  CatalogController,
  TaxonomyAdminController,
} from './courses.controller';
import { SearchIndexBackfill } from './search-index';
import { TaxonomyService } from './taxonomy.service';

@Module({
  imports: [MediaModule],
  controllers: [CatalogController, AuthoringController, TaxonomyAdminController],
  providers: [AuthoringService, CatalogService, TaxonomyService, SearchIndexBackfill],
  exports: [CatalogService],
})
export class CoursesModule {}

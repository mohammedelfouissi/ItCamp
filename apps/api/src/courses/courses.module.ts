import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module';
import { AuthoringService } from './authoring.service';
import { CatalogService } from './catalog.service';
import {
  AuthoringController,
  CatalogController,
  TaxonomyAdminController,
} from './courses.controller';
import { TaxonomyService } from './taxonomy.service';

@Module({
  imports: [MediaModule],
  controllers: [CatalogController, AuthoringController, TaxonomyAdminController],
  providers: [AuthoringService, CatalogService, TaxonomyService],
})
export class CoursesModule {}

import { Module } from '@nestjs/common';
import { AuthoringService } from './authoring.service';
import { CatalogService } from './catalog.service';
import {
  AuthoringController,
  CatalogController,
  TaxonomyAdminController,
} from './courses.controller';
import { TaxonomyService } from './taxonomy.service';

@Module({
  controllers: [CatalogController, AuthoringController, TaxonomyAdminController],
  providers: [AuthoringService, CatalogService, TaxonomyService],
})
export class CoursesModule {}

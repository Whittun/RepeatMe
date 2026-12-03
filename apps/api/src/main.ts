import 'reflect-metadata';
import { Module, Controller, Get, Post, Put, Delete, Param, Query, Body, ParseUUIDPipe, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import dataSource from './data-source';
import { KnowledgeService } from './knowledge.service';
import { CategoryDto, CardDto, ReviewDto } from './dto';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ObsidianImportDto, ObsidianImportService } from './obsidian-import';

@Controller('api')
class KnowledgeController {
  constructor(private readonly service: KnowledgeService, private readonly importer: ObsidianImportService) {}
  @Post('imports/obsidian') importObsidian(@Body() body: ObsidianImportDto) { return this.importer.import(body); }
  @Get('snapshot') snapshot(@Query('categoryId', new ParseUUIDPipe({ optional: true })) root?: string) { return this.service.snapshot(root); }
  @Post('categories') createCategory(@Body() body: CategoryDto) { return this.service.saveCategory(body); }
  @Put('categories/:id') updateCategory(@Param('id', ParseUUIDPipe) id: string, @Body() body: CategoryDto) { return this.service.saveCategory(body, id); }
  @Delete('categories/:id') deleteCategory(@Param('id', ParseUUIDPipe) id: string) { return this.service.deleteCategory(id); }
  @Post('cards') createCard(@Body() body: CardDto) { return this.service.saveCard(body); }
  @Put('cards/:id') updateCard(@Param('id', ParseUUIDPipe) id: string, @Body() body: CardDto) { return this.service.saveCard(body, id); }
  @Delete('cards/:id') deleteCard(@Param('id', ParseUUIDPipe) id: string) { return this.service.deleteCard(id); }
  @Get('cards/:id/history') history(@Param('id', ParseUUIDPipe) id: string) { return this.service.history(id); }
  @Post('cards/:id/reviews') review(@Param('id', ParseUUIDPipe) id: string, @Body() body: ReviewDto) { return this.service.review(id, body); }
}
@Module({ controllers: [KnowledgeController], providers: [
  { provide: DataSource, useFactory: () => dataSource.initialize() }, KnowledgeService, ObsidianImportService,
] })
class AppModule {}

export async function createApp() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.useBodyParser('json', { limit: '10mb' });
  app.enableCors({ origin: process.env.WEB_ORIGIN ?? 'http://localhost:5173' });
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
  return app;
}
if (require.main === module) {
  createApp().then(async app => {
    app.enableShutdownHooks();
    await app.listen(Number(process.env.PORT ?? 3001), '127.0.0.1');
  }).catch(error => { console.error(error); process.exit(1); });
}

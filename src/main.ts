import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';

const bootstrap = async (): Promise<void> => {
  try {
    const app = await NestFactory.create(AppModule, {
      logger: ['error', 'warn', 'log'],
    });

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );

    app.useGlobalFilters(new HttpExceptionFilter());
    app.setGlobalPrefix('api');

    const swaggerConfig = new DocumentBuilder()
      .setTitle('SIJE 발주서 변경 승인 API')
      .setDescription('의류 생산 발주서 변경 요청 / 승인 / 이력 조회 API')
      .setVersion('1.0.0')
      .addGlobalParameters({
        name: 'x-user-role',
        in: 'header',
        required: true,
        description: '요청자 역할 (BUYER | SOURCING | MANUFACTURER)',
        schema: { type: 'string', enum: ['BUYER', 'SOURCING', 'MANUFACTURER'] },
      })
      .addGlobalParameters({
        name: 'x-user-id',
        in: 'header',
        required: true,
        description: '요청자 ID',
        schema: { type: 'string' },
      })
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, document);

    const port = Number(process.env.PORT) || 3000;
    await app.listen(port);
    Logger.log(`Application listening on http://localhost:${port}`, 'Bootstrap');
    Logger.log(`Swagger docs at http://localhost:${port}/docs`, 'Bootstrap');
  } catch (err) {
    Logger.error(`Failed to bootstrap application: ${(err as Error).message}`, (err as Error).stack, 'Bootstrap');
    process.exit(1);
  }
};

bootstrap();

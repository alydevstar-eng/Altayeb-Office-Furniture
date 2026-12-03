import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors({
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    credentials: true,
  });
  const port = Number(process.env.PORT || 3001);
  await app.listen(port);
  console.log(`NestJS backend listening on http://localhost:${port}`);
}
void bootstrap();

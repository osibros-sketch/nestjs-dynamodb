import { NestFactory } from '@nestjs/core';
import { PlaygroundModule } from './playground.module.js';

async function bootstrap() {
  const app = await NestFactory.create(PlaygroundModule);
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();

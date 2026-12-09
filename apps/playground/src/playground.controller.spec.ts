import { Test, TestingModule } from '@nestjs/testing';
import { PlaygroundController } from './playground.controller.js';
import { PlaygroundService } from './playground.service.js';

describe('PlaygroundController', () => {
  let playgroundController: PlaygroundController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [PlaygroundController],
      providers: [PlaygroundService],
    }).compile();

    playgroundController = app.get<PlaygroundController>(PlaygroundController);
  });

  describe('root', () => {
    it('should return "Hello World!"', () => {
      expect(playgroundController.getHello()).toBe('Hello World!');
    });
  });
});

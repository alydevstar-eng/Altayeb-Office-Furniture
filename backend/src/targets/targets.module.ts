import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { TargetsController } from './targets.controller';
import { TargetsService } from './targets.service';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [TargetsController],
  providers: [TargetsService],
})
export class TargetsModule {}

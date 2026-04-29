import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OperatorService } from './operator.service';
import { OperatorController } from './operator.controller';
import { LaunchController } from './launch.controller';
import { Operator } from '../game/entity/operator.entity';
import { SessionToken } from '../game/entity/session-token.entity';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ApiKeyGuard } from './api-key.guard';

@Module({
  imports: [
    TypeOrmModule.forFeature([Operator, SessionToken]),
    AuthModule,
  ],
  controllers: [OperatorController, LaunchController],
  providers: [OperatorService, JwtAuthGuard, ApiKeyGuard],
  exports: [OperatorService, ApiKeyGuard],
})
export class OperatorModule {}

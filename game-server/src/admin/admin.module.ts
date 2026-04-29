import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminController } from './admin.controller';
import { User } from '../game/entity/user.entity';
import { Transaction } from '../game/entity/transaction.entity';
import { GameHistory } from '../game/entity/game-history.entity';
import { AuthModule } from '../auth/auth.module';
import { GameModule } from '../game/game.module';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, Transaction, GameHistory]),
    AuthModule,
    GameModule,
  ],
  controllers: [AdminController],
  providers: [JwtAuthGuard],
})
export class AdminModule {}

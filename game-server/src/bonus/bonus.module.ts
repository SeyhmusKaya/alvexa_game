import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BonusController } from './bonus.controller';
import { BonusService } from './bonus.service';
import { User } from '../game/entity/user.entity';
import { Transaction } from '../game/entity/transaction.entity';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, Transaction]),
    AuthModule,
  ],
  controllers: [BonusController],
  providers: [BonusService, JwtAuthGuard],
})
export class BonusModule {}

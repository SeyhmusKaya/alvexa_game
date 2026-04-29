import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WalletController } from './wallet.controller';
import { WalletService } from './wallet.service';
import { OperatorWalletClient } from './operator-wallet.client';
import { User } from '../game/entity/user.entity';
import { Transaction } from '../game/entity/transaction.entity';
import { OperatorModule } from '../operator/operator.module';
import { ApiKeyGuard } from '../operator/api-key.guard';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, Transaction]),
    OperatorModule,
  ],
  controllers: [WalletController],
  providers: [WalletService, OperatorWalletClient, ApiKeyGuard],
  exports: [WalletService],
})
export class WalletModule {}

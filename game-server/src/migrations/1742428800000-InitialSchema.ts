import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * InitialSchema — Mevcut tablo yapisini olusturur.
 * synchronize:true yerine bu migration kullanilmali.
 * Tarih: 2026-03-20
 */
export class InitialSchema1742428800000 implements MigrationInterface {
  name = 'InitialSchema1742428800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // --- users ---
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`users\` (
        \`id\`        INT          NOT NULL AUTO_INCREMENT,
        \`username\`  VARCHAR(191) NOT NULL,
        \`chips\`     INT          NOT NULL DEFAULT 1000,
        \`currency\`  VARCHAR(10)  NOT NULL DEFAULT 'TL',
        \`wins\`      INT          NOT NULL DEFAULT 0,
        \`losses\`    INT          NOT NULL DEFAULT 0,
        \`createdAt\` TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updatedAt\` DATETIME         NULL,
        UNIQUE INDEX \`IDX_users_username\` (\`username\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // --- rooms ---
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`rooms\` (
        \`id\`                  VARCHAR(191) NOT NULL,
        \`players\`             TEXT         NOT NULL,
        \`deck\`                TEXT             NULL,
        \`discardPiles\`        TEXT             NULL,
        \`indicator\`           TEXT             NULL,
        \`jokerColor\`          VARCHAR(255)     NULL,
        \`jokerValue\`          INT              NULL,
        \`turnIndex\`           INT          NOT NULL DEFAULT 0,
        \`isGameStarted\`       TINYINT      NOT NULL DEFAULT 0,
        \`settings\`            TEXT         NOT NULL,
        \`currentRound\`        INT          NOT NULL DEFAULT 1,
        \`currency\`            VARCHAR(10)  NOT NULL DEFAULT 'TL',
        \`maxSeriesOpenValue\`  INT          NOT NULL DEFAULT 0,
        \`maxPairOpenCount\`    INT          NOT NULL DEFAULT 0,
        \`createdAt\`           TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updatedAt\`           DATETIME         NULL,
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // --- transaction ---
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`transaction\` (
        \`id\`            VARCHAR(36)  NOT NULL,
        \`userId\`        INT          NOT NULL,
        \`amount\`        INT          NOT NULL,
        \`reason\`        ENUM('GAME_WIN','GAME_LOSS','DAILY_BONUS','INITIAL_BONUS','GAME_FEE') NOT NULL,
        \`relatedGameId\` VARCHAR(255)     NULL,
        \`createdAt\`     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX \`IDX_transaction_userId\`    (\`userId\`),
        INDEX \`IDX_transaction_createdAt\` (\`createdAt\`),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`FK_transaction_user\` FOREIGN KEY (\`userId\`) REFERENCES \`users\` (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    // --- game_history ---
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`game_history\` (
        \`id\`         VARCHAR(36)  NOT NULL,
        \`roomId\`     VARCHAR(255) NOT NULL,
        \`players\`    TEXT         NOT NULL,
        \`winnerName\` VARCHAR(255)     NULL,
        \`scores\`     TEXT             NULL,
        \`startTime\`  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`endTime\`    DATETIME         NULL,
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS \`game_history\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`transaction\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`rooms\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`users\``);
  }
}

import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMeterLiveStatus1700000000004 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS meter_live_status (
        meter_id        VARCHAR(64) PRIMARY KEY,
        charger_id      UUID NOT NULL REFERENCES chargers(id),
        kwh_consumed_ac DOUBLE PRECISION NOT NULL,
        voltage         DOUBLE PRECISION NOT NULL,
        last_seen       TIMESTAMPTZ NOT NULL
      );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS meter_live_status;`);
  }
}

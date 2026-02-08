import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateVehicleLiveStatus1700000000005
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS vehicle_live_status (
        vehicle_id      VARCHAR(64) PRIMARY KEY,
        charger_id      UUID NOT NULL REFERENCES chargers(id),
        soc             DOUBLE PRECISION NOT NULL,
        kwh_delivered_dc DOUBLE PRECISION NOT NULL,
        battery_temp    DOUBLE PRECISION NOT NULL,
        last_seen       TIMESTAMPTZ NOT NULL
      );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS vehicle_live_status;`);
  }
}

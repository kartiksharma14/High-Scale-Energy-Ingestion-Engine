import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateChargersTable1700000000001 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS chargers (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        meter_id VARCHAR(64) NOT NULL,
        vehicle_id VARCHAR(64) NOT NULL,
        name VARCHAR(255),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

        CONSTRAINT uq_chargers_meter_id UNIQUE (meter_id),
        CONSTRAINT uq_chargers_vehicle_id UNIQUE (vehicle_id)
      );
    `);

    await queryRunner.query(`
      CREATE INDEX idx_chargers_meter_id ON chargers (meter_id);
    `);
    await queryRunner.query(`
      CREATE INDEX idx_chargers_vehicle_id ON chargers (vehicle_id);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS chargers;`);
  }
}

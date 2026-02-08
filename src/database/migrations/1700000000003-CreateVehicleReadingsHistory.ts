import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateVehicleReadingsHistory1700000000003
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS vehicle_readings_history (
        time            TIMESTAMPTZ NOT NULL,
        vehicle_id      VARCHAR(64) NOT NULL,
        charger_id      UUID NOT NULL REFERENCES chargers(id),
        soc             DOUBLE PRECISION NOT NULL,
        kwh_delivered_dc DOUBLE PRECISION NOT NULL,
        battery_temp    DOUBLE PRECISION NOT NULL
      );
    `);

    // Convert to hypertable — partitioned by time (1-day chunks)
    await queryRunner.query(`
      SELECT create_hypertable(
        'vehicle_readings_history',
        'time',
        chunk_time_interval => INTERVAL '1 day',
        if_not_exists => TRUE
      );
    `);

    // Composite index for analytics JOIN
    await queryRunner.query(`
      CREATE INDEX idx_vehicle_history_charger_time
        ON vehicle_readings_history (charger_id, time DESC);
    `);

    // Index for querying by vehicle_id directly
    await queryRunner.query(`
      CREATE INDEX idx_vehicle_history_vehicle_time
        ON vehicle_readings_history (vehicle_id, time DESC);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS vehicle_readings_history;`,
    );
  }
}

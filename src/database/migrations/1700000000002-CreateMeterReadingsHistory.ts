import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMeterReadingsHistory1700000000002
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    // Enable TimescaleDB extension
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS timescaledb;`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS meter_readings_history (
        time        TIMESTAMPTZ NOT NULL,
        meter_id    VARCHAR(64) NOT NULL,
        charger_id  UUID NOT NULL REFERENCES chargers(id),
        kwh_consumed_ac DOUBLE PRECISION NOT NULL,
        voltage     DOUBLE PRECISION NOT NULL
      );
    `);

    // Convert to hypertable — partitioned by time (1-day chunks)
    await queryRunner.query(`
      SELECT create_hypertable(
        'meter_readings_history',
        'time',
        chunk_time_interval => INTERVAL '1 day',
        if_not_exists => TRUE
      );
    `);

    // Composite index for analytics JOIN — enables partition pruning + index scan
    await queryRunner.query(`
      CREATE INDEX idx_meter_history_charger_time
        ON meter_readings_history (charger_id, time DESC);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS meter_readings_history;`);
  }
}

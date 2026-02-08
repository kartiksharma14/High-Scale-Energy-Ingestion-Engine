import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Seeds sample charger records to link meters with vehicles.
 * In production this would be managed via an admin API.
 */
export class SeedChargers1700000000006 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // Seed 10 sample chargers for demonstration
    const chargers = Array.from({ length: 10 }, (_, i) => {
      const idx = String(i + 1).padStart(3, '0');
      return `('METER-${idx}', 'VEH-${idx}', 'Charger Station ${idx}')`;
    });

    await queryRunner.query(`
      INSERT INTO chargers (meter_id, vehicle_id, name)
      VALUES ${chargers.join(',\n             ')}
      ON CONFLICT DO NOTHING;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM chargers WHERE name LIKE 'Charger Station %';`);
  }
}

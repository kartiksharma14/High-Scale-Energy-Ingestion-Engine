import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';

export interface PerformanceSummary {
  vehicleId: string;
  periodStart: string;
  periodEnd: string;
  totalAcConsumedKwh: number;
  totalDcDeliveredKwh: number;
  efficiencyRatio: number;
  avgBatteryTempCelsius: number;
  vehicleReadingCount: number;
  meterReadingCount: number;
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * 24-hour performance summary for a vehicle.
   *
   * Correlates vehicle readings with meter readings through the shared
   * charger_id. Uses CTEs for clarity and relies on:
   * - TimescaleDB partition pruning on the time predicate
   * - Composite indexes (charger_id, time DESC) for index scans
   * - No full table scan required
   */
  async getVehiclePerformance(vehicleId: string): Promise<PerformanceSummary> {
    const rows = await this.dataSource.query(
      `
      WITH vehicle_agg AS (
        SELECT
          v.charger_id,
          SUM(v.kwh_delivered_dc) AS total_dc_kwh,
          AVG(v.battery_temp)     AS avg_battery_temp,
          COUNT(*)                AS vehicle_reading_count
        FROM vehicle_readings_history v
        WHERE v.vehicle_id = $1
          AND v.time >= NOW() - INTERVAL '24 hours'
        GROUP BY v.charger_id
      ),
      meter_agg AS (
        SELECT
          m.charger_id,
          SUM(m.kwh_consumed_ac) AS total_ac_kwh,
          COUNT(*)               AS meter_reading_count
        FROM meter_readings_history m
        WHERE m.charger_id IN (SELECT charger_id FROM vehicle_agg)
          AND m.time >= NOW() - INTERVAL '24 hours'
        GROUP BY m.charger_id
      )
      SELECT
        va.charger_id,
        COALESCE(ma.total_ac_kwh, 0)          AS total_ac_kwh,
        va.total_dc_kwh,
        va.avg_battery_temp,
        va.vehicle_reading_count,
        COALESCE(ma.meter_reading_count, 0)    AS meter_reading_count,
        CASE
          WHEN COALESCE(ma.total_ac_kwh, 0) > 0
          THEN ROUND((va.total_dc_kwh / ma.total_ac_kwh)::numeric, 4)
          ELSE 0
        END AS efficiency_ratio
      FROM vehicle_agg va
      LEFT JOIN meter_agg ma ON ma.charger_id = va.charger_id
      `,
      [vehicleId],
    );

    if (!rows || rows.length === 0) {
      throw new NotFoundException(
        `No data found for vehicle ${vehicleId} in the last 24 hours`,
      );
    }

    // Aggregate across all chargers (a vehicle could theoretically use multiple)
    let totalAc = 0;
    let totalDc = 0;
    let tempSum = 0;
    let vehicleCount = 0;
    let meterCount = 0;

    for (const row of rows) {
      totalAc += parseFloat(row.total_ac_kwh);
      totalDc += parseFloat(row.total_dc_kwh);
      tempSum += parseFloat(row.avg_battery_temp) * parseInt(row.vehicle_reading_count, 10);
      vehicleCount += parseInt(row.vehicle_reading_count, 10);
      meterCount += parseInt(row.meter_reading_count, 10);
    }

    const efficiency = totalAc > 0 ? totalDc / totalAc : 0;
    const avgTemp = vehicleCount > 0 ? tempSum / vehicleCount : 0;
    const now = new Date();
    const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    return {
      vehicleId,
      periodStart: dayAgo.toISOString(),
      periodEnd: now.toISOString(),
      totalAcConsumedKwh: Math.round(totalAc * 1000) / 1000,
      totalDcDeliveredKwh: Math.round(totalDc * 1000) / 1000,
      efficiencyRatio: Math.round(efficiency * 10000) / 10000,
      avgBatteryTempCelsius: Math.round(avgTemp * 100) / 100,
      vehicleReadingCount: vehicleCount,
      meterReadingCount: meterCount,
    };
  }
}

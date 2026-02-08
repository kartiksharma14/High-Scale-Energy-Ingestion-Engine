import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { BufferedWriterService } from '../../common/services/buffered-writer.service';
import { VehicleReadingDto } from '../dto/vehicle-reading.dto';

@Injectable()
export class VehicleIngestionService implements OnModuleInit {
  private readonly logger = new Logger(VehicleIngestionService.name);
  private writer: BufferedWriterService<Record<string, unknown>>;

  /** In-memory cache: vehicleId -> chargerId */
  private chargerCache = new Map<string, string>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.writer = new BufferedWriterService(this.dataSource, {
      table: 'vehicle_readings_history',
      columns: [
        'time',
        'vehicle_id',
        'charger_id',
        'soc',
        'kwh_delivered_dc',
        'battery_temp',
      ],
      flushSize: this.configService.get<number>('BUFFER_FLUSH_SIZE', 500),
      flushIntervalMs: this.configService.get<number>(
        'BUFFER_FLUSH_INTERVAL_MS',
        5000,
      ),
    });

    await this.refreshChargerCache();
  }

  /** Ingest a single vehicle reading — writes to both hot and cold paths */
  async ingest(dto: VehicleReadingDto): Promise<void> {
    const chargerId = await this.resolveChargerId(dto.vehicleId);

    // COLD PATH: Append to history via buffered writer
    await this.writer.push({
      time: dto.timestamp,
      vehicle_id: dto.vehicleId,
      charger_id: chargerId,
      soc: dto.soc,
      kwh_delivered_dc: dto.kwhDeliveredDc,
      battery_temp: dto.batteryTemp,
    });

    // HOT PATH: Upsert live status for dashboard queries
    await this.upsertLiveStatus(dto, chargerId);
  }

  /** Ingest a batch of vehicle readings */
  async ingestBatch(dtos: VehicleReadingDto[]): Promise<void> {
    for (const dto of dtos) {
      await this.ingest(dto);
    }
  }

  /** UPSERT into vehicle_live_status — atomic update for current state */
  private async upsertLiveStatus(
    dto: VehicleReadingDto,
    chargerId: string,
  ): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO vehicle_live_status (vehicle_id, charger_id, soc, kwh_delivered_dc, battery_temp, last_seen)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (vehicle_id) DO UPDATE SET
         soc              = EXCLUDED.soc,
         kwh_delivered_dc = EXCLUDED.kwh_delivered_dc,
         battery_temp     = EXCLUDED.battery_temp,
         last_seen        = EXCLUDED.last_seen`,
      [
        dto.vehicleId,
        chargerId,
        dto.soc,
        dto.kwhDeliveredDc,
        dto.batteryTemp,
        dto.timestamp,
      ],
    );
  }

  /** Resolve vehicleId to chargerId using cached lookup */
  private async resolveChargerId(vehicleId: string): Promise<string> {
    let chargerId = this.chargerCache.get(vehicleId);
    if (!chargerId) {
      await this.refreshChargerCache();
      chargerId = this.chargerCache.get(vehicleId);
    }
    if (!chargerId) {
      throw new Error(`No charger found for vehicleId: ${vehicleId}`);
    }
    return chargerId;
  }

  /** Refresh the in-memory charger lookup cache */
  private async refreshChargerCache(): Promise<void> {
    const rows: { id: string; vehicle_id: string }[] =
      await this.dataSource.query('SELECT id, vehicle_id FROM chargers');

    this.chargerCache.clear();
    for (const row of rows) {
      this.chargerCache.set(row.vehicle_id, row.id);
    }
    this.logger.log(
      `Charger cache refreshed: ${rows.length} vehicles mapped`,
    );
  }
}

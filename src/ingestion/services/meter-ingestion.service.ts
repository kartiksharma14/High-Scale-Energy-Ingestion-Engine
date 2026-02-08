import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { BufferedWriterService } from '../../common/services/buffered-writer.service';
import { MeterReadingDto } from '../dto/meter-reading.dto';

@Injectable()
export class MeterIngestionService implements OnModuleInit {
  private readonly logger = new Logger(MeterIngestionService.name);
  private writer: BufferedWriterService<Record<string, unknown>>;

  /** In-memory cache: meterId -> chargerId */
  private chargerCache = new Map<string, string>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.writer = new BufferedWriterService(this.dataSource, {
      table: 'meter_readings_history',
      columns: ['time', 'meter_id', 'charger_id', 'kwh_consumed_ac', 'voltage'],
      flushSize: this.configService.get<number>('BUFFER_FLUSH_SIZE', 500),
      flushIntervalMs: this.configService.get<number>(
        'BUFFER_FLUSH_INTERVAL_MS',
        5000,
      ),
    });

    await this.refreshChargerCache();
  }

  /** Ingest a single meter reading — writes to both hot and cold paths */
  async ingest(dto: MeterReadingDto): Promise<void> {
    const chargerId = await this.resolveChargerId(dto.meterId);

    // COLD PATH: Append to history via buffered writer
    await this.writer.push({
      time: dto.timestamp,
      meter_id: dto.meterId,
      charger_id: chargerId,
      kwh_consumed_ac: dto.kwhConsumedAc,
      voltage: dto.voltage,
    });

    // HOT PATH: Upsert live status for dashboard queries
    await this.upsertLiveStatus(dto, chargerId);
  }

  /** Ingest a batch of meter readings */
  async ingestBatch(dtos: MeterReadingDto[]): Promise<void> {
    for (const dto of dtos) {
      await this.ingest(dto);
    }
  }

  /** UPSERT into meter_live_status — atomic update for current state */
  private async upsertLiveStatus(
    dto: MeterReadingDto,
    chargerId: string,
  ): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO meter_live_status (meter_id, charger_id, kwh_consumed_ac, voltage, last_seen)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (meter_id) DO UPDATE SET
         kwh_consumed_ac = EXCLUDED.kwh_consumed_ac,
         voltage         = EXCLUDED.voltage,
         last_seen       = EXCLUDED.last_seen`,
      [dto.meterId, chargerId, dto.kwhConsumedAc, dto.voltage, dto.timestamp],
    );
  }

  /** Resolve meterId to chargerId using cached lookup */
  private async resolveChargerId(meterId: string): Promise<string> {
    let chargerId = this.chargerCache.get(meterId);
    if (!chargerId) {
      await this.refreshChargerCache();
      chargerId = this.chargerCache.get(meterId);
    }
    if (!chargerId) {
      throw new Error(`No charger found for meterId: ${meterId}`);
    }
    return chargerId;
  }

  /** Refresh the in-memory charger lookup cache */
  private async refreshChargerCache(): Promise<void> {
    const rows: { id: string; meter_id: string }[] =
      await this.dataSource.query('SELECT id, meter_id FROM chargers');

    this.chargerCache.clear();
    for (const row of rows) {
      this.chargerCache.set(row.meter_id, row.id);
    }
    this.logger.log(`Charger cache refreshed: ${rows.length} meters mapped`);
  }
}

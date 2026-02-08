import { Logger, OnModuleDestroy } from '@nestjs/common';
import { DataSource } from 'typeorm';

export interface BufferedWriterOptions {
  /** Table name to INSERT into */
  table: string;
  /** Column names in insertion order */
  columns: string[];
  /** Max buffer size before auto-flush */
  flushSize: number;
  /** Interval in ms between time-based flushes */
  flushIntervalMs: number;
}

/**
 * Generic in-memory buffer that batches rows and flushes them
 * as a single bulk INSERT statement.
 *
 * Dual-trigger flush:
 * 1. Size threshold — flushes when buffer reaches `flushSize`
 * 2. Time interval — flushes every `flushIntervalMs` regardless of size
 *
 * Designed for high-throughput append-only historical tables.
 */
export class BufferedWriterService<T extends Record<string, unknown>>
  implements OnModuleDestroy
{
  private buffer: T[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly logger: Logger;
  private flushing = false;

  constructor(
    private readonly dataSource: DataSource,
    private readonly options: BufferedWriterOptions,
  ) {
    this.logger = new Logger(`BufferedWriter:${options.table}`);
    this.startTimer();
  }

  /** Enqueue a row for batch insertion */
  async push(row: T): Promise<void> {
    this.buffer.push(row);

    if (this.buffer.length >= this.options.flushSize) {
      await this.flush();
    }
  }

  /** Enqueue multiple rows */
  async pushMany(rows: T[]): Promise<void> {
    this.buffer.push(...rows);

    if (this.buffer.length >= this.options.flushSize) {
      await this.flush();
    }
  }

  /** Flush all buffered rows to the database */
  async flush(): Promise<void> {
    if (this.buffer.length === 0 || this.flushing) return;

    this.flushing = true;
    const batch = this.buffer.splice(0);
    const { table, columns } = this.options;

    try {
      const params: unknown[] = [];
      const valueRows: string[] = [];

      for (const row of batch) {
        const placeholders: string[] = [];
        for (const col of columns) {
          params.push(row[col]);
          placeholders.push(`$${params.length}`);
        }
        valueRows.push(`(${placeholders.join(', ')})`);
      }

      const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${valueRows.join(', ')}`;
      await this.dataSource.query(sql, params);

      this.logger.debug(`Flushed ${batch.length} rows to ${table}`);
    } catch (error) {
      // Re-enqueue failed rows at the front so they aren't lost
      this.buffer.unshift(...batch);
      this.logger.error(
        `Failed to flush ${batch.length} rows to ${table}: ${error}`,
      );
    } finally {
      this.flushing = false;
    }
  }

  /** Graceful shutdown — flush remaining rows */
  async onModuleDestroy(): Promise<void> {
    this.stopTimer();
    await this.flush();
    this.logger.log(`Shutdown complete for ${this.options.table}`);
  }

  get pendingCount(): number {
    return this.buffer.length;
  }

  private startTimer(): void {
    this.timer = setInterval(async () => {
      await this.flush();
    }, this.options.flushIntervalMs);
  }

  private stopTimer(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

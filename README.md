# Fleet Energy Ingestion Engine

High-scale energy ingestion engine for a Fleet platform managing **10,000+ Smart Meters and EV Fleets**, processing **14.4 million records/day**.

## Quick Start

```bash
docker-compose up --build
```

The API will be available at `http://localhost:3000` with Swagger docs at `http://localhost:3000/api/docs`.

## Architecture Overview

```
┌──────────────┐     ┌──────────────┐
│  Smart Meter │     │  EV Vehicle  │
│  (AC Grid)   │     │  (DC Battery)│
└──────┬───────┘     └──────┬───────┘
       │ 1-min heartbeat     │ 1-min heartbeat
       ▼                     ▼
┌─────────────────────────────────────┐
│       NestJS Ingestion Layer        │
│  ┌─────────┐     ┌─────────────┐   │
│  │  Meter   │     │   Vehicle   │   │
│  │ Service  │     │   Service   │   │
│  └────┬─────┘     └──────┬──────┘   │
│       │                  │          │
│  ┌────▼──────────────────▼──────┐   │
│  │     Buffered Writer          │   │
│  │  (500 rows / 5s flush)       │   │
│  └────┬──────────────────┬──────┘   │
│       │                  │          │
│  ┌────▼─────┐      ┌────▼──────┐   │
│  │ COLD PATH│      │ HOT PATH  │   │
│  │ INSERT   │      │ UPSERT    │   │
│  │ (History)│      │ (Live)    │   │
│  └──────────┘      └───────────┘   │
└─────────────────────────────────────┘
              │
              ▼
┌─────────────────────────────────────┐
│         TimescaleDB (PG 16)         │
│                                     │
│  meter_readings_history (hypertable)│
│  vehicle_readings_history (hypert.) │
│  meter_live_status (UPSERT target)  │
│  vehicle_live_status (UPSERT target)│
│  chargers (correlation table)       │
└─────────────────────────────────────┘
```

## Data Correlation Strategy

The **chargers** table acts as the bridge between meter and vehicle data:

```
Smart Meter ──(meter_id)──> Charger <──(vehicle_id)──── EV Vehicle
```

Each charger has a unique `meter_id` and `vehicle_id`. When telemetry arrives, the ingestion service resolves the `charger_id` from an in-memory cache, which is used as the foreign key in all historical records. This allows the analytics query to JOIN meter and vehicle data through the shared `charger_id`.

## Handling 14.4 Million Records/Day

**The math**: 10,000 devices × 2 streams × 1,440 minutes = **28.8M raw events/day** (14.4M per stream).

### Write Optimization

1. **Buffered Writer**: Incoming readings are buffered in memory and flushed as bulk `INSERT INTO ... VALUES (...)` statements. Dual-trigger flush: every **500 rows** or every **5 seconds**, whichever comes first.

2. **TimescaleDB Hypertables**: Historical tables are automatically partitioned into **1-day chunks**. This provides:
   - Parallel I/O across chunks
   - Efficient chunk-level compression (can be enabled)
   - Automatic partition pruning on time-range queries

3. **Connection Pooling**: 20-connection pool with idle timeout, preventing connection exhaustion under load.

### Read Optimization

1. **Hot/Cold Separation**: Dashboard queries ("What is VEH-001's current SoC?") hit the `vehicle_live_status` table (single row per vehicle, always up-to-date via UPSERT) instead of scanning billions of historical rows.

2. **Composite Indexes**: `(charger_id, time DESC)` on history tables enables the analytics query to perform index scans rather than full table scans.

3. **Partition Pruning**: The `WHERE time >= NOW() - INTERVAL '24 hours'` clause causes TimescaleDB to only scan the relevant 1-2 day chunks, ignoring all older partitions.

## Hot Path vs Cold Path

| Aspect | Cold Path (History) | Hot Path (Live Status) |
|--------|-------------------|----------------------|
| **Operation** | INSERT (append-only) | UPSERT (ON CONFLICT UPDATE) |
| **Purpose** | Audit trail, analytics | Dashboard current state |
| **Table** | `*_readings_history` | `*_live_status` |
| **Rows** | Billions (time-series) | 1 per device |
| **Query Pattern** | Time-range aggregations | Point lookups by device ID |

## API Endpoints

### Ingestion

| Method | Endpoint | Description |
|--------|---------|-------------|
| POST | `/v1/ingestion/meter` | Ingest single meter reading |
| POST | `/v1/ingestion/meter/batch` | Ingest batch of meter readings |
| POST | `/v1/ingestion/vehicle` | Ingest single vehicle reading |
| POST | `/v1/ingestion/vehicle/batch` | Ingest batch of vehicle readings |

### Analytics

| Method | Endpoint | Description |
|--------|---------|-------------|
| GET | `/v1/analytics/performance/:vehicleId` | 24h performance summary |

**Response includes**:
- `totalAcConsumedKwh` — Grid energy consumed
- `totalDcDeliveredKwh` — Battery energy delivered
- `efficiencyRatio` — DC/AC ratio (< 0.85 indicates potential fault)
- `avgBatteryTempCelsius` — Average battery temperature

### Health

| Method | Endpoint | Description |
|--------|---------|-------------|
| GET | `/health` | Application + DB health check |

## Sample Requests

### Ingest Meter Reading

```bash
curl -X POST http://localhost:3000/v1/ingestion/meter \
  -H "Content-Type: application/json" \
  -d '{
    "meterId": "METER-001",
    "kwhConsumedAc": 12.45,
    "voltage": 230.5,
    "timestamp": "2024-01-15T10:30:00Z"
  }'
```

### Ingest Vehicle Reading

```bash
curl -X POST http://localhost:3000/v1/ingestion/vehicle \
  -H "Content-Type: application/json" \
  -d '{
    "vehicleId": "VEH-001",
    "soc": 72.5,
    "kwhDeliveredDc": 10.8,
    "batteryTemp": 35.2,
    "timestamp": "2024-01-15T10:30:00Z"
  }'
```

### Get Performance Analytics

```bash
curl http://localhost:3000/v1/analytics/performance/VEH-001
```

## Tech Stack

- **Runtime**: Node.js 20 (Alpine)
- **Framework**: NestJS 10 (TypeScript)
- **Database**: TimescaleDB (PostgreSQL 16 + time-series extension)
- **ORM**: TypeORM (migrations) + Raw SQL (bulk ops & analytics)
- **Validation**: class-validator + class-transformer
- **Documentation**: Swagger / OpenAPI 3.0
- **Containerization**: Docker + Docker Compose

## Project Structure

```
src/
├── main.ts                         # Bootstrap, Swagger, validation pipe
├── app.module.ts                   # Root module, TypeORM config
├── config/
│   ├── database.config.ts          # Database config registration
│   └── data-source.ts              # TypeORM CLI data source
├── database/migrations/            # 6 migrations (schema + seeds)
├── common/services/
│   └── buffered-writer.service.ts  # Generic batch INSERT buffer
├── ingestion/
│   ├── ingestion.module.ts
│   ├── controllers/
│   │   └── ingestion.controller.ts # POST endpoints
│   ├── dto/
│   │   ├── meter-reading.dto.ts    # Meter validation
│   │   └── vehicle-reading.dto.ts  # Vehicle validation
│   └── services/
│       ├── meter-ingestion.service.ts
│       └── vehicle-ingestion.service.ts
├── analytics/
│   ├── analytics.module.ts
│   ├── analytics.controller.ts     # GET performance endpoint
│   └── analytics.service.ts        # CTE-based SQL query
└── health/
    ├── health.module.ts
    └── health.controller.ts        # Terminus health checks
```

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `DB_HOST` | `timescaledb` | Database host |
| `DB_PORT` | `5432` | Database port |
| `DB_USERNAME` | `fleet` | Database user |
| `DB_PASSWORD` | `fleet_secret` | Database password |
| `DB_DATABASE` | `fleet_energy` | Database name |
| `APP_PORT` | `3000` | Application port |
| `NODE_ENV` | `development` | Environment |
| `BUFFER_FLUSH_SIZE` | `500` | Rows before buffer flush |
| `BUFFER_FLUSH_INTERVAL_MS` | `5000` | Max ms between flushes |

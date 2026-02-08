import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBody,
} from '@nestjs/swagger';
import { MeterReadingDto, MeterReadingBatchDto } from '../dto/meter-reading.dto';
import {
  VehicleReadingDto,
  VehicleReadingBatchDto,
} from '../dto/vehicle-reading.dto';
import { MeterIngestionService } from '../services/meter-ingestion.service';
import { VehicleIngestionService } from '../services/vehicle-ingestion.service';

@ApiTags('Ingestion')
@Controller('v1/ingestion')
export class IngestionController {
  private readonly logger = new Logger(IngestionController.name);

  constructor(
    private readonly meterService: MeterIngestionService,
    private readonly vehicleService: VehicleIngestionService,
  ) {}

  // ─── Meter Endpoints ───────────────────────────────────────────────

  @Post('meter')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Ingest a single meter reading' })
  @ApiResponse({ status: 202, description: 'Reading accepted for processing' })
  @ApiResponse({ status: 400, description: 'Validation error' })
  async ingestMeter(@Body() dto: MeterReadingDto): Promise<{ status: string }> {
    await this.meterService.ingest(dto);
    return { status: 'accepted' };
  }

  @Post('meter/batch')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Ingest a batch of meter readings' })
  @ApiBody({ type: MeterReadingBatchDto })
  @ApiResponse({ status: 202, description: 'Batch accepted for processing' })
  @ApiResponse({ status: 400, description: 'Validation error' })
  async ingestMeterBatch(
    @Body() dto: MeterReadingBatchDto,
  ): Promise<{ status: string; count: number }> {
    await this.meterService.ingestBatch(dto.readings);
    return { status: 'accepted', count: dto.readings.length };
  }

  // ─── Vehicle Endpoints ─────────────────────────────────────────────

  @Post('vehicle')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Ingest a single vehicle reading' })
  @ApiResponse({ status: 202, description: 'Reading accepted for processing' })
  @ApiResponse({ status: 400, description: 'Validation error' })
  async ingestVehicle(
    @Body() dto: VehicleReadingDto,
  ): Promise<{ status: string }> {
    await this.vehicleService.ingest(dto);
    return { status: 'accepted' };
  }

  @Post('vehicle/batch')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Ingest a batch of vehicle readings' })
  @ApiBody({ type: VehicleReadingBatchDto })
  @ApiResponse({ status: 202, description: 'Batch accepted for processing' })
  @ApiResponse({ status: 400, description: 'Validation error' })
  async ingestVehicleBatch(
    @Body() dto: VehicleReadingBatchDto,
  ): Promise<{ status: string; count: number }> {
    await this.vehicleService.ingestBatch(dto.readings);
    return { status: 'accepted', count: dto.readings.length };
  }
}

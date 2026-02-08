import { Module } from '@nestjs/common';
import { IngestionController } from './controllers/ingestion.controller';
import { MeterIngestionService } from './services/meter-ingestion.service';
import { VehicleIngestionService } from './services/vehicle-ingestion.service';

@Module({
  controllers: [IngestionController],
  providers: [MeterIngestionService, VehicleIngestionService],
  exports: [MeterIngestionService, VehicleIngestionService],
})
export class IngestionModule {}

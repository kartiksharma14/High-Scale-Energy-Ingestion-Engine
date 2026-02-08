import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNumber,
  IsDateString,
  IsNotEmpty,
  Min,
  Max,
  IsArray,
  ValidateNested,
  ArrayMinSize,
} from 'class-validator';
import { Type } from 'class-transformer';

export class VehicleReadingDto {
  @ApiProperty({ example: 'VEH-001', description: 'Unique vehicle identifier' })
  @IsString()
  @IsNotEmpty()
  vehicleId: string;

  @ApiProperty({ example: 72.5, description: 'State of Charge (battery %)' })
  @IsNumber()
  @Min(0)
  @Max(100)
  soc: number;

  @ApiProperty({ example: 10.8, description: 'DC energy delivered to battery in kWh' })
  @IsNumber()
  @Min(0)
  kwhDeliveredDc: number;

  @ApiProperty({ example: 35.2, description: 'Battery temperature in Celsius' })
  @IsNumber()
  batteryTemp: number;

  @ApiProperty({
    example: '2024-01-15T10:30:00Z',
    description: 'ISO 8601 timestamp of the reading',
  })
  @IsDateString()
  timestamp: string;
}

export class VehicleReadingBatchDto {
  @ApiProperty({ type: [VehicleReadingDto], description: 'Batch of vehicle readings' })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => VehicleReadingDto)
  readings: VehicleReadingDto[];
}

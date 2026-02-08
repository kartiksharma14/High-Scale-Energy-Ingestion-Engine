import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNumber,
  IsDateString,
  IsNotEmpty,
  Min,
  IsArray,
  ValidateNested,
  ArrayMinSize,
} from 'class-validator';
import { Type } from 'class-transformer';

export class MeterReadingDto {
  @ApiProperty({ example: 'METER-001', description: 'Unique meter identifier' })
  @IsString()
  @IsNotEmpty()
  meterId: string;

  @ApiProperty({ example: 12.45, description: 'AC energy consumed in kWh' })
  @IsNumber()
  @Min(0)
  kwhConsumedAc: number;

  @ApiProperty({ example: 230.5, description: 'Grid voltage in volts' })
  @IsNumber()
  @Min(0)
  voltage: number;

  @ApiProperty({
    example: '2024-01-15T10:30:00Z',
    description: 'ISO 8601 timestamp of the reading',
  })
  @IsDateString()
  timestamp: string;
}

export class MeterReadingBatchDto {
  @ApiProperty({ type: [MeterReadingDto], description: 'Batch of meter readings' })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => MeterReadingDto)
  readings: MeterReadingDto[];
}

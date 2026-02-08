import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiParam } from '@nestjs/swagger';
import { AnalyticsService, PerformanceSummary } from './analytics.service';

@ApiTags('Analytics')
@Controller('v1/analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('performance/:vehicleId')
  @ApiOperation({
    summary: 'Get 24-hour performance summary for a vehicle',
    description:
      'Returns total AC consumed vs DC delivered, efficiency ratio, ' +
      'and average battery temperature for the last 24 hours.',
  })
  @ApiParam({ name: 'vehicleId', example: 'VEH-001' })
  @ApiResponse({ status: 200, description: 'Performance summary returned' })
  @ApiResponse({ status: 404, description: 'No data found for vehicle' })
  async getPerformance(
    @Param('vehicleId') vehicleId: string,
  ): Promise<PerformanceSummary> {
    return this.analyticsService.getVehiclePerformance(vehicleId);
  }
}

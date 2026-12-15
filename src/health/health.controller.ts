import { Controller, Get } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../auth/public.decorator';
import { HealthService } from './health.service';

/**
 * Liveness/readiness for the container platform and the proxy (deploy, docs/despliegue.md).
 * Public and unthrottled: it only says whether the process and the database answer.
 */
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  check() {
    return this.healthService.check();
  }
}

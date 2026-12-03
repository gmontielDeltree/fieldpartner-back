import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { HealthRepository } from './health.repository';

export interface HealthStatus {
  status: 'ok';
  database: 'up';
}

@Injectable()
export class HealthService {
  constructor(private readonly repository: HealthRepository) {}

  /** 200 when the process is up and the database answers; 503 otherwise. */
  async check(): Promise<HealthStatus> {
    try {
      await this.repository.ping();
    } catch {
      // No error details: the endpoint is public.
      throw new ServiceUnavailableException({ status: 'error', database: 'down' });
    }
    return { status: 'ok', database: 'up' };
  }
}

import { request } from './client';
import type { DemoInfo } from './types';

export function getDemoInfo(): Promise<DemoInfo> {
  return request<DemoInfo>('/api/demo-info');
}

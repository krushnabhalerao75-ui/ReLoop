import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createExpressApp } from '../../server/app.ts';
import { initRepository } from '../../server/repositories/index.ts';
import { JsonReloopRepository } from '../../server/repositories/jsonStore.ts';
import { setMediaDataDir } from '../../server/utils/mediaStorage.ts';

export const VALID_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAMgAAABwCAIAAADj93nZAAAACXBIWXMAAAsTAAALEwEAmpwYAAAA' +
  'QElEQVR4nO3BMQEAAADCoPVPbQ0PoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' +
  'AAAA4GkGKgABfL8z9AAAAABJRU5ErkJggg==';

export const FAKE_EXE_AS_PNG_DATA_URL =
  'data:image/png;base64,' + Buffer.from('MZ\x90\x00\x03\x00\x00\x00fake-executable-payload').toString('base64');

export interface TestServerContext {
  baseUrl: string;
  tmpDir: string;
  repo: JsonReloopRepository;
  close: () => Promise<void>;
}

export async function startTestServer(): Promise<TestServerContext> {
  process.env.NODE_ENV = 'test';
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reloop-test-'));
  setMediaDataDir(tmpDir);

  const repo = new JsonReloopRepository({ dataDir: tmpDir, tenantId: 'met-iom' });
  await initRepository(repo);

  const app = createExpressApp();
  const server = await new Promise<http.Server>((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });

  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    tmpDir,
    repo,
    close: async () => {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      await repo.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

export async function apiJson<T = Record<string, unknown>>(
  baseUrl: string,
  urlPath: string,
  options?: {
    method?: string;
    token?: string | null;
    body?: unknown;
    headers?: Record<string, string>;
  }
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {
    ...(options?.headers || {}),
  };
  if (options?.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: options?.method || 'GET',
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? ((await res.json()) as T) : ({} as T);
  return { status: res.status, data };
}

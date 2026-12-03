import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import { resolve } from 'node:path';
import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource, type DataSourceOptions } from 'typeorm';
import dataSource from '../src/data-source';
import { createApp } from '../src/main';

async function main() {
  const database = `repeatme_http_test_${randomUUID().replaceAll('-', '')}`;
  const admin = await new DataSource({ type: 'postgres', url: process.env.DATABASE_URL ?? 'postgresql://repeatme:repeatme@localhost:5432/repeatme' }).initialize();
  let created = false, migrations: DataSource | undefined, app: NestExpressApplication | undefined, child: ChildProcess | undefined;
  try {
    const before = await admin.query('SELECT id, name FROM categories WHERE name LIKE $1 ORDER BY id', ['HTTP smoke %']);
    await admin.query(`CREATE DATABASE "${database}"`); created = true;
    const url = new URL(process.env.DATABASE_URL ?? 'postgresql://repeatme:repeatme@localhost:5432/repeatme');
    url.pathname = `/${database}`;
    const options = { ...dataSource.options, url: url.toString() } as DataSourceOptions;
    migrations = await new DataSource(options).initialize();
    await migrations.runMigrations();
    await migrations.destroy();
    dataSource.setOptions(options);
    app = await createApp();
    await app.listen(0, '127.0.0.1');
    const port = (app.getHttpServer().address() as AddressInfo).port;
    await new Promise<void>((complete, fail) => {
      const interrupt = () => { child?.kill(); fail(new Error('HTTP test interrupted')); };
      const timer = setTimeout(() => { child?.kill(); fail(new Error('HTTP test timed out')); }, 30000);
      process.once('SIGINT', interrupt); process.once('SIGTERM', interrupt);
      child = spawn(process.execPath, [resolve(__dirname, 'http-smoke.mjs')], {
        stdio: 'inherit', windowsHide: true,
        env: { ...process.env, API_URL: `http://127.0.0.1:${port}/api`, REPEATME_HTTP_TEST_DATABASE: database },
      });
      const cleanup = () => { clearTimeout(timer); process.off('SIGINT', interrupt); process.off('SIGTERM', interrupt); };
      child.once('error', error => { cleanup(); fail(error); });
      child.once('exit', code => { cleanup(); code === 0 ? complete() : fail(new Error(`HTTP smoke test exited with ${code}`)); });
    });
    assert.deepEqual(await admin.query('SELECT id, name FROM categories WHERE name LIKE $1 ORDER BY id', ['HTTP smoke %']), before);
    console.log('PASS isolation: HTTP tests used a disposable database and API; application test records unchanged.');
  } finally {
    child?.kill();
    if (app) await app.close();
    if (dataSource.isInitialized) await dataSource.destroy();
    if (migrations?.isInitialized) await migrations.destroy();
    // Drop the database even if the request-level cleanup failed.
    if (created) await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`);
    await admin.destroy();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });

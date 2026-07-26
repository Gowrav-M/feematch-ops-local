#!/usr/bin/env bun
/**
 * Start a local embedded PostgreSQL 18 cluster on port 5433 for FeeMatch Ops
 * development and tests. Idempotent — if a cluster is already running on the
 * port, the script exits successfully without re-initialising.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { Client } from 'pg'

const DATA_DIR = '/home/z/my-project/data/db'
const PORT = 5433
const HOST = '127.0.0.1'
const PG_USER = 'postgres'

const NATIVE_DIR = '/home/z/my-project/node_modules/@embedded-postgres/linux-x64/native'
const BIN_DIR = `${NATIVE_DIR}/bin`
const LIB_DIR = `${NATIVE_DIR}/lib`
const LD_LIBRARY_PATH = `${LIB_DIR}:${process.env.LD_LIBRARY_PATH ?? ''}`

function log(msg: string) {
  console.log(`[start-postgres] ${msg}`)
}

function run(cmd: string, args: string[]): { status: number | null; stdout: string; stderr: string } {
  const res = spawnSync(cmd, args, {
    env: { ...process.env, LD_LIBRARY_PATH },
    encoding: 'utf-8',
  })
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' }
}

async function isAlreadyRunning(): Promise<boolean> {
  const client = new Client({
    host: HOST, port: PORT, user: PG_USER, database: 'postgres',
    connectionTimeoutMillis: 1000,
  })
  try {
    await client.connect()
    await client.end()
    return true
  } catch {
    return false
  }
}

function initCluster() {
  if (existsSync(`${DATA_DIR}/PG_VERSION`)) {
    log(`Data directory exists at ${DATA_DIR}, skipping initdb`)
    return
  }
  mkdirSync(DATA_DIR, { recursive: true })
  log(`Running initdb at ${DATA_DIR}`)
  const res = run(`${BIN_DIR}/initdb`, [
    '-D', DATA_DIR, '-U', PG_USER, '--auth=trust', '--encoding=UTF8',
  ])
  if (res.status !== 0) {
    console.error(res.stdout)
    console.error(res.stderr)
    throw new Error(`initdb failed (code ${res.status})`)
  }
  writeFileSync(`${DATA_DIR}/postgresql.conf`,
    `\nlisten_addresses='${HOST}'\nport=${PORT}\nshared_buffers=32MB\nmax_connections=200\nlog_min_messages=warning\n`,
    { flag: 'a' })
}

function startCluster() {
  log(`Starting postgres on ${HOST}:${PORT}`)
  const logFile = '/home/z/my-project/data/postgres.log'
  const res = run(`${BIN_DIR}/pg_ctl`, [
    '-D', DATA_DIR, '-l', logFile, '-o', `-p ${PORT}`, '-w', 'start',
  ])
  if (res.status !== 0) {
    console.error(res.stdout)
    console.error(res.stderr)
    throw new Error(`pg_ctl start failed (code ${res.status})`)
  }
  log(`PostgreSQL started. Log: ${logFile}`)
}

async function ensureDatabases() {
  const client = new Client({
    host: HOST, port: PORT, user: PG_USER, database: 'postgres',
  })
  await client.connect()
  try {
    for (const db of ['feematch_dev', 'feematch_test']) {
      const { rows } = await client.query('SELECT 1 FROM pg_database WHERE datname=$1', [db])
      if (rows.length > 0) {
        log(`Database ${db} already exists`)
        continue
      }
      log(`Creating database ${db}`)
      await client.query(`CREATE DATABASE ${db}`)
    }
  } finally {
    await client.end()
  }
}

async function main() {
  if (await isAlreadyRunning()) {
    log(`PostgreSQL already running on ${HOST}:${PORT}`)
    await ensureDatabases()
    return
  }
  initCluster()
  startCluster()
  await ensureDatabases()
  log('Ready.')
}

main().catch(e => { console.error(e); process.exit(1) })

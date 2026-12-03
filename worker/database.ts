import initialMigration from "../migrations/0001_initial.sql?raw"
import workspaceMigration from "../migrations/0002_workspace_setup.sql?raw"
import funnelMigration from "../migrations/0003_funnel_metrics.sql?raw"
import reliableSalesMigration from "../migrations/0004_reliable_sales_sync.sql?raw"

import trackingMigration from "../migrations/0005_tracking.sql?raw"

import webhookMigration from "../migrations/0006_unified_webhooks.sql?raw"

import pixelJourneysMigration from "../migrations/0007_pixel_journeys.sql?raw"
import legacyIntegrationsMigration from "../migrations/0008_legacy_integrations.sql?raw"
import queueHealthMigration from "../migrations/0009_queue_health.sql?raw"

// Keep this registry in sync with the ordered SQL files in migrations/.
const migrations = [
  { name: "0001_initial.sql", sql: initialMigration },
  { name: "0002_workspace_setup.sql", sql: workspaceMigration },
  { name: "0003_funnel_metrics.sql", sql: funnelMigration },
  { name: "0004_reliable_sales_sync.sql", sql: reliableSalesMigration },
  { name: "0005_tracking.sql", sql: trackingMigration },
  { name: "0006_unified_webhooks.sql", sql: webhookMigration },
  { name: "0007_pixel_journeys.sql", sql: pixelJourneysMigration },
  { name: "0008_legacy_integrations.sql", sql: legacyIntegrationsMigration },
  { name: "0009_queue_health.sql", sql: queueHealthMigration },
]

const migrationTable = "d1_migrations"

async function getAppliedMigrations(database: D1Database) {
  let appliedMigrations: { name: string }[] = []

  try {
    const result = await database
      .prepare(`SELECT name FROM ${migrationTable}`)
      .all<{ name: string }>()
    appliedMigrations = result.results
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !error.message.includes(`no such table: ${migrationTable}`)
    ) {
      throw error
    }
  }

  return new Set(appliedMigrations.map(({ name }) => name))
}

export async function ensureDatabaseSchema(database: D1Database) {
  const appliedNames = await getAppliedMigrations(database)
  const pendingMigrations = migrations.filter(
    ({ name }) => !appliedNames.has(name)
  )
  if (!pendingMigrations.length) return

  await database
    .prepare(
      `
    CREATE TABLE IF NOT EXISTS ${migrationTable} (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE,
      applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    )
  `
    )
    .run()

  const statements = pendingMigrations.flatMap(({ name, sql }) => {
    const queries = sql
      .replace(/^\s*PRAGMA\s+foreign_keys\s*=\s*ON\s*;\s*/i, "")
      .split(";")
      .map((query) => query.trim())
      .filter(Boolean)

    return [
      ...queries.map((query) => database.prepare(query)),
      database
        .prepare(`INSERT OR IGNORE INTO ${migrationTable} (name) VALUES (?)`)
        .bind(name),
    ]
  })

  try {
    await database.batch(statements)
  } catch (error) {
    // Another request may have applied this atomic batch after our initial read.
    const appliedAfterFailure = await getAppliedMigrations(database)
    if (pendingMigrations.some(({ name }) => !appliedAfterFailure.has(name)))
      throw error
  }
}

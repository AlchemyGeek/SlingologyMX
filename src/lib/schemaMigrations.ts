/**
 * JSON Schema Migration System
 * 
 * When making schema changes:
 * 1. Increment CURRENT_SCHEMA_VERSION
 * 2. Add a migration function: migrateVxToVy
 * 3. Register it in MIGRATIONS array
 */

import {
  invalidBackupTable,
  normalizeBackupTables,
  unrecognizedBackupTables,
  type BackupTables,
  type UnrecognizedTable,
} from "./backupTables";

export const CURRENT_SCHEMA_VERSION = "2.3";

export interface ExportData {
  version: string;
  exportDate: string;
  aircraft?: {
    registration: string;
    model_make: string | null;
    serial_number: string | null;
    link_hobbs_to_tach?: boolean;
    engine_overhaul_tach?: number | null;
    engine_overhaul_hours?: number;
    engine_overhaul_date?: string | null;
    prop_overhaul_tach?: number | null;
    prop_overhaul_hours?: number;
    prop_overhaul_date?: string | null;
    cylinder_count?: number;
    compression_warning_threshold?: number;
  } | null;
  /** One list per record kind in the shared backup list (src/lib/backupTables.ts). */
  tables: BackupTables;
}

interface MigrationResult {
  success: boolean;
  data?: ExportData;
  error?: string;
  migrationsApplied: string[];
  /** Record kinds found in the file that this version cannot restore. */
  unrecognizedTables?: UnrecognizedTable[];
}

interface Migration {
  fromVersion: string;
  toVersion: string;
  migrate: (data: ExportData) => ExportData;
  description: string;
}

/**
 * Registry of all migrations in order.
 * Each migration transforms data from one version to the next.
 * 
 * Example migration (uncomment and modify when needed):
 * 
 * {
 *   fromVersion: "1.0",
 *   toVersion: "1.1",
 *   description: "Add new_field to maintenance_logs",
 *   migrate: (data) => ({
 *     ...data,
 *     version: "1.1",
 *     tables: {
 *       ...data.tables,
 *       maintenance_logs: data.tables.maintenance_logs.map(log => ({
 *         ...log,
 *         new_field: log.new_field ?? "default_value"
 *       }))
 *     }
 *   })
 * }
 */
const MIGRATIONS: Migration[] = [
  {
    fromVersion: "1.0",
    toVersion: "1.1", 
    description: "Add equipment table",
    migrate: (data) => ({
      ...data,
      version: "1.1",
      tables: {
        ...data.tables,
        equipment: data.tables.equipment ?? []
      }
    })
  },
  {
    fromVersion: "1.1",
    toVersion: "1.2",
    description: "Multi-aircraft support - aircraft_id field added to all records including subscriptions",
    migrate: (data) => ({
      ...data,
      version: "1.2",
      tables: {
        ...data.tables,
        // Ensure all aircraft-specific tables have aircraft_id field (will be replaced on import)
        aircraft_counters: data.tables.aircraft_counters.map(r => ({
          ...r,
          aircraft_id: r.aircraft_id ?? null
        })),
        aircraft_counter_history: data.tables.aircraft_counter_history.map(r => ({
          ...r,
          aircraft_id: r.aircraft_id ?? null
        })),
        subscriptions: data.tables.subscriptions.map(r => ({
          ...r,
          aircraft_id: r.aircraft_id ?? null
        })),
        notifications: data.tables.notifications.map(r => ({
          ...r,
          aircraft_id: r.aircraft_id ?? null
        })),
        maintenance_logs: data.tables.maintenance_logs.map(r => ({
          ...r,
          aircraft_id: r.aircraft_id ?? null
        })),
        directives: data.tables.directives.map(r => ({
          ...r,
          aircraft_id: r.aircraft_id ?? null
        })),
        aircraft_directive_status: data.tables.aircraft_directive_status.map(r => ({
          ...r,
          aircraft_id: r.aircraft_id ?? null
        })),
        directive_history: data.tables.directive_history.map(r => ({
          ...r,
          aircraft_id: r.aircraft_id ?? null
        })),
        maintenance_directive_compliance: data.tables.maintenance_directive_compliance.map(r => ({
          ...r,
          aircraft_id: r.aircraft_id ?? null
        })),
        equipment: data.tables.equipment.map(r => ({
          ...r,
          aircraft_id: r.aircraft_id ?? null
        })),
      }
    })
  },
  {
    fromVersion: "1.2",
    toVersion: "1.3",
    description: "Add transactions table for financial tracking",
    migrate: (data) => ({
      ...data,
      version: "1.3",
      tables: {
        ...data.tables,
        transactions: data.tables.transactions ?? []
      }
    })
  },
  {
    fromVersion: "1.3",
    toVersion: "1.4",
    description: "Add reserves table for maintenance reserves tracking",
    migrate: (data) => ({
      ...data,
      version: "1.4",
      tables: {
        ...data.tables,
        reserves: (data.tables as any).reserves ?? []
      }
    })
  },
  {
    fromVersion: "1.4",
    toVersion: "1.5",
    description: "Add software_version field to equipment records",
    migrate: (data) => ({
      ...data,
      version: "1.5",
      tables: {
        ...data.tables,
        equipment: data.tables.equipment.map(r => ({
          ...r,
          software_version: r.software_version ?? null
        }))
      }
    })
  },
  {
    fromVersion: "1.5",
    toVersion: "1.6",
    description: "Add external_id to transactions and software/database version fields to directives",
    migrate: (data) => ({
      ...data,
      version: "1.6",
      tables: {
        ...data.tables,
        transactions: data.tables.transactions.map(r => ({
          ...r,
          external_id: r.external_id ?? null
        })),
        directives: data.tables.directives.map(r => ({
          ...r,
          software_version: r.software_version ?? null,
          database_version: r.database_version ?? null
        }))
      }
    })
  },
  {
    fromVersion: "1.6",
    toVersion: "1.7",
    description: "Split maintenance date_performed into date_started and date_completed",
    migrate: (data) => ({
      ...data,
      version: "1.7",
      tables: {
        ...data.tables,
        maintenance_logs: data.tables.maintenance_logs.map((r: any) => {
          const { date_performed, ...rest } = r;
          return {
            ...rest,
            date_started: r.date_started ?? date_performed ?? null,
            date_completed: r.date_completed ?? date_performed ?? null,
          };
        })
      }
    })
  },
  {
    fromVersion: "1.7",
    toVersion: "1.8",
    description: "Add archived flag to equipment",
    migrate: (data) => ({
      ...data,
      version: "1.8",
      tables: {
        ...data.tables,
        equipment: data.tables.equipment.map((r: any) => ({
          ...r,
          archived: r.archived ?? false,
        }))
      }
    })
  },
  {
    fromVersion: "1.8",
    toVersion: "1.9",
    description: "Add aircraft identity block (registration, model, serial number) to export",
    migrate: (data) => ({
      ...data,
      version: "1.9",
      aircraft: data.aircraft ?? null,
    })
  },
  {
    fromVersion: "1.9",
    toVersion: "2.0",
    description: "Tach-driven counters: Hobbs link setting and engine/prop overhaul baselines on the aircraft block",
    migrate: (data) => {
      const counters = data.tables.aircraft_counters?.[0];
      const sameMeters = counters && counters.hobbs != null && counters.hobbs === counters.tach;
      return {
        ...data,
        version: "2.0",
        aircraft: data.aircraft
          ? {
              ...data.aircraft,
              link_hobbs_to_tach: data.aircraft.link_hobbs_to_tach ?? !!sameMeters,
              engine_overhaul_tach: data.aircraft.engine_overhaul_tach ?? null,
              engine_overhaul_hours: data.aircraft.engine_overhaul_hours ?? 0,
              engine_overhaul_date: data.aircraft.engine_overhaul_date ?? null,
              prop_overhaul_tach: data.aircraft.prop_overhaul_tach ?? null,
              prop_overhaul_hours: data.aircraft.prop_overhaul_hours ?? 0,
              prop_overhaul_date: data.aircraft.prop_overhaul_date ?? null,
            }
          : null,
      };
    },
  },
  {
    fromVersion: "2.0",
    toVersion: "2.1",
    description: "Add lab-agnostic oil analysis samples and reference data",
    migrate: data => ({ ...data, version: "2.1", tables: { ...data.tables, oil_analysis_samples: data.tables.oil_analysis_samples ?? [] } }),
  },
  {
    fromVersion: "2.1",
    toVersion: "2.2",
    description: "Add cylinder count, compression warning and maintenance compression readings",
    migrate: (data: any) => ({
      ...data,
      version: "2.2",
      aircraft: data.aircraft ? { cylinder_count: 4, compression_warning_threshold: 60, ...data.aircraft } : data.aircraft,
      tables: { ...data.tables, maintenance_logs: (data.tables.maintenance_logs ?? []).map((l: any) => ({ cylinder_compressions: null, ...l })) },
    }),
  },  {
    fromVersion: "2.2",
    toVersion: "2.3",
    description: "Add shop documents, their reviewers and comments",
    migrate: (data: any) => ({
      ...data,
      version: "2.3",
      tables: {
        ...data.tables,
        maintenance_documents: data.tables.maintenance_documents ?? [],
        maintenance_document_reviewers: data.tables.maintenance_document_reviewers ?? [],
        maintenance_document_comments: data.tables.maintenance_document_comments ?? [],
      },
    }),
  },
];

/**
 * Compare two semantic versions
 * Returns: -1 if a < b, 0 if a == b, 1 if a > b
 */
function compareVersions(a: string, b: string): number {
  const partsA = a.split('.').map(Number);
  const partsB = b.split('.').map(Number);
  
  for (let i = 0; i < Math.max(partsA.length, partsB.length); i++) {
    const numA = partsA[i] || 0;
    const numB = partsB[i] || 0;
    if (numA < numB) return -1;
    if (numA > numB) return 1;
  }
  return 0;
}

/**
 * Find the migration path from one version to another
 */
function findMigrationPath(fromVersion: string, toVersion: string): Migration[] {
  const path: Migration[] = [];
  let currentVersion = fromVersion;
  
  while (compareVersions(currentVersion, toVersion) < 0) {
    const nextMigration = MIGRATIONS.find(m => m.fromVersion === currentVersion);
    if (!nextMigration) {
      // No direct path, check if we can skip versions
      break;
    }
    path.push(nextMigration);
    currentVersion = nextMigration.toVersion;
  }
  
  return path;
}

/**
 * Validate the basic structure of imported data
 */
function validateStructure(data: any): { valid: boolean; error?: string } {
  if (!data || typeof data !== 'object') {
    return { valid: false, error: "Invalid data format: expected an object" };
  }
  
  if (!data.version || typeof data.version !== 'string') {
    return { valid: false, error: "Missing or invalid 'version' field" };
  }
  
  if (!data.tables || typeof data.tables !== 'object') {
    return { valid: false, error: "Missing or invalid 'tables' field" };
  }
  
  // Missing kinds are treated as empty; present ones must be lists
  const invalid = invalidBackupTable(data.tables);
  if (invalid) {
    return { valid: false, error: `Table '${invalid}' should be an array` };
  }

  return { valid: true };
}

/**
 * Normalize data structure - ensure every kind in the shared backup list exists as an array
 */
function normalizeData(data: ExportData): ExportData {
  return { ...data, tables: normalizeBackupTables(data.tables) };
}

/**
 * Main migration function - takes imported data and migrates it to current version
 */
export function migrateToCurrentVersion(data: any): MigrationResult {
  // Validate basic structure
  const validation = validateStructure(data);
  if (!validation.valid) {
    return { success: false, error: validation.error, migrationsApplied: [] };
  }
  
  const importVersion = data.version;
  const migrationsApplied: string[] = [];
  const unrecognizedTables = unrecognizedBackupTables(data.tables);
  
  // Check if version is newer than current (not supported)
  if (compareVersions(importVersion, CURRENT_SCHEMA_VERSION) > 0) {
    return {
      success: false,
      error: `Import file version (${importVersion}) is newer than supported version (${CURRENT_SCHEMA_VERSION}). Please update the application.`,
      migrationsApplied: []
    };
  }
  
  // If already at current version, just normalize and return
  if (compareVersions(importVersion, CURRENT_SCHEMA_VERSION) === 0) {
    return {
      success: true,
      data: normalizeData(data as ExportData),
      migrationsApplied: [],
      unrecognizedTables,
    };
  }
  
  // Find and apply migration path
  const migrationPath = findMigrationPath(importVersion, CURRENT_SCHEMA_VERSION);
  
  if (migrationPath.length === 0 && compareVersions(importVersion, CURRENT_SCHEMA_VERSION) < 0) {
    // No migration path found but version is older - this means we're missing migrations
    // For now, we'll allow import with a warning (data will be normalized)
    console.warn(`No migration path from ${importVersion} to ${CURRENT_SCHEMA_VERSION}. Data will be imported as-is.`);
    return {
      success: true,
      data: normalizeData(data as ExportData),
      migrationsApplied: [`Legacy import from v${importVersion} (no migrations needed)`],
      unrecognizedTables,
    };
  }
  
  // Apply migrations in sequence
  let migratedData = normalizeData(data as ExportData);
  
  for (const migration of migrationPath) {
    try {
      migratedData = migration.migrate(migratedData);
      migrationsApplied.push(`${migration.fromVersion} → ${migration.toVersion}: ${migration.description}`);
    } catch (error) {
      return {
        success: false,
        error: `Migration failed (${migration.fromVersion} → ${migration.toVersion}): ${error instanceof Error ? error.message : 'Unknown error'}`,
        migrationsApplied
      };
    }
  }
  
  return {
    success: true,
    // A migration that rebuilds `tables` must not lose a kind: normalize again at the end
    data: normalizeData(migratedData),
    migrationsApplied,
    unrecognizedTables,
  };
}

/**
 * Get version info for display
 */
export function getVersionInfo(importVersion: string): {
  isCompatible: boolean;
  requiresMigration: boolean;
  isNewer: boolean;
  currentVersion: string;
} {
  const comparison = compareVersions(importVersion, CURRENT_SCHEMA_VERSION);
  
  return {
    isCompatible: comparison <= 0,
    requiresMigration: comparison < 0,
    isNewer: comparison > 0,
    currentVersion: CURRENT_SCHEMA_VERSION
  };
}

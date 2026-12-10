
import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

import {
    schema,
    transaction,
    checkDatabase,
    closeDatabase
} from '../src/database/connection.js';

import { config } from '../src/config.js';
import { createLogger } from '../src/utils/logger.js';

const log = createLogger('MIGRATION');

const migrationName = '001_legacy_sqlite_import';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');

const sourcePath = resolve(
    args.find(arg => !arg.startsWith('--')) ||
    'data/legacy-agenda.db'
);

// ─────────────────────────────────────────
// Migration definitions
// ─────────────────────────────────────────

const definitions = [
    {
        table: 'lists',
        key: 'id',
        identity: true,
        columns: [
            'id',
            'name',
            'owner',
            'color',
            'deleted'
        ],
        normalize: row => ({
            ...row,
            color: row.color ?? config.theme.accentColor,
            deleted: row.deleted ?? 0
        })
    },
    {
        table: 'tasks',
        key: 'id',
        identity: true,
        columns: [
            'id',
            'list_id',
            'name',
            'status',
            'pos',
            'deleted'
        ],
        normalize: row => ({
            ...row,
            status: row.status ?? 0,
            deleted: row.deleted ?? 0
        })
    },
    {
        table: 'access',
        key: 'user',
        columns: [
            'user',
            'expires'
        ]
    },
    {
        table: 'reminders',
        key: 'id',
        identity: true,
        columns: [
            'id',
            'task',
            'user',
            'due',
            'sent',
            'attempts',
            'retry_at'
        ],
        normalize: row => ({
            ...row,
            sent: row.sent ?? 0,
            attempts: row.attempts ?? 0,
            retry_at: row.retry_at ?? 0
        })
    },
    {
        table: 'audit',
        key: 'id',
        identity: true,
        columns: [
            'id',
            'user',
            'action',
            'detail',
            'at'
        ]
    },
    {
        table: 'preferences',
        key: 'user',
        columns: [
            'user',
            'zone'
        ]
    },
    {
        table: 'panels',
        key: 'message',
        columns: [
            'message',
            'channel',
            'list_id',
            'page',
            'ui_version'
        ],
        sourceColumns: [
            'message',
            'channel',
            'list_id',
            'page'
        ],
        normalize: row => ({
            ...row,
            page: row.page ?? 0,

            // Existing messages still use the old UI.
            ui_version: 1
        })
    }
];

// ─────────────────────────────────────────
// SQLite source validation
// ─────────────────────────────────────────

function quoteIdentifier(value) {
    return `"${value.replaceAll('"', '""')}"`;
}

function openSource() {
    if (!existsSync(sourcePath)) {
        throw new Error(
            `SQLite backup not found: ${sourcePath}`
        );
    }

    return new Database(sourcePath, {
        readonly: true,
        fileMustExist: true
    });
}

function validateSource(db) {
    const integrity = db.pragma('integrity_check');

    if (
        integrity.length !== 1 ||
        integrity[0].integrity_check !== 'ok'
    ) {
        throw new Error(
            'SQLite integrity check failed.'
        );
    }

    const violations = db.pragma('foreign_key_check');

    if (violations.length) {
        throw new Error(
            `SQLite contains ${violations.length} foreign key violations.`
        );
    }

    for (const definition of definitions) {
        const columns = db.pragma(
            `table_info(${definition.table})`
        );

        const existing = new Set(
            columns.map(column => column.name)
        );

        const required =
            definition.sourceColumns ||
            definition.columns;

        const missing = required.filter(
            column => !existing.has(column)
        );

        if (missing.length) {
            throw new Error(
                `Missing columns in ${definition.table}: ${missing.join(', ')}`
            );
        }
    }

    // Explicit relationship checks also catch
    // orphaned records if SQLite did not declare
    // foreign key constraints.

    const relationships = [
        ['tasks', 'list_id', 'lists'],
        ['reminders', 'task', 'tasks'],
        ['panels', 'list_id', 'lists']
    ];

    for (const [child, column, parent] of relationships) {
        const result = db.prepare(`
            SELECT COUNT(*) AS count
            FROM ${child} AS child
            LEFT JOIN ${parent} AS parent
                ON child.${column} = parent.id
            WHERE parent.id IS NULL
        `).get();

        if (result.count > 0) {
            throw new Error(
                `${child} contains ${result.count} orphaned records.`
            );
        }
    }

    log.info('SQLite integrity and structure verified.');
}

function readSource(db) {
    const data = new Map();

    for (const definition of definitions) {
        const columns = (
            definition.sourceColumns ||
            definition.columns
        ).map(quoteIdentifier).join(', ');

        const rows = db.prepare(`
            SELECT ${columns}
            FROM ${quoteIdentifier(definition.table)}
            ORDER BY ${quoteIdentifier(definition.key)}
        `).safeIntegers(true).all();

        const normalized = rows.map(row => {
            // Preserve large SQLite integers exactly.
            const converted = Object.fromEntries(
                Object.entries(row).map(([key, value]) => [
                    key,
                    typeof value === 'bigint'
                        ? value.toString()
                        : value
                ])
            );

            return definition.normalize
                ? definition.normalize(converted)
                : converted;
        });

        data.set(definition.table, normalized);
    }

    return data;
}

// ─────────────────────────────────────────
// PostgreSQL destination validation
// ─────────────────────────────────────────

async function getExistingMigration(client) {
    const result = await client.query(`
        SELECT name, source_hash, applied_at
        FROM ${schema}.migration_history
        WHERE name = $1
    `, [migrationName]);

    return result.rows[0] ?? null;
}

async function ensureDestinationEmpty(client) {
    const tables = [
        ...definitions.map(item => item.table),
        'agenda_members'
    ];

    for (const table of tables) {
        const result = await client.query(`
            SELECT COUNT(*)::INTEGER AS count
            FROM ${schema}.${quoteIdentifier(table)}
        `);

        if (result.rows[0].count > 0) {
            throw new Error(
                `Destination table "${table}" is not empty. Migration stopped to protect existing data.`
            );
        }
    }
}

// ─────────────────────────────────────────
// Record import
// ─────────────────────────────────────────

async function importTable(
    client,
    definition,
    rows
) {
    if (!rows.length) {
        log.info(`${definition.table}: no records to import.`);
        return;
    }

    const columns = definition.columns
        .map(quoteIdentifier)
        .join(', ');

    const placeholders = definition.columns
        .map((_, index) => `$${index + 1}`)
        .join(', ');

    const sql = `
        INSERT INTO ${schema}.${quoteIdentifier(definition.table)}
        (${columns})
        VALUES (${placeholders})
    `;

    for (const row of rows) {
        const values = definition.columns.map(
            column => row[column] ?? null
        );

        await client.query(sql, values);
    }

    log.info(
        `${definition.table}: ${rows.length} records imported.`
    );
}

// ─────────────────────────────────────────
// Migration verification
// ─────────────────────────────────────────

function comparable(value) {
    if (value === null || value === undefined) {
        return null;
    }

    return String(value);
}

async function verifyTable(
    client,
    definition,
    sourceRows
) {
    const columns = definition.columns
        .map(quoteIdentifier)
        .join(', ');

    const result = await client.query(`
        SELECT ${columns}
        FROM ${schema}.${quoteIdentifier(definition.table)}
    `);

    if (result.rows.length !== sourceRows.length) {
        throw new Error(
            `Record count mismatch in ${definition.table}.`
        );
    }

    const destination = new Map(
        result.rows.map(row => [
            String(row[definition.key]),
            row
        ])
    );

    for (const sourceRow of sourceRows) {
        const key = String(sourceRow[definition.key]);
        const targetRow = destination.get(key);

        if (!targetRow) {
            throw new Error(
                `Missing record in ${definition.table}.`
            );
        }

        for (const column of definition.columns) {
            if (
                comparable(sourceRow[column]) !==
                comparable(targetRow[column])
            ) {
                throw new Error(
                    `Data mismatch in ${definition.table}.${column}.`
                );
            }
        }
    }

    log.info(
        `${definition.table}: ${sourceRows.length} records verified.`
    );
}

// ─────────────────────────────────────────
// Reset identity sequences
// ─────────────────────────────────────────

async function resetSequences(client) {
    for (const definition of definitions) {
        if (!definition.identity) {
            continue;
        }

        const table =
            `${schema}.${quoteIdentifier(definition.table)}`;

        await client.query(`
            SELECT setval(
                pg_get_serial_sequence($1, 'id'),
                GREATEST(
                    COALESCE(
                        (SELECT MAX(id) FROM ${table}),
                        1
                    ),
                    1
                ),
                EXISTS(
                    SELECT 1 FROM ${table}
                )
            )
        `, [
            `${config.database.schema}.${definition.table}`
        ]);

        log.info(
            `Identity sequence updated: ${definition.table}`
        );
    }
}

// ─────────────────────────────────────────
// Main migration
// ─────────────────────────────────────────

async function migrate() {
    let source;

    try {
        source = openSource();

        validateSource(source);

        const sourceHash = createHash('sha256')
            .update(readFileSync(sourcePath))
            .digest('hex');

        const data = readSource(source);

        const counts = Object.fromEntries(
            definitions.map(definition => [
                definition.table,
                data.get(definition.table).length
            ])
        );

        const total = Object.values(counts)
            .reduce((sum, count) => sum + count, 0);

        log.info('Source database summary.', counts);
        log.info(`Total records: ${total}`);

        await checkDatabase();

        await transaction(async client => {
            // Prevent simultaneous migration runs.
            await client.query(`
                SELECT pg_advisory_xact_lock(
                    hashtext($1)::BIGINT
                )
            `, [
                `${config.database.schema}:${migrationName}`
            ]);

            const existing =
                await getExistingMigration(client);

            if (existing) {
                if (existing.source_hash !== sourceHash) {
                    throw new Error(
                        'A different SQLite backup has already been imported.'
                    );
                }

                log.info(
                    'This exact backup has already been imported. Nothing changed.'
                );

                return;
            }

            // Block concurrent writes during migration.
            const tables = [
                ...definitions.map(item => item.table),
                'agenda_members'
            ].map(table =>
                `${schema}.${quoteIdentifier(table)}`
            ).join(', ');

            await client.query(`
                LOCK TABLE ${tables}
                IN SHARE ROW EXCLUSIVE MODE
            `);

            await ensureDestinationEmpty(client);

            for (const definition of definitions) {
                await importTable(
                    client,
                    definition,
                    data.get(definition.table)
                );
            }

            for (const definition of definitions) {
                await verifyTable(
                    client,
                    definition,
                    data.get(definition.table)
                );
            }

            if (dryRun) {
                // Throwing here causes transaction()
                // to roll back all imported records.
                throw new DryRunComplete();
            }

            await resetSequences(client);

            await client.query(`
                INSERT INTO ${schema}.migration_history
                    (name, source_hash, details)
                VALUES ($1, $2, $3::JSONB)
            `, [
                migrationName,
                sourceHash,
                JSON.stringify({
                    counts,
                    total,
                    source: 'legacy-sqlite'
                })
            ]);

            log.info(
                'All records verified. Committing migration.'
            );
        });

        log.info('Migration process completed.');

    } catch (error) {
        if (error instanceof DryRunComplete) {
            log.info(
                'Dry run successful. All imported records were rolled back.'
            );

            return;
        }

        throw error;

    } finally {
        source?.close();
    }
}

class DryRunComplete extends Error {}

// ─────────────────────────────────────────
// Script execution
// ─────────────────────────────────────────

try {
    log.info(
        dryRun
            ? 'Starting migration dry run.'
            : 'Starting SQLite to PostgreSQL migration.'
    );

    await migrate();

} catch (error) {
    log.error('Migration failed.', {
        name: error.name,
        code: error.code,
        message: error.message
    });

    process.exitCode = 1;

} finally {
    await closeDatabase();
}


import pg from 'pg';

import { config } from '../config.js';
import { createLogger } from '../utils/logger.js';
import { DatabaseError } from '../utils/errors.js';

const { Pool } = pg;
const log = createLogger('DATABASE');

if (!config.database.url) {
    throw new Error(
        'DATABASE_URL is missing from your environment.'
    );
}

// The schema name is validated in config.js.
export const schema = `"${config.database.schema}"`;

const production = config.app.environment === 'production';
const databaseUrl = new URL(config.database.url);

// pg connection-string SSL options can override explicit TLS settings.
if (production) {
    for (const key of ['ssl', 'sslmode', 'sslcert', 'sslkey', 'sslrootcert']) {
        databaseUrl.searchParams.delete(key);
    }
}

export const pool = new Pool({
    connectionString: production ? databaseUrl.toString() : config.database.url,
    ...(production ? {
        ssl: {
            rejectUnauthorized: true,
            ...(process.env.DATABASE_CA_CERT ? {
                ca: process.env.DATABASE_CA_CERT.replace(/\\n/g, '\n')
            } : {})
        }
    } : {}),

    max: 3,
    min: 0,

    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,

    statement_timeout: 15000,
    application_name: 'baddie-agenda'
});

pool.on('error', error => {
    log.error('Unexpected idle database connection error.', error);
});

// ─────────────────────────────────────────
// Standard database queries
// ─────────────────────────────────────────

export async function query(sql, params = []) {
    try {
        return await pool.query(sql, params);
    } catch (error) {
        log.error('Database query failed.', {
            code: error.code
        });

        throw new DatabaseError(
            'Database query failed.',
            error
        );
    }
}

export async function many(sql, params = []) {
    const result = await query(sql, params);
    return result.rows;
}

export async function one(sql, params = []) {
    const result = await query(sql, params);
    return result.rows[0] ?? null;
}

export async function execute(sql, params = []) {
    const result = await query(sql, params);
    return result.rowCount;
}

// ─────────────────────────────────────────
// Transactions
// ─────────────────────────────────────────

export async function transaction(callback) {
    let client;

    try {
        client = await pool.connect();
    } catch (error) {
        throw new DatabaseError(
            'Unable to acquire a database connection.',
            error
        );
    }

    try {
        await client.query('BEGIN');

        const result = await callback(client);

        await client.query('COMMIT');

        return result;
    } catch (error) {
        try {
            await client.query('ROLLBACK');
        } catch (rollbackError) {
            log.error('Transaction rollback failed.', {
                code: rollbackError.code
            });

            client.release(rollbackError);
            client = null;
        }

        throw error;
    } finally {
        client?.release();
    }
}

// ─────────────────────────────────────────
// Connection health check
// ─────────────────────────────────────────

export async function checkDatabase() {
    const result = await one(`
        SELECT
            current_database() AS database,
            NOW() AS server_time
    `);

    const requiredTables = [
        'lists',
        'tasks',
        'access',
        'agenda_members',
        'reminders',
        'audit',
        'preferences',
        'panels',
        'migration_history'
    ];

    const tables = await many(`
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = $1
    `, [config.database.schema]);

    const existing = new Set(
        tables.map(table => table.table_name)
    );

    const missing = requiredTables.filter(
        table => !existing.has(table)
    );

    if (missing.length) {
        throw new Error(
            `Missing database tables: ${missing.join(', ')}`
        );
    }

    log.info('Database connection established.', {
        database: result.database,
        schema: config.database.schema,
        tables: requiredTables.length
    });

    return true;
}

// ─────────────────────────────────────────
// Graceful shutdown
// ─────────────────────────────────────────

export async function closeDatabase() {
    await pool.end();

    log.info('Database connection pool closed.');
}


import {
    checkDatabase,
    closeDatabase
} from '../src/database/connection.js';

import {
    createLogger
} from '../src/utils/logger.js';

const log = createLogger('DATABASE TEST');

try {
    await checkDatabase();

    log.info('All database checks passed.');
} catch (error) {
    log.error('Database check failed.', error);
    process.exitCode = 1;
} finally {
    await closeDatabase();
}

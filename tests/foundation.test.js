
import test from 'node:test';
import assert from 'node:assert/strict';

// Fake credentials for isolated testing.
// These are not used to connect to Discord.

process.env.DISCORD_TOKEN = 'test-token';
process.env.CLIENT_ID = '123456789012345678';
process.env.GUILD_ID = '123456789012345679';
process.env.OWNER_ID = '123456789012345680';
process.env.ADMIN_ROLE_IDS = '';
process.env.CHANNEL_IDS = '';
process.env.DEFAULT_TIMEZONE = 'America/Chicago';
process.env.DATABASE_SCHEMA = 'baddie_agenda';
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';

const {
    validateAgendaName,
    validateTaskName,
    parseBulkTasks,
    validateHexColor,
    validateTimezone,
    parseDateTime,
    escapeMarkdown
} = await import('../src/utils/validation.js');

const {
    ValidationError,
    PermissionError,
    getUserMessage
} = await import('../src/utils/errors.js');

test('Agenda names are trimmed', () => {
    assert.equal(
        validateAgendaName('  Tonight’s To-Dos  '),
        'Tonight’s To-Dos'
    );
});

test('Empty task names are rejected', () => {
    assert.throws(
        () => validateTaskName('   '),
        ValidationError
    );
});

test('Overly long task names are rejected', () => {
    assert.throws(
        () => validateTaskName('a'.repeat(201)),
        ValidationError
    );
});

test('Bulk tasks are separated correctly', () => {
    assert.deepEqual(
        parseBulkTasks(
            '1. First task\n- Second task\n\nThird task'
        ),
        ['First task', 'Second task', 'Third task']
    );
});

test('Bulk task limits are enforced', () => {
    assert.throws(
        () => parseBulkTasks(
            Array(26).fill('Task').join('\n')
        ),
        ValidationError
    );
});

test('Hex colors are normalized', () => {
    assert.equal(
        validateHexColor('e8b5ca'),
        '#E8B5CA'
    );
});

test('Invalid colors are rejected', () => {
    assert.throws(
        () => validateHexColor('pink'),
        ValidationError
    );
});

test('Invalid timezones are rejected', () => {
    assert.throws(
        () => validateTimezone('Not/A/Timezone'),
        ValidationError
    );
});

test('Dates are converted to UTC', () => {
    assert.equal(
        parseDateTime(
            '2027-01-09 14:00',
            'America/Chicago'
        ),
        '2027-01-09T20:00:00.000Z'
    );
});

test('Invalid calendar dates are rejected', () => {
    assert.throws(
        () => parseDateTime('2027-02-30 14:00'),
        ValidationError
    );
});

test('Nonexistent daylight saving times are rejected', () => {
    assert.throws(
        () => parseDateTime(
            '2027-03-14 02:30',
            'America/Chicago'
        ),
        ValidationError
    );
});

test('Markdown and mentions are escaped', () => {
    assert.equal(
        escapeMarkdown('**Hello** @everyone'),
        '\\*\\*Hello\\*\\* @\u200beveryone'
    );
});

test('Permission errors return readable messages', () => {
    assert.equal(
        getUserMessage(new PermissionError()),
        "You don't have permission to do that."
    );
});

test('Unexpected errors hide internal details', () => {
    assert.equal(
        getUserMessage(new Error('Internal failure')),
        'Something went wrong on our end. Please try again shortly.'
    );
});

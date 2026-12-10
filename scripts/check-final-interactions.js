import assert from 'node:assert/strict';

import { config } from '../src/config.js';

import {
    handleModal,
    normalizeAgendaName,
    normalizePriority,
    normalizeAssignment
} from '../src/interactions/modals.js';

import {
    commands,
    getCommandDefinitions,
    getInteractionType,
    respondToError,
    routeInteraction
} from '../src/interactions/router.js';

import {
    ValidationError
} from '../src/utils/errors.js';

import {
    MessageFlags
} from '../src/ui/components.js';

function pass(message) {
    console.log(`PASS: ${message}`);
}

function mockInteraction(type, overrides = {}) {
    return {
        isAutocomplete: () =>
            type === 'autocomplete',

        isChatInputCommand: () =>
            type === 'command',

        isButton: () =>
            type === 'button',

        isStringSelectMenu: () =>
            type === 'select',

        isModalSubmit: () =>
            type === 'modal',

        deferred: false,
        replied: false,
        responded: false,
        ephemeral: false,

        ...overrides
    };
}

try {
    // ─────────────────────────────────────
    // Modal validation
    // ─────────────────────────────────────

    assert.equal(
        typeof handleModal,
        'function'
    );

    pass('Modal handler exported');

    assert.equal(
        normalizePriority(' HIGH '),
        'high'
    );

    assert.equal(
        normalizePriority(''),
        'normal'
    );

    assert.throws(
        () => normalizePriority('important')
    );

    pass('Priority normalization');

    const userId = '123456789012345678';

    assert.equal(
        normalizeAssignment(userId),
        userId
    );

    assert.equal(
        normalizeAssignment(`<@${userId}>`),
        userId
    );

    assert.equal(
        normalizeAssignment(`<@!${userId}>`),
        userId
    );

    assert.equal(
        normalizeAssignment(''),
        null
    );

    assert.throws(
        () => normalizeAssignment('somebody')
    );

    pass('Assignment normalization');

    const development =
        config.app.environment !== 'production';

    const prefix =
        process.env.DEV_AGENDA_PREFIX ||
        '[TEST]';

    assert.equal(
        normalizeAgendaName('January Planning'),

        development
            ? `${prefix} January Planning`
            : 'January Planning'
    );

    pass('Development agenda naming');

    assert.equal(
        normalizeAgendaName(
            `${prefix} January Planning`
        ),
        `${prefix} January Planning`
    );

    pass('Development prefix not duplicated');

    // ─────────────────────────────────────
    // Command registry
    // ─────────────────────────────────────

    assert.equal(commands.size, 4);

    pass('Four registered command handlers');

    const definitions =
        getCommandDefinitions();

    const expectedNames = [
        'agenda',
        'task',
        'reminders',
        'admin'
    ].map(name =>
        development
            ? `${name}-test`
            : name
    );

    assert.deepEqual(
        definitions.map(command => command.name),
        expectedNames
    );

    pass('Correct command names');

    assert.equal(
        typeof routeInteraction,
        'function'
    );

    pass('Central router exported');

    // ─────────────────────────────────────
    // Interaction identification
    // ─────────────────────────────────────

    for (const type of [
        'autocomplete',
        'command',
        'button',
        'select',
        'modal',
        'unsupported'
    ]) {
        assert.equal(
            getInteractionType(
                mockInteraction(type)
            ),
            type
        );
    }

    pass('Interaction type identification');

    // ─────────────────────────────────────
    // Error responses
    // ─────────────────────────────────────

    const error = new ValidationError(
        'This is a test error.'
    );

    let autocompleteResponse;

    await respondToError(
        mockInteraction('autocomplete', {
            respond: async values => {
                autocompleteResponse = values;
            }
        }),
        error
    );

    assert.deepEqual(
        autocompleteResponse,
        []
    );

    pass('Autocomplete error response');

    let privateReply;

    await respondToError(
        mockInteraction('button', {
            reply: async payload => {
                privateReply = payload;
            }
        }),
        error
    );

    assert.ok(
        privateReply.flags &
        MessageFlags.Ephemeral
    );

    pass('Private error response');

    let deferredReply;

    await respondToError(
        mockInteraction('command', {
            deferred: true,
            ephemeral: true,

            editReply: async payload => {
                deferredReply = payload;
            }
        }),
        error
    );

    assert.ok(
        deferredReply.flags &
        MessageFlags.IsComponentsV2
    );

    assert.ok(
        !(deferredReply.flags &
            MessageFlags.Ephemeral)
    );

    pass('Deferred private error response');

    let followUp;

    await respondToError(
        mockInteraction('button', {
            deferred: true,

            followUp: async payload => {
                followUp = payload;
            },

            editReply: async () => {
                throw new Error(
                    'Public message must not be edited.'
                );
            }
        }),
        error
    );

    assert.ok(
        followUp.flags &
        MessageFlags.Ephemeral
    );

    pass('Public agenda protected from errors');

    await routeInteraction(
        mockInteraction('unsupported')
    );

    pass('Unsupported interactions ignored');

    console.log(
        '\nALL 14 FINAL INTERACTION CHECKS PASSED.'
    );

} catch (error) {
    console.error(
        'Final interaction check failed:',
        error
    );

    process.exitCode = 1;
}
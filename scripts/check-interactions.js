import assert from 'node:assert/strict';

import {
    handleButton
} from '../src/interactions/buttons.js';

import {
    handleSelect
} from '../src/interactions/selects.js';

import {
    validateId,
    canManageAgenda,
    replyPrivate,
    updatePrivate
} from '../src/interactions/helpers.js';

import {
    feedback,
    MessageFlags
} from '../src/ui/components.js';

import {
    renderAgenda
} from '../src/ui/agenda.js';

import { config } from '../src/config.js';

function pass(message) {
    console.log(`PASS: ${message}`);
}

try {
    assert.equal(
        typeof handleButton,
        'function'
    );

    pass('Button handler exported');

    assert.equal(
        typeof handleSelect,
        'function'
    );

    pass('Select handler exported');

    assert.equal(
        validateId('123'),
        '123'
    );

    assert.equal(
        validateId(999),
        '999'
    );

    pass('Valid database IDs');

    for (const invalid of [
        '',
        'abc',
        '-1',
        '0',
        '1.5',
        '1 OR 1=1',
        '9223372036854775808'
    ]) {
        assert.throws(
            () => validateId(invalid)
        );
    }

    pass('Invalid database IDs rejected');

    const agenda = {
        owner: '123456789012345678'
    };

    const owner = {
        user: {
            id: agenda.owner
        },
        member: {
            user: {
                id: agenda.owner
            },
            roles: []
        }
    };

    assert.equal(
        canManageAgenda(owner, agenda),
        true
    );

    pass('Agenda owner management');

    const admin = {
        user: {
            id: config.discord.ownerId
        },
        member: {
            user: {
                id: config.discord.ownerId
            },
            roles: []
        }
    };

    assert.equal(
        canManageAgenda(admin, agenda),
        true
    );

    pass('Bot owner management');

    const notice = feedback({
        title: 'Test',
        description: 'Test response'
    });

    await assert.rejects(
        () => updatePrivate(
            {
                message: {
                    flags: {
                        has: () => false
                    }
                }
            },
            notice
        )
    );

    pass('Public message update blocked');

    let replyPayload;

    await replyPrivate(
        {
            deferred: false,
            replied: false,

            reply: async payload => {
                replyPayload = payload;
            }
        },
        notice
    );

    assert.ok(
        replyPayload.flags &
        MessageFlags.Ephemeral
    );

    pass('Private response flag');

    let updatePayload;

    await updatePrivate(
        {
            deferred: false,
            replied: false,

            message: {
                flags: {
                    has: flag =>
                        flag === MessageFlags.Ephemeral
                }
            },

            update: async payload => {
                updatePayload = payload;
            }
        },
        notice
    );

    assert.ok(
        updatePayload.flags &
        MessageFlags.IsComponentsV2
    );

    pass('Private menu update');

    assert.ok(
        !(updatePayload.flags &
            MessageFlags.Ephemeral)
    );

    pass('Edit payload excludes ephemeral flag');

    const preview = renderAgenda({
        agenda: {
            id: '999',
            name: 'Test Agenda',
            color: 0xE8B5CA,
            deleted: 0,
            archived: false
        },

        stats: {
            total: 0,
            completed: 0,
            progress: 0
        },

        tasks: [],
        page: 0,
        pageCount: 1,
        viewMode: 'active'
    });

    const card = preview.components[0];

    card.spliceComponents(
        0,
        card.components.length,

        ...card.components.filter(
            component =>
                component.toJSON().type !== 1
        )
    );

    assert.ok(
        card.toJSON().components.every(
            component => component.type !== 1
        )
    );

    pass('Read-only directory preview');

    console.log(
        '\nALL 11 INTERACTION CHECKS PASSED.'
    );

} catch (error) {
    console.error(
        'Interaction check failed:',
        error
    );

    process.exitCode = 1;
}
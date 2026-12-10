
import assert from 'node:assert/strict';

import {
    MessageFlags
} from 'discord.js';

import {
    renderAgenda
} from '../src/ui/agenda.js';

import {
    renderTaskManager,
    renderTaskDeleteConfirmation
} from '../src/ui/task-manager.js';

import {
    textEmoji,
    componentEmoji,
    feedback
} from '../src/ui/components.js';

import {
    createProgressBar
} from '../src/ui/theme.js';

const agenda = {
    id: '999',
    name: 'January Planning',
    description: 'A little planning goes a long way.',
    color: 0xE8B5CA,
    deleted: 0,
    archived: false
};

const tasks = [
    {
        id: '1',
        name: 'Finalize February theme',
        status: 0,
        priority: 'normal'
    },
    {
        id: '2',
        name: 'Prepare readathon signups',
        status: 1,
        priority: 'high'
    },
    {
        id: '3',
        name: 'Finish January graphics',
        status: 2,
        priority: 'normal'
    },
    {
        id: '4',
        name: 'Update server guide',
        status: 3,
        priority: 'normal'
    },
    {
        id: '5',
        name: 'Publish team introductions',
        status: 4,
        priority: 'normal'
    }
];

const stats = {
    total: 5,
    completed: 1,
    active: 4,
    progress: 20
};

const baseData = {
    agenda,
    stats,
    tasks: tasks.filter(
        task => task.status !== 4
    ),
    totalTasks: 4,
    page: 0,
    pageCount: 1,
    viewMode: 'active',
    pageSize: 8
};

function serialize(payload) {
    return JSON.stringify({
        ...payload,

        components: payload.components.map(
            component => component.toJSON()
        )
    });
}

function pass(message) {
    console.log(`PASS: ${message}`);
}

try {
    const active = renderAgenda(baseData);
    const activeJSON = serialize(active);

    assert.ok(
        active.flags & MessageFlags.IsComponentsV2
    );

    assert.ok(
        activeJSON.includes('January Planning')
    );

    assert.ok(
        activeJSON.includes('Booked & Busy')
    );

    assert.ok(
        !activeJSON.includes(
            'Publish team introductions'
        )
    );

    pass('Active agenda renderer');

    const completed = renderAgenda({
        ...baseData,

        tasks: tasks.filter(
            task => task.status === 4
        ),

        totalTasks: 1,
        viewMode: 'completed'
    });

    const completedJSON = serialize(completed);

    assert.ok(
        completedJSON.includes(
            'Signed, Sealed & Slayed'
        )
    );

    assert.ok(
        completedJSON.includes(
            'Publish team introductions'
        )
    );

    pass('Completed agenda renderer');

    const empty = serialize(
        renderAgenda({
            ...baseData,
            tasks: [],
            totalTasks: 0
        })
    );

    assert.ok(
        empty.includes(
            'Nothing on the agenda yet!'
        )
    );

    assert.ok(
        !empty.includes('agenda:select:999')
    );

    pass('Empty agenda renderer');

    const paginated = serialize(
        renderAgenda({
            ...baseData,
            pageCount: 3
        })
    );

    assert.ok(
        paginated.includes(
            'agenda:page:999:next'
        )
    );

    pass('Pagination controls');

    const deleted = serialize(
        renderAgenda({
            ...baseData,

            agenda: {
                ...agenda,
                deleted: 1
            }
        })
    );

    assert.ok(
        deleted.includes(
            'This agenda has been deleted.'
        )
    );

    assert.ok(
        !deleted.includes('agenda:add:999')
    );

    pass('Deleted agenda controls removed');

    const manager = renderTaskManager({
        agenda,
        task: tasks[0]
    });

    assert.ok(
        manager.flags & MessageFlags.Ephemeral
    );

    assert.ok(
        serialize(manager).includes(
            'task:status:999:1'
        )
    );

    pass('Ephemeral task manager');

    const completedManager = serialize(
        renderTaskManager({
            agenda,
            task: tasks[4]
        })
    );

    assert.ok(
        completedManager.includes(
            'task:reopen:999:5'
        )
    );

    pass('Completed task management');

    const confirmation = serialize(
        renderTaskDeleteConfirmation({
            agenda,
            task: tasks[0]
        })
    );

    assert.ok(
        confirmation.includes(
            'task:confirm-delete:999:1'
        )
    );

    pass('Task deletion confirmation');

    const emojiKeys = [
        'agenda',
        'next',
        'busy',
        'pause',
        'done',
        'add',
        'edit',
        'delete',
        'settings',
        'reminder',
        'back',
        'nextPage',
        'previousPage',
        'complete',
        'priority'
    ];

    for (const key of emojiKeys) {
        assert.ok(textEmoji(key));
        assert.ok(componentEmoji(key).name);
    }

    pass('All 15 emoji configurations');

    assert.equal(
        createProgressBar(5, 10),
        '━━━━━┄┄┄┄┄'
    );

    assert.equal(
        createProgressBar(0, 0),
        '┄┄┄┄┄┄┄┄┄┄'
    );

    pass('Progress bar rendering');

    const notice = feedback({
        title: 'Task added!',
        description: 'Your agenda is up to date.',
        type: 'success'
    });

    assert.ok(
        notice.flags & MessageFlags.Ephemeral
    );

    serialize(notice);

    pass('Feedback message renderer');

    console.log(
        '\nALL 11 UI CHECKS PASSED.'
    );

} catch (error) {
    console.error(
        'UI test failed:',
        error
    );

    process.exitCode = 1;
}


import {
    createProgressBar
} from './theme.js';

import {
    container,
    textDisplay,
    separator,
    button,
    buttonRow,
    selectMenu,
    truncate,
    v2Message
} from './components.js';

import {
    escapeMarkdown
} from '../utils/validation.js';

const PAGE_SIZE = 8;

export function renderDirectory(
    agendas,
    requestedPage = 0
) {
    const pageCount = Math.max(
        1,
        Math.ceil(agendas.length / PAGE_SIZE)
    );

    const page = Math.max(
        0,
        Math.min(
            Number.isInteger(requestedPage)
                ? requestedPage
                : 0,
            pageCount - 1
        )
    );

    const start = page * PAGE_SIZE;

    const visible = agendas.slice(
        start,
        start + PAGE_SIZE
    );

    const card = container();

    card.addTextDisplayComponents(
        textDisplay([
            '-# ୨ৎ THE AGENDA EDIT',
            '# The Directory',
            'A little organization never hurt anybody.'
        ].join('\n'))
    );

    card.addSeparatorComponents(
        separator()
    );

    if (!visible.length) {
        card.addTextDisplayComponents(
            textDisplay(
                '*No agendas yet! Create one to get started.*'
            )
        );
    }

    for (const [index, agenda] of visible.entries()) {
        const stats = agenda.stats ?? {
            total: 0,
            completed: 0,
            progress: 0
        };

        const number = String(
            start + index + 1
        ).padStart(2, '0');

        card.addTextDisplayComponents(
            textDisplay([
                `**${number}. ${escapeMarkdown(
                    truncate(agenda.name, 100)
                )}**`,

                `${createProgressBar(
                    stats.completed,
                    stats.total
                )} · ${stats.progress}%`,

                `-# ${stats.completed} of ${stats.total} tasks completed`
            ].join('\n'))
        );
    }

    card.addSeparatorComponents(
        separator()
    );

    if (visible.length) {
        card.addActionRowComponents(
            selectMenu({
                id: 'directory:select',
                placeholder: 'Select an agenda...',

                options: visible.map(agenda => ({
                    label: agenda.name,
                    value: agenda.id,

                    description:
                        `${agenda.stats?.active ?? 0} active tasks`,

                    emoji: 'agenda'
                }))
            })
        );
    }

    card.addActionRowComponents(
        buttonRow(
            button({
                id: 'directory:create',
                label: 'New Agenda',
                emoji: 'add'
            })
        )
    );

    if (pageCount > 1) {
        card.addActionRowComponents(
            buttonRow(
                button({
                    id: `directory:page:${page - 1}`,
                    emoji: 'previousPage',
                    disabled: page === 0
                }),

                button({
                    id: 'directory:indicator',
                    label: `${page + 1} / ${pageCount}`,
                    disabled: true
                }),

                button({
                    id: `directory:page:${page + 1}`,
                    emoji: 'nextPage',
                    disabled: page >= pageCount - 1
                })
            )
        );
    }

    card.addTextDisplayComponents(
        textDisplay(
            `-# ${agendas.length} ${agendas.length === 1
                ? 'agenda'
                : 'agendas'} · Page ${page + 1} of ${pageCount}`
        )
    );

    return v2Message(card, {
        ephemeral: true
    });
}

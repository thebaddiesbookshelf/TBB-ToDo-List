
import { config } from '../config.js';

import {
    hasAccess
} from '../database/repositories/access.js';

import {
    getAgendaById
} from '../database/repositories/agendas.js';

import {
    PermissionError,
    NotFoundError
} from '../utils/errors.js';

// ─────────────────────────────────────────
// Basic permission checks
// ─────────────────────────────────────────

export function isOwner(userId) {
    return String(userId) ===
        String(config.discord.ownerId);
}

export function isAllowedGuild(guildId) {
    return String(guildId) ===
        String(config.discord.guildId);
}

export function isAllowedChannel(channelId) {
    return config.discord.channelIds.includes(
        String(channelId)
    );
}

export function getMemberRoleIds(member) {
    if (!member) {
        return [];
    }

    if (Array.isArray(member.roles)) {
        return member.roles.map(String);
    }

    if (member.roles?.cache) {
        return [...member.roles.cache.keys()];
    }

    return [];
}

export function isAdmin(member) {
    if (!member) {
        return false;
    }

    const userId = member.user?.id ?? member.id;

    if (isOwner(userId)) {
        return true;
    }

    const roles = getMemberRoleIds(member);

    return roles.some(roleId =>
        config.discord.adminRoleIds.includes(roleId)
    );
}

// ─────────────────────────────────────────
// Interaction location
// ─────────────────────────────────────────

export function assertAllowedLocation(interaction) {
    if (!isAllowedGuild(interaction.guildId)) {
        throw new PermissionError(
            'Baddie Agenda is not available in this server.'
        );
    }

    if (!isAllowedChannel(interaction.channelId)) {
        throw new PermissionError(
            'Baddie Agenda is not available in this channel.'
        );
    }

    return true;
}

// ─────────────────────────────────────────
// General bot access
// ─────────────────────────────────────────

export async function canUseBot(interaction) {
    if (
        !isAllowedGuild(interaction.guildId) ||
        !isAllowedChannel(interaction.channelId)
    ) {
        return false;
    }

    if (isOwner(interaction.user.id)) {
        return true;
    }

    if (isAdmin(interaction.member)) {
        return true;
    }

    return hasAccess(interaction.user.id);
}

export async function assertBotAccess(interaction) {
    assertAllowedLocation(interaction);

    if (!(await canUseBot(interaction))) {
        throw new PermissionError(
            'You do not currently have access to Baddie Agenda.'
        );
    }

    return true;
}

// ─────────────────────────────────────────
// Administrative access
// ─────────────────────────────────────────

export function assertAdmin(interaction) {
    assertAllowedLocation(interaction);

    if (
        !isOwner(interaction.user.id) &&
        !isAdmin(interaction.member)
    ) {
        throw new PermissionError(
            'This action is restricted to authorized admins.'
        );
    }

    return true;
}

// ─────────────────────────────────────────
// Agenda access
// ─────────────────────────────────────────

export async function assertAgendaAccess(
    interaction,
    agendaId
) {
    await assertBotAccess(interaction);

    const agenda = await getAgendaById(agendaId);

    if (!agenda) {
        throw new NotFoundError(
            'This agenda no longer exists.'
        );
    }
    assertDevelopmentAgenda(agenda);
    return agenda;
}

export async function assertAgendaManagement(
    interaction,
    agendaId
) {
    const agenda = await assertAgendaAccess(
        interaction,
        agendaId
    );

    const userId = interaction.user.id;

    if (
        isOwner(userId) ||
        isAdmin(interaction.member) ||
        String(agenda.owner) === String(userId)
    ) {
        return agenda;
    }

    throw new PermissionError(
        'Only the agenda owner or an authorized admin can do that.'
    );
}

export function assertDevelopmentAgenda(agenda) {
    if (config.app.environment === 'production') {
        return true;
    }

    const prefix =
        process.env.DEV_AGENDA_PREFIX || '[TEST]';

    if (!agenda.name.startsWith(prefix)) {
        throw new PermissionError(
            'Existing agendas are protected during development. Please use a test agenda.'
        );
    }

    return true;
}
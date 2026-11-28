# The Baddie Agenda
Discord-only collaborative admin checklist bot. Node 22+ (24 LTS recommended), SQLite, one running instance.

## Setup for Angel
1. Extract, run `npm install`, then `npm run check`.
2. Copy `.env.example` to `.env` and fill in token, guild ID, Angel's user ID, comma-separated admin role IDs and allowed channel IDs. Never commit `.env`.
3. Install the Discord application in TBB with bot and applications.commands scopes. Grant view/send/embed permissions in the designated channel. No Administrator permission required. Temporary users need channel visibility granted separately; revoke that visibility when access ends.
4. Run `npm start`. Guild slash commands register on startup. Use `/agenda`.
5. Mount DATA_DIR on persistent storage. Set BACKUP_DIR to a separate durable volume or arrange encrypted off-host copies. Local backups alone do not protect against host loss. Do not run multiple instances. Restore by stopping the bot, preserving current database and WAL files, and replacing the database with a verified backup in a clean data directory.

## Features
Shared lists, numbered tasks, autocomplete, status changes, list color, move/reorder, soft deletion, restore, admin/temporary access, database audit records, DM reminders and daily SQLite backups. `/list clear` clears completed tasks only. `/list view` is public in the allowed channel; most management responses are private. Panels are snapshots; reopen to refresh after another admin edits. Temporary access does not automatically change Discord channel permissions.

Reminders accept ISO timestamps with explicit offset, e.g. `2027-01-05T18:00:00-06:00`. Failed DMs retry each minute. Custom square emoji markup can be configured in `.env` after uploading emojis to Discord. Defaults are approximate Unicode colors.

## Before production
Syntax checked only; dependencies and live Discord interactions have not been tested here. Test in a private channel with admin, temporary and unauthorized accounts. Test backup restoration and restart persistence. Remaining enhancements: reminder snooze/edit and friendly timezone UI, audit viewer, automatic temporary channel-role revocation, individual task recovery UI (current button restores all deleted tasks in a list), live panel refresh, additional manage-panel actions (move/reorder available via slash commands). Configure backup retention and off-host copies with hosting provider. Review reminder retry behavior and permissions before launch.

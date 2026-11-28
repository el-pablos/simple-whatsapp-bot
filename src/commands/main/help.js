const config = require('../../../config');
const { getCommandMetadata, listCommandNames } = require('../../lib/command-catalog');
const theme = require('../../lib/biblical-theme');

module.exports = {
  name: 'help',
  description: 'Show help for a command',
  usage: '.help [command]',
  async execute(sock, msg, args) {
    const jid = msg.key.remoteJid;
    const prefix = config.commandPrefix;

    if (!args.length) {
      const commands = listCommandNames().filter(name => name !== 'utils');
      const helpMsg = [
        theme.banner(),
        '',
        `Ketik *${prefix}help <command>* buat detail.`,
        `Ketik *${prefix}menu* buat daftar command.`,
        '',
        theme.section(`Commands (${commands.length})`),
        commands.map(name => theme.entry(prefix, name)).join('\n'),
        theme.sectionClose(),
        '',
        theme.footer()
      ].join('\n');

      return sock.sendMessage(jid, { text: helpMsg }, { quoted: msg });
    }

    const cmdName = String(args[0] || '').toLowerCase();
    const command = getCommandMetadata(cmdName);
    if (!command) {
      return sock.sendMessage(jid, { text: `Tidak ada bantuan untuk *${cmdName}*.` }, { quoted: msg });
    }

    const helpText = [
      theme.header(`Command: ${prefix}${cmdName}`),
      command.description ? `_${command.description}_` : '',
      command.usage ? `\n*Penggunaan:*\n${command.usage}` : '',
      '',
      theme.footer()
    ].filter(Boolean).join('\n');

    return sock.sendMessage(jid, { text: helpText }, { quoted: msg });
  }
};

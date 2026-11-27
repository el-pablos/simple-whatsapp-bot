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
        theme.banner('help'),
        '',
        theme.verseText(`Ketik *${prefix}help <command>* buat detail.`),
        theme.verseText(`Ketik *${prefix}menu* buat daftar command.`),
        '',
        theme.section(`Commands (${commands.length})`),
        theme.verseText(commands.map(name => `${prefix}${name}`).join(', ')),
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
      command.description ? theme.verseText(command.description) : '',
      command.usage ? `\n${theme.section('Penggunaan')}\n${theme.verseText(command.usage)}` : '',
      theme.footer()
    ].filter(Boolean).join('\n');

    return sock.sendMessage(jid, { text: helpText }, { quoted: msg });
  }
};

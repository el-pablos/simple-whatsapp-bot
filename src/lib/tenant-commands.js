// This is an execution allowlist, not a menu filter. No sales, host controls,
// shell-backed media/tools, external downloaders or global operator commands.
const allowed = new Set(`ping help menu welcome setwelcome setgoodbye count points schedule poll vote pollresult
quiz tebakangka tebakkata math suit tictactoe skata ww apakah caklontong family100 siapaaku hangman dadu
rpg rpgdaftar inventory profile bank transfer rpgleaderboard toko beli jual healconsent`.trim().split(/\s+/));
module.exports = command => allowed.has(command);

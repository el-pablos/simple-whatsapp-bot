const { confirm } = require('../../lib/rental-review');

module.exports = { name: 'konfirmasi', description: 'Kirim bukti order ke approver', usage: '.konfirmasi <ID order>',
  execute: (sock, msg, args) => confirm(sock, msg, args.length === 1 ? args[0] : null) };

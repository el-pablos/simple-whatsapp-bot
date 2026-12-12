const { decide } = require('../../lib/rental-review');

module.exports = { name: 'acc', description: 'Cek pembayaran order sebagai approver', usage: '.acc <ID order>',
  execute: (sock, msg, args) => decide(sock, msg, args, 'approve') };

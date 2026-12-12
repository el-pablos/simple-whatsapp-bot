const { decide } = require('../../lib/rental-review');

module.exports = { name: 'tolak', description: 'Tolak pembayaran order sebagai approver', usage: '.tolak <ID order>',
  execute: (sock, msg, args) => decide(sock, msg, args, 'reject') };

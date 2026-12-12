const { orderCheck } = require('../../lib/rental-review');

module.exports = { name: 'ordercek', description: 'Cek status pembayaran, layanan dan pengiriman (approver, DM)',
  usage: '.ordercek <ID order>', execute: orderCheck };

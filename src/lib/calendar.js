const MONTHS = ['januari', 'februari', 'maret', 'april', 'mei', 'juni', 'juli', 'agustus', 'september', 'oktober', 'november', 'desember'];

function parseDayMonth(dayText, monthText, year = 2000) {
  if (!/^\d{1,2}$/.test(dayText) || !monthText) return null;
  const name = monthText.toLowerCase();
  const month = /^\d{1,2}$/.test(name) ? Number(name) : MONTHS.findIndex(m =>
    m === name || m.slice(0, 3) === name || (m === 'agustus' && name === 'ags')) + 1;
  const day = Number(dayText);
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null;
  return { day, month };
}

module.exports = { parseDayMonth };

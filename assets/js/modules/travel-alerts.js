function parseTravelAlertDate(value) {
  const date = String(value || '').slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const parsed = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (parsed.toISOString().slice(0, 10) !== date) return null;
  return parsed;
}

function addTravelAlertMonths(date, months) {
  const monthIndex = date.getUTCFullYear() * 12 + date.getUTCMonth() + months;
  const year = Math.floor(monthIndex / 12);
  const month = monthIndex % 12;
  const day = Math.min(date.getUTCDate(), new Date(Date.UTC(year, month + 1, 0)).getUTCDate());
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
}

function getPackagePassportExpiry(pkg) {
  const customer = (STORE.customers || []).find(item =>
    String(item.id) === String(pkg.customerId || '')
  ) || (STORE.customers || []).find(item =>
    pkg.customerPhone && String(item.phone || '') === String(pkg.customerPhone)
  );
  return String(pkg.customerPassportExpiry || customer?.passportExpiry || '').slice(0, 10);
}

function getUpcomingTravelRequirementAlerts(packages = STORE.packages || [], referenceDate = today(), windowDays = 30) {
  const reference = parseTravelAlertDate(referenceDate);
  if (!reference) return [];

  const terminalStatuses = new Set(['cancelled', 'completed', 'travelled']);
  return packages.map(pkg => {
    const startDate = parseTravelAlertDate(
      pkg.checkIn || pkg.start ||
      (Array.isArray(pkg.makkahHotels) ? pkg.makkahHotels : [])
        .map(stay => stay.checkIn).filter(Boolean).sort()[0]
    );
    if (!startDate) return null;
    const daysUntil = Math.round((startDate - reference) / 86400000);
    if (daysUntil < 0 || daysUntil > windowDays) return null;

    const status = String(pkg.status || '').trim().toLowerCase();
    if (terminalStatuses.has(status)) return null;

    const issues = [];
    if (status !== 'ticketed') {
      issues.push(status === 'visa processing' ? 'Visa processing in progress' : 'Visa milestone not completed');
      issues.push('Ticket not marked as ticketed');
    }

    const tripEnd = parseTravelAlertDate(pkg.checkOut || pkg.end || pkg.checkIn || pkg.start);
    const passportExpiry = parseTravelAlertDate(getPackagePassportExpiry(pkg));
    if (!passportExpiry) {
      issues.push('Passport expiry date not recorded');
    } else if (tripEnd && passportExpiry.toISOString().slice(0, 10) <
      addTravelAlertMonths(tripEnd, 6)) {
      issues.push('Passport validity may be under six months after travel');
    }

    if (!issues.length) return null;
    return { package: pkg, daysUntil, issues };
  }).filter(Boolean).sort((a, b) => a.daysUntil - b.daysUntil);
}

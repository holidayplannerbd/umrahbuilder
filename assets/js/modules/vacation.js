/* ============================================================
   VACATION PACKAGES
   ============================================================ */

let vacationAddonItems = [];
let vacationAddonCounter = 0;
let vacationCityStops = [];
let vacationStopCounter = 0;
let vacationFlightItems = [];
let vacationFlightCounter = 0;
let vacationInstallments = [];
let vacationInstallmentCounter = 0;
let vacationHotelSeasonsDraft = [];
let vacationHotelSeasonCounter = 0;

function getVacationHotel(id) {
  return (STORE.vacationHotels || []).find(hotel => String(hotel.id) === String(id));
}

function openVacationHotelForm(id = null) {
  if (!isAdmin()) {
    toast('Only an admin can manage Vacation Hotels.', 'error');
    return;
  }

  const hotel = id ? getVacationHotel(id) : null;
  $('vhEditId').value = hotel ? hotel.id : '';
  $('vacationHotelModalTitle').textContent = hotel ? '✏️ Edit Vacation Hotel' : '🏨 Add Vacation Hotel';
  $('vhCountry').value = hotel?.country || '';
  $('vhCity').value = hotel?.city || '';
  $('vhName').value = hotel?.name || '';
  $('vhStar').value = hotel?.star || '4';
  $('vhQuad').value = hotel?.quad || '';
  $('vhTriple').value = hotel?.triple || '';
  $('vhDouble').value = hotel?.double || '';
  $('vhSingle').value = hotel?.single || '';
  vacationHotelSeasonsDraft = (hotel?.seasons || []).map(season => ({ ...season, id: ++vacationHotelSeasonCounter }));
  renderVacationHotelSeasons();

  const vendorSelect = $('vhVendorId');
  vendorSelect.innerHTML = '<option value="">-- No Vendor --</option>' +
    (STORE.vendors || []).filter(vendor => vendor.type === 'hotel')
      .map(vendor => `<option value="${esc(vendor.id)}">${esc(vendor.name)}</option>`).join('');
  vendorSelect.value = hotel?.vendorId || '';
  openModal('vacationHotelModal');
}

async function saveVacationHotel() {
  if (!isAdmin()) {
    toast('Only an admin can manage Vacation Hotels.', 'error');
    return;
  }

  const country = strVal('vhCountry').trim();
  const city = strVal('vhCity').trim();
  const name = strVal('vhName').trim();
  const rates = {
    quad: Math.max(0, numVal('vhQuad', 0)),
    triple: Math.max(0, numVal('vhTriple', 0)),
    double: Math.max(0, numVal('vhDouble', 0)),
    single: Math.max(0, numVal('vhSingle', 0))
  };
  if (!country || !city || !name) {
    toast('Country, city, and hotel name are required.', 'error');
    return;
  }
  if (!Object.values(rates).some(rate => rate > 0)) {
    toast('Enter at least one room cost rate.', 'error');
    return;
  }
  const seasons = vacationHotelSeasonsDraft.map(season => ({
    startDate: season.startDate || '',
    endDate: season.endDate || '',
    quad: Math.max(0, Number(season.quad) || 0),
    triple: Math.max(0, Number(season.triple) || 0),
    double: Math.max(0, Number(season.double) || 0),
    single: Math.max(0, Number(season.single) || 0)
  }));
  if (seasons.some(season => !season.startDate || !season.endDate || season.startDate > season.endDate)) {
    toast('Each seasonal rate needs a valid start and end date.', 'error');
    return;
  }
  const sortedSeasons = seasons.slice().sort((a, b) => a.startDate.localeCompare(b.startDate));
  if (sortedSeasons.some((season, index) => index > 0 && season.startDate <= sortedSeasons[index - 1].endDate)) {
    toast('Seasonal date ranges cannot overlap.', 'error');
    return;
  }
  if (seasons.some(season => !['quad', 'triple', 'double', 'single'].some(room => season[room] > 0))) {
    toast('Enter at least one room rate for each season.', 'error');
    return;
  }

  const editId = $('vhEditId').value;
  const previous = editId ? getVacationHotel(editId) : null;
  const vendorId = $('vhVendorId').value || '';
  const data = {
    ...(previous || {}),
    id: previous ? previous.id : Date.now(),
    country,
    city,
    name,
    star: $('vhStar').value,
    ...rates,
    seasons,
    vendorId,
    createdAt: previous?.createdAt || Date.now(),
    updatedAt: Date.now()
  };

  showLoading('Saving vacation hotel...');
  try {
    await dbSave(STORES.vacationHotels, data);
    STORE.vacationHotels = await dbGetAll(STORES.vacationHotels);
    hideLoading();
    closeModal('vacationHotelModal');
    renderVacationHotelsTable();
    updateSidebarBadges();
    refreshVacationPackageOptions();
    toast(previous ? 'Vacation hotel updated.' : 'Vacation hotel saved.');
  } catch (error) {
    hideLoading();
    toast('Vacation hotel save failed: ' + error.message, 'error');
  }
}

function addVacationHotelSeason(season = {}) {
  vacationHotelSeasonCounter += 1;
  vacationHotelSeasonsDraft.push({ id: vacationHotelSeasonCounter, ...season });
  renderVacationHotelSeasons();
}

function updateVacationHotelSeason(id, field, value) {
  const season = vacationHotelSeasonsDraft.find(item => item.id === id);
  if (!season) return;
  season[field] = ['quad', 'triple', 'double', 'single'].includes(field) ? Math.max(0, Number(value) || 0) : value;
}

function removeVacationHotelSeason(id) {
  vacationHotelSeasonsDraft = vacationHotelSeasonsDraft.filter(item => item.id !== id);
  renderVacationHotelSeasons();
}

function renderVacationHotelSeasons() {
  const el = $('vacationHotelSeasons');
  if (!el) return;
  el.innerHTML = vacationHotelSeasonsDraft.map(season => `<div class="vendor-item" style="margin-top:10px">
    <div class="vendor-item-head"><div class="title">📅 Seasonal rate</div><button type="button" class="remove-btn" onclick="removeVacationHotelSeason(${season.id})">✕</button></div>
    <div class="grid-3">
      <div class="field"><label>From</label><input type="date" value="${escapeAttr(season.startDate || '')}" onchange="updateVacationHotelSeason(${season.id},'startDate',this.value)"></div>
      <div class="field"><label>Through</label><input type="date" value="${escapeAttr(season.endDate || '')}" onchange="updateVacationHotelSeason(${season.id},'endDate',this.value)"></div>
      ${['quad', 'triple', 'double', 'single'].map(room => `<div class="field"><label>${room[0].toUpperCase() + room.slice(1)} / night (৳)</label><input type="number" min="0" value="${season[room] || ''}" oninput="updateVacationHotelSeason(${season.id},'${room}',this.value)"></div>`).join('')}
    </div>
  </div>`).join('') || '<div class="cell-sub" style="padding:10px 0">No seasonal rates. Base room rates will apply.</div>';
}

function deleteVacationHotel(id) {
  if (!isAdmin()) {
    toast('Only an admin can manage Vacation Hotels.', 'error');
    return;
  }
  const hotel = getVacationHotel(id);
  if (!hotel) return;
  const usedByPackage = (STORE.packages || []).some(pkg =>
    pkg.packageKind === 'vacation' &&
    [...(pkg.makkahHotels || []), ...(pkg.madinahHotels || [])].some(stay => String(stay.hotelId) === String(id))
  );
  if (usedByPackage) {
    toast('This hotel is used by a saved package; edit the package before deleting it.', 'warning');
    return;
  }

  confirmDelete(`Delete "${hotel.name}" from Vacation Hotels?`, async () => {
    try {
      await dbDelete(STORES.vacationHotels, id);
      STORE.vacationHotels = await dbGetAll(STORES.vacationHotels);
      renderVacationHotelsTable();
      refreshVacationPackageOptions();
      updateSidebarBadges();
      toast('Vacation hotel deleted.', 'warning');
    } catch (error) {
      toast('Vacation hotel delete failed: ' + error.message, 'error');
    }
  });
}

function renderVacationHotelsTable() {
  const el = $('vacationHotelsTable');
  if (!el) return;
  const query = strVal('vacationHotelSearch').trim().toLocaleLowerCase();
  const hotels = (STORE.vacationHotels || []).filter(hotel =>
    !query || [hotel.country, hotel.city, hotel.name].some(value =>
      String(value || '').toLocaleLowerCase().includes(query)
    )
  ).sort((a, b) =>
    `${a.country} ${a.city} ${a.name}`.localeCompare(`${b.country} ${b.city} ${b.name}`)
  );

  if (!hotels.length) {
    el.innerHTML = '<div class="empty"><div class="ic">🏨</div><div class="tx">No Vacation Hotels yet. Add a hotel with country, city, and room costs to enable suggestions.</div></div>';
    return;
  }

  el.innerHTML = `<div class="table-wrap"><table>
    <thead><tr><th>Hotel / Destination</th><th>Star</th><th>Room cost per night (৳)</th><th></th></tr></thead>
    <tbody>${hotels.map(hotel => {
      const vendor = (STORE.vendors || []).find(item => String(item.id) === String(hotel.vendorId || ''));
      return `<tr>
        <td><div class="cell-main">${esc(hotel.name)}</div><div class="cell-sub">📍 ${esc(hotel.city)}, ${esc(hotel.country)}${vendor ? ` · ${esc(vendor.name)}` : ''}</div></td>
        <td>${'⭐'.repeat(Number(hotel.star) || 0)}</td>
        <td><b>Q:</b> ${fmt(hotel.quad)} · <b>T:</b> ${fmt(hotel.triple)}<br><b>D:</b> ${fmt(hotel.double)} · <b>S:</b> ${fmt(hotel.single)}${hotel.seasons?.length ? `<div class="cell-sub">${hotel.seasons.length} seasonal rate range(s)</div>` : ''}</td>
        <td style="white-space:nowrap"><button class="btn btn-sm btn-ghost btn-icon" onclick="openVacationHotelForm('${escapeAttr(hotel.id)}')">✏️</button><button class="btn btn-sm btn-ghost btn-icon" onclick="deleteVacationHotel('${escapeAttr(hotel.id)}')">🗑️</button></td>
      </tr>`;
    }).join('')}</tbody>
  </table></div>`;
}

function fillVacationDatalist(id, values) {
  const el = $(id);
  if (!el) return;
  el.innerHTML = [...new Set(values.filter(Boolean))]
    .sort((a, b) => a.localeCompare(b))
    .map(value => `<option value="${escapeAttr(value)}"></option>`).join('');
}

function refreshVacationPackageOptions() {
  fillVacationDatalist('vacationCustomerOptions', (STORE.customers || []).map(customer => customer.customerName));
  renderVacationStops();
}

function newVacationStop(data = {}) {
  vacationStopCounter += 1;
  return {
    id: vacationStopCounter,
    country: data.country || '',
    city: data.city || '',
    checkIn: data.checkIn || '',
    checkOut: data.checkOut || '',
    hotelId: data.hotelId || '',
    hotelName: data.name || '',
    vendorId: data.vendorId || '',
    roomType: data.roomType || data.rooms?.[0]?.type || 'double',
    roomCount: Math.max(1, Number(data.roomCount || data.rooms?.length) || 1),
    vendorRate: Math.max(0, Number(data.vendorRate ?? data.rooms?.[0]?.vendorRate ?? data.rooms?.[0]?.manualVendorRate) || 0),
    sellRate: Math.max(0, Number(data.sellRate ?? data.rooms?.[0]?.rate) || 0)
  };
}

function addVacationStop(data = {}) {
  vacationCityStops.push(newVacationStop(data));
  renderVacationStops();
  updateVacationEstimate();
}

function removeVacationStop(id) {
  vacationCityStops = vacationCityStops.filter(stop => stop.id !== id);
  renderVacationStops();
  updateVacationEstimate();
}

function getVacationRoomRate(hotel, roomType, date = '') {
  const season = (hotel?.seasons || []).find(item => date && item.startDate <= date && item.endDate >= date && Number(item[roomType]) > 0);
  return Math.max(0, Number(season?.[roomType] ?? hotel?.[roomType]) || 0);
}

function getVacationStopNights(stop) {
  if (!stop?.checkIn || !stop?.checkOut) return 0;
  return Math.round((new Date(`${stop.checkOut}T00:00:00`) - new Date(`${stop.checkIn}T00:00:00`)) / 86400000);
}

function getVacationAvailabilityConflicts(stop) {
  if (!stop.hotelId || !stop.checkIn || !stop.checkOut) return [];
  const currentId = String($('vacationPackageEditId')?.value || '');
  const conflicts = [];
  (STORE.packages || []).forEach(pkg => {
    if (pkg.packageKind !== 'vacation' || !['Confirmed', 'Paid'].includes(pkg.status) || String(pkg.id) === currentId) return;
    [...(pkg.makkahHotels || []), ...(pkg.madinahHotels || [])].forEach(stay => {
      if (String(stay.hotelId) !== String(stop.hotelId)) return;
      if ((stay.checkIn || '') < stop.checkOut && (stay.checkOut || '') > stop.checkIn) {
        conflicts.push(`${pkg.customerName || pkg.name || 'Existing booking'} (${stay.checkIn}–${stay.checkOut})`);
      }
    });
  });
  return [...new Set(conflicts)];
}

function renderVacationStops() {
  const el = $('vacationStops');
  if (!el) return;
  const hotels = STORE.vacationHotels || [];
  const vendors = (STORE.vendors || []).filter(vendor => vendor.type === 'hotel' || vendor.type === 'other');
  el.innerHTML = vacationCityStops.map((stop, index) => {
    const country = stop.country.trim().toLocaleLowerCase();
    const city = stop.city.trim().toLocaleLowerCase();
    const matches = hotels.filter(hotel =>
      (!country || String(hotel.country).toLocaleLowerCase() === country) &&
      (!city || String(hotel.city).toLocaleLowerCase() === city)
    );
    const conflicts = getVacationAvailabilityConflicts(stop);
    const hotel = getVacationHotel(stop.hotelId);
    const season = (hotel?.seasons || []).find(item =>
      stop.checkIn && item.startDate <= stop.checkIn && item.endDate >= stop.checkIn && Number(item[stop.roomType]) > 0
    );
    return `<div class="vendor-item" style="margin-top:12px">
      <div class="vendor-item-head"><div class="title">📍 Stop ${index + 1}</div>${vacationCityStops.length > 1 ? `<button type="button" class="remove-btn" onclick="removeVacationStop(${stop.id})">✕ Remove</button>` : ''}</div>
      <div class="grid-3">
        <div class="field"><label>Country <span class="req">*</span></label><input value="${esc(stop.country)}" list="vacationCountryOptions" onchange="updateVacationStop(${stop.id},'country',this.value)"></div>
        <div class="field"><label>City <span class="req">*</span></label><input value="${esc(stop.city)}" list="vacationCityOptions" onchange="updateVacationStop(${stop.id},'city',this.value)"></div>
        <div class="field"><label>Hotel <span class="req">*</span></label><select onchange="updateVacationStop(${stop.id},'hotelId',this.value)"><option value="">-- Choose hotel --</option>${matches.map(item => `<option value="${escapeAttr(item.id)}" ${String(item.id) === String(stop.hotelId) ? 'selected' : ''}>${esc(item.name)} · ${Number(item.star) || 0}★</option>`).join('')}</select></div>
        <div class="field"><label>Check-in <span class="req">*</span></label><input type="date" value="${escapeAttr(stop.checkIn)}" onchange="updateVacationStop(${stop.id},'checkIn',this.value)"></div>
        <div class="field"><label>Check-out <span class="req">*</span></label><input type="date" value="${escapeAttr(stop.checkOut)}" onchange="updateVacationStop(${stop.id},'checkOut',this.value)"></div>
        <div class="field"><label>Hotel vendor <span class="req">*</span></label><select onchange="updateVacationStop(${stop.id},'vendorId',this.value)"><option value="">-- Choose vendor --</option>${vendors.map(vendor => `<option value="${escapeAttr(vendor.id)}" ${String(vendor.id) === String(stop.vendorId) ? 'selected' : ''}>${esc(vendor.name)}</option>`).join('')}</select></div>
        <div class="field"><label>Room type</label><select onchange="updateVacationStop(${stop.id},'roomType',this.value)">${['single','double','triple','quad'].map(type => `<option value="${type}" ${stop.roomType === type ? 'selected' : ''}>${type[0].toUpperCase()+type.slice(1)}</option>`).join('')}</select></div>
        <div class="field"><label>Rooms</label><input type="number" min="1" value="${stop.roomCount}" oninput="updateVacationStop(${stop.id},'roomCount',this.value)"></div>
        <div class="field"><label>Vendor cost / room / night (৳)</label><input type="number" min="0" value="${stop.vendorRate || ''}" oninput="updateVacationStop(${stop.id},'vendorRate',this.value)"></div>
        <div class="field"><label>Customer sell / room / night (৳)</label><input type="number" min="0" value="${stop.sellRate || ''}" oninput="updateVacationStop(${stop.id},'sellRate',this.value)"></div>
      </div>
      ${season ? `<div class="cell-sub" style="margin-top:8px">Seasonal rate selected: ${esc(season.startDate)} – ${esc(season.endDate)}. Base rate applies when no seasonal rate covers check-in.</div>` : ''}
      ${conflicts.length ? `<div class="auto-package-intro" role="status" style="margin-top:10px;border-color:var(--amber);color:#92400e">⚠️ Advisory only: existing confirmed booking(s) overlap: ${conflicts.map(esc).join('; ')}. Confirm availability with the hotel.</div>` : ''}
    </div>`;
  }).join('') || '<div class="cell-sub" style="padding:10px 0">Add a city stop to begin.</div>';
  const countries = [...new Set(hotels.map(hotel => hotel.country).filter(Boolean))];
  fillVacationDatalist('vacationCountryOptions', countries);
  fillVacationDatalist('vacationCityOptions', hotels.map(hotel => hotel.city));
  if ($('vacationStopCount')) $('vacationStopCount').textContent = String(vacationCityStops.length);
  const hint = $('vacationHotelHint');
  if (hint) hint.textContent = `${hotels.length} Vacation Hotel(s) available. Seasonal rate is selected by check-in date; base rate is the fallback. Availability warnings do not reserve rooms.`;
}

function updateVacationStop(id, field, value) {
  const stop = vacationCityStops.find(item => item.id === id);
  if (!stop) return;
  const oldVendorRate = stop.vendorRate;
  if (field === 'roomCount') stop.roomCount = Math.max(1, Number(value) || 1);
  else if (field === 'vendorRate' || field === 'sellRate') stop[field] = Math.max(0, Number(value) || 0);
  else stop[field] = value;
  if (field === 'country' || field === 'city') {
    const hotel = getVacationHotel(stop.hotelId);
    if (hotel && (hotel.country.toLocaleLowerCase() !== stop.country.toLocaleLowerCase() || hotel.city.toLocaleLowerCase() !== stop.city.toLocaleLowerCase())) {
      stop.hotelId = '';
      stop.hotelName = '';
    }
  }
  if (field === 'hotelId') {
    const hotel = getVacationHotel(value);
    stop.hotelName = hotel?.name || '';
    stop.country = hotel?.country || stop.country;
    stop.city = hotel?.city || stop.city;
    stop.vendorId = hotel?.vendorId || '';
    stop.vendorRate = getVacationRoomRate(hotel, stop.roomType, stop.checkIn);
    if (!stop.sellRate || stop.sellRate === oldVendorRate) stop.sellRate = stop.vendorRate;
  }
  if (field === 'roomType' || field === 'checkIn') {
    const hotel = getVacationHotel(stop.hotelId);
    stop.vendorRate = getVacationRoomRate(hotel, stop.roomType, stop.checkIn);
    if (!stop.sellRate || stop.sellRate === oldVendorRate) stop.sellRate = stop.vendorRate;
  }
  if (['country', 'city', 'hotelId', 'checkIn', 'checkOut', 'roomType', 'vendorId'].includes(field)) renderVacationStops();
  updateVacationEstimate();
}

function addVacationAddon(data = {}) {
  vacationAddonCounter += 1;
  vacationAddonItems.push({
    id: vacationAddonCounter,
    paymentItemId: data.paymentItemId || `vacation_service_${Date.now()}_${vacationAddonCounter}`,
    kind: data.kind || 'activity',
    name: data.name || '',
    priceType: data.priceType === 'per_person' ? 'per_person' : 'per_group',
    vendorCost: Math.max(0, Number(data.vendorCost) || 0),
    price: Math.max(0, Number(data.price) || 0),
    vendorId: data.vendorId || ''
  });
  renderVacationAddons();
  updateVacationEstimate();
}

function removeVacationAddon(id) {
  vacationAddonItems = vacationAddonItems.filter(item => item.id !== id);
  renderVacationAddons();
  updateVacationEstimate();
}

function updateVacationAddon(id, field, value) {
  const item = vacationAddonItems.find(addon => addon.id === id);
  if (!item) return;
  if (field === 'vendorCost' || field === 'price') item[field] = Math.max(0, Number(value) || 0);
  else item[field] = value;
  updateVacationEstimate();
}

function renderVacationAddons() {
  const el = $('vacationAddons');
  if (!el) return;
  const vendors = (STORE.vendors || []).filter(vendor => vendor.type === 'service' || vendor.type === 'other');
  el.innerHTML = vacationAddonItems.length
    ? vacationAddonItems.map(item => `<div class="vendor-item" style="margin-top:10px">
        <div class="vendor-item-head"><div class="title">📦 Add-on</div><button type="button" class="remove-btn" onclick="removeVacationAddon(${item.id})">✕</button></div>
        <div class="grid-3">
          <div class="field"><label>Type</label><select onchange="updateVacationAddon(${item.id},'kind',this.value)"><option value="activity" ${item.kind === 'activity' ? 'selected' : ''}>Activity / Tour</option><option value="transfer" ${item.kind === 'transfer' ? 'selected' : ''}>Transfer</option><option value="meal" ${item.kind === 'meal' ? 'selected' : ''}>Meal</option><option value="service" ${item.kind === 'service' ? 'selected' : ''}>Other service</option></select></div>
          <div class="field"><label>Name / description <span class="req">*</span></label><input value="${esc(item.name)}" oninput="updateVacationAddon(${item.id},'name',this.value)"></div>
          <div class="field"><label>Charge basis</label><select onchange="updateVacationAddon(${item.id},'priceType',this.value)"><option value="per_group" ${item.priceType === 'per_group' ? 'selected' : ''}>Per group</option><option value="per_person" ${item.priceType === 'per_person' ? 'selected' : ''}>Per person</option></select></div>
          <div class="field"><label>Vendor</label><select onchange="updateVacationAddon(${item.id},'vendorId',this.value)"><option value="">-- Choose vendor --</option>${vendors.map(vendor => `<option value="${escapeAttr(vendor.id)}" ${String(item.vendorId) === String(vendor.id) ? 'selected' : ''}>${esc(vendor.name)}</option>`).join('')}</select></div>
          <div class="field"><label>Vendor cost (৳ / basis)</label><input type="number" min="0" value="${item.vendorCost || ''}" oninput="updateVacationAddon(${item.id},'vendorCost',this.value)"></div>
          <div class="field"><label>Customer sell (৳ / basis)</label><input type="number" min="0" value="${item.price || ''}" oninput="updateVacationAddon(${item.id},'price',this.value)"></div>
        </div>
      </div>`).join('')
    : '<div class="cell-sub" style="padding:10px 0">No optional transfers, meals, tours, or services added.</div>';
}

function addVacationFlight(data = {}) {
  vacationFlightCounter += 1;
  vacationFlightItems.push({
    id: vacationFlightCounter,
    paymentItemId: data.paymentItemId || `vacation_flight_${Date.now()}_${vacationFlightCounter}`,
    masterFlightId: data.masterFlightId || data.flightId || '',
    tripType: data.tripType || 'round_trip',
    from: data.from || '',
    to: data.to || '',
    airline: data.airline || '',
    returnFrom: data.returnFrom || '',
    returnTo: data.returnTo || '',
    returnAirline: data.returnAirline || '',
    vendorId: data.vendorId || '',
    fareAdult: Number(data.fareAdult ?? data.fare ?? 0) || 0,
    costAdult: Number(data.costAdult ?? data.netPrice ?? 0) || 0,
    fareChild: Number(data.fareChild) || 0,
    costChild: Number(data.costChild) || 0,
    fareInfant: Number(data.fareInfant) || 0,
    costInfant: Number(data.costInfant) || 0
  });
  renderVacationFlights();
  updateVacationEstimate();
}

function updateVacationFlight(id, field, value) {
  const item = vacationFlightItems.find(flight => flight.id === id);
  if (!item) return;
  if (field === 'masterFlightId') {
    const master = STORE.flights.find(flight => String(flight.id) === String(value));
    item.masterFlightId = value;
    if (master) {
      ['tripType','from','to','airline','returnFrom','returnTo','returnAirline','fareAdult','costAdult','fareChild','costChild','fareInfant','costInfant']
        .forEach(key => { item[key] = master[key] ?? item[key]; });
      item.vendorId = master.vendorId || '';
    }
    renderVacationFlights();
  } else if (['fareAdult','costAdult','fareChild','costChild','fareInfant','costInfant'].includes(field)) {
    item[field] = Math.max(0, Number(value) || 0);
  } else item[field] = value;
  updateVacationEstimate();
}

function removeVacationFlight(id) {
  vacationFlightItems = vacationFlightItems.filter(item => item.id !== id);
  renderVacationFlights();
  updateVacationEstimate();
}

function renderVacationFlights() {
  const el = $('vacationFlights');
  if (!el) return;
  const vendors = (STORE.vendors || []).filter(vendor => vendor.type === 'flight' || vendor.type === 'other');
  el.innerHTML = vacationFlightItems.map(item => `<div class="vendor-item" style="margin-top:10px">
    <div class="vendor-item-head"><div class="title">✈ ${esc(item.from || 'Flight')} → ${esc(item.to || 'Select route')}</div><button type="button" class="remove-btn" onclick="removeVacationFlight(${item.id})">✕ Remove</button></div>
    <div class="grid-3">
      <div class="field"><label>Flight master</label><select onchange="updateVacationFlight(${item.id},'masterFlightId',this.value)"><option value="">-- Select route --</option>${(STORE.flights || []).map(flight => `<option value="${escapeAttr(flight.id)}" ${String(item.masterFlightId) === String(flight.id) ? 'selected' : ''}>${esc(flight.from)} → ${esc(flight.to)} · ${esc(flight.airline || 'Airline')}</option>`).join('')}</select></div>
      <div class="field"><label>Flight vendor <span class="req">*</span></label><select onchange="updateVacationFlight(${item.id},'vendorId',this.value)"><option value="">-- Choose flight vendor --</option>${vendors.map(vendor => `<option value="${escapeAttr(vendor.id)}" ${String(item.vendorId) === String(vendor.id) ? 'selected' : ''}>${esc(vendor.name)}</option>`).join('')}</select></div>
      <div class="field"><label>Airline</label><input value="${esc(item.airline)}" oninput="updateVacationFlight(${item.id},'airline',this.value)"></div>
      ${[['fareAdult','Adult sell'],['costAdult','Adult vendor'],['fareChild','Child sell'],['costChild','Child vendor'],['fareInfant','Infant sell'],['costInfant','Infant vendor']].map(([key,label]) => `<div class="field"><label>${label} / person (৳)</label><input type="number" min="0" value="${item[key] || ''}" oninput="updateVacationFlight(${item.id},'${key}',this.value)"></div>`).join('')}
    </div>
  </div>`).join('') || '<div class="cell-sub" style="padding:10px 0">No flights added.</div>';
  if ($('vacationFlightCount')) $('vacationFlightCount').textContent = String(vacationFlightItems.length);
}

function addVacationInstallment(data = {}) {
  vacationInstallmentCounter += 1;
  vacationInstallments.push({ id: vacationInstallmentCounter, label: data.label || '', dueDate: data.dueDate || '', amount: Math.max(0, Number(data.amount) || 0) });
  renderVacationInstallments();
}

function updateVacationInstallment(id, field, value) {
  const item = vacationInstallments.find(installment => installment.id === id);
  if (!item) return;
  item[field] = field === 'amount' ? Math.max(0, Number(value) || 0) : value;
}

function removeVacationInstallment(id) {
  vacationInstallments = vacationInstallments.filter(item => item.id !== id);
  renderVacationInstallments();
}

function renderVacationInstallments() {
  const el = $('vacationInstallments');
  if (!el) return;
  el.innerHTML = vacationInstallments.map((item, index) => `<div class="grid-3" style="margin-top:10px">
    <div class="field"><label>Installment ${index + 1} label</label><input value="${esc(item.label)}" placeholder="e.g. Booking advance" oninput="updateVacationInstallment(${item.id},'label',this.value)"></div>
    <div class="field"><label>Due date <span class="req">*</span></label><input type="date" value="${escapeAttr(item.dueDate)}" onchange="updateVacationInstallment(${item.id},'dueDate',this.value)"></div>
    <div class="field"><label>Amount (৳) <span class="req">*</span></label><div style="display:flex;gap:6px"><input type="number" min="0" value="${item.amount || ''}" oninput="updateVacationInstallment(${item.id},'amount',this.value)"><button type="button" class="btn btn-ghost btn-sm" onclick="removeVacationInstallment(${item.id})">✕</button></div></div>
  </div>`).join('') || '<div class="cell-sub" style="padding:10px 0">No installments scheduled.</div>';
}

function getVacationPackagePaid(pkg) {
  return typeof getPackagePaid === 'function' ? getPackagePaid(pkg) : Math.max(0, Number(pkg?.advanceAmount) || 0);
}

function getVacationInstallmentBalances(pkg) {
  let remainingPaid = getVacationPackagePaid(pkg);
  return (pkg?.installments || []).slice().sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate))).map(item => {
    const amount = Math.max(0, Number(item.amount) || 0);
    const paid = Math.min(amount, remainingPaid);
    remainingPaid -= paid;
    return { ...item, amount, paid, remaining: Math.max(0, amount - paid) };
  });
}

function getVacationNights() {
  return vacationCityStops.reduce((sum, stop) => sum + Math.max(0, getVacationStopNights(stop)), 0);
}

function getVacationDateRange() {
  const dates = vacationCityStops.flatMap(stop => [stop.checkIn, stop.checkOut]).filter(Boolean).sort();
  return { checkIn: dates[0] || '', checkOut: dates[dates.length - 1] || '' };
}

function updateVacationEstimate() {
  const nights = getVacationNights();
  const pax = Math.max(0, Number($('vacationPaxAdult')?.value) || 0) +
    Math.max(0, Number($('vacationPaxChild')?.value) || 0);
  const adults = Math.max(0, Number($('vacationPaxAdult')?.value) || 0);
  const children = Math.max(0, Number($('vacationPaxChild')?.value) || 0);
  const infants = Math.max(0, Number($('vacationPaxInfant')?.value) || 0);
  const hotelSellTotal = vacationCityStops.reduce((sum, stop) => sum + getVacationStopNights(stop) * stop.roomCount * stop.sellRate, 0);
  const hotelVendorCost = vacationCityStops.reduce((sum, stop) => sum + getVacationStopNights(stop) * stop.roomCount * stop.vendorRate, 0);
  const flightSell = vacationFlightItems.reduce((sum, flight) => sum + flight.fareAdult * adults + flight.fareChild * children + flight.fareInfant * infants, 0);
  const flightCost = vacationFlightItems.reduce((sum, flight) => sum + flight.costAdult * adults + flight.costChild * children + flight.costInfant * infants, 0);
  const addonSell = vacationAddonItems.reduce((sum, item) =>
    sum + item.price * (item.priceType === 'per_person' ? pax : 1), 0);
  const addonCost = vacationAddonItems.reduce((sum, item) =>
    sum + item.vendorCost * (item.priceType === 'per_person' ? pax : 1), 0);
  const serviceFee = Math.max(0, Number($('vacationServiceFee')?.value) || 0);
  const discount = Math.max(0, Number($('vacationDiscount')?.value) || 0);
  const vatPercent = Math.max(0, Number($('vacationVatPercent')?.value) || 0);
  const subtotal = hotelSellTotal + flightSell + addonSell;
  const vat = Math.round(subtotal * vatPercent / 100);
  const total = Math.max(0, subtotal + vat + serviceFee - discount);
  const vendorTotal = hotelVendorCost + flightCost + addonCost;
  const profit = total - vendorTotal - vat - serviceFee;
  const pkg = STORE.packages.find(item => String(item.id) === String($('vacationPackageEditId')?.value || ''));
  const paid = pkg && typeof getPackagePaid === 'function' ? getPackagePaid(pkg) : 0;
  const estimate = $('vacationPackageEstimate');
  const meta = $('vacationPackageEstimateMeta');
  if (estimate) estimate.textContent = fmt(total);
  if (meta) meta.textContent = `${vacationCityStops.length} stop(s) · ${nights} hotel night(s) · Hotel ${fmt(hotelSellTotal)} · Flights ${fmt(flightSell)} · Add-ons ${fmt(addonSell)} · VAT ${fmt(vat)} · Fee ${fmt(serviceFee)} · Discount ${fmt(discount)}`;
  if ($('vacationVendorTotal')) $('vacationVendorTotal').textContent = fmt(vendorTotal);
  if ($('vacationProfit')) $('vacationProfit').textContent = fmt(profit);
  if ($('vacationPaid')) $('vacationPaid').textContent = fmt(paid);
  if ($('vacationDue')) $('vacationDue').textContent = fmt(Math.max(0, total - paid));
}

async function openVacationPackageModal(packageData = null) {
  const pkg = packageData && typeof packageData === 'object' ? packageData : null;
  if (!canDo(pkg ? 'canEditPackage' : 'canCreatePackage')) {
    toast('You do not have permission to create or edit packages.', 'error');
    return;
  }
  const savedStays = [...(pkg?.makkahHotels || []), ...(pkg?.madinahHotels || [])];
  vacationAddonItems = [];
  vacationAddonCounter = 0;
  vacationCityStops = [];
  vacationStopCounter = 0;
  vacationFlightItems = [];
  vacationFlightCounter = 0;
  vacationInstallments = [];
  vacationInstallmentCounter = 0;
  $('vacationPackageEditId').value = pkg?.id || '';
  $('vacationPackageHeading').textContent = pkg ? '✏️ Edit Vacation Package' : '🏖️ Create Vacation Package';
  populateSalesOwnerSelect('vacationSalesOwner', pkg?.salesOwnerId || pkg?.userId || '', Boolean(pkg));
  $('vacationPackageName').value = pkg?.name || '';
  $('vacationCustomerName').value = pkg?.customerName || '';
  $('vacationCustomerPhone').value = pkg?.customerPhone || '';
  $('vacationCustomerEmail').value = pkg?.customerEmail || '';
  $('vacationCustomerPassport').value = pkg?.customerPassport || '';
  const packageCustomer = STORE.customers.find(customer =>
    String(customer.id) === String(pkg?.customerId || '')
  ) || STORE.customers.find(customer =>
    pkg?.customerPhone && String(customer.phone || '') === String(pkg.customerPhone)
  );
  $('vacationCustomerPassportExpiry').value = pkg?.customerPassportExpiry || packageCustomer?.passportExpiry || '';
  $('vacationCustomerNationality').value = pkg?.customerNationality || 'Bangladeshi';
  $('vacationPaxAdult').value = pkg?.paxAdult ?? 2;
  $('vacationPaxChild').value = pkg?.paxChild ?? 0;
  $('vacationPaxInfant').value = pkg?.paxInfant ?? 0;
  $('vacationServiceFee').value = pkg?.serviceFeeAmount || 0;
  $('vacationDiscount').value = pkg?.discountAmount || 0;
  $('vacationStatus').value = pkg?.status || 'Draft';
  $('vacationValidUntil').value = pkg?.validUntil || '';
  $('vacationReference').value = pkg?.reference || '';
  $('vacationSpecialRequest').value = pkg?.specialRequest || '';
  $('vacationItinerary').value = (pkg?.itinerary || []).map(item => item.description || item.title || '').join('\n');
  $('vacationInclusions').value = (pkg?.inclusions || []).map(item => item.text || '').filter(Boolean).join('\n');
  $('vacationExclusions').value = (pkg?.exclusions || []).map(item => item.text || '').filter(Boolean).join('\n');
  $('vacationPaymentTerms').value = (pkg?.paymentTerms || []).map(item => item.text || '').filter(Boolean).join('\n');
  $('vacationCancellationPolicy').value = pkg?.cancellationPolicy || '';
  $('vacationNotes').value = pkg?.notes || '';
  $('vacationPackageError').textContent = '';
  vacationCityStops = savedStays.map(stay => {
    const room = stay.rooms?.[0] || {};
    return newVacationStop({
      ...stay,
      roomType: room.type || 'double',
      roomCount: stay.rooms?.length || 1,
      vendorRate: room.vendorRate ?? room.manualVendorRate ?? getVacationRoomRate(getVacationHotel(stay.hotelId), room.type || 'double', stay.checkIn),
      sellRate: room.rate || 0
    });
  });
  (pkg?.flights || []).forEach(item => addVacationFlight(item));
  vacationInstallments = (pkg?.installments || []).map(item => ({ id: ++vacationInstallmentCounter, label: item.label || '', dueDate: item.dueDate || '', amount: Number(item.amount) || 0 }));
  try {
    const settings = await dbGetSetting('settings') || {};
    $('vacationVatPercent').value = pkg?.vatPercent ?? settings.vatPercent ?? 0;
  } catch (error) {
    toast('Could not load VAT settings: ' + error.message, 'error');
    $('vacationVatPercent').value = pkg?.vatPercent ?? 0;
  }
  refreshVacationPackageOptions();
  if (!vacationCityStops.length) vacationCityStops.push(newVacationStop());
  renderVacationStops();
  (pkg?.services || []).forEach(item => addVacationAddon(item));
  if (!pkg?.services?.length) renderVacationAddons();
  renderVacationFlights();
  renderVacationInstallments();
  updateVacationEstimate();
  openModal('vacationPackageModal');
}

function vacationRoomAssignments(adults, children, count, roomType, nights, sellRate, vendorRate) {
  const capacity = ROOM_CAPACITY[roomType] || 2;
  const assignments = [];
  let adultsRemaining = adults;
  let childrenRemaining = children;
  for (let index = 0; index < count; index += 1) {
    const roomAdults = Math.min(capacity, adultsRemaining);
    adultsRemaining -= roomAdults;
    const roomChildren = Math.min(Math.max(0, capacity - roomAdults), childrenRemaining);
    childrenRemaining -= roomChildren;
    assignments.push({
      id: index + 1,
      type: roomType,
      adults: roomAdults,
      children: roomChildren,
      nights,
      rate: sellRate,
      vendorRate,
      manualVendorRate: vendorRate,
      meal: 'room_only',
      mealRate: 0
    });
  }
  return assignments;
}

async function saveVacationPackage(collectAfterSave = false) {
  const editId = $('vacationPackageEditId').value;
  if (!canDo(editId ? 'canEditPackage' : 'canCreatePackage')) {
    toast('You do not have permission to create or edit packages.', 'error');
    return;
  }
  const customerName = strVal('vacationCustomerName').trim();
  const customerPhone = strVal('vacationCustomerPhone').trim();
  const customerEmail = strVal('vacationCustomerEmail').trim();
  const customerPassport = strVal('vacationCustomerPassport').trim();
  const customerPassportExpiry = strVal('vacationCustomerPassportExpiry');
  const customerNationality = strVal('vacationCustomerNationality').trim();
  const adult = Math.max(0, parseInt(strVal('vacationPaxAdult'), 10) || 0);
  const child = Math.max(0, parseInt(strVal('vacationPaxChild'), 10) || 0);
  const infant = Math.max(0, parseInt(strVal('vacationPaxInfant'), 10) || 0);
  const dateRange = getVacationDateRange();
  const previous = editId ? STORE.packages.find(pkg => String(pkg.id) === String(editId)) : null;
  const currentUid = window.firebaseAuth?.currentUser?.uid || '';
  if (!currentUid) {
    toast('Sign in before saving a package.', 'error');
    return;
  }
  if (editId && !previous) {
    toast('The package being edited could not be found.', 'error');
    return;
  }
  const nights = getVacationNights();
  const days = dateRange.checkIn && dateRange.checkOut
    ? Math.round((new Date(`${dateRange.checkOut}T00:00:00`) - new Date(`${dateRange.checkIn}T00:00:00`)) / 86400000) + 1
    : 0;
  const errorEl = $('vacationPackageError');
  const errors = [];

  if (!vacationCityStops.length) errors.push('Add at least one city stop.');
  vacationCityStops.forEach((stop, index) => {
    const hotel = getVacationHotel(stop.hotelId);
    const stopNights = getVacationStopNights(stop);
    const roomCapacity = ROOM_CAPACITY[stop.roomType] || 2;
    if (!stop.country.trim() || !stop.city.trim()) errors.push(`Enter a country and city for stop ${index + 1}.`);
    if (!hotel || String(hotel.country).toLocaleLowerCase() !== stop.country.toLocaleLowerCase() || String(hotel.city).toLocaleLowerCase() !== stop.city.toLocaleLowerCase()) {
      errors.push(`Choose a hotel matching the country and city for stop ${index + 1}.`);
    }
    if (!stop.checkIn || !stop.checkOut || stopNights <= 0) errors.push(`Choose valid dates for stop ${index + 1}.`);
    if (stop.roomCount < 1) errors.push(`At least one room is required for stop ${index + 1}.`);
    if ((adult + child) > stop.roomCount * roomCapacity) errors.push(`Rooms at stop ${index + 1} fit up to ${stop.roomCount * roomCapacity} guests.`);
    if (stop.vendorRate <= 0) errors.push(`Enter a vendor room rate for stop ${index + 1}.`);
    if (stop.vendorRate > 0 && !stop.vendorId) errors.push(`Assign a hotel vendor for stop ${index + 1}.`);
    if (stop.sellRate <= 0) errors.push(`Enter a customer sell rate for stop ${index + 1}.`);
  });
  if (!customerName) errors.push('Customer name is required.');
  if (adult < 1) errors.push('At least one adult is required.');
  const itineraryLineCount = strVal('vacationItinerary').split(/\r?\n/).filter(line => line.trim()).length;
  if (!dateRange.checkIn || !dateRange.checkOut || days <= 0) errors.push('Choose valid trip dates.');
  if (itineraryLineCount > days) errors.push(`The itinerary can have at most ${days} days for this trip.`);
  vacationAddonItems.forEach((item, index) => {
    if (!item.name.trim()) errors.push(`Add a name for add-on ${index + 1}.`);
    if (item.vendorCost > 0 && !item.vendorId) errors.push(`Choose a vendor for ${item.name || `add-on ${index + 1}`} so its cost appears in the vendor ledger.`);
  });
  vacationFlightItems.forEach((item, index) => {
    if (!item.from.trim() || !item.to.trim()) errors.push(`Choose a route for flight ${index + 1}.`);
    if ((item.costAdult + item.costChild + item.costInfant) > 0 && !item.vendorId) errors.push(`Choose a Flight vendor for flight ${index + 1}.`);
  });
  vacationInstallments.forEach((item, index) => {
    if (!item.dueDate || !(Number(item.amount) > 0)) errors.push(`Installment ${index + 1} needs a due date and amount greater than zero.`);
  });
  const chargeablePax = adult + child;
  const plannedHotelSell = vacationCityStops.reduce((sum, stop) => sum + getVacationStopNights(stop) * stop.roomCount * stop.sellRate, 0);
  const plannedFlightSell = vacationFlightItems.reduce((sum, flight) =>
    sum + flight.fareAdult * adult + flight.fareChild * child + flight.fareInfant * infant, 0);
  const plannedAddonSell = vacationAddonItems.reduce((sum, item) =>
    sum + item.price * (item.priceType === 'per_person' ? chargeablePax : 1), 0);
  const plannedSubtotal = plannedHotelSell + plannedFlightSell + plannedAddonSell;
  const plannedTotal = Math.max(0,
    plannedSubtotal + Math.round(plannedSubtotal * (Number($('vacationVatPercent').value) || 0) / 100) +
    Math.max(0, Number($('vacationServiceFee').value) || 0) -
    Math.max(0, Number($('vacationDiscount').value) || 0));
  const plannedInstallmentTotal = vacationInstallments.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  if (plannedInstallmentTotal > plannedTotal + 0.01) errors.push('Installment amounts cannot exceed the package total.');
  if (errors.length) {
    errorEl.textContent = errors.join(' ');
    return;
  }
  errorEl.textContent = '';

  let customerId = null;
  try {
    let customer = previous?.customerId
      ? STORE.customers.find(item => String(item.id) === String(previous.customerId))
      : null;
    if (!customer && customerPhone) {
      customer = STORE.customers.find(item => String(item.phone || '') === customerPhone);
    }
    if (!customer) customer = STORE.customers.find(item => String(item.customerName || '').toLocaleLowerCase() === customerName.toLocaleLowerCase());
    if (customer) {
      customerId = customer.id;
      if (isAdmin()) {
        await dbSave(STORES.customers, {
          ...customer,
          customerName,
          phone: customerPhone || customer.phone || '',
          email: customerEmail || customer.email || '',
          passport: customerPassport || customer.passport || '',
          passportExpiry: customerPassportExpiry || customer.passportExpiry || '',
          nationality: customerNationality || customer.nationality || '',
          userId: customer.userId || currentUid,
          updatedAt: Date.now()
        });
      }
    } else {
      customerId = Date.now();
      const newCustomer = {
        id: customerId,
        customerName,
        phone: customerPhone,
        email: customerEmail,
        passport: customerPassport,
        passportExpiry: customerPassportExpiry,
        nationality: customerNationality,
        userId: currentUid,
        payments: [],
        createdAt: Date.now()
      };
      await dbSave(STORES.customers, newCustomer);
      if (!isAdmin()) STORE.customers.push(newCustomer);
    }
    if (isAdmin()) STORE.customers = await dbGetAll(STORES.customers);

    const paxChargeable = adult + child;
    const services = vacationAddonItems.map(item => ({
      ...item,
      vendorId: item.vendorId || '',
      price: Math.max(0, Number(item.price) || 0),
      vendorCost: Math.max(0, Number(item.vendorCost) || 0)
    }));
    const stops = vacationCityStops.map((stop, index) => {
      const hotel = getVacationHotel(stop.hotelId);
      const stopNights = getVacationStopNights(stop);
      return {
        id: index + 1,
        hotelId: hotel.id,
        vendorId: stop.vendorId,
        vendorName: (STORE.vendors || []).find(vendor => String(vendor.id) === String(stop.vendorId))?.name || '',
        name: hotel.name,
        city: stop.city.trim(),
        country: stop.country.trim(),
        distance: '',
        star: hotel.star,
        checkIn: stop.checkIn,
        checkOut: stop.checkOut,
        imageIds: hotel.imageIds || [],
        rooms: vacationRoomAssignments(adult, child, stop.roomCount, stop.roomType, stopNights, stop.sellRate, stop.vendorRate)
      };
    });
    const hotelSellTotal = vacationCityStops.reduce((sum, stop) => sum + getVacationStopNights(stop) * stop.roomCount * stop.sellRate, 0);
    const hotelVendorTotal = vacationCityStops.reduce((sum, stop) => sum + getVacationStopNights(stop) * stop.roomCount * stop.vendorRate, 0);
    const flights = vacationFlightItems.map(item => ({
      ...item,
      flightId: item.masterFlightId || '',
      vendorCostExplicit: true,
      totalSell: item.fareAdult * adult + item.fareChild * child + item.fareInfant * infant,
      totalNet: item.costAdult * adult + item.costChild * child + item.costInfant * infant
    }));
    const flightSellTotal = flights.reduce((sum, item) => sum + item.totalSell, 0);
    const flightVendorTotal = flights.reduce((sum, item) => sum + item.totalNet, 0);
    const serviceCost = services.reduce((sum, item) =>
      sum + item.price * (item.priceType === 'per_person' ? paxChargeable : 1), 0);
    const vendorServiceCost = services.reduce((sum, item) =>
      sum + item.vendorCost * (item.priceType === 'per_person' ? paxChargeable : 1), 0);
    const subTotal = hotelSellTotal + flightSellTotal + serviceCost;
    const vatPercent = Math.max(0, Number($('vacationVatPercent').value) || 0);
    const vatAmount = Math.round(subTotal * vatPercent / 100);
    const serviceFeeAmount = Math.max(0, Number($('vacationServiceFee').value) || 0);
    const discountAmount = Math.max(0, Number($('vacationDiscount').value) || 0);
    const grandTotal = Math.max(0, subTotal + vatAmount + serviceFeeAmount - discountAmount);
    const vendorTotal = hotelVendorTotal + flightVendorTotal + vendorServiceCost;
    const cities = [...new Set(vacationCityStops.map(stop => stop.city.trim()).filter(Boolean))];
    const countries = [...new Set(vacationCityStops.map(stop => stop.country.trim()).filter(Boolean))];
    const destinationCity = cities.join(' → ');
    const destinationCountry = countries.join(', ');
    const name = strVal('vacationPackageName').trim() || `${destinationCity} Vacation Package`;
    const refNo = previous?.refNo || await generateQuotationRef();
    const textItems = id => strVal(id).split(/\r?\n/).map(text => text.trim()).filter(Boolean)
      .map((text, index) => ({ id: index + 1, text }));
    const itinerary = strVal('vacationItinerary').split(/\r?\n/).map(text => text.trim()).filter(Boolean)
      .map((description, index) => ({ day: index + 1, title: `Day ${index + 1}`, description, city: cities[Math.min(index, cities.length - 1)] || '', date: '' }));
    const inclusionItems = textItems('vacationInclusions');
    const exclusionItems = textItems('vacationExclusions');
    const installments = vacationInstallments.map((item, index) => ({
      id: `installment_${index + 1}`,
      label: item.label.trim() || `Installment ${index + 1}`,
      dueDate: item.dueDate,
      amount: Number(item.amount)
    }));
    const firstRoomType = vacationCityStops[0]?.roomType || 'double';
    const totalRooms = vacationCityStops.reduce((sum, stop) => sum + stop.roomCount, 0);
    const status = strVal('vacationStatus', 'Draft');
    const salesOwnerId = previous
      ? previous.salesOwnerId || previous.userId || ''
      : currentUid;
    const packageData = {
      ...(previous || {}),
      id: previous?.id || Date.now(),
      userId: previous ? previous.userId || '' : currentUid,
      salesOwnerId,
      statusHistory: buildPackageStatusHistory(previous, status),
      packageKind: 'vacation',
      destinationCountry,
      destinationCity,
      refNo,
      name,
      type: previous?.type || 'Standard',
      status,
      checkIn: dateRange.checkIn,
      checkOut: dateRange.checkOut,
      start: dateRange.checkIn,
      end: dateRange.checkOut,
      nights,
      days,
      duration: `${nights}N / ${days}D`,
      paxAdult: adult,
      paxChild: child,
      paxInfant: Math.max(0, parseInt(strVal('vacationPaxInfant'), 10) || 0),
      roomSharing: firstRoomType,
      roomCount: totalRooms,
      customerId,
      customerName,
      customerPhone,
      customerPassport,
      customerPassportExpiry,
      customerEmail,
      customerNationality,
      notes: strVal('vacationNotes').trim(),
      specialRequest: strVal('vacationSpecialRequest').trim(),
      validUntil: strVal('vacationValidUntil'),
      reference: strVal('vacationReference').trim(),
      cancellationPolicy: strVal('vacationCancellationPolicy').trim(),
      paymentTerms: textItems('vacationPaymentTerms'),
      makkahHotels: stops,
      madinahHotels: [],
      hotelStayOrder: ['makkah', 'madinah'],
      flights,
      transports: [],
      visas: [],
      ziyarahTransport: [],
      services,
      inclusions: inclusionItems.length ? inclusionItems : [{ id: 1, text: `Hotel accommodation in ${destinationCity}` }],
      exclusions: exclusionItems.length ? exclusionItems : [{ id: 1, text: 'Flights, meals, transfers, and other services unless listed above' }],
      itinerary,
      hotelCost: hotelSellTotal,
      vendorHotelCost: hotelVendorTotal,
      flightCost: flightSellTotal,
      vendorFlightCost: flightVendorTotal,
      flightProfit: flightSellTotal - flightVendorTotal,
      transportCost: 0,
      vendorTransportCost: 0,
      visaCost: 0,
      vendorVisaCost: 0,
      serviceCost,
      vendorServiceCost,
      ziyarahTransportCost: 0,
      vendorZiyarahCost: 0,
      totalVendorCost: vendorTotal,
      subTotal,
      vatPercent,
      vatAmount,
      serviceFeeAmount,
      markupType: 'percent',
      markupPercent: 0,
      markupValue: 0,
      markupAmount: 0,
      discountAmount,
      advanceAmount: previous?.advanceAmount || 0,
      installments,
      grandTotal,
      dueAmount: Math.max(0, grandTotal - Number(previous?.advanceAmount || 0)),
      actualProfit: grandTotal - vendorTotal - vatAmount - serviceFeeAmount,
      profitMargin: grandTotal > 0 ? ((grandTotal - vendorTotal - vatAmount - serviceFeeAmount) / grandTotal) * 100 : 0,
      perPerson: paxChargeable > 0 ? Math.round(grandTotal / paxChargeable) : 0,
      createdAt: previous?.createdAt || Date.now(),
      updatedAt: Date.now()
    };
    const activityMessage = previous
      ? previous.status !== status
        ? `Status changed from ${previous.status || 'Draft'} to ${status}`
        : 'Vacation package details updated'
      : 'Vacation package created';
    packageData.activityLog = appendPackageActivity(
      packageData,
      previous ? 'package_updated' : 'package_created',
      activityMessage
    );

    showLoading('Saving vacation package...');
    await dbSave(STORES.packages, packageData);
    if (typeof recordAuditEvent === 'function') {
      recordAuditEvent(previous ? 'package_updated' : 'package_created', 'package', packageData.id,
        `${previous ? 'Updated' : 'Created'} ${packageData.name || 'vacation package'} · ${status}`);
    }
    STORE.packages = await dbGetAll(STORES.packages);
    hideLoading();
    closeModal('vacationPackageModal');
    renderPackages();
    if (typeof renderDashboard === 'function') renderDashboard();
    if (typeof renderAccounts === 'function') renderAccounts();
    updateSidebarBadges();
    toast(previous ? 'Vacation package updated.' : `Vacation package saved as ${packageData.status}.`);
    if (status === 'Confirmed' && typeof saveVacationBookingConfirmation === 'function') {
      try {
        await saveVacationBookingConfirmation(packageData);
      } catch (documentError) {
        toast('Package saved, but booking confirmation could not be saved: ' + documentError.message, 'error');
      }
    }
    if (collectAfterSave && typeof openPaymentModal === 'function') {
      openPaymentModal('customer', Number(customerId), Number(packageData.id));
    }
  } catch (error) {
    hideLoading();
    errorEl.textContent = 'Could not save Vacation package: ' + error.message;
    toast('Vacation package save failed: ' + error.message, 'error');
  }
}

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
let vacationItineraryItems = [];
let vacationItineraryCounter = 0;
let vacationItinerarySortable = null;
let vacationItineraryStart = '';
let vacationItineraryDays = -1;
let vacationInclusionItems = [];
let vacationExclusionItems = [];
let vacationImportantNoteItems = [];
let vacationPaymentTermItems = [];
let vacationCancellationPolicyItems = [];
let vacationTextItemCounter = 0;
let vacationBuilderDraftSaveTimer = null;
let vacationBuilderStepObserver = null;
let vacationBuilderDraftStorageWarned = false;
const VACATION_DEFAULT_TEXT_ITEMS = {
  inclusions: [
    'Accommodation in listed hotels or similar',
    'Daily Half-Board Meals (Breakfast & Dinner)',
    'All transfers and sightseeing in AC private vehicle',
    'Airport pick-up and drop-off',
    'English-speaking chauffeur guide',
    'Government taxes'
  ],
  exclusions: [
    'Return Airfare',
    'Visa Fees',
    'Travel Insurance',
    'Entry fees to attractions (unless stated)',
    'Tips & Personal Expenses',
    'Optional water activities in Bentota'
  ],
  importantNotes: [
    'Itinerary subject to change based on flight timings and local conditions.',
    'Rates based on minimum 2 people.',
    'Hotel check-in time is 2 PM; check-out time is 12 PM.',
    'Tourist visa to Sri Lanka required (can be arranged separately).'
  ],
  paymentTerms: [
    '100% advance payment required to confirm the booking. Payment accepted via bank transfer or local gateway.'
  ],
  cancellationPolicy: [
    '75% refund for cancellations 15+ days before departure.',
    '50% refund for cancellations 7–14 days prior.',
    'No refund within 6 days of departure.'
  ]
};
let vacationCatalogTemplates = [];
let vacationTemplateDraft = null;
let vacationTemplateItinerarySortable = null;
let vacationTemplateItineraryCounter = 0;
let vacationTemplateTierCounter = 0;
let vacationTemplateHotelCounter = 0;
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
  syncVacationItineraryDays();
  updateVacationEstimate();
}

function removeVacationStop(id) {
  vacationCityStops = vacationCityStops.filter(stop => stop.id !== id);
  renderVacationStops();
  syncVacationItineraryDays();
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
  syncVacationItineraryDays();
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

function vacationDateOffset(date, offset) {
  if (!date) return '';
  const value = new Date(`${date}T00:00:00`);
  if (Number.isNaN(value.getTime())) return '';
  value.setDate(value.getDate() + offset);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

function getVacationItineraryCity(date) {
  const stop = vacationCityStops.find(item =>
    item.checkIn && item.checkOut && item.checkIn <= date && date < item.checkOut
  );
  return stop?.city || vacationCityStops.find(item => item.city)?.city || '';
}

function syncVacationItineraryDays() {
  const range = getVacationDateRange();
  if (!range.checkIn || !range.checkOut) {
    renderVacationItinerary();
    return;
  }
  const days = Math.round((new Date(`${range.checkOut}T00:00:00`) - new Date(`${range.checkIn}T00:00:00`)) / 86400000) + 1;
  if (!Number.isFinite(days) || days < 1) {
    renderVacationItinerary();
    return;
  }

  if (range.checkIn !== vacationItineraryStart || days !== vacationItineraryDays) {
    while (vacationItineraryItems.length < days) {
      const index = vacationItineraryItems.length;
      const date = vacationDateOffset(range.checkIn, index);
      vacationItineraryItems.push({
        id: ++vacationItineraryCounter,
        day: index + 1,
        date,
        city: getVacationItineraryCity(date),
        cityAuto: true,
        title: '',
        description: ''
      });
    }
    vacationItineraryItems.forEach((item, index) => {
      item.day = index + 1;
      item.date = vacationDateOffset(range.checkIn, index);
    });
    vacationItineraryStart = range.checkIn;
    vacationItineraryDays = days;
  }
  vacationItineraryItems.forEach(item => {
    if (item.cityAuto) item.city = getVacationItineraryCity(item.date);
  });
  renderVacationItinerary();
}

function addVacationItineraryDay() {
  const range = getVacationDateRange();
  const maxDays = range.checkIn && range.checkOut
    ? Math.round((new Date(`${range.checkOut}T00:00:00`) - new Date(`${range.checkIn}T00:00:00`)) / 86400000) + 1
    : 0;
  if (!maxDays) {
    toast('Set valid hotel dates before adding itinerary days.', 'error');
    return;
  }
  if (vacationItineraryItems.length >= maxDays) {
    toast('Trip dates already cover all itinerary days.', 'warning');
    return;
  }
  const index = vacationItineraryItems.length;
  const date = vacationDateOffset(range.checkIn, index);
  vacationItineraryItems.push({
    id: ++vacationItineraryCounter,
    day: index + 1,
    date,
    city: getVacationItineraryCity(date),
    cityAuto: true,
    title: '',
    description: ''
  });
  renderVacationItinerary();
}

function updateVacationItineraryItem(id, field, value) {
  const item = vacationItineraryItems.find(day => day.id === id);
  if (!item || !['date', 'city', 'title', 'description'].includes(field)) return;
  item[field] = value;
  if (field === 'city') item.cityAuto = false;
  if (field === 'date' && item.cityAuto) item.city = getVacationItineraryCity(value);
}

function removeVacationItineraryDay(id) {
  vacationItineraryItems = vacationItineraryItems.filter(item => item.id !== id);
  const range = getVacationDateRange();
  vacationItineraryItems.forEach((item, index) => {
    item.day = index + 1;
    if (range.checkIn) item.date = vacationDateOffset(range.checkIn, index);
    if (item.cityAuto) item.city = getVacationItineraryCity(item.date);
  });
  renderVacationItinerary();
}

function renderVacationItinerary() {
  const el = $('vacationItineraryList');
  if (!el) return;
  if ($('vacationItineraryCount')) $('vacationItineraryCount').textContent = String(vacationItineraryItems.length);
  if (vacationItinerarySortable) {
    try { vacationItinerarySortable.destroy(); } catch (error) { console.warn('Vacation itinerary sortable cleanup failed:', error); }
    vacationItinerarySortable = null;
  }
  if (!vacationItineraryItems.length) {
    el.innerHTML = '<div class="empty-slot"><span class="ic">📅</span>Set hotel dates to generate itinerary days.</div>';
    return;
  }
  el.innerHTML = vacationItineraryItems.map((item, index) => `
    <div class="itin-card" data-id="${item.id}">
      <div class="itin-head">
        <div class="itin-badge">Day ${index + 1}</div>
        <div class="itin-title-bar">
          <span class="itin-drag-handle" data-handle title="Drag to reorder">⋮⋮</span>
          <input type="text" class="itin-title-input" value="${escapeAttr(item.title)}" placeholder="Day title..." oninput="updateVacationItineraryItem(${item.id},'title',this.value)">
          <span class="itin-date-label">${esc(item.date || '')}</span>
          <div class="itin-actions"><button class="danger" type="button" onclick="removeVacationItineraryDay(${item.id})" title="Remove day">✕</button></div>
        </div>
      </div>
      <div class="itin-desc">
        <div class="grid-2" style="margin-bottom:10px">
          <div class="field"><label>Itinerary date</label><input type="date" value="${escapeAttr(item.date)}" onchange="updateVacationItineraryItem(${item.id},'date',this.value);renderVacationItinerary()"></div>
          <div class="field"><label>City / location</label><input type="text" value="${escapeAttr(item.city)}" placeholder="City or location" oninput="updateVacationItineraryItem(${item.id},'city',this.value)"></div>
        </div>
        <textarea placeholder="Describe this day's activities..." oninput="updateVacationItineraryItem(${item.id},'description',this.value)">${esc(item.description)}</textarea>
      </div>
    </div>
  `).join('');
  if (typeof Sortable !== 'undefined') {
    vacationItinerarySortable = new Sortable(el, {
      animation: 180,
      handle: '[data-handle]',
      ghostClass: 'ghost',
      dragClass: 'dragging',
      onEnd: () => {
        const reordered = Array.from(el.querySelectorAll('.itin-card'))
          .map(card => vacationItineraryItems.find(item => String(item.id) === card.dataset.id))
          .filter(Boolean);
        vacationItineraryItems = reordered;
        const range = getVacationDateRange();
        vacationItineraryItems.forEach((item, index) => {
          item.day = index + 1;
          if (range.checkIn) item.date = vacationDateOffset(range.checkIn, index);
          if (item.cityAuto) item.city = getVacationItineraryCity(item.date);
        });
        renderVacationItinerary();
      }
    });
  }
}

function getVacationTextItems(kind) {
  if (kind === 'inclusions') return vacationInclusionItems;
  if (kind === 'exclusions') return vacationExclusionItems;
  if (kind === 'importantNotes') return vacationImportantNoteItems;
  if (kind === 'paymentTerms') return vacationPaymentTermItems;
  if (kind === 'cancellationPolicy') return vacationCancellationPolicyItems;
  return [];
}

function makeVacationTextEntries(items) {
  return (items || []).map((item, index) => ({
    id: index + 1,
    text: typeof item === 'string' ? item : item?.text || ''
  }));
}

function addVacationTextItem(kind) {
  const items = getVacationTextItems(kind);
  if (!items) return;
  items.push({ id: ++vacationTextItemCounter, text: '' });
  renderVacationTextItems(kind);
}

function updateVacationTextItem(kind, id, value) {
  const item = getVacationTextItems(kind).find(entry => entry.id === id);
  if (item) item.text = value;
}

function removeVacationTextItem(kind, id) {
  const items = getVacationTextItems(kind);
  const index = items.findIndex(entry => entry.id === id);
  if (index >= 0) items.splice(index, 1);
  renderVacationTextItems(kind);
}

function renderVacationTextItems(kind) {
  const config = {
    inclusions: { id: 'vacationInclusionsList', empty: 'No inclusions added.', placeholder: 'Add an inclusion...' },
    exclusions: { id: 'vacationExclusionsList', empty: 'No exclusions added.', placeholder: 'Add an exclusion...' },
    importantNotes: { id: 'vacationImportantNotesList', empty: 'No important notes added.', placeholder: 'Add an important note...', multiline: true },
    paymentTerms: { id: 'vacationPaymentTermsList', empty: 'No payment terms added.', placeholder: 'Add a payment policy...', multiline: true },
    cancellationPolicy: { id: 'vacationCancellationPolicyList', empty: 'No cancellation terms added.', placeholder: 'Add a cancellation policy...', multiline: true }
  }[kind];
  if (!config) return;
  const el = $(config.id);
  if (!el) return;
  const items = getVacationTextItems(kind);
  el.innerHTML = items.length
    ? items.map((item, index) => `<div class="editable-item">
        <span class="vacation-edit-number" aria-hidden="true">${index + 1}.</span>
        ${config.multiline
          ? `<textarea rows="2" oninput="updateVacationTextItem('${kind}',${item.id},this.value)" placeholder="${config.placeholder}">${esc(item.text)}</textarea>`
          : `<input type="text" value="${escapeAttr(item.text)}" oninput="updateVacationTextItem('${kind}',${item.id},this.value)" placeholder="${config.placeholder}">`}
        <button class="rm-btn" type="button" onclick="removeVacationTextItem('${kind}',${item.id})" aria-label="Remove item">✕</button>
      </div>`).join('')
    : `<div class="empty-slot" style="padding:10px;font-size:11.5px">${config.empty}</div>`;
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

function getVacationBuilderDraftKey() {
  const uid = window.firebaseAuth?.currentUser?.uid || '';
  if (!uid) return '';
  const editId = $('vacationPackageEditId')?.value || '';
  const templateId = $('vacationTemplateSourceId')?.value || '';
  const draftScope = editId ? `edit_${editId}` : templateId ? `template_${templateId}` : 'new';
  return `vacation_builder_draft_${uid}_${draftScope}`;
}

function setVacationBuilderDraftStatus(message, state = 'saved') {
  const status = $('vacationBuilderDraftStatus');
  if (!status) return;
  status.textContent = message;
  status.dataset.state = state;
}

function bindVacationBuilderDraftAutosave() {
  const modal = $('vacationPackageModal');
  if (!modal || modal.dataset.draftAutosaveBound) return;
  modal.addEventListener('input', scheduleVacationBuilderDraftSave);
  modal.addEventListener('change', scheduleVacationBuilderDraftSave);
  modal.addEventListener('click', event => {
    if (event.target.closest('.section-body button, .section-header button')) {
      scheduleVacationBuilderDraftSave();
    }
  });
  modal.dataset.draftAutosaveBound = 'true';
}

function scheduleVacationBuilderDraftSave() {
  if (vacationBuilderDraftSaveTimer) clearTimeout(vacationBuilderDraftSaveTimer);
  setVacationBuilderDraftStatus('Saving draft…', 'saving');
  vacationBuilderDraftSaveTimer = setTimeout(saveVacationBuilderDraft, 500);
}

function saveVacationBuilderDraft() {
  vacationBuilderDraftSaveTimer = null;
  const key = getVacationBuilderDraftKey();
  const modal = $('vacationPackageModal');
  if (!key || !modal) return;
  const fields = {};
  modal.querySelectorAll('input[id], select[id], textarea[id]').forEach(field => {
    if (field.type === 'file') return;
    fields[field.id] = field.type === 'checkbox' ? field.checked : field.value;
  });
  const snapshot = {
    version: 1,
    savedAt: Date.now(),
    editingPackageId: $('vacationPackageEditId').value || '',
    fields,
    arrays: {
      vacationAddonItems,
      vacationCityStops,
      vacationFlightItems,
      vacationInstallments,
      vacationItineraryItems,
      vacationInclusionItems,
      vacationExclusionItems,
      vacationImportantNoteItems,
      vacationPaymentTermItems,
      vacationCancellationPolicyItems
    },
    itineraryStart: vacationItineraryStart,
    itineraryDays: vacationItineraryDays
  };
  try {
    sessionStorage.setItem(key, JSON.stringify(snapshot));
    setVacationBuilderDraftStatus('Saved just now', 'saved');
  } catch (error) {
    console.warn('Vacation package draft auto-save failed:', error);
    setVacationBuilderDraftStatus('Auto-save unavailable', 'error');
    if (!vacationBuilderDraftStorageWarned) {
      vacationBuilderDraftStorageWarned = true;
      toast('Vacation draft auto-save is unavailable in this browser session.', 'error');
    }
  }
}

function clearVacationBuilderDraft() {
  if (vacationBuilderDraftSaveTimer) clearTimeout(vacationBuilderDraftSaveTimer);
  vacationBuilderDraftSaveTimer = null;
  const key = getVacationBuilderDraftKey();
  if (!key) return;
  try {
    sessionStorage.removeItem(key);
    setVacationBuilderDraftStatus('Draft auto-save on', 'saved');
  } catch (error) {
    console.warn('Could not clear vacation package draft:', error);
    toast('Could not clear the saved vacation draft.', 'error');
  }
}

function restoreVacationBuilderDraft() {
  const key = getVacationBuilderDraftKey();
  if (!key) return false;
  let raw;
  try {
    raw = sessionStorage.getItem(key);
  } catch (error) {
    console.warn('Could not read vacation package draft:', error);
    toast('Could not read the saved vacation draft.', 'error');
    return false;
  }
  if (!raw) return false;
  let draft;
  try {
    draft = JSON.parse(raw);
  } catch (error) {
    console.warn('Saved vacation package draft is invalid:', error);
    clearVacationBuilderDraft();
    toast('The saved vacation draft could not be restored.', 'error');
    return false;
  }
  const editId = $('vacationPackageEditId').value || '';
  if (draft.version !== 1 || !draft.fields || !draft.arrays ||
      String(draft.editingPackageId || '') !== String(editId)) {
    clearVacationBuilderDraft();
    toast('The saved vacation draft is no longer compatible.', 'warning');
    return false;
  }
  if (!confirm('An unsaved vacation package draft was found. Restore it?')) {
    clearVacationBuilderDraft();
    return false;
  }
  const draftItems = keyName => Array.isArray(draft.arrays[keyName]) ? draft.arrays[keyName] : [];
  vacationAddonItems = draftItems('vacationAddonItems');
  vacationCityStops = draftItems('vacationCityStops');
  vacationFlightItems = draftItems('vacationFlightItems');
  vacationInstallments = draftItems('vacationInstallments');
  vacationItineraryItems = draftItems('vacationItineraryItems');
  vacationInclusionItems = draftItems('vacationInclusionItems');
  vacationExclusionItems = draftItems('vacationExclusionItems');
  vacationImportantNoteItems = draftItems('vacationImportantNoteItems');
  vacationPaymentTermItems = draftItems('vacationPaymentTermItems');
  vacationCancellationPolicyItems = draftItems('vacationCancellationPolicyItems');
  vacationAddonCounter = Math.max(0, ...vacationAddonItems.map(item => Number(item.id) || 0));
  vacationStopCounter = Math.max(0, ...vacationCityStops.map(item => Number(item.id) || 0));
  vacationFlightCounter = Math.max(0, ...vacationFlightItems.map(item => Number(item.id) || 0));
  vacationInstallmentCounter = Math.max(0, ...vacationInstallments.map(item => Number(item.id) || 0));
  vacationItineraryCounter = Math.max(0, ...vacationItineraryItems.map(item => Number(item.id) || 0));
  vacationTextItemCounter = Math.max(
    0,
    ...vacationInclusionItems.map(item => Number(item.id) || 0),
    ...vacationExclusionItems.map(item => Number(item.id) || 0),
    ...vacationImportantNoteItems.map(item => Number(item.id) || 0),
    ...vacationPaymentTermItems.map(item => Number(item.id) || 0),
    ...vacationCancellationPolicyItems.map(item => Number(item.id) || 0)
  );
  vacationItineraryStart = draft.itineraryStart || '';
  vacationItineraryDays = Number.isInteger(draft.itineraryDays) ? draft.itineraryDays : -1;
  Object.entries(draft.fields).forEach(([id, value]) => {
    if (id === 'vacationSalesOwner') return;
    const field = $(id);
    if (!field || field.type === 'file') return;
    if (field.type === 'checkbox') field.checked = value === true;
    else field.value = value;
  });
  refreshVacationPackageOptions();
  renderVacationStops();
  syncVacationItineraryDays();
  renderVacationFlights();
  renderVacationAddons();
  renderVacationInstallments();
  renderVacationTextItems('inclusions');
  renderVacationTextItems('exclusions');
  renderVacationTextItems('importantNotes');
  renderVacationTextItems('paymentTerms');
  renderVacationTextItems('cancellationPolicy');
  updateVacationEstimate();
  setVacationBuilderDraftStatus('Draft restored', 'saved');
  toast('Unsaved vacation package draft restored.', 'info');
  return true;
}

function setActiveVacationBuilderStep(step) {
  document.querySelectorAll('#vacationPackageModal .vacation-builder-step').forEach(button => {
    const active = Number(button.dataset.step) === Number(step);
    button.classList.toggle('is-active', active);
    button.classList.toggle('is-done', Number(button.dataset.step) < Number(step));
    if (active) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  });
}

function goToVacationBuilderStep(step) {
  const section = document.querySelector(`#vacationPackageModal [data-vacation-builder-step="${Number(step)}"]`);
  const body = $('vacationPackageModal')?.querySelector('.modal-body');
  if (!section || !body) return;
  setActiveVacationBuilderStep(step);
  const top = section.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop - 12;
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  body.scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' });
}

function setupVacationBuilderStepper() {
  const modalBody = document.querySelector('#vacationPackageModal .modal-body');
  if (!modalBody || !('IntersectionObserver' in window)) return;
  if (vacationBuilderStepObserver) vacationBuilderStepObserver.disconnect();
  vacationBuilderStepObserver = new IntersectionObserver(entries => {
    const visible = entries.filter(entry => entry.isIntersecting)
      .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
    if (visible) setActiveVacationBuilderStep(visible.target.dataset.vacationBuilderStep);
  }, { root: modalBody, rootMargin: '-40px 0px -65% 0px', threshold: 0 });
  modalBody.querySelectorAll('[data-vacation-builder-step]').forEach(section => vacationBuilderStepObserver.observe(section));
}

async function resetVacationPackageForm() {
  if (!confirm('Reset all unsaved Vacation package changes?')) return;
  const editId = $('vacationPackageEditId').value;
  const packageData = editId ? STORE.packages.find(pkg => String(pkg.id) === String(editId)) : null;
  if (editId && !packageData) {
    toast('The package being edited could not be found; the form was not reset.', 'error');
    return;
  }
  clearVacationBuilderDraft();
  await openVacationPackageModal(packageData, { skipDraftRestore: true });
}

async function openVacationPackageModal(packageData = null, options = {}) {
  const pkg = packageData && typeof packageData === 'object' ? packageData : null;
  if (!canDo(pkg ? 'canEditPackage' : 'canCreatePackage')) {
    toast('You do not have permission to create or edit packages.', 'error');
    return null;
  }
  if (vacationBuilderDraftSaveTimer) saveVacationBuilderDraft();
  if (vacationItinerarySortable) {
    try { vacationItinerarySortable.destroy(); } catch (error) { console.warn('Vacation itinerary sortable cleanup failed:', error); }
    vacationItinerarySortable = null;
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
  vacationItineraryItems = [];
  vacationItineraryCounter = 0;
  vacationItineraryStart = '';
  vacationItineraryDays = -1;
  const initialTextItems = (key, defaults) => !pkg || !Array.isArray(pkg[key]) ? defaults : pkg[key];
  vacationInclusionItems = makeVacationTextEntries(initialTextItems('inclusions', VACATION_DEFAULT_TEXT_ITEMS.inclusions));
  vacationExclusionItems = makeVacationTextEntries(initialTextItems('exclusions', VACATION_DEFAULT_TEXT_ITEMS.exclusions));
  const initialImportantNotes = Array.isArray(pkg?.importantNotes)
    ? pkg.importantNotes
    : typeof pkg?.notes === 'string'
      ? pkg.notes.split(/\r?\n/).map(text => text.trim()).filter(Boolean)
      : VACATION_DEFAULT_TEXT_ITEMS.importantNotes;
  vacationImportantNoteItems = makeVacationTextEntries(initialImportantNotes);
  vacationPaymentTermItems = makeVacationTextEntries(
    initialTextItems('paymentTerms', VACATION_DEFAULT_TEXT_ITEMS.paymentTerms)
  );
  const hasSavedCancellationPolicy = Array.isArray(pkg?.cancellationPolicyItems) ||
    (typeof pkg?.cancellationPolicy === 'string' && Boolean(pkg.cancellationPolicy.trim()));
  vacationCancellationPolicyItems = makeVacationTextEntries(pkg?.cancellationPolicyItems || []);
  if (!vacationCancellationPolicyItems.length && pkg?.cancellationPolicy) {
    vacationCancellationPolicyItems = makeVacationTextEntries(
      pkg.cancellationPolicy.split(/\r?\n/).map(text => text.trim()).filter(Boolean)
    );
  }
  if (!vacationCancellationPolicyItems.length) vacationCancellationPolicyItems = [{ id: 1, text: '' }];
  vacationTextItemCounter = Math.max(
    0,
    ...vacationInclusionItems.map(item => item.id),
    ...vacationExclusionItems.map(item => item.id),
    ...vacationImportantNoteItems.map(item => item.id),
    ...vacationPaymentTermItems.map(item => item.id),
    ...vacationCancellationPolicyItems.map(item => item.id)
  );
  $('vacationPackageEditId').value = pkg?.id || '';
  $('vacationTemplateSourceId').value = pkg?.vacationTemplateId || options.templateId || '';
  $('vacationTemplateSourceTier').value = pkg?.vacationTemplateTier || options.templateTier || '';
  $('vacationPackageHeading').textContent = pkg ? '✏️ Edit Vacation Package' : '🏖️ Create Vacation Package';
  $('vacationPackageSaveBtn').textContent = pkg ? '💾 Update Package' : '💾 Save Package';
  setVacationBuilderDraftStatus('Draft auto-save on', 'saved');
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
  vacationItineraryItems = (pkg?.itinerary || []).map((item, index) => ({
    id: ++vacationItineraryCounter,
    day: Number(item.day) || index + 1,
    date: item.date || '',
    city: item.city || '',
    cityAuto: false,
    title: item.title || '',
    description: item.description || ''
  }));
  $('vacationPackageError').textContent = '';
  $('vacationPackageError').classList.remove('act');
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
    if (!pkg && typeof settings.defaultNotes === 'string' && settings.defaultNotes.trim()) {
      const defaultNotes = settings.defaultNotes.split(/\r?\n/).map(text => text.trim()).filter(Boolean);
      vacationImportantNoteItems = makeVacationTextEntries([
        ...VACATION_DEFAULT_TEXT_ITEMS.importantNotes,
        ...defaultNotes.filter(text => !VACATION_DEFAULT_TEXT_ITEMS.importantNotes.includes(text))
      ]);
    }
    if (!hasSavedCancellationPolicy) {
      vacationCancellationPolicyItems = makeVacationTextEntries(
        VACATION_DEFAULT_TEXT_ITEMS.cancellationPolicy
      );
    }
  } catch (error) {
    toast('Could not load VAT settings: ' + error.message, 'error');
    $('vacationVatPercent').value = pkg?.vatPercent ?? 0;
    if (!hasSavedCancellationPolicy) {
      vacationCancellationPolicyItems = makeVacationTextEntries(VACATION_DEFAULT_TEXT_ITEMS.cancellationPolicy);
    }
  }
  vacationTextItemCounter = Math.max(
    vacationTextItemCounter,
    ...vacationInclusionItems.map(item => item.id),
    ...vacationExclusionItems.map(item => item.id),
    ...vacationImportantNoteItems.map(item => item.id),
    ...vacationPaymentTermItems.map(item => item.id),
    ...vacationCancellationPolicyItems.map(item => item.id)
  );
  refreshVacationPackageOptions();
  if (!vacationCityStops.length) vacationCityStops.push(newVacationStop());
  renderVacationStops();
  syncVacationItineraryDays();
  (pkg?.services || []).forEach(item => addVacationAddon(item));
  if (!pkg?.services?.length) renderVacationAddons();
  renderVacationFlights();
  renderVacationInstallments();
  renderVacationTextItems('inclusions');
  renderVacationTextItems('exclusions');
  renderVacationTextItems('importantNotes');
  renderVacationTextItems('paymentTerms');
  renderVacationTextItems('cancellationPolicy');
  updateVacationEstimate();
  setActiveVacationBuilderStep(1);
  openModal('vacationPackageModal');
  bindVacationBuilderDraftAutosave();
  const restoredDraft = options.skipDraftRestore ? false : restoreVacationBuilderDraft();
  setupVacationBuilderStepper();
  return restoredDraft;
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
  errorEl.classList.remove('act');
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
  if (!dateRange.checkIn || !dateRange.checkOut || days <= 0) errors.push('Choose valid trip dates.');
  if (vacationItineraryItems.length > days) errors.push(`The itinerary can have at most ${days} days for this trip.`);
  vacationItineraryItems.forEach((item, index) => {
    if (item.date && (item.date < dateRange.checkIn || item.date > dateRange.checkOut)) {
      errors.push(`Itinerary day ${index + 1} must be within the trip dates.`);
    }
  });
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
    errorEl.classList.add('act');
    errorEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return;
  }
  errorEl.textContent = '';
  errorEl.classList.remove('act');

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
    const itinerary = vacationItineraryItems.flatMap((item, index) =>
      item.title.trim() || item.description.trim()
        ? [{
          day: index + 1,
          title: item.title.trim() || `Day ${index + 1}`,
          description: item.description.trim(),
          city: item.city.trim() || cities[Math.min(index, cities.length - 1)] || '',
          date: item.date || ''
        }]
        : []
    );
    const inclusionItems = vacationInclusionItems.map((item, index) => ({ id: index + 1, text: item.text.trim() })).filter(item => item.text);
    const exclusionItems = vacationExclusionItems.map((item, index) => ({ id: index + 1, text: item.text.trim() })).filter(item => item.text);
    const importantNoteItems = vacationImportantNoteItems
      .map((item, index) => ({ id: index + 1, text: item.text.trim() })).filter(item => item.text);
    const paymentTerms = vacationPaymentTermItems.map((item, index) => ({ id: index + 1, text: item.text.trim() })).filter(item => item.text);
    const cancellationPolicyItems = vacationCancellationPolicyItems
      .map((item, index) => ({ id: index + 1, text: item.text.trim() })).filter(item => item.text);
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
      type: strVal('vacationTemplateSourceTier') || previous?.type || 'Standard',
      vacationTemplateId: strVal('vacationTemplateSourceId'),
      vacationTemplateTier: strVal('vacationTemplateSourceTier'),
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
      importantNotes: importantNoteItems,
      notes: importantNoteItems.map(item => item.text).join('\n'),
      specialRequest: strVal('vacationSpecialRequest').trim(),
      validUntil: strVal('vacationValidUntil'),
      reference: strVal('vacationReference').trim(),
      cancellationPolicy: cancellationPolicyItems.map(item => item.text).join('\n'),
      cancellationPolicyItems,
      paymentTerms,
      makkahHotels: stops,
      madinahHotels: [],
      hotelStayOrder: ['makkah', 'madinah'],
      flights,
      transports: [],
      visas: [],
      ziyarahTransport: [],
      services,
      inclusions: inclusionItems,
      exclusions: exclusionItems,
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
    clearVacationBuilderDraft();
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
    errorEl.classList.add('act');
    toast('Vacation package save failed: ' + error.message, 'error');
  }
}

function createVacationTemplateId() {
  return `vacation_template_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function makeVacationTemplateDraft(template = null) {
  const source = template || {};
  vacationTemplateItineraryCounter = 0;
  vacationTemplateTierCounter = 0;
  vacationTemplateHotelCounter = 0;
  return {
    ...(source || {}),
    id: source.id || createVacationTemplateId(),
    itinerary: (source.itinerary || []).map((item, index) => ({
      id: ++vacationTemplateItineraryCounter,
      day: Number(item.day) || index + 1,
      city: item.city || '',
      title: item.title || '',
      activities: Array.isArray(item.activities) ? item.activities.join('\n') : item.activities || ''
    })),
    tiers: (source.tiers?.length ? source.tiers : [{ name: 'Economy' }]).map(tier => ({
      id: ++vacationTemplateTierCounter,
      name: tier.name || '',
      pricePerPerson: Math.max(0, Number(tier.pricePerPerson) || 0),
      serviceCharge: Math.max(0, Number(tier.serviceCharge) || 0),
      vatPercent: Math.max(0, Number(tier.vatPercent) || 0),
      discountPercent: Math.max(0, Number(tier.discountPercent) || 0),
      hotels: (tier.hotels || []).map(hotel => ({
        id: ++vacationTemplateHotelCounter,
        city: hotel.city || '',
        name: hotel.name || '',
        star: Math.max(0, Number(hotel.star) || 0),
        details: hotel.details || ''
      }))
    }))
  };
}

function vacationTemplateTotal(tier) {
  const price = Math.max(0, Number(tier.pricePerPerson) || 0);
  const serviceCharge = Math.max(0, Number(tier.serviceCharge) || 0);
  const vat = Math.round(price * Math.max(0, Number(tier.vatPercent) || 0) / 100);
  const discount = Math.round(price * Math.max(0, Number(tier.discountPercent) || 0) / 100);
  return Math.max(0, price + serviceCharge + vat - discount);
}

async function openVacationCatalogModal() {
  if (typeof canAccessPage === 'function' && !canAccessPage('packages')) {
    toast('You do not have access to vacation catalog templates.', 'error');
    return;
  }
  try {
    const settings = await dbGetSetting('settings') || {};
    vacationCatalogTemplates = Array.isArray(settings.vacationTemplates) ? settings.vacationTemplates : [];
    if ($('vacationTemplateCreateBtn')) $('vacationTemplateCreateBtn').style.display = isAdmin() ? '' : 'none';
    renderVacationCatalogTemplates();
    openModal('vacationCatalogModal');
  } catch (error) {
    toast('Could not load vacation catalog templates: ' + error.message, 'error');
  }
}

function renderVacationCatalogTemplates() {
  const el = $('vacationCatalogList');
  if (!el) return;
  const canManage = isAdmin();
  const canCreateBooking = typeof canDo !== 'function' || canDo('canCreatePackage');
  if (!vacationCatalogTemplates.length) {
    el.innerHTML = '<div class="empty"><div class="ic">🏝️</div><div class="tx">No holiday catalog templates yet.</div></div>';
    return;
  }
  el.innerHTML = vacationCatalogTemplates.slice()
    .sort((a, b) => String(a.title || '').localeCompare(String(b.title || '')))
    .map(template => `<article class="vendor-item" style="margin-top:12px">
      <div class="vendor-item-head">
        <div><div class="title">${esc(template.title || 'Untitled holiday')}</div>
          <div class="cell-sub">${esc(template.destinations || 'Destination not set')} · ${Number(template.nights) || 0}N / ${Number(template.days) || 0}D · Minimum ${Number(template.minimumPeople) || 1} people</div>
        </div>
        ${canManage ? `<div style="display:flex;gap:6px"><button type="button" class="btn btn-ghost btn-sm" onclick="openVacationTemplateForm('${escapeAttr(template.id)}')">✏️ Edit</button><button type="button" class="btn btn-ghost btn-sm" onclick="deleteVacationCatalogTemplate('${escapeAttr(template.id)}')">🗑️</button></div>` : ''}
      </div>
      <div class="cell-sub" style="margin-top:8px">Available ${esc(template.availableFrom || '—')} to ${esc(template.availableTo || '—')} · Flight ${template.flightIncluded ? 'Included' : 'Not Included'} · ${esc(template.hotelType || 'Hotel type not set')}</div>
      <div style="margin-top:10px"><button type="button" class="btn btn-ghost btn-sm" onclick="previewVacationCatalogTemplate('${escapeAttr(template.id)}')">👁️ Preview details</button></div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px">
        ${(template.tiers || []).map(tier => {
          const total = Number(tier.totalPerPerson) || vacationTemplateTotal(tier);
          return `<div style="border:1px solid var(--border);border-radius:8px;padding:8px 10px;display:flex;align-items:center;gap:10px">
            <span><b>${esc(tier.name || 'Option')}</b><small style="display:block;color:var(--text-3)">${fmt(total)} / person</small></span>
            ${canCreateBooking ? `<button type="button" class="btn btn-secondary btn-xs" onclick="createVacationBookingFromTemplate('${escapeAttr(template.id)}','${escapeAttr(tier.id || tier.name || '')}')">Use</button>` : ''}
          </div>`;
        }).join('')}
      </div>
    </article>`).join('');
}

function previewVacationCatalogTemplate(id) {
  const template = vacationCatalogTemplates.find(item => String(item.id) === String(id));
  if (!template) {
    toast('The selected holiday template could not be found.', 'error');
    return;
  }
  const gallery = (template.gallery || []).map(value => {
    try {
      const url = new URL(value, window.location.origin);
      return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
    } catch (error) {
      return '';
    }
  }).filter(Boolean);
  const tiers = template.tiers || [];
  $('vacationTemplatePreviewContent').innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;margin-bottom:16px">
      ${gallery.map((url, index) => `<img src="${escapeAttr(url)}" alt="${esc(template.title)} image ${index + 1}" style="width:100%;height:160px;object-fit:cover;border-radius:10px">`).join('')}
    </div>
    <h2 style="margin:0 0 6px">${esc(template.title)}</h2>
    <div class="cell-sub">${esc(template.destinations || '')} · ${Number(template.nights) || 0} Nights / ${Number(template.days) || 0} Days · Minimum ${Number(template.minimumPeople) || 1} people</div>
    ${template.summary ? `<p>${esc(template.summary)}</p>` : ''}
    <div class="grid-3" style="margin-top:12px">
      <div class="vendor-item"><b>Available</b><div>${esc(template.availableFrom || '—')} – ${esc(template.availableTo || '—')}</div></div>
      <div class="vendor-item"><b>Flight</b><div>${template.flightIncluded ? 'Included' : 'Not Included'}</div></div>
      <div class="vendor-item"><b>Refund policy</b><div>${esc(template.refundPolicy || '—')}</div></div>
      <div class="vendor-item"><b>Hotel type</b><div>${esc(template.hotelType || '—')}</div></div>
      <div class="vendor-item"><b>Suitable for</b><div>${(template.suitableFor || []).map(esc).join(', ') || 'All travelers'}</div></div>
      <div class="vendor-item"><b>Features</b><div>${(template.features || []).map(esc).join(', ') || '—'}</div></div>
    </div>
    ${tiers.length ? `<h3 style="margin:20px 0 8px">Price Chart</h3>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Category</th><th>Price / person</th><th>Service charge</th><th>VAT</th><th>Discount</th><th>Total / person</th><th></th></tr></thead><tbody>
      ${tiers.map(tier => `<tr><td>${esc(tier.name)}</td><td>${fmt(tier.pricePerPerson)}</td><td>${fmt(tier.serviceCharge)}</td><td>${Number(tier.vatPercent) || 0}%</td><td>${Number(tier.discountPercent) || 0}%</td><td><b>${fmt(Number(tier.totalPerPerson) || vacationTemplateTotal(tier))}</b></td><td>${typeof canDo !== 'function' || canDo('canCreatePackage') ? `<button type="button" class="btn btn-secondary btn-xs" onclick="createVacationBookingFromTemplate('${escapeAttr(template.id)}','${escapeAttr(tier.id || tier.name)}')">Use this option</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>` : ''}
    ${(template.itinerary || []).length ? `<h3 style="margin:20px 0 8px">Day-wise Itinerary</h3>
      ${(template.itinerary || []).map((item, index) => `<div class="vendor-item" style="margin-top:8px"><b>Day ${index + 1} · ${esc(item.title || '')}</b>${item.city ? `<div class="cell-sub">${esc(item.city)}</div>` : ''}<ul>${(item.activities || []).map(activity => `<li>${esc(activity)}</li>`).join('')}</ul></div>`).join('')}` : ''}
    ${tiers.map(tier => (tier.hotels || []).length ? `<h3 style="margin:20px 0 8px">${esc(tier.name)} Hotel Options</h3>
      <div class="grid-3">${tier.hotels.map(hotel => `<div class="vendor-item"><div class="title">${esc(hotel.name)}</div><div class="cell-sub">${esc(hotel.city)}${hotel.star ? ` · ${Number(hotel.star)}★` : ''}</div>${hotel.details ? `<p>${esc(hotel.details)}</p>` : ''}</div>`).join('')}</div>` : '').join('')}
    <div class="grid-2" style="margin-top:18px">
      ${[
        ['Package Inclusions', template.inclusions],
        ['Package Exclusions', template.exclusions],
        ['Important Notes', template.importantNotes],
        ['Payment Policy', template.paymentPolicy],
        ['Cancellation Policy', template.cancellationPolicy]
      ].filter(([, items]) => (items || []).length).map(([title, items]) => `<div class="vendor-item"><b>${title}</b><ul>${items.map(item => `<li>${esc(item)}</li>`).join('')}</ul></div>`).join('')}
    </div>
  `;
  openModal('vacationTemplatePreviewModal');
}

function openVacationTemplateForm(id = '') {
  if (!isAdmin()) {
    toast('Only an admin can create or edit holiday catalog templates.', 'error');
    return;
  }
  const template = id ? vacationCatalogTemplates.find(item => String(item.id) === String(id)) : null;
  if (id && !template) {
    toast('The selected vacation template could not be found.', 'error');
    return;
  }
  vacationTemplateDraft = makeVacationTemplateDraft(template);
  $('vacationTemplateEditId').value = vacationTemplateDraft.id;
  $('vacationTemplateError').textContent = '';
  $('vacationTemplateError').classList.remove('act');
  $('vacationTemplateTitle').value = vacationTemplateDraft.title || '';
  $('vacationTemplateDestinations').value = vacationTemplateDraft.destinations || '';
  $('vacationTemplateSummary').value = vacationTemplateDraft.summary || '';
  $('vacationTemplateNights').value = vacationTemplateDraft.nights ?? '';
  $('vacationTemplateDays').value = vacationTemplateDraft.days ?? '';
  $('vacationTemplateMinimumPeople').value = vacationTemplateDraft.minimumPeople ?? 2;
  $('vacationTemplateAvailableFrom').value = vacationTemplateDraft.availableFrom || '';
  $('vacationTemplateAvailableTo').value = vacationTemplateDraft.availableTo || '';
  $('vacationTemplateFlightIncluded').value = vacationTemplateDraft.flightIncluded ? 'yes' : 'no';
  $('vacationTemplateRefundPolicy').value = vacationTemplateDraft.refundPolicy || 'Non-Refundable';
  $('vacationTemplateHotelType').value = vacationTemplateDraft.hotelType || '';
  $('vacationTemplateSuitableFor').value = (vacationTemplateDraft.suitableFor || []).join('\n');
  $('vacationTemplateFeatures').value = (vacationTemplateDraft.features || []).join('\n');
  $('vacationTemplateGallery').value = (vacationTemplateDraft.gallery || []).join('\n');
  $('vacationTemplateInclusions').value = (vacationTemplateDraft.inclusions || []).join('\n');
  $('vacationTemplateExclusions').value = (vacationTemplateDraft.exclusions || []).join('\n');
  $('vacationTemplateImportantNotes').value = (vacationTemplateDraft.importantNotes || []).join('\n');
  $('vacationTemplatePaymentPolicy').value = (vacationTemplateDraft.paymentPolicy || []).join('\n');
  $('vacationTemplateCancellationPolicy').value = (vacationTemplateDraft.cancellationPolicy || []).join('\n');
  $('vacationTemplateEditorHeading').textContent = template ? '✏️ Edit Holiday Catalog Template' : '🏝️ New Holiday Catalog Template';
  syncVacationTemplateItineraryDays();
  renderVacationTemplateTiers();
  openModal('vacationTemplateModal');
}

function syncVacationTemplateItineraryDays() {
  if (!vacationTemplateDraft) return;
  const days = Math.min(60, Math.max(0, parseInt(strVal('vacationTemplateDays'), 10) || 0));
  while (vacationTemplateDraft.itinerary.length < days) {
    const index = vacationTemplateDraft.itinerary.length;
    vacationTemplateDraft.itinerary.push({
      id: ++vacationTemplateItineraryCounter,
      day: index + 1,
      city: '',
      title: '',
      activities: ''
    });
  }
  renderVacationTemplateItinerary();
}

function addVacationTemplateItineraryDay(data = {}) {
  if (!vacationTemplateDraft) return;
  const days = Math.min(60, Math.max(0, parseInt(strVal('vacationTemplateDays'), 10) || 0));
  if (days && vacationTemplateDraft.itinerary.length >= days) {
    toast('Trip duration already has all itinerary days.', 'warning');
    return;
  }
  vacationTemplateDraft.itinerary.push({
    id: ++vacationTemplateItineraryCounter,
    day: vacationTemplateDraft.itinerary.length + 1,
    city: data.city || '',
    title: data.title || '',
    activities: data.activities || ''
  });
  renderVacationTemplateItinerary();
}

function updateVacationTemplateItinerary(id, field, value) {
  const item = vacationTemplateDraft?.itinerary.find(day => day.id === id);
  if (item && ['city', 'title', 'activities'].includes(field)) item[field] = value;
}

function removeVacationTemplateItineraryDay(id) {
  if (!vacationTemplateDraft) return;
  vacationTemplateDraft.itinerary = vacationTemplateDraft.itinerary.filter(item => item.id !== id);
  vacationTemplateDraft.itinerary.forEach((item, index) => { item.day = index + 1; });
  renderVacationTemplateItinerary();
}

function renderVacationTemplateItinerary() {
  const el = $('vacationTemplateItineraryList');
  if (!el || !vacationTemplateDraft) return;
  if ($('vacationTemplateItineraryCount')) $('vacationTemplateItineraryCount').textContent = String(vacationTemplateDraft.itinerary.length);
  if (vacationTemplateItinerarySortable) {
    try { vacationTemplateItinerarySortable.destroy(); } catch (error) { console.warn('Template itinerary sortable cleanup failed:', error); }
    vacationTemplateItinerarySortable = null;
  }
  el.innerHTML = vacationTemplateDraft.itinerary.map((item, index) => `<div class="vendor-item" data-id="${item.id}" style="margin-top:10px">
    <div class="vendor-item-head"><div class="title"><span class="itin-drag-handle" data-handle title="Drag to reorder">⋮⋮</span> Day ${index + 1}</div><button type="button" class="remove-btn" onclick="removeVacationTemplateItineraryDay(${item.id})">✕ Remove</button></div>
    <div class="grid-3">
      <div class="field"><label>City / location</label><input value="${escapeAttr(item.city)}" oninput="updateVacationTemplateItinerary(${item.id},'city',this.value)"></div>
      <div class="field"><label>Day title</label><input value="${escapeAttr(item.title)}" oninput="updateVacationTemplateItinerary(${item.id},'title',this.value)"></div>
      <div class="field" style="grid-column:1/-1"><label>Activities (one per line)</label><textarea rows="3" oninput="updateVacationTemplateItinerary(${item.id},'activities',this.value)">${esc(item.activities)}</textarea></div>
    </div>
  </div>`).join('') || '<div class="cell-sub" style="padding:10px 0">Add itinerary days for this holiday.</div>';
  if (typeof Sortable !== 'undefined' && vacationTemplateDraft.itinerary.length) {
    vacationTemplateItinerarySortable = new Sortable(el, {
      animation: 180,
      handle: '[data-handle]',
      ghostClass: 'ghost',
      dragClass: 'dragging',
      onEnd: () => {
        vacationTemplateDraft.itinerary = Array.from(el.querySelectorAll('[data-id]'))
          .map(card => vacationTemplateDraft.itinerary.find(item => String(item.id) === card.dataset.id))
          .filter(Boolean);
        vacationTemplateDraft.itinerary.forEach((item, index) => { item.day = index + 1; });
        renderVacationTemplateItinerary();
      }
    });
  }
}

function addVacationTemplateTier(data = {}) {
  if (!vacationTemplateDraft) return;
  vacationTemplateDraft.tiers.push({
    id: ++vacationTemplateTierCounter,
    name: data.name || `Option ${vacationTemplateDraft.tiers.length + 1}`,
    pricePerPerson: Math.max(0, Number(data.pricePerPerson) || 0),
    serviceCharge: Math.max(0, Number(data.serviceCharge) || 0),
    vatPercent: Math.max(0, Number(data.vatPercent) || 0),
    discountPercent: Math.max(0, Number(data.discountPercent) || 0),
    hotels: (data.hotels || []).map(hotel => ({
      id: ++vacationTemplateHotelCounter,
      city: hotel.city || '',
      name: hotel.name || '',
      star: Math.max(0, Number(hotel.star) || 0),
      details: hotel.details || ''
    }))
  });
  renderVacationTemplateTiers();
}

function updateVacationTemplateTier(id, field, value) {
  const tier = vacationTemplateDraft?.tiers.find(item => item.id === id);
  if (!tier || !['name', 'pricePerPerson', 'serviceCharge', 'vatPercent', 'discountPercent'].includes(field)) return;
  tier[field] = field === 'name' ? value : Math.max(0, Number(value) || 0);
  const total = $(`vacationTemplateTierTotal_${id}`);
  if (total) total.textContent = fmt(vacationTemplateTotal(tier));
}

function removeVacationTemplateTier(id) {
  if (!vacationTemplateDraft) return;
  vacationTemplateDraft.tiers = vacationTemplateDraft.tiers.filter(item => item.id !== id);
  renderVacationTemplateTiers();
}

function addVacationTemplateHotel(tierId) {
  const tier = vacationTemplateDraft?.tiers.find(item => item.id === tierId);
  if (!tier) return;
  tier.hotels.push({ id: ++vacationTemplateHotelCounter, city: '', name: '', star: 0, details: '' });
  renderVacationTemplateTiers();
}

function updateVacationTemplateHotel(tierId, hotelId, field, value) {
  const hotel = vacationTemplateDraft?.tiers.find(item => item.id === tierId)?.hotels.find(item => item.id === hotelId);
  if (!hotel || !['city', 'name', 'star', 'details'].includes(field)) return;
  hotel[field] = field === 'star' ? Math.max(0, Number(value) || 0) : value;
}

function removeVacationTemplateHotel(tierId, hotelId) {
  const tier = vacationTemplateDraft?.tiers.find(item => item.id === tierId);
  if (!tier) return;
  tier.hotels = tier.hotels.filter(item => item.id !== hotelId);
  renderVacationTemplateTiers();
}

function renderVacationTemplateTiers() {
  const el = $('vacationTemplateTiersList');
  if (!el || !vacationTemplateDraft) return;
  if ($('vacationTemplateTierCount')) $('vacationTemplateTierCount').textContent = String(vacationTemplateDraft.tiers.length);
  el.innerHTML = vacationTemplateDraft.tiers.map(tier => `<div class="vendor-item" style="margin-top:12px">
    <div class="vendor-item-head"><div class="title">🏷️ Price category</div><button type="button" class="remove-btn" onclick="removeVacationTemplateTier(${tier.id})">✕ Remove category</button></div>
    <div class="grid-3">
      <div class="field"><label>Category name <span class="req">*</span></label><input value="${escapeAttr(tier.name)}" oninput="updateVacationTemplateTier(${tier.id},'name',this.value)"></div>
      <div class="field"><label>Price / person (৳)</label><input type="number" min="0" value="${tier.pricePerPerson || ''}" oninput="updateVacationTemplateTier(${tier.id},'pricePerPerson',this.value)"></div>
      <div class="field"><label>Service charge / person (৳)</label><input type="number" min="0" value="${tier.serviceCharge || ''}" oninput="updateVacationTemplateTier(${tier.id},'serviceCharge',this.value)"></div>
      <div class="field"><label>VAT (%)</label><input type="number" min="0" value="${tier.vatPercent || ''}" oninput="updateVacationTemplateTier(${tier.id},'vatPercent',this.value)"></div>
      <div class="field"><label>Discount (%)</label><input type="number" min="0" max="100" value="${tier.discountPercent || ''}" oninput="updateVacationTemplateTier(${tier.id},'discountPercent',this.value)"></div>
      <div class="field"><label>Estimated total / person</label><div class="auto-profit-total"><b id="vacationTemplateTierTotal_${tier.id}">${fmt(vacationTemplateTotal(tier))}</b></div></div>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:16px"><b>Hotel options for this category</b><button type="button" class="btn btn-secondary btn-xs" onclick="addVacationTemplateHotel(${tier.id})">➕ Add hotel</button></div>
    <div>${tier.hotels.map(hotel => `<div class="vendor-item" style="margin-top:8px">
      <div class="grid-3">
        <div class="field"><label>City</label><input value="${escapeAttr(hotel.city)}" oninput="updateVacationTemplateHotel(${tier.id},${hotel.id},'city',this.value)"></div>
        <div class="field"><label>Hotel name</label><input value="${escapeAttr(hotel.name)}" oninput="updateVacationTemplateHotel(${tier.id},${hotel.id},'name',this.value)"></div>
        <div class="field"><label>Stars</label><input type="number" min="0" max="5" value="${hotel.star || ''}" oninput="updateVacationTemplateHotel(${tier.id},${hotel.id},'star',this.value)"></div>
        <div class="field"><label>Details / alternative</label><input value="${escapeAttr(hotel.details)}" oninput="updateVacationTemplateHotel(${tier.id},${hotel.id},'details',this.value)"></div>
        <div class="field"><label>&nbsp;</label><button type="button" class="btn btn-ghost btn-sm" onclick="removeVacationTemplateHotel(${tier.id},${hotel.id})">✕ Remove hotel</button></div>
      </div>
    </div>`).join('') || '<div class="cell-sub" style="padding:8px 0">No hotel options added.</div>'}</div>
  </div>`).join('') || '<div class="cell-sub" style="padding:10px 0">Add at least one price category.</div>';
}

async function saveVacationCatalogTemplate() {
  if (!isAdmin() || !vacationTemplateDraft) {
    toast('Only an admin can save holiday catalog templates.', 'error');
    return;
  }
  const errorEl = $('vacationTemplateError');
  const title = strVal('vacationTemplateTitle').trim();
  const destinations = strVal('vacationTemplateDestinations').trim();
  const nights = Math.max(0, parseInt(strVal('vacationTemplateNights'), 10) || 0);
  const days = Math.max(0, parseInt(strVal('vacationTemplateDays'), 10) || 0);
  const minimumPeople = Number(strVal('vacationTemplateMinimumPeople'));
  const availableFrom = strVal('vacationTemplateAvailableFrom');
  const availableTo = strVal('vacationTemplateAvailableTo');
  const errors = [];
  if (!title) errors.push('Package title is required.');
  if (!destinations) errors.push('Destination / location is required.');
  if (nights < 1 || days < 1) errors.push('Enter valid trip nights and days.');
  if (days > 60 || nights > 60) errors.push('Trip duration cannot exceed 60 days or nights.');
  if (!Number.isInteger(minimumPeople) || minimumPeople < 1 || minimumPeople > 100) {
    errors.push('Minimum people must be a whole number between 1 and 100.');
  }
  if (vacationTemplateDraft.itinerary.length > days) errors.push(`Remove extra itinerary days; the duration is ${days} days.`);
  if (availableFrom && availableTo && availableFrom > availableTo) errors.push('Available-to date must be on or after available-from date.');
  if (!vacationTemplateDraft.tiers.length) errors.push('Add at least one price category.');
  vacationTemplateDraft.tiers.forEach((tier, index) => {
    if (!tier.name.trim()) errors.push(`Enter a name for price category ${index + 1}.`);
    if (!(Number(tier.pricePerPerson) > 0)) errors.push(`Enter a price greater than zero for ${tier.name || `category ${index + 1}`}.`);
    tier.hotels.forEach((hotel, hotelIndex) => {
      if ((hotel.city.trim() || hotel.name.trim()) && (!hotel.city.trim() || !hotel.name.trim())) {
        errors.push(`Enter both city and hotel name for hotel ${hotelIndex + 1} in ${tier.name || `category ${index + 1}`}.`);
      }
    });
  });
  if (errors.length) {
    errorEl.textContent = errors.join(' ');
    errorEl.classList.add('act');
    errorEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return;
  }

  const readLines = id => strVal(id).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const template = {
    ...vacationTemplateDraft,
    id: vacationTemplateDraft.id || createVacationTemplateId(),
    title,
    destinations,
    summary: strVal('vacationTemplateSummary').trim(),
    nights,
    days,
    minimumPeople,
    availableFrom,
    availableTo,
    flightIncluded: strVal('vacationTemplateFlightIncluded') === 'yes',
    refundPolicy: strVal('vacationTemplateRefundPolicy').trim(),
    hotelType: strVal('vacationTemplateHotelType').trim(),
    suitableFor: readLines('vacationTemplateSuitableFor'),
    features: readLines('vacationTemplateFeatures'),
    gallery: readLines('vacationTemplateGallery'),
    inclusions: readLines('vacationTemplateInclusions'),
    exclusions: readLines('vacationTemplateExclusions'),
    importantNotes: readLines('vacationTemplateImportantNotes'),
    paymentPolicy: readLines('vacationTemplatePaymentPolicy'),
    cancellationPolicy: readLines('vacationTemplateCancellationPolicy'),
    itinerary: vacationTemplateDraft.itinerary.map((item, index) => ({
      day: index + 1,
      city: item.city.trim(),
      title: item.title.trim(),
      activities: item.activities.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    })),
    tiers: vacationTemplateDraft.tiers.map(tier => ({
      id: String(tier.id),
      name: tier.name.trim(),
      pricePerPerson: Math.max(0, Number(tier.pricePerPerson) || 0),
      serviceCharge: Math.max(0, Number(tier.serviceCharge) || 0),
      vatPercent: Math.max(0, Number(tier.vatPercent) || 0),
      discountPercent: Math.max(0, Number(tier.discountPercent) || 0),
      totalPerPerson: vacationTemplateTotal(tier),
      hotels: tier.hotels.filter(hotel => hotel.city.trim() && hotel.name.trim()).map(hotel => ({
        city: hotel.city.trim(),
        name: hotel.name.trim(),
        star: Math.min(5, Math.max(0, Number(hotel.star) || 0)),
        details: hotel.details.trim()
      }))
    })),
    createdAt: vacationTemplateDraft.createdAt || Date.now(),
    updatedAt: Date.now()
  };
  errorEl.textContent = '';
  errorEl.classList.remove('act');
  showLoading('Saving holiday catalog template...');
  try {
    const settings = await dbGetSetting('settings') || {};
    const templates = Array.isArray(settings.vacationTemplates) ? settings.vacationTemplates : [];
    const index = templates.findIndex(item => String(item.id) === String(template.id));
    if (index >= 0) templates[index] = template;
    else templates.push(template);
    await dbSaveSetting('settings', { ...settings, vacationTemplates: templates });
    vacationCatalogTemplates = templates;
    closeModal('vacationTemplateModal');
    renderVacationCatalogTemplates();
    toast(index >= 0 ? 'Holiday catalog template updated.' : 'Holiday catalog template saved.');
  } catch (error) {
    errorEl.textContent = 'Could not save holiday catalog template: ' + error.message;
    errorEl.classList.add('act');
    toast('Holiday catalog template save failed: ' + error.message, 'error');
  } finally {
    hideLoading();
  }
}

function deleteVacationCatalogTemplate(id) {
  if (!isAdmin()) {
    toast('Only an admin can delete holiday catalog templates.', 'error');
    return;
  }
  const template = vacationCatalogTemplates.find(item => String(item.id) === String(id));
  if (!template) return;
  confirmDelete(`Delete holiday template "${template.title || 'Untitled'}"?`, async () => {
    try {
      const settings = await dbGetSetting('settings') || {};
      const templates = (Array.isArray(settings.vacationTemplates) ? settings.vacationTemplates : [])
        .filter(item => String(item.id) !== String(id));
      await dbSaveSetting('settings', { ...settings, vacationTemplates: templates });
      vacationCatalogTemplates = templates;
      renderVacationCatalogTemplates();
      toast('Holiday catalog template deleted.', 'warning');
    } catch (error) {
      toast('Holiday catalog template delete failed: ' + error.message, 'error');
    }
  });
}

async function createVacationBookingFromTemplate(templateId, tierId) {
  const template = vacationCatalogTemplates.find(item => String(item.id) === String(templateId));
  const tier = template?.tiers?.find(item => String(item.id || item.name) === String(tierId));
  if (!template || !tier) {
    toast('The selected holiday template or price category could not be found.', 'error');
    return;
  }
  if (!canDo('canCreatePackage')) {
    toast('You do not have permission to create a booking.', 'error');
    return;
  }
  closeModal('vacationCatalogModal');
  closeModal('vacationTemplatePreviewModal');
  const restoredDraft = await openVacationPackageModal(null, { templateId, templateTier: tier.name });
  if (restoredDraft !== false) return;
  $('vacationPackageName').value = `${template.title} · ${tier.name}`;
  $('vacationTemplateSourceId').value = template.id;
  $('vacationTemplateSourceTier').value = tier.name;
  $('vacationReference').value = `Catalog: ${template.title} · ${tier.name}`;
  $('vacationPaxAdult').value = Math.max(1, Number(template.minimumPeople) || 1);
  $('vacationSpecialRequest').value = `Selected catalog tier: ${tier.name}. Catalog reference price is ${fmt(Number(tier.totalPerPerson) || vacationTemplateTotal(tier))} per person; final booking total will use actual supplier and hotel rates.`;
  const templateNotes = [
    template.summary || '',
    ...(template.features || []).map(feature => `• ${feature}`),
    `Suitable for: ${(template.suitableFor || []).join(', ') || 'All travelers'}`,
    `Hotel type: ${template.hotelType || '—'}`,
    ...(template.importantNotes || []).map(note => `Note: ${note}`),
    ...(tier.hotels || []).map(hotel => `Hotel option · ${hotel.city}: ${hotel.name}${hotel.details ? ` (${hotel.details})` : ''}`),
    `Available: ${template.availableFrom || '—'} to ${template.availableTo || '—'}`,
    `Flight: ${template.flightIncluded ? 'Included' : 'Not Included'}`,
    `Refund policy: ${template.refundPolicy || '—'}`
  ].filter(Boolean);
  vacationImportantNoteItems = makeVacationTextEntries(
    templateNotes.length ? templateNotes : VACATION_DEFAULT_TEXT_ITEMS.importantNotes
  );
  vacationItineraryItems = (template.itinerary || []).map((item, index) => ({
    id: ++vacationItineraryCounter,
    day: index + 1,
    date: '',
    city: item.city || '',
    cityAuto: false,
    title: item.title || '',
    description: (item.activities || []).join('\n')
  }));
  if (template.inclusions?.length) vacationInclusionItems = makeVacationTextEntries(template.inclusions);
  if (template.exclusions?.length) vacationExclusionItems = makeVacationTextEntries(template.exclusions);
  if (template.paymentPolicy?.length) vacationPaymentTermItems = makeVacationTextEntries(template.paymentPolicy);
  if (template.cancellationPolicy?.length) {
    vacationCancellationPolicyItems = makeVacationTextEntries(template.cancellationPolicy);
  }
  vacationTextItemCounter = Math.max(
    0,
    ...vacationInclusionItems.map(item => item.id),
    ...vacationExclusionItems.map(item => item.id),
    ...vacationImportantNoteItems.map(item => item.id),
    ...vacationPaymentTermItems.map(item => item.id),
    ...vacationCancellationPolicyItems.map(item => item.id)
  );
  renderVacationItinerary();
  renderVacationTextItems('inclusions');
  renderVacationTextItems('exclusions');
  renderVacationTextItems('importantNotes');
  renderVacationTextItems('paymentTerms');
  renderVacationTextItems('cancellationPolicy');
  updateVacationEstimate();
}

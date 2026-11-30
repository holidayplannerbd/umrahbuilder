/* ============================================================
   SINGLE-CITY VACATION PACKAGES
   ============================================================ */

let vacationAddonItems = [];
let vacationAddonCounter = 0;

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

function deleteVacationHotel(id) {
  if (!isAdmin()) {
    toast('Only an admin can manage Vacation Hotels.', 'error');
    return;
  }
  const hotel = getVacationHotel(id);
  if (!hotel) return;
  const usedByPackage = (STORE.packages || []).some(pkg =>
    pkg.packageKind === 'vacation' &&
    (pkg.makkahHotels || []).some(stay => String(stay.hotelId) === String(id))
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
        <td><b>Q:</b> ${fmt(hotel.quad)} · <b>T:</b> ${fmt(hotel.triple)}<br><b>D:</b> ${fmt(hotel.double)} · <b>S:</b> ${fmt(hotel.single)}</td>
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
  const hotels = STORE.vacationHotels || [];
  const country = strVal('vacationCountry').trim().toLocaleLowerCase();
  const city = strVal('vacationCity').trim().toLocaleLowerCase();
  fillVacationDatalist('vacationCountryOptions', hotels.map(hotel => hotel.country));
  fillVacationDatalist('vacationCityOptions', hotels
    .filter(hotel => !country || String(hotel.country).toLocaleLowerCase() === country)
    .map(hotel => hotel.city));
  fillVacationDatalist('vacationCustomerOptions', (STORE.customers || []).map(customer => customer.customerName));

  const matching = hotels.filter(hotel =>
    (!country || String(hotel.country).toLocaleLowerCase() === country) &&
    (!city || String(hotel.city).toLocaleLowerCase() === city)
  );
  const select = $('vacationHotelId');
  const previousId = select.value;
  select.innerHTML = '<option value="">-- Choose hotel --</option>' + matching.map(hotel =>
    `<option value="${escapeAttr(hotel.id)}">${esc(hotel.name)} · ${Number(hotel.star) || 0}★ · ${esc(hotel.city)}</option>`
  ).join('');
  if (matching.some(hotel => String(hotel.id) === String(previousId))) {
    select.value = previousId;
  } else {
    select.value = '';
  }
  const hotelVendor = $('vacationHotelVendorId');
  if (hotelVendor) {
    const selectedVendor = hotelVendor.value;
    hotelVendor.innerHTML = '<option value="">-- Choose hotel vendor --</option>' +
      (STORE.vendors || []).filter(vendor => vendor.type === 'hotel' || vendor.type === 'other')
        .map(vendor => `<option value="${escapeAttr(vendor.id)}">${esc(vendor.name)}</option>`).join('');
    if ([...hotelVendor.options].some(option => String(option.value) === String(selectedVendor))) {
      hotelVendor.value = selectedVendor;
    }
  }
  const hint = $('vacationHotelHint');
  if (hint) {
    hint.textContent = matching.length
      ? `${matching.length} hotel suggestion(s) for ${strVal('vacationCity')}, ${strVal('vacationCountry')}.`
      : 'No hotel suggestions for this city yet. Add hotels in Setup → Vacation Hotels.';
  }
  onVacationHotelChange();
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

function getVacationRoomRate(hotel, roomType) {
  return Math.max(0, Number(hotel?.[roomType]) || 0);
}

function onVacationHotelChange() {
  const hotel = getVacationHotel($('vacationHotelId')?.value);
  const vendorSelect = $('vacationHotelVendorId');
  const selectedHotelId = String($('vacationHotelId')?.value || '');
  if (vendorSelect && vendorSelect.dataset.hotelId !== selectedHotelId) {
    vendorSelect.value = hotel?.vendorId || '';
    vendorSelect.dataset.hotelId = selectedHotelId;
  }
  const roomType = strVal('vacationRoomType', 'double');
  const vendorRate = getVacationRoomRate(hotel, roomType);
  const sellRate = $('vacationSellRate');
  const previousMasterRate = Number(sellRate.dataset.masterRate || 0);
  $('vacationVendorRate').value = vendorRate || '';
  if (hotel && (!sellRate.value || Number(sellRate.value) === previousMasterRate)) {
    sellRate.value = vendorRate || '';
  }
  sellRate.dataset.masterRate = String(vendorRate || 0);
  updateVacationEstimate();
}

function onVacationRoomTypeChange() {
  const hotel = getVacationHotel($('vacationHotelId')?.value);
  const rate = getVacationRoomRate(hotel, strVal('vacationRoomType', 'double'));
  $('vacationVendorRate').value = rate || '';
  if (!$('vacationSellRate').value || Number($('vacationSellRate').value) === Number($('vacationSellRate').dataset.masterRate || 0)) {
    $('vacationSellRate').value = rate || '';
  }
  $('vacationSellRate').dataset.masterRate = String(rate || 0);
  updateVacationEstimate();
}

function getVacationNights() {
  const checkIn = strVal('vacationCheckIn');
  const checkOut = strVal('vacationCheckOut');
  if (!checkIn || !checkOut) return 0;
  return Math.round((new Date(`${checkOut}T00:00:00`) - new Date(`${checkIn}T00:00:00`)) / 86400000);
}

function updateVacationEstimate() {
  const nights = getVacationNights();
  const rooms = Math.max(0, Number($('vacationRoomCount')?.value) || 0);
  const rate = Math.max(0, Number($('vacationSellRate')?.value) || 0);
  const pax = Math.max(0, Number($('vacationPaxAdult')?.value) || 0) +
    Math.max(0, Number($('vacationPaxChild')?.value) || 0);
  const addonSell = vacationAddonItems.reduce((sum, item) =>
    sum + item.price * (item.priceType === 'per_person' ? pax : 1), 0);
  const addonCost = vacationAddonItems.reduce((sum, item) =>
    sum + item.vendorCost * (item.priceType === 'per_person' ? pax : 1), 0);
  const hotelVendorCost = Math.max(0, Number($('vacationVendorRate')?.value) || 0) * nights * rooms;
  const serviceFee = Math.max(0, Number($('vacationServiceFee')?.value) || 0);
  const discount = Math.max(0, Number($('vacationDiscount')?.value) || 0);
  const vatPercent = Math.max(0, Number($('vacationVatPercent')?.value) || 0);
  const subtotal = nights * rooms * rate + addonSell;
  const vat = Math.round(subtotal * vatPercent / 100);
  const total = Math.max(0, subtotal + vat + serviceFee - discount);
  const vendorTotal = hotelVendorCost + addonCost;
  const profit = total - vendorTotal - vat - serviceFee;
  const pkg = STORE.packages.find(item => String(item.id) === String($('vacationPackageEditId')?.value || ''));
  const paid = pkg && typeof getPackagePaid === 'function' ? getPackagePaid(pkg) : 0;
  const estimate = $('vacationPackageEstimate');
  const meta = $('vacationPackageEstimateMeta');
  if (estimate) estimate.textContent = fmt(total);
  if (meta) meta.textContent = `${nights} night(s) · ${rooms} room(s) · Hotel ${fmt(nights * rooms * rate)} · Add-ons ${fmt(addonSell)} · VAT ${fmt(vat)} · Fee ${fmt(serviceFee)} · Discount ${fmt(discount)}`;
  if ($('vacationVendorTotal')) $('vacationVendorTotal').textContent = fmt(vendorTotal);
  if ($('vacationProfit')) $('vacationProfit').textContent = fmt(profit);
  if ($('vacationPaid')) $('vacationPaid').textContent = fmt(paid);
  if ($('vacationDue')) $('vacationDue').textContent = fmt(Math.max(0, total - paid));
}

async function openVacationPackageModal(packageData = null) {
  if (!isAdmin()) {
    toast('Only an admin can create or edit packages.', 'error');
    return;
  }
  const pkg = packageData && typeof packageData === 'object' ? packageData : null;
  const hotelStay = pkg?.makkahHotels?.[0] || null;
  const room = hotelStay?.rooms?.[0] || null;
  vacationAddonItems = [];
  vacationAddonCounter = 0;
  $('vacationPackageEditId').value = pkg?.id || '';
  $('vacationPackageHeading').textContent = pkg ? '✏️ Edit Vacation Package' : '🏖️ Create Vacation Package';
  $('vacationPackageName').value = pkg?.name || '';
  $('vacationCountry').value = pkg?.destinationCountry || hotelStay?.country || '';
  $('vacationCity').value = pkg?.destinationCity || hotelStay?.city || '';
  $('vacationCheckIn').value = pkg?.checkIn || '';
  $('vacationCheckOut').value = pkg?.checkOut || '';
  $('vacationCustomerName').value = pkg?.customerName || '';
  $('vacationCustomerPhone').value = pkg?.customerPhone || '';
  $('vacationCustomerEmail').value = pkg?.customerEmail || '';
  $('vacationCustomerPassport').value = pkg?.customerPassport || '';
  $('vacationCustomerNationality').value = pkg?.customerNationality || 'Bangladeshi';
  $('vacationPaxAdult').value = pkg?.paxAdult ?? 2;
  $('vacationPaxChild').value = pkg?.paxChild ?? 0;
  $('vacationPaxInfant').value = pkg?.paxInfant ?? 0;
  $('vacationRoomType').value = room?.type || 'double';
  $('vacationRoomCount').value = hotelStay?.rooms?.length || 1;
  $('vacationSellRate').value = room?.rate || '';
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
  $('vacationHotelId').value = '';
  $('vacationHotelVendorId').value = '';
  $('vacationHotelVendorId').dataset.hotelId = '';
  $('vacationSellRate').dataset.masterRate = '0';
  try {
    const settings = await dbGetSetting('settings') || {};
    $('vacationVatPercent').value = pkg?.vatPercent ?? settings.vatPercent ?? 0;
  } catch (error) {
    toast('Could not load VAT settings: ' + error.message, 'error');
    $('vacationVatPercent').value = pkg?.vatPercent ?? 0;
  }
  refreshVacationPackageOptions();
  if (hotelStay?.hotelId && getVacationHotel(hotelStay.hotelId)) {
    $('vacationHotelId').value = String(hotelStay.hotelId);
    $('vacationHotelVendorId').value = hotelStay.vendorId || getVacationHotel(hotelStay.hotelId).vendorId || '';
    $('vacationHotelVendorId').dataset.hotelId = String(hotelStay.hotelId);
    $('vacationVendorRate').value = room?.vendorRate ?? getVacationRoomRate(getVacationHotel(hotelStay.hotelId), room?.type || 'double');
    $('vacationSellRate').dataset.masterRate = String($('vacationVendorRate').value || 0);
    updateVacationEstimate();
  }
  (pkg?.services || []).forEach(item => addVacationAddon(item));
  if (!pkg?.services?.length) renderVacationAddons();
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
  if (!isAdmin()) {
    toast('Only an admin can create or edit packages.', 'error');
    return;
  }
  const country = strVal('vacationCountry').trim();
  const city = strVal('vacationCity').trim();
  const customerName = strVal('vacationCustomerName').trim();
  const customerPhone = strVal('vacationCustomerPhone').trim();
  const customerEmail = strVal('vacationCustomerEmail').trim();
  const customerPassport = strVal('vacationCustomerPassport').trim();
  const customerNationality = strVal('vacationCustomerNationality').trim();
  const checkIn = strVal('vacationCheckIn');
  const checkOut = strVal('vacationCheckOut');
  const adult = Math.max(0, parseInt(strVal('vacationPaxAdult'), 10) || 0);
  const child = Math.max(0, parseInt(strVal('vacationPaxChild'), 10) || 0);
  const roomsCount = Math.max(0, parseInt(strVal('vacationRoomCount'), 10) || 0);
  const roomType = strVal('vacationRoomType', 'double');
  const hotel = getVacationHotel($('vacationHotelId').value);
  const vendorRate = Math.max(0, Number($('vacationVendorRate').value) || 0);
  const hotelVendorId = $('vacationHotelVendorId').value || hotel?.vendorId || '';
  const sellRate = Math.max(0, Number($('vacationSellRate').value) || 0);
  const nights = getVacationNights();
  const capacity = ROOM_CAPACITY[roomType] || 2;
  const errorEl = $('vacationPackageError');
  const errors = [];

  if (!country || !city) errors.push('Enter a destination country and city.');
  if (!hotel || String(hotel.country).toLocaleLowerCase() !== country.toLocaleLowerCase() || String(hotel.city).toLocaleLowerCase() !== city.toLocaleLowerCase()) {
    errors.push('Choose a hotel suggestion matching the selected country and city.');
  }
  if (!checkIn || !checkOut || nights <= 0) errors.push('Choose valid check-in and check-out dates.');
  if (!customerName) errors.push('Customer name is required.');
  if (adult < 1) errors.push('At least one adult is required.');
  if (roomsCount < 1) errors.push('At least one room is required.');
  if ((adult + child) > roomsCount * capacity) errors.push(`The selected rooms fit up to ${roomsCount * capacity} guests.`);
  const itineraryLineCount = strVal('vacationItinerary').split(/\r?\n/).filter(line => line.trim()).length;
  if (itineraryLineCount > nights + 1) errors.push(`The itinerary can have at most ${nights + 1} days for this trip.`);
  if (vendorRate <= 0) errors.push(`No ${roomType} vendor cost for this hotel. Add the room rate in Vacation Hotels.`);
  if (vendorRate > 0 && !hotelVendorId) errors.push('Assign a hotel vendor so its cost appears in the vendor ledger.');
  if (sellRate <= 0) errors.push('Enter a customer sell price greater than zero.');
  vacationAddonItems.forEach((item, index) => {
    if (!item.name.trim()) errors.push(`Add a name for add-on ${index + 1}.`);
    if (item.vendorCost > 0 && !item.vendorId) errors.push(`Choose a vendor for ${item.name || `add-on ${index + 1}`} so its cost appears in the vendor ledger.`);
  });
  if (errors.length) {
    errorEl.textContent = errors.join(' ');
    return;
  }
  errorEl.textContent = '';

  const editId = $('vacationPackageEditId').value;
  const previous = editId ? STORE.packages.find(pkg => String(pkg.id) === String(editId)) : null;
  const currentUid = window.firebaseAuth?.currentUser?.uid || null;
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
      await dbSave(STORES.customers, {
        ...customer,
        customerName,
        phone: customerPhone || customer.phone || '',
        email: customerEmail || customer.email || '',
        passport: customerPassport || customer.passport || '',
        nationality: customerNationality || customer.nationality || '',
        userId: customer.userId || currentUid,
        updatedAt: Date.now()
      });
    } else {
      customerId = Date.now();
      await dbSave(STORES.customers, {
        id: customerId,
        customerName,
        phone: customerPhone,
        email: customerEmail,
        passport: customerPassport,
        nationality: customerNationality,
        userId: currentUid,
        payments: [],
        createdAt: Date.now()
      });
    }
    STORE.customers = await dbGetAll(STORES.customers);

    const paxChargeable = adult + child;
    const services = vacationAddonItems.map(item => ({
      ...item,
      vendorId: item.vendorId || '',
      price: Math.max(0, Number(item.price) || 0),
      vendorCost: Math.max(0, Number(item.vendorCost) || 0)
    }));
    const hotelSellTotal = nights * roomsCount * sellRate;
    const hotelVendorTotal = nights * roomsCount * vendorRate;
    const serviceCost = services.reduce((sum, item) =>
      sum + item.price * (item.priceType === 'per_person' ? paxChargeable : 1), 0);
    const vendorServiceCost = services.reduce((sum, item) =>
      sum + item.vendorCost * (item.priceType === 'per_person' ? paxChargeable : 1), 0);
    const subTotal = hotelSellTotal + serviceCost;
    const vatPercent = Math.max(0, Number($('vacationVatPercent').value) || 0);
    const vatAmount = Math.round(subTotal * vatPercent / 100);
    const serviceFeeAmount = Math.max(0, Number($('vacationServiceFee').value) || 0);
    const discountAmount = Math.max(0, Number($('vacationDiscount').value) || 0);
    const grandTotal = Math.max(0, subTotal + vatAmount + serviceFeeAmount - discountAmount);
    const vendorTotal = hotelVendorTotal + vendorServiceCost;
    const name = strVal('vacationPackageName').trim() || `${city} Vacation Package`;
    const refNo = previous?.refNo || await generateQuotationRef();
    const textItems = id => strVal(id).split(/\r?\n/).map(text => text.trim()).filter(Boolean)
      .map((text, index) => ({ id: index + 1, text }));
    const itinerary = strVal('vacationItinerary').split(/\r?\n/).map(text => text.trim()).filter(Boolean)
      .map((description, index) => ({ day: index + 1, title: `Day ${index + 1}`, description, city, date: '' }));
    const inclusionItems = textItems('vacationInclusions');
    const exclusionItems = textItems('vacationExclusions');
    const stay = {
      id: 1,
      hotelId: hotel.id,
      vendorId: hotelVendorId,
      vendorName: (STORE.vendors || []).find(vendor => String(vendor.id) === String(hotelVendorId))?.name || '',
      name: hotel.name,
      city,
      country,
      distance: '',
      star: hotel.star,
      checkIn,
      checkOut,
      imageIds: hotel.imageIds || [],
      rooms: vacationRoomAssignments(adult, child, roomsCount, roomType, nights, sellRate, vendorRate)
    };
    const packageData = {
      ...(previous || {}),
      id: previous?.id || Date.now(),
      userId: previous?.userId || currentUid,
      packageKind: 'vacation',
      destinationCountry: country,
      destinationCity: city,
      refNo,
      name,
      type: previous?.type || 'Standard',
      status: strVal('vacationStatus', 'Draft'),
      checkIn,
      checkOut,
      start: checkIn,
      end: checkOut,
      nights,
      days: nights + 1,
      duration: `${nights}N / ${nights + 1}D`,
      paxAdult: adult,
      paxChild: child,
      paxInfant: Math.max(0, parseInt(strVal('vacationPaxInfant'), 10) || 0),
      roomSharing: roomType,
      roomCount: roomsCount,
      customerId,
      customerName,
      customerPhone,
      customerPassport,
      customerEmail,
      customerNationality,
      notes: strVal('vacationNotes').trim(),
      specialRequest: strVal('vacationSpecialRequest').trim(),
      validUntil: strVal('vacationValidUntil'),
      reference: strVal('vacationReference').trim(),
      cancellationPolicy: strVal('vacationCancellationPolicy').trim(),
      paymentTerms: textItems('vacationPaymentTerms'),
      makkahHotels: [stay],
      madinahHotels: [],
      hotelStayOrder: ['makkah', 'madinah'],
      flights: [],
      transports: [],
      visas: [],
      ziyarahTransport: [],
      services,
      inclusions: inclusionItems.length ? inclusionItems : [{ id: 1, text: `${hotel.name} accommodation in ${city}` }],
      exclusions: exclusionItems.length ? exclusionItems : [{ id: 1, text: 'Flights, meals, transfers, and other services unless listed above' }],
      itinerary,
      hotelCost: hotelSellTotal,
      vendorHotelCost: hotelVendorTotal,
      flightCost: 0,
      vendorFlightCost: 0,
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
      grandTotal,
      dueAmount: Math.max(0, grandTotal - Number(previous?.advanceAmount || 0)),
      actualProfit: grandTotal - vendorTotal - vatAmount - serviceFeeAmount,
      profitMargin: grandTotal > 0 ? ((grandTotal - vendorTotal - vatAmount - serviceFeeAmount) / grandTotal) * 100 : 0,
      perPerson: paxChargeable > 0 ? Math.round(grandTotal / paxChargeable) : 0,
      createdAt: previous?.createdAt || Date.now(),
      updatedAt: Date.now()
    };

    showLoading('Saving vacation package...');
    await dbSave(STORES.packages, packageData);
    STORE.packages = await dbGetAll(STORES.packages);
    hideLoading();
    closeModal('vacationPackageModal');
    renderPackages();
    if (typeof renderDashboard === 'function') renderDashboard();
    if (typeof renderAccounts === 'function') renderAccounts();
    updateSidebarBadges();
    toast(previous ? 'Vacation package updated.' : `Vacation package saved as ${packageData.status}.`);
    if (collectAfterSave && typeof openPaymentModal === 'function') {
      openPaymentModal('customer', Number(customerId), Number(packageData.id));
    }
  } catch (error) {
    hideLoading();
    errorEl.textContent = 'Could not save Vacation package: ' + error.message;
    toast('Vacation package save failed: ' + error.message, 'error');
  }
}

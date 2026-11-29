/* ============================================================
   SINGLE-CITY VACATION PACKAGES
   ============================================================ */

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
  const hint = $('vacationHotelHint');
  if (hint) {
    hint.textContent = matching.length
      ? `${matching.length} hotel suggestion(s) for ${strVal('vacationCity')}, ${strVal('vacationCountry')}.`
      : 'No hotel suggestions for this city yet. Add hotels in Setup → Vacation Hotels.';
  }
  onVacationHotelChange();
}

function getVacationRoomRate(hotel, roomType) {
  return Math.max(0, Number(hotel?.[roomType]) || 0);
}

function onVacationHotelChange() {
  const hotel = getVacationHotel($('vacationHotelId')?.value);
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
  const extra = Math.max(0, Number($('vacationExtraSell')?.value) || 0);
  const vatPercent = Math.max(0, Number($('vacationVatPercent')?.value) || 0);
  const subtotal = nights * rooms * rate + extra;
  const vat = Math.round(subtotal * vatPercent / 100);
  const total = subtotal + vat;
  const estimate = $('vacationPackageEstimate');
  const meta = $('vacationPackageEstimateMeta');
  if (estimate) estimate.textContent = fmt(total);
  if (meta) meta.textContent = `${nights} night(s) · ${rooms} room(s) · Hotel ${fmt(nights * rooms * rate)}${extra ? ` · Extras ${fmt(extra)}` : ''} · VAT ${fmt(vat)}`;
}

async function openVacationPackageModal(packageData = null) {
  if (!isAdmin()) {
    toast('Only an admin can create or edit packages.', 'error');
    return;
  }
  const pkg = packageData && typeof packageData === 'object' ? packageData : null;
  const hotelStay = pkg?.makkahHotels?.[0] || null;
  const room = hotelStay?.rooms?.[0] || null;
  $('vacationPackageEditId').value = pkg?.id || '';
  $('vacationPackageHeading').textContent = pkg ? '✏️ Edit Vacation Package' : '🏖️ Create Vacation Package';
  $('vacationPackageName').value = pkg?.name || '';
  $('vacationCountry').value = pkg?.destinationCountry || hotelStay?.country || '';
  $('vacationCity').value = pkg?.destinationCity || hotelStay?.city || '';
  $('vacationCheckIn').value = pkg?.checkIn || '';
  $('vacationCheckOut').value = pkg?.checkOut || '';
  $('vacationCustomerName').value = pkg?.customerName || '';
  $('vacationCustomerPhone').value = pkg?.customerPhone || '';
  $('vacationPaxAdult').value = pkg?.paxAdult ?? 2;
  $('vacationPaxChild').value = pkg?.paxChild ?? 0;
  $('vacationRoomType').value = room?.type || 'double';
  $('vacationRoomCount').value = hotelStay?.rooms?.length || 1;
  $('vacationSellRate').value = room?.rate || '';
  $('vacationExtraName').value = pkg?.services?.[0]?.name || '';
  $('vacationExtraCost').value = pkg?.services?.[0]?.vendorCost || 0;
  $('vacationExtraSell').value = pkg?.services?.[0]?.price || 0;
  $('vacationNotes').value = pkg?.notes || '';
  $('vacationPackageError').textContent = '';
  $('vacationHotelId').value = '';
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
    $('vacationVendorRate').value = room?.vendorRate ?? getVacationRoomRate(getVacationHotel(hotelStay.hotelId), room?.type || 'double');
    $('vacationSellRate').dataset.masterRate = String($('vacationVendorRate').value || 0);
  }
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

async function saveVacationPackage() {
  if (!isAdmin()) {
    toast('Only an admin can create or edit packages.', 'error');
    return;
  }
  const country = strVal('vacationCountry').trim();
  const city = strVal('vacationCity').trim();
  const customerName = strVal('vacationCustomerName').trim();
  const customerPhone = strVal('vacationCustomerPhone').trim();
  const checkIn = strVal('vacationCheckIn');
  const checkOut = strVal('vacationCheckOut');
  const adult = Math.max(0, parseInt(strVal('vacationPaxAdult'), 10) || 0);
  const child = Math.max(0, parseInt(strVal('vacationPaxChild'), 10) || 0);
  const roomsCount = Math.max(0, parseInt(strVal('vacationRoomCount'), 10) || 0);
  const roomType = strVal('vacationRoomType', 'double');
  const hotel = getVacationHotel($('vacationHotelId').value);
  const vendorRate = getVacationRoomRate(hotel, roomType);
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
  if (vendorRate <= 0) errors.push(`No ${roomType} vendor cost for this hotel. Add the room rate in Vacation Hotels.`);
  if (sellRate <= 0) errors.push('Enter a customer sell price greater than zero.');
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
    let customer = customerPhone
      ? STORE.customers.find(item => String(item.phone || '') === customerPhone)
      : null;
    if (!customer) customer = STORE.customers.find(item => String(item.customerName || '').toLocaleLowerCase() === customerName.toLocaleLowerCase());
    if (customer) {
      customerId = customer.id;
      await dbSave(STORES.customers, {
        ...customer,
        customerName,
        phone: customerPhone || customer.phone || '',
        userId: customer.userId || currentUid,
        updatedAt: Date.now()
      });
    } else {
      customerId = Date.now();
      await dbSave(STORES.customers, {
        id: customerId,
        customerName,
        phone: customerPhone,
        userId: currentUid,
        payments: [],
        createdAt: Date.now()
      });
    }
    STORE.customers = await dbGetAll(STORES.customers);

    const extraName = strVal('vacationExtraName').trim();
    const extraCost = Math.max(0, Number($('vacationExtraCost').value) || 0);
    const extraSell = Math.max(0, Number($('vacationExtraSell').value) || 0);
    const services = extraName ? [{
      id: 1,
      name: extraName,
      priceType: 'per_group',
      price: extraSell,
      vendorCost: extraCost
    }] : [];
    const hotelSellTotal = nights * roomsCount * sellRate;
    const hotelVendorTotal = nights * roomsCount * vendorRate;
    const serviceCost = extraSell;
    const vendorServiceCost = extraCost;
    const subTotal = hotelSellTotal + serviceCost;
    const vatPercent = Math.max(0, Number($('vacationVatPercent').value) || 0);
    const vatAmount = Math.round(subTotal * vatPercent / 100);
    const grandTotal = subTotal + vatAmount;
    const vendorTotal = hotelVendorTotal + vendorServiceCost;
    const paxChargeable = adult + child;
    const name = strVal('vacationPackageName').trim() || `${city} Vacation Package`;
    const refNo = previous?.refNo || await generateQuotationRef();
    const stay = {
      id: 1,
      hotelId: hotel.id,
      vendorId: hotel.vendorId || '',
      vendorName: (STORE.vendors || []).find(vendor => String(vendor.id) === String(hotel.vendorId || ''))?.name || '',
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
      status: previous?.status || 'Draft',
      checkIn,
      checkOut,
      start: checkIn,
      end: checkOut,
      nights,
      days: nights + 1,
      duration: `${nights}N / ${nights + 1}D`,
      paxAdult: adult,
      paxChild: child,
      paxInfant: 0,
      roomSharing: roomType,
      roomCount: roomsCount,
      customerId,
      customerName,
      customerPhone,
      customerPassport: previous?.customerPassport || '',
      customerEmail: previous?.customerEmail || '',
      customerNationality: previous?.customerNationality || '',
      notes: strVal('vacationNotes').trim(),
      makkahHotels: [stay],
      madinahHotels: [],
      hotelStayOrder: ['makkah', 'madinah'],
      flights: [],
      transports: [],
      visas: [],
      ziyarahTransport: [],
      services,
      inclusions: [
        { id: 1, text: `${hotel.name} accommodation in ${city}` },
        ...(extraName ? [{ id: 2, text: extraName }] : [])
      ],
      exclusions: [{ id: 1, text: 'Flights, meals, transfers, and other services unless listed above' }],
      itinerary: [],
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
      serviceFeeAmount: 0,
      markupType: 'percent',
      markupPercent: 0,
      markupValue: 0,
      markupAmount: 0,
      discountAmount: 0,
      advanceAmount: previous?.advanceAmount || 0,
      grandTotal,
      dueAmount: Math.max(0, grandTotal - Number(previous?.advanceAmount || 0)),
      actualProfit: grandTotal - vendorTotal - vatAmount,
      profitMargin: grandTotal > 0 ? ((grandTotal - vendorTotal - vatAmount) / grandTotal) * 100 : 0,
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
    toast(previous ? 'Vacation package updated.' : 'Vacation package saved as Draft.');
  } catch (error) {
    hideLoading();
    errorEl.textContent = 'Could not save Vacation package: ' + error.message;
    toast('Vacation package save failed: ' + error.message, 'error');
  }
}

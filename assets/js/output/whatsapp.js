/* ============================================================
   UMRAH BUILDER — OUTPUT / WHATSAPP
   Share package via WhatsApp (message only / PDF + message)
   ============================================================ */

/* ==================== OPEN SHARE MODAL ==================== */
function sharePackageWhatsApp(id) {
  const p = STORE.packages.find(x => x.id === id);
  if (!p) return;

  $('waPkgId').value = id;
  $('waPkgName').textContent = p.name || 'Untitled Package';
  $('waPhoneInput').value = p.customerPhone || '';
  $('waTemplateSelect').value = 'quotation';
  updateWhatsAppMessagePreview();
  clearAllErrors();
  openModal('whatsappShareModal');
}

/* ==================== BUILD MESSAGE ==================== */
function buildWhatsAppMessage(p) {
  let msg = `*${p.packageKind === 'vacation' ? '🏖️' : '🕋'} ${p.name || (p.packageKind === 'vacation' ? 'Vacation Package' : 'Umrah Package')}*\n`;
  if (p.refNo) msg += `Ref: ${p.refNo}\n`;

  msg += `\n📅 ${p.checkIn || p.start || '—'} → ${p.checkOut || p.end || '—'}\n`;
  msg += `📆 ${p.nights || 0}N / ${p.days || 0}D\n`;
  msg += `👥 ${p.paxAdult || 0}A${p.paxChild ? ' + ' + p.paxChild + 'C' : ''}\n\n`;

  if (p.packageKind === 'vacation') {
    (p.makkahHotels || []).forEach((stay, index) => {
      msg += `🏨 *Stop ${index + 1} · ${stay.city || 'Destination'}:* ${stay.name || '—'} (${stay.rooms?.length || 0} room(s)) · ${stay.checkIn || '—'} → ${stay.checkOut || '—'} · ${stay.country || ''}\n`;
    });
    (p.flights || []).forEach(flight => {
      msg += `✈ *Flight:* ${flight.from || '—'} → ${flight.to || '—'}${flight.airline ? ` · ${flight.airline}` : ''}\n`;
    });
  } else {
    normalizeHotelStayOrder(p.hotelStayOrder).forEach(city => {
      const cityName = city === 'madinah' ? 'Madinah' : 'Makkah';
      const hotels = city === 'madinah' ? p.madinahHotels || [] : p.makkahHotels || [];
      msg += `🕌 *${cityName}:* ${hotels.map(h => `${h.name} (${h.rooms?.length || 0} rooms)`).join(', ') || '—'}\n`;
    });
  }
  msg += '\n';

  const packagePaid = getPackagePaid(p);
  const packageDue = Math.max(0, Number(p.grandTotal || 0) - packagePaid);

  msg += `💰 *Total:* ${fmt(p.grandTotal)}\n`;
  if (packagePaid > 0 || packageDue > 0) {
    msg += `💵 *Paid:* ${fmt(packagePaid)}\n`;
    msg += `⏳ *Due:* ${fmt(packageDue)}\n`;
  }
  if (p.packageKind === 'vacation' && typeof getVacationInstallmentBalances === 'function') {
    const installments = getVacationInstallmentBalances(p).filter(item => item.remaining > 0);
    if (installments.length) {
      msg += `\n📅 *Installments:*\n`;
      installments.forEach(item => {
        msg += `• ${item.label || 'Installment'} · ${item.dueDate || '—'} · ${fmt(item.remaining)}\n`;
      });
    }
  }
  msg += `👤 *Per Person:* ${fmt(p.perPerson)}\n`;
  if (p.validUntil) msg += `⏳ Valid until: ${p.validUntil}\n`;
  msg += `\nধন্যবাদ! 🙏`;
  return msg;
}

function buildWhatsAppTemplateMessage(pkg, template) {
  const name = pkg.customerName || 'Customer';
  const start = pkg.checkIn || pkg.start || '—';
  const due = Math.max(0, Number(pkg.grandTotal || 0) - getPackagePaid(pkg));
  if (template === 'booking') {
    return `আসসালামু আলাইকুম ${name},\n\nআপনার ${pkg.name || 'travel package'} booking confirm করা হয়েছে।\n📅 Travel date: ${start}\n🔖 Reference: ${pkg.refNo || '—'}\n💰 Package total: ${fmt(pkg.grandTotal)}\n\nকোনো তথ্য পরিবর্তন হলে আমাদের জানাবেন। ধন্যবাদ!`;
  }
  if (template === 'payment') {
    return `আসসালামু আলাইকুম ${name},\n\nআপনার ${pkg.name || 'travel package'}-এর বকেয়া পরিমাণ ${fmt(due)}।\n🔖 Reference: ${pkg.refNo || '—'}\n📅 Travel date: ${start}\n\nপেমেন্টের সময়/পদ্ধতি নিশ্চিত করতে আমাদের সঙ্গে যোগাযোগ করুন। ধন্যবাদ!`;
  }
  if (template === 'travel') {
    return `আসসালামু আলাইকুম ${name},\n\nআপনার ${pkg.name || 'travel package'}-এর যাত্রা ${start} তারিখে।\n🔖 Reference: ${pkg.refNo || '—'}\n\nযাত্রার আগে passport, visa ও ticket সঙ্গে রাখুন; airport-এ নির্ধারিত সময়ের আগে পৌঁছান। জরুরি সহায়তার জন্য আমাদের নম্বরে যোগাযোগ করুন। শুভযাত্রা!`;
  }
  return buildWhatsAppMessage(pkg);
}

function updateWhatsAppMessagePreview() {
  const id = Number($('waPkgId')?.value);
  const pkg = (STORE.packages || []).find(item => String(item.id) === String(id));
  const preview = $('waMessagePreview');
  if (!pkg || !preview) return;
  const template = $('waTemplateSelect')?.value || 'quotation';
  preview.value = buildWhatsAppTemplateMessage(pkg, template);
}

/* ==================== NORMALIZE PHONE ==================== */
function normalizeWaPhone(raw) {
  let phone = String(raw || '').replace(/\D/g, '');
  if (!phone) return '';
  if (phone.startsWith('01')) phone = '88' + phone;
  else if (phone.startsWith('1') && phone.length === 10) phone = '880' + phone;
  return phone;
}

/* ==================== SEND MESSAGE ONLY ==================== */
function waJustMessage() {
  const id = parseInt($('waPkgId').value);
  const phoneRaw = $('waPhoneInput').value.trim();

  if (!phoneRaw) {
    setError('waPhoneInput', 'Phone number দিন');
    return;
  }
  const phone = normalizeWaPhone(phoneRaw);
  if (!phone || phone.length < 10) {
    setError('waPhoneInput', 'Valid number দিন');
    return;
  }

  const p = STORE.packages.find(x => x.id === id);
  if (!p) return;

  const msg = $('waMessagePreview')?.value.trim() || buildWhatsAppTemplateMessage(p, $('waTemplateSelect')?.value || 'quotation');
  const url = `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
  window.open(url, '_blank');

  closeModal('whatsappShareModal');
  toast('✅ WhatsApp opened');
}

/* ==================== SEND PDF + MESSAGE ==================== */
async function waWithPDF() {
  const id = parseInt($('waPkgId').value);
  const phoneRaw = $('waPhoneInput').value.trim();

  if (!phoneRaw) {
    setError('waPhoneInput', 'Phone number দিন');
    return;
  }
  const phone = normalizeWaPhone(phoneRaw);
  if (!phone || phone.length < 10) {
    setError('waPhoneInput', 'Valid number দিন');
    return;
  }

  const p = STORE.packages.find(x => x.id === id);
  if (!p) return;

  closeModal('whatsappShareModal');
  showLoading('Generating PDF...');

  try {
    await Promise.all([
      loadExternalLibrary('html2pdf'),
      printQuotation(id)
    ]);
    await new Promise(r => setTimeout(r, 400));

    const el = document.getElementById('umrahPrintArea');
    if (!el) throw new Error('Quotation not ready');

    const fn = `${(p.name || 'Umrah').replace(/[^a-z0-9]/gi, '_')}_${(p.customerName || 'Customer').replace(/[^a-z0-9]/gi, '_')}.pdf`;

    const pdfBlob = await html2pdf().set({
      margin: [5, 5, 5, 5],
      filename: fn,
      image: { type: 'jpeg', quality: .95 },
      html2canvas: { scale: 2, useCORS: true },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'legacy'], avoid: ['tr', '.pdf-header', '.pdf-footer'] }
    }).from(el).outputPdf('blob');

    /* Download PDF */
    const downloadUrl = URL.createObjectURL(pdfBlob);
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = fn;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(downloadUrl), 5000);

    /* Remove quotation modal */
    document.getElementById('invoiceModal')?.remove();
    hideLoading();

    /* Try Web Share API (mobile) */
    let shared = false;
    try {
      const file = new File([pdfBlob], fn, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: p.name || 'Umrah Package',
          text: $('waMessagePreview')?.value.trim() || buildWhatsAppTemplateMessage(p, $('waTemplateSelect')?.value || 'quotation')
        });
        shared = true;
        toast('✅ WhatsApp-এ PDF শেয়ার হয়েছে');
      }
    } catch (e) {
      console.warn('Web Share failed:', e);
    }

    /* Fallback: open WhatsApp with message + file name hint */
    if (!shared) {
      const msg = ($('waMessagePreview')?.value.trim()
        || buildWhatsAppTemplateMessage(p, $('waTemplateSelect')?.value || 'quotation')) + `\n\n📄 PDF: ${fn}`;
      const url = `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
      window.open(url, '_blank');
      toast('✅ PDF downloaded — WhatsApp এ attach করুন', 'info');
    }
  } catch (e) {
    hideLoading();
    document.getElementById('invoiceModal')?.remove();
    toast('PDF failed: ' + e.message, 'error');
  }
}

/* ==================== ALIAS ==================== */
function shareWhatsApp(id) {
  return sharePackageWhatsApp(id);
}
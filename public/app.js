const state = {
  assets: [],
  editingId: null,
  scannerStream: null,
  scannerInterval: null,
  barcodeDetector: null
};

const rupiah = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0
});

const el = id => document.getElementById(id);

/* ============================================================
   Helpers
   ============================================================ */

function isMobile() {
  return window.innerWidth <= 720;
}

function showToast(message) {
  const toast = el('toast');
  toast.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2600);
}

let selectedCsvText = '';

function downloadBlob(content, filename, contentType) {
  const blob = new Blob([content], { type: contentType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.message || 'Terjadi kesalahan pada server.');
  }
  return payload;
}

function conditionBadge(condition) {
  const c = condition || '-';
  let cls = 'badge';
  if (['Rusak Ringan', 'Perlu Verifikasi'].includes(c)) cls += ' bad';
  if (['Rusak Berat', 'Hilang'].includes(c)) cls += ' danger';
  return `<span class="${cls}">${escapeHtml(c)}</span>`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

/* ============================================================
   Mobile Sidebar
   ============================================================ */

function openSidebar() {
  const sidebar = el('sidebar');
  const overlay = el('sidebarOverlay');
  sidebar.classList.add('open');
  overlay.classList.add('active');
  overlay.style.display = 'block';
  document.body.style.overflow = 'hidden';
}

function closeSidebar() {
  const sidebar = el('sidebar');
  const overlay = el('sidebarOverlay');
  sidebar.classList.remove('open');
  overlay.classList.remove('active');
  document.body.style.overflow = '';
  setTimeout(() => {
    if (!overlay.classList.contains('active')) {
      overlay.style.display = '';
    }
  }, 300);
}

/* ============================================================
   Form
   ============================================================ */

function getAssetFormPayload() {
  return {
    asset_code: el('assetCode').value,
    register_number: el('registerNumber').value,
    name: el('assetName').value,
    category: el('category').value,
    brand_model: el('brandModel').value,
    acquisition_date: el('acquisitionDate').value,
    acquisition_value: el('acquisitionValue').value,
    source: el('source').value,
    opd: el('opd').value,
    location: el('location').value,
    room: el('room').value,
    responsible_person: el('responsiblePerson').value,
    condition: el('condition').value,
    status: el('status').value,
    photo_url: el('photoUrl').value,
    notes: el('notes').value
  };
}

function setAssetForm(asset) {
  state.editingId = asset.id;
  el('assetId').value = asset.id;
  el('assetCode').value = asset.asset_code || '';
  el('registerNumber').value = asset.register_number || '';
  el('assetName').value = asset.name || '';
  el('category').value = asset.category || '';
  el('brandModel').value = asset.brand_model || '';
  el('acquisitionDate').value = asset.acquisition_date || '';
  el('acquisitionValue').value = asset.acquisition_value || '';
  el('source').value = asset.source || '';
  el('opd').value = asset.opd || '';
  el('location').value = asset.location || '';
  el('room').value = asset.room || '';
  el('responsiblePerson').value = asset.responsible_person || '';
  el('condition').value = asset.condition || 'Baik';
  el('status').value = asset.status || 'Digunakan';
  el('photoUrl').value = asset.photo_url || '';
  el('notes').value = asset.notes || '';
  el('formTitle').textContent = `Edit Aset: ${asset.name}`;
  activateSection('asset-section');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function resetAssetForm() {
  state.editingId = null;
  el('assetForm').reset();
  el('assetId').value = '';
  el('formTitle').textContent = 'Tambah Aset';
}

/* ============================================================
   Dashboard
   ============================================================ */

async function loadDashboard() {
  const payload = await api('/api/dashboard');
  el('totalAssets').textContent = payload.total;
  el('totalValue').textContent = rupiah.format(payload.totalValue || 0);

  const good = payload.byCondition.find(item => item.condition === 'Baik')?.total || 0;
  const bad = payload.byCondition
    .filter(item => item.condition !== 'Baik')
    .reduce((sum, item) => sum + item.total, 0);

  el('goodAssets').textContent = good;
  el('badAssets').textContent = bad;

  const max = Math.max(...payload.byCondition.map(item => item.total), 1);
  el('conditionBreakdown').innerHTML = payload.byCondition.length
    ? payload.byCondition.map(item => `
      <div class="breakdown-row">
        <strong>${escapeHtml(item.condition || '-')}</strong>
        <div class="bar"><span style="width:${Math.round((item.total / max) * 100)}%"></span></div>
        <span>${item.total}</span>
      </div>
    `).join('')
    : '<p class="empty">Belum ada data.</p>';

  el('recentAssets').innerHTML = payload.recent.length
    ? payload.recent.map(asset => `
      <div class="recent-item">
        <strong>${escapeHtml(asset.name)}</strong>
        <span>${escapeHtml(asset.barcode_value)} • ${escapeHtml(asset.opd)} • ${escapeHtml(asset.location)}</span>
      </div>
    `).join('')
    : '<p class="empty">Belum ada data aset.</p>';
}

/* ============================================================
   Assets
   ============================================================ */

async function loadAssets() {
  const params = new URLSearchParams();
  const search = el('searchInput').value.trim();
  const condition = el('conditionFilter').value;
  const status = el('statusFilter').value;

  if (search) params.set('search', search);
  if (condition) params.set('condition', condition);
  if (status) params.set('status', status);

  const payload = await api(`/api/assets?${params.toString()}`);
  state.assets = payload.data;
  renderAssets();
  renderMobileAssets();
  renderLabels();
}

function renderAssets() {
  const tbody = el('assetTableBody');
  if (!state.assets.length) {
    tbody.innerHTML = '<tr><td colspan="6">Tidak ada data aset.</td></tr>';
    return;
  }

  tbody.innerHTML = state.assets.map(asset => `
    <tr>
      <td><strong>${escapeHtml(asset.barcode_value)}</strong><br><small>${escapeHtml(asset.asset_code)}</small></td>
      <td>${escapeHtml(asset.name)}<br><small>${escapeHtml(asset.category || '-')} ${asset.brand_model ? `• ${escapeHtml(asset.brand_model)}` : ''}</small></td>
      <td>${escapeHtml(asset.opd)}</td>
      <td>${escapeHtml(asset.location)}<br><small>${escapeHtml(asset.room || '')}</small></td>
      <td>${conditionBadge(asset.condition)}<br><small>${escapeHtml(asset.status)}</small></td>
      <td>
        <div class="table-actions">
          <button class="btn secondary small" onclick="identifyAsset('${escapeHtml(asset.barcode_value)}')">Detail</button>
          <button class="btn secondary small" onclick="editAsset(${asset.id})">Edit</button>
          <button class="btn danger small" onclick="deleteAsset(${asset.id})">Hapus</button>
        </div>
      </td>
    </tr>
  `).join('');
}

function renderMobileAssets() {
  const container = el('mobileAssetCards');
  if (!container) return;

  if (!state.assets.length) {
    container.innerHTML = '<p style="text-align:center;color:var(--muted);padding:20px;">Tidak ada data aset.</p>';
    return;
  }

  container.innerHTML = state.assets.map(asset => `
    <div class="mobile-asset-card">
      <div class="mobile-asset-card-header">
        <h4>${escapeHtml(asset.name)}</h4>
        ${conditionBadge(asset.condition)}
      </div>
      <div class="mobile-asset-card-body">
        <div class="mobile-asset-card-row">
          <span class="label">Barcode</span>
          <span class="value">${escapeHtml(asset.barcode_value)}</span>
        </div>
        <div class="mobile-asset-card-row">
          <span class="label">Kode Barang</span>
          <span class="value">${escapeHtml(asset.asset_code)}</span>
        </div>
        <div class="mobile-asset-card-row">
          <span class="label">OPD</span>
          <span class="value">${escapeHtml(asset.opd)}</span>
        </div>
        <div class="mobile-asset-card-row">
          <span class="label">Lokasi</span>
          <span class="value">${escapeHtml(asset.location)}${asset.room ? `, ${escapeHtml(asset.room)}` : ''}</span>
        </div>
        <div class="mobile-asset-card-row">
          <span class="label">Status</span>
          <span class="value">${escapeHtml(asset.status)}</span>
        </div>
      </div>
      <div class="mobile-asset-card-actions">
        <button class="btn secondary small" onclick="identifyAsset('${escapeHtml(asset.barcode_value)}')">Detail</button>
        <button class="btn secondary small" onclick="editAsset(${asset.id})">Edit</button>
        <button class="btn danger small" onclick="deleteAsset(${asset.id})">Hapus</button>
      </div>
    </div>
  `).join('');
}

/* ============================================================
   Labels
   ============================================================ */

function generateQrCodeSvg(text, size = 3) {
  if (!window.qrcode) return '';
  try {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    return qr.createSvgTag(size, 0);
  } catch (error) {
    console.error('Gagal generate QR Code:', error);
    return '';
  }
}

function renderLabels() {
  const container = el('labelContainer');
  if (!state.assets.length) {
    container.innerHTML = '<p>Tidak ada aset untuk dicetak.</p>';
    return;
  }

  const selectEl = el('labelFormatSelect');
  const format = selectEl ? selectEl.value : 'both';

  container.innerHTML = state.assets.map(asset => {
    const scanUrl = `${window.location.origin}/?scan=${encodeURIComponent(asset.barcode_value)}`;
    const qrCodeSvg = (format === 'qrcode' || format === 'both') ? generateQrCodeSvg(scanUrl) : '';

    let visualsHtml = '';
    if (format === 'both') {
      visualsHtml = `
        <div class="label-visuals both">
          <div class="barcode-area">
            <svg class="barcode-svg" data-code="${escapeHtml(asset.barcode_value)}"></svg>
            <p class="barcode-text"><strong>${escapeHtml(asset.barcode_value)}</strong></p>
          </div>
          <div class="qrcode-area" title="${escapeHtml(scanUrl)}">
            ${qrCodeSvg}
          </div>
        </div>
      `;
    } else if (format === 'qrcode') {
      visualsHtml = `
        <div class="label-visuals qrcode-only">
          <div class="qrcode-area" title="${escapeHtml(scanUrl)}">
            ${qrCodeSvg}
          </div>
          <p class="barcode-text"><strong>${escapeHtml(asset.barcode_value)}</strong></p>
        </div>
      `;
    } else {
      // barcode only
      visualsHtml = `
        <div class="label-visuals barcode-only">
          <svg class="barcode-svg" data-code="${escapeHtml(asset.barcode_value)}"></svg>
          <p class="barcode-text"><strong>${escapeHtml(asset.barcode_value)}</strong></p>
        </div>
      `;
    }

    return `
      <div class="asset-label">
        <h3>${escapeHtml(asset.name)}</h3>
        <p>${escapeHtml(asset.opd)} • ${escapeHtml(asset.location)}</p>
        <p>Kode Barang: ${escapeHtml(asset.asset_code)} | Register: ${escapeHtml(asset.register_number || '-')}</p>
        ${visualsHtml}
      </div>
    `;
  }).join('');

  if (format === 'both' || format === 'barcode') {
    drawBarcodes();
  }
}

function drawBarcodes() {
  if (!window.JsBarcode) return;
  document.querySelectorAll('.barcode-svg').forEach(svg => {
    const code = svg.getAttribute('data-code');
    try {
      JsBarcode(svg, code, {
        format: 'CODE128',
        displayValue: false,
        height: 52,
        margin: 2
      });
    } catch (error) {
      svg.outerHTML = `<p>${escapeHtml(code)}</p>`;
    }
  });
}

/* ============================================================
   Asset Detail
   ============================================================ */

function renderAssetDetail(asset) {
  return `
    <div class="asset-detail">
      <h2>${escapeHtml(asset.name)}</h2>
      <div class="detail-grid">
        <span>Barcode</span><strong>${escapeHtml(asset.barcode_value)}</strong>
        <span>Kode Barang</span><strong>${escapeHtml(asset.asset_code)}</strong>
        <span>No. Register</span><strong>${escapeHtml(asset.register_number || '-')}</strong>
        <span>Kategori</span><strong>${escapeHtml(asset.category || '-')}</strong>
        <span>Merek/Model</span><strong>${escapeHtml(asset.brand_model || '-')}</strong>
        <span>OPD/Unit</span><strong>${escapeHtml(asset.opd)}</strong>
        <span>Lokasi</span><strong>${escapeHtml(asset.location)} ${asset.room ? `, ${escapeHtml(asset.room)}` : ''}</strong>
        <span>Penanggung Jawab</span><strong>${escapeHtml(asset.responsible_person || '-')}</strong>
        <span>Kondisi</span><strong>${escapeHtml(asset.condition)}</strong>
        <span>Status</span><strong>${escapeHtml(asset.status)}</strong>
        <span>Nilai Perolehan</span><strong>${rupiah.format(asset.acquisition_value || 0)}</strong>
        <span>Tanggal Perolehan</span><strong>${escapeHtml(asset.acquisition_date || '-')}</strong>
        <span>Sumber</span><strong>${escapeHtml(asset.source || '-')}</strong>
        <span>Catatan</span><strong>${escapeHtml(asset.notes || '-')}</strong>
      </div>
    </div>
  `;
}

/* ============================================================
   Actions
   ============================================================ */

async function identifyAsset(barcodeValue) {
  try {
    const payload = await api(`/api/assets/${encodeURIComponent(barcodeValue)}`);
    el('scanResult').innerHTML = renderAssetDetail(payload.data);
    activateSection('scan-section');
  } catch (error) {
    el('scanResult').innerHTML = `<div class="asset-detail empty">${escapeHtml(error.message)}</div>`;
    activateSection('scan-section');
  }
}

async function editAsset(id) {
  const asset = state.assets.find(item => item.id === id) || (await api(`/api/assets/${id}`)).data;
  setAssetForm(asset);
}

async function deleteAsset(id) {
  const asset = state.assets.find(item => item.id === id);
  const ok = confirm(`Hapus aset "${asset?.name || id}"? Tindakan ini hanya untuk prototipe. Pada sistem resmi, penghapusan aset harus melalui workflow usulan dan persetujuan.`);
  if (!ok) return;

  try {
    await api(`/api/assets/${id}`, { method: 'DELETE' });
    showToast('Aset berhasil dihapus.');
    await refreshAll();
  } catch (error) {
    showToast(error.message);
  }
}

async function saveAsset(event) {
  event.preventDefault();
  const payload = getAssetFormPayload();
  const id = state.editingId;

  try {
    if (id) {
      await api(`/api/assets/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      showToast('Aset berhasil diperbarui.');
    } else {
      const created = await api('/api/assets', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      showToast(`Aset berhasil disimpan: ${created.data.barcode_value}`);
    }
    resetAssetForm();
    await refreshAll();
  } catch (error) {
    showToast(error.message);
  }
}

function downloadExcelTemplate() {
  window.location.href = '/api/assets/template-xlsx';
}

function downloadCsvTemplate() {
  const headers = [
    'kode_barang', 'nomor_register', 'nama_aset', 'kategori', 'merek_model',
    'tanggal_perolehan', 'nilai_perolehan', 'sumber_perolehan',
    'opd_unit', 'lokasi', 'ruangan', 'penanggung_jawab',
    'kondisi', 'status_penggunaan', 'url_foto', 'catatan'
  ];
  const example = [
    '02.06.01.01.001', 'REG-001', 'Laptop Inventaris Sekretariat', 'Peralatan dan Mesin', 'Lenovo ThinkPad',
    '2025-03-12', '14500000', 'APBD',
    'Sekretariat Daerah', 'Kantor Bupati', 'Subbag Umum', 'Pengurus Barang',
    'Baik', 'Digunakan', '', 'Contoh catatan'
  ];
  const csvContent = [
    headers.join(','),
    example.map(val => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('\n') || str.includes('"')) {
        return `"${str.replaceAll('"', '""')}"`;
      }
      return str;
    }).join(',')
  ].join('\r\n');
  
  downloadBlob(csvContent, 'boli_bmd_template_aset.csv', 'text/csv;charset=utf-8;');
}

function exportExcel() {
  window.location.href = '/api/assets/export-xlsx';
}

function exportCsv() {
  if (!state.assets.length) {
    showToast('Tidak ada data aset untuk diekspor.');
    return;
  }
  
  const headers = [
    'kode_barang', 'nomor_register', 'nama_aset', 'kategori', 'merek_model',
    'tanggal_perolehan', 'nilai_perolehan', 'sumber_perolehan',
    'opd_unit', 'lokasi', 'ruangan', 'penanggung_jawab',
    'kondisi', 'status_penggunaan', 'url_foto', 'catatan'
  ];

  const escapeCsv = (val) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('\n') || str.includes('"')) {
      return `"${str.replaceAll('"', '""')}"`;
    }
    return str;
  };

  const csvRows = [];
  csvRows.push(headers.join(','));

  state.assets.forEach(a => {
    const row = [
      a.asset_code, a.register_number, a.name, a.category, a.brand_model,
      a.acquisition_date, a.acquisition_value, a.source,
      a.opd, a.location, a.room, a.responsible_person,
      a.condition, a.status, a.photo_url, a.notes
    ];
    csvRows.push(row.map(escapeCsv).join(','));
  });

  const csvContent = csvRows.join('\r\n');
  downloadBlob(csvContent, `boli_bmd_export_${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8;');
}

async function processImport() {
  if (!selectedCsvText) return;
  const processBtn = el('processImportBtn');
  processBtn.disabled = true;
  processBtn.textContent = 'Memproses...';
  
  try {
    const response = await api('/api/assets/import-csv', {
      method: 'POST',
      body: JSON.stringify({ csvText: selectedCsvText })
    });
    
    showToast(`Berhasil mengimpor ${response.importedCount} aset.`);
    if (response.errorCount > 0) {
      alert(`Impor selesai dengan beberapa masalah:\n\n` + response.errors.join('\n'));
    }
    
    el('importFileInput').value = '';
    el('importFileName').textContent = 'Belum ada file dipilih';
    processBtn.style.display = 'none';
    selectedCsvText = '';
    
    await refreshAll();
  } catch (err) {
    showToast(err.message);
  } finally {
    processBtn.disabled = false;
    processBtn.textContent = 'Proses Impor';
  }
}

/* ============================================================
   Navigation
   ============================================================ */

function activateSection(sectionId) {
  // Page sections
  document.querySelectorAll('.page-section').forEach(section => {
    section.classList.toggle('active-section', section.id === sectionId);
  });

  // Sidebar nav items
  document.querySelectorAll('.sidebar .nav-item').forEach(button => {
    button.classList.toggle('active', button.dataset.target === sectionId);
  });

  // Bottom nav items
  document.querySelectorAll('.bottom-nav-item').forEach(button => {
    button.classList.toggle('active', button.dataset.target === sectionId);
  });

  // Close mobile sidebar if open
  closeSidebar();

  if (sectionId === 'label-section') {
    renderLabels();
  }

  // Scroll to top on section change
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ============================================================
   Scanner
   ============================================================ */

async function startScanner() {
  if (!('mediaDevices' in navigator)) {
    showToast('Browser tidak mendukung akses kamera. Gunakan input manual.');
    return;
  }

  if (!('BarcodeDetector' in window)) {
    showToast('BarcodeDetector tidak didukung browser ini. Gunakan Chrome/Edge terbaru atau input manual.');
    return;
  }

  try {
    state.barcodeDetector = new BarcodeDetector({ formats: ['code_128', 'qr_code', 'ean_13', 'code_39'] });
    state.scannerStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const video = el('scannerVideo');
    video.srcObject = state.scannerStream;
    await video.play();

    state.scannerInterval = setInterval(async () => {
      try {
        const codes = await state.barcodeDetector.detect(video);
        if (codes.length) {
          const value = codes[0].rawValue;
          stopScanner();
          showToast(`Barcode terbaca: ${value}`);
          await identifyAsset(value);
        }
      } catch (error) {
        console.warn(error);
      }
    }, 700);
  } catch (error) {
    showToast('Kamera tidak bisa dibuka. Periksa izin kamera browser.');
  }
}

function stopScanner() {
  if (state.scannerInterval) {
    clearInterval(state.scannerInterval);
    state.scannerInterval = null;
  }

  if (state.scannerStream) {
    state.scannerStream.getTracks().forEach(track => track.stop());
    state.scannerStream = null;
  }

  const video = el('scannerVideo');
  video.pause();
  video.srcObject = null;
}

/* ============================================================
   Refresh & Events
   ============================================================ */

async function refreshAll() {
  await loadDashboard();
  await loadAssets();
}

function bindEvents() {
  // Sidebar nav
  document.querySelectorAll('.sidebar .nav-item').forEach(button => {
    button.addEventListener('click', () => activateSection(button.dataset.target));
  });

  // Bottom nav
  document.querySelectorAll('.bottom-nav-item').forEach(button => {
    button.addEventListener('click', () => activateSection(button.dataset.target));
  });

  // Hamburger menu
  const hamburgerBtn = el('hamburgerBtn');
  if (hamburgerBtn) {
    hamburgerBtn.addEventListener('click', () => {
      const sidebar = el('sidebar');
      if (sidebar.classList.contains('open')) {
        closeSidebar();
      } else {
        openSidebar();
      }
    });
  }

  // Sidebar overlay close
  const overlay = el('sidebarOverlay');
  if (overlay) {
    overlay.addEventListener('click', closeSidebar);
  }

  // Close sidebar on swipe left
  let touchStartX = 0;
  const sidebar = el('sidebar');
  if (sidebar) {
    sidebar.addEventListener('touchstart', e => {
      touchStartX = e.touches[0].clientX;
    }, { passive: true });

    sidebar.addEventListener('touchend', e => {
      const touchEndX = e.changedTouches[0].clientX;
      const diff = touchStartX - touchEndX;
      if (diff > 60) {
        closeSidebar();
      }
    }, { passive: true });
  }

  // Form events
  el('assetForm').addEventListener('submit', saveAsset);
  el('resetFormBtn').addEventListener('click', resetAssetForm);
  el('refreshBtn').addEventListener('click', refreshAll);

  // Search & filter with debounce for mobile
  let searchTimeout;
  el('searchInput').addEventListener('input', () => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      loadAssets().catch(error => showToast(error.message));
    }, 300);
  });

  el('conditionFilter').addEventListener('change', () => loadAssets().catch(error => showToast(error.message)));
  el('statusFilter').addEventListener('change', () => loadAssets().catch(error => showToast(error.message)));

  // Manual scan
  el('manualScanBtn').addEventListener('click', () => {
    const value = el('manualBarcode').value.trim();
    if (!value) return showToast('Masukkan kode barcode terlebih dahulu.');
    identifyAsset(value);
  });

  // Allow Enter key in manual barcode input
  el('manualBarcode').addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      el('manualScanBtn').click();
    }
  });

  // Scanner
  el('startScanBtn').addEventListener('click', startScanner);
  el('stopScanBtn').addEventListener('click', stopScanner);
  el('printLabelsBtn').addEventListener('click', () => window.print());

  // Label format change
  const labelFormatSelect = el('labelFormatSelect');
  if (labelFormatSelect) {
    labelFormatSelect.addEventListener('change', renderLabels);
  }

  // Excel / CSV Events
  el('downloadExcelTemplateBtn').addEventListener('click', downloadExcelTemplate);
  el('downloadCsvTemplateBtn').addEventListener('click', downloadCsvTemplate);
  el('exportExcelBtn').addEventListener('click', exportExcel);
  el('exportCsvBtn').addEventListener('click', exportCsv);
  el('processImportBtn').addEventListener('click', processImport);
  el('importFileInput').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    el('importFileName').textContent = file.name;
    const nameLower = file.name.toLowerCase();
    
    if (nameLower.endsWith('.csv')) {
      const reader = new FileReader();
      reader.onload = function(evt) {
        selectedCsvText = evt.target.result;
        el('processImportBtn').style.display = 'inline-flex';
      };
      reader.readAsText(file);
    } else if (nameLower.endsWith('.xlsx') || nameLower.endsWith('.xls')) {
      const reader = new FileReader();
      reader.onload = function(evt) {
        try {
          const data = new Uint8Array(evt.target.result);
          const workbook = XLSX.read(data, { type: 'array' });
          const firstSheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[firstSheetName];
          selectedCsvText = XLSX.utils.sheet_to_csv(worksheet);
          el('processImportBtn').style.display = 'inline-flex';
        } catch (err) {
          showToast('Gagal membaca file Excel. Pastikan formatnya benar.');
          console.error(err);
        }
      };
      reader.readAsArrayBuffer(file);
    } else {
      showToast('Format file tidak didukung. Harap pilih file .csv atau .xlsx/.xls');
      el('importFileInput').value = '';
      el('importFileName').textContent = 'Belum ada file dipilih';
      el('processImportBtn').style.display = 'none';
      selectedCsvText = '';
    }
  });

  // Handle back button / escape to close sidebar
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeSidebar();
    }
  });
}

window.editAsset = editAsset;
window.deleteAsset = deleteAsset;
window.identifyAsset = identifyAsset;

async function checkUrlParams() {
  const params = new URLSearchParams(window.location.search);
  const scanCode = params.get('scan');
  if (scanCode) {
    showToast(`Mencari aset: ${scanCode}`);
    await identifyAsset(scanCode);
    const cleanUrl = window.location.protocol + "//" + window.location.host + window.location.pathname;
    window.history.replaceState({ path: cleanUrl }, '', cleanUrl);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  bindEvents();
  try {
    await refreshAll();
    await checkUrlParams();
  } catch (error) {
    showToast(error.message);
  }
});

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { URL } = require('url');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'inventory.json');

function now() {
  return new Date().toISOString();
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function seedDatabase() {
  const seedDate = now();
  return {
    lastAssetId: 2,
    lastScanLogId: 0,
    assets: [
      {
        id: 1,
        barcode_value: 'ASET-2026-000001',
        asset_code: '02.06.01.01.001',
        register_number: 'REG-001',
        name: 'Laptop Inventaris Sekretariat',
        category: 'Peralatan dan Mesin',
        brand_model: 'Lenovo ThinkPad',
        acquisition_date: '2025-03-12',
        acquisition_value: 14500000,
        source: 'APBD',
        opd: 'Sekretariat Daerah',
        location: 'Kantor Bupati',
        room: 'Subbag Umum',
        responsible_person: 'Pengurus Barang',
        condition: 'Baik',
        status: 'Digunakan',
        notes: 'Contoh data awal.',
        photo_url: '',
        created_at: seedDate,
        updated_at: seedDate
      },
      {
        id: 2,
        barcode_value: 'ASET-2026-000002',
        asset_code: '02.02.01.04.003',
        register_number: 'REG-002',
        name: 'Printer Pelayanan Publik',
        category: 'Peralatan dan Mesin',
        brand_model: 'Epson L3210',
        acquisition_date: '2024-11-01',
        acquisition_value: 2800000,
        source: 'APBD',
        opd: 'Dinas Pelayanan Terpadu',
        location: 'Mall Pelayanan Publik',
        room: 'Loket 1',
        responsible_person: 'Admin Loket',
        condition: 'Rusak Ringan',
        status: 'Digunakan',
        notes: 'Perlu servis ringan.',
        photo_url: '',
        created_at: seedDate,
        updated_at: seedDate
      }
    ],
    scanLogs: []
  };
}

function initDb() {
  ensureDir(DATA_DIR);
  if (!fs.existsSync(DB_PATH)) {
    writeDb(seedDatabase());
  }
}

function readDb() {
  initDb();
  const raw = fs.readFileSync(DB_PATH, 'utf8');
  const db = JSON.parse(raw);
  db.assets = Array.isArray(db.assets) ? db.assets : [];
  db.scanLogs = Array.isArray(db.scanLogs) ? db.scanLogs : [];
  db.lastAssetId = Number(db.lastAssetId || db.assets.reduce((max, item) => Math.max(max, Number(item.id || 0)), 0));
  db.lastScanLogId = Number(db.lastScanLogId || db.scanLogs.reduce((max, item) => Math.max(max, Number(item.id || 0)), 0));
  return db;
}

function writeDb(db) {
  ensureDir(DATA_DIR);
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2));
  fs.renameSync(tmpPath, DB_PATH);
}

function generateBarcodeValue() {
  const year = new Date().getFullYear();
  const random = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ASET-${year}-${random}`;
}

function normalizeCurrency(value) {
  if (value === undefined || value === null || value === '') return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function required(value) {
  return value !== undefined && value !== null && String(value).trim() !== '';
}

function sanitizeAssetPayload(body, existing = {}) {
  return {
    barcode_value: existing.barcode_value,
    asset_code: String(body.asset_code || '').trim(),
    register_number: String(body.register_number || '').trim(),
    name: String(body.name || '').trim(),
    category: String(body.category || '').trim(),
    brand_model: String(body.brand_model || '').trim(),
    acquisition_date: String(body.acquisition_date || '').trim(),
    acquisition_value: normalizeCurrency(body.acquisition_value),
    source: String(body.source || '').trim(),
    opd: String(body.opd || '').trim(),
    location: String(body.location || '').trim(),
    room: String(body.room || '').trim(),
    responsible_person: String(body.responsible_person || '').trim(),
    condition: String(body.condition || 'Baik').trim(),
    status: String(body.status || 'Digunakan').trim(),
    notes: String(body.notes || '').trim(),
    photo_url: String(body.photo_url || '').trim()
  };
}

function validateAsset(body) {
  if (!required(body.asset_code)) return 'Kode barang wajib diisi.';
  if (!required(body.name)) return 'Nama aset wajib diisi.';
  if (!required(body.opd)) return 'OPD/unit wajib diisi.';
  if (!required(body.location)) return 'Lokasi wajib diisi.';
  return null;
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(body);
}

function sendError(res, statusCode, message) {
  sendJson(res, statusCode, { message });
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => {
      data += chunk;
      if (data.length > 2 * 1024 * 1024) {
        reject(new Error('Ukuran request terlalu besar.'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch (error) {
        reject(new Error('Format JSON tidak valid.'));
      }
    });
    req.on('error', reject);
  });
}

function textIncludes(value, keyword) {
  return String(value || '').toLowerCase().includes(keyword.toLowerCase());
}

function searchAssets(assets, query) {
  const search = String(query.search || '').trim();
  const condition = String(query.condition || '').trim();
  const status = String(query.status || '').trim();
  const opd = String(query.opd || '').trim();

  return assets.filter(asset => {
    if (condition && asset.condition !== condition) return false;
    if (status && asset.status !== status) return false;
    if (opd && !textIncludes(asset.opd, opd)) return false;
    if (!search) return true;

    return [
      asset.barcode_value,
      asset.asset_code,
      asset.register_number,
      asset.name,
      asset.category,
      asset.brand_model,
      asset.opd,
      asset.location,
      asset.room,
      asset.responsible_person
    ].some(value => textIncludes(value, search));
  }).sort((a, b) => Number(b.id) - Number(a.id));
}

function groupCount(rows, key) {
  const map = new Map();
  for (const row of rows) {
    const value = row[key] || '-';
    map.set(value, (map.get(value) || 0) + 1);
  }
  return [...map.entries()]
    .map(([value, total]) => ({ [key]: value, total }))
    .sort((a, b) => b.total - a.total);
}

function parseCsv(text) {
  const lines = [];
  let row = [];
  let inQuotes = false;
  let currentVal = '';

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        currentVal += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      row.push(currentVal);
      currentVal = '';
    } else if ((char === '\r' || char === '\n') && !inQuotes) {
      if (char === '\r' && nextChar === '\n') {
        i++;
      }
      row.push(currentVal);
      lines.push(row);
      row = [];
      currentVal = '';
    } else {
      currentVal += char;
    }
  }
  if (row.length > 0 || currentVal !== '') {
    row.push(currentVal);
    lines.push(row);
  }
  return lines;
}

const CSV_FIELD_MAP = {
  'kode_barang': 'asset_code',
  'kode barang': 'asset_code',
  'nomor_register': 'register_number',
  'nomor register': 'register_number',
  'no register': 'register_number',
  'nama_aset': 'name',
  'nama aset': 'name',
  'nama': 'name',
  'kategori': 'category',
  'merek_model': 'brand_model',
  'merek/model': 'brand_model',
  'merek': 'brand_model',
  'tanggal_perolehan': 'acquisition_date',
  'tanggal perolehan': 'acquisition_date',
  'nilai_perolehan': 'acquisition_value',
  'nilai perolehan': 'acquisition_value',
  'harga': 'acquisition_value',
  'sumber_perolehan': 'source',
  'sumber perolehan': 'source',
  'sumber': 'source',
  'opd_unit': 'opd',
  'opd / unit': 'opd',
  'opd': 'opd',
  'lokasi': 'location',
  'ruangan': 'room',
  'ruang': 'room',
  'penanggung_jawab': 'responsible_person',
  'penanggung jawab': 'responsible_person',
  'kondisi': 'condition',
  'status_penggunaan': 'status',
  'status penggunaan': 'status',
  'status': 'status',
  'url_foto': 'photo_url',
  'url foto': 'photo_url',
  'catatan': 'notes'
};

async function handleApi(req, res, url) {
  const method = req.method || 'GET';
  const pathname = url.pathname;

  if (method === 'OPTIONS') {
    return sendJson(res, 204, {});
  }

  if (pathname === '/api/health' && method === 'GET') {
    return sendJson(res, 200, { status: 'ok', time: now(), database: 'local-json' });
  }

  if (pathname === '/api/dashboard' && method === 'GET') {
    const db = readDb();
    const total = db.assets.length;
    const totalValue = db.assets.reduce((sum, item) => sum + normalizeCurrency(item.acquisition_value), 0);
    const byCondition = groupCount(db.assets, 'condition');
    const byStatus = groupCount(db.assets, 'status');
    const recent = [...db.assets].sort((a, b) => Number(b.id) - Number(a.id)).slice(0, 5);
    return sendJson(res, 200, { total, totalValue, byCondition, byStatus, recent });
  }

  if (pathname === '/api/assets' && method === 'GET') {
    const db = readDb();
    const data = searchAssets(db.assets, Object.fromEntries(url.searchParams.entries()));
    return sendJson(res, 200, { data });
  }

  if (pathname === '/api/assets' && method === 'POST') {
    const body = await readRequestBody(req);
    const validationError = validateAsset(body);
    if (validationError) return sendError(res, 400, validationError);

    const db = readDb();
    let barcodeValue = required(body.barcode_value) ? String(body.barcode_value).trim() : generateBarcodeValue();
    while (db.assets.some(asset => asset.barcode_value === barcodeValue)) {
      barcodeValue = generateBarcodeValue();
    }

    db.lastAssetId += 1;
    const timestamp = now();
    const asset = {
      id: db.lastAssetId,
      ...sanitizeAssetPayload(body, { barcode_value: barcodeValue }),
      barcode_value: barcodeValue,
      created_at: timestamp,
      updated_at: timestamp
    };

    db.assets.push(asset);
    writeDb(db);
    return sendJson(res, 201, { message: 'Aset berhasil disimpan.', data: asset });
  }

  if (pathname === '/api/assets/template-xlsx' && method === 'GET') {
    const xlsxData = generateXlsxTemplate();
    res.writeHead(200, {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="boli_bmd_template_aset.xlsx"',
      'Content-Length': xlsxData.length,
      'X-Content-Type-Options': 'nosniff'
    });
    return res.end(xlsxData);
  }

  if (pathname === '/api/assets/export-xlsx' && method === 'GET') {
    const db = readDb();
    const xlsxData = generateXlsxExport(db.assets);
    res.writeHead(200, {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="boli_bmd_export_aset.xlsx"',
      'Content-Length': xlsxData.length,
      'X-Content-Type-Options': 'nosniff'
    });
    return res.end(xlsxData);
  }

  if (pathname === '/api/assets/import-csv' && method === 'POST') {
    try {
      const body = await readRequestBody(req);
      if (!body.csvText) {
        return sendError(res, 400, 'Data CSV kosong.');
      }
      
      const parsedLines = parseCsv(body.csvText);
      if (parsedLines.length < 2) {
        return sendError(res, 400, 'Format CSV tidak valid atau tidak memiliki data.');
      }

      const headers = parsedLines[0].map(h => String(h).trim().toLowerCase());
      const dataRows = parsedLines.slice(1);

      const db = readDb();
      const imported = [];
      const errors = [];
      const timestamp = now();

      for (let i = 0; i < dataRows.length; i++) {
        const row = dataRows[i];
        if (row.length === 0 || (row.length === 1 && row[0] === '')) {
          continue;
        }

        const rowNum = i + 2;
        const assetPayload = {};

        headers.forEach((header, colIndex) => {
          const field = CSV_FIELD_MAP[header];
          if (field) {
            assetPayload[field] = row[colIndex] ? String(row[colIndex]).trim() : '';
          }
        });

        if (!assetPayload.condition) assetPayload.condition = 'Baik';
        if (!assetPayload.status) assetPayload.status = 'Digunakan';
        
        if (assetPayload.acquisition_value) {
          assetPayload.acquisition_value = normalizeCurrency(assetPayload.acquisition_value);
        } else {
          assetPayload.acquisition_value = 0;
        }

        const validationError = validateAsset(assetPayload);
        if (validationError) {
          errors.push(`Baris ${rowNum}: ${validationError}`);
          continue;
        }

        let barcodeValue = generateBarcodeValue();
        while (db.assets.some(asset => asset.barcode_value === barcodeValue)) {
          barcodeValue = generateBarcodeValue();
        }

        db.lastAssetId += 1;
        const newAsset = {
          id: db.lastAssetId,
          barcode_value: barcodeValue,
          asset_code: assetPayload.asset_code,
          register_number: assetPayload.register_number || '',
          name: assetPayload.name,
          category: assetPayload.category || '',
          brand_model: assetPayload.brand_model || '',
          acquisition_date: assetPayload.acquisition_date || '',
          acquisition_value: assetPayload.acquisition_value,
          source: assetPayload.source || '',
          opd: assetPayload.opd,
          location: assetPayload.location,
          room: assetPayload.room || '',
          responsible_person: assetPayload.responsible_person || '',
          condition: assetPayload.condition,
          status: assetPayload.status,
          notes: assetPayload.notes || '',
          photo_url: assetPayload.photo_url || '',
          created_at: timestamp,
          updated_at: timestamp
        };

        db.assets.push(newAsset);
        imported.push(newAsset);
      }

      if (imported.length > 0) {
        writeDb(db);
      }

      return sendJson(res, 200, {
        success: true,
        total: dataRows.length,
        importedCount: imported.length,
        errorCount: errors.length,
        errors: errors
      });
    } catch (err) {
      console.error(err);
      return sendError(res, 500, `Gagal memproses CSV: ${err.message}`);
    }
  }

  const assetMatch = pathname.match(/^\/api\/assets\/([^/]+)$/);
  if (assetMatch && method === 'GET') {
    const barcodeOrId = decodeURIComponent(assetMatch[1]);
    const db = readDb();
    const asset = db.assets.find(item => item.barcode_value === barcodeOrId || String(item.id) === barcodeOrId);
    if (!asset) return sendError(res, 404, 'Aset tidak ditemukan.');

    db.lastScanLogId += 1;
    db.scanLogs.push({
      id: db.lastScanLogId,
      asset_id: asset.id,
      barcode_value: asset.barcode_value,
      action: 'IDENTIFY',
      scanned_at: now()
    });
    writeDb(db);
    return sendJson(res, 200, { data: asset });
  }

  if (assetMatch && method === 'PUT') {
    const id = Number(decodeURIComponent(assetMatch[1]));
    const body = await readRequestBody(req);
    const validationError = validateAsset(body);
    if (validationError) return sendError(res, 400, validationError);

    const db = readDb();
    const index = db.assets.findIndex(item => Number(item.id) === id);
    if (index === -1) return sendError(res, 404, 'Aset tidak ditemukan.');

    const current = db.assets[index];
    const updated = {
      ...current,
      ...sanitizeAssetPayload(body, current),
      barcode_value: current.barcode_value,
      id: current.id,
      created_at: current.created_at,
      updated_at: now()
    };
    db.assets[index] = updated;
    writeDb(db);
    return sendJson(res, 200, { message: 'Aset berhasil diperbarui.', data: updated });
  }

  if (assetMatch && method === 'DELETE') {
    const id = Number(decodeURIComponent(assetMatch[1]));
    const db = readDb();
    const index = db.assets.findIndex(item => Number(item.id) === id);
    if (index === -1) return sendError(res, 404, 'Aset tidak ditemukan.');

    db.assets.splice(index, 1);
    writeDb(db);
    return sendJson(res, 200, { message: 'Aset berhasil dihapus.' });
  }

  if (pathname === '/api/scan-logs' && method === 'GET') {
    const db = readDb();
    const data = [...db.scanLogs]
      .sort((a, b) => Number(b.id) - Number(a.id))
      .slice(0, 50)
      .map(log => {
        const asset = db.assets.find(item => Number(item.id) === Number(log.asset_id));
        return {
          ...log,
          name: asset?.name || '',
          opd: asset?.opd || '',
          location: asset?.location || ''
        };
      });
    return sendJson(res, 200, { data });
  }

  return sendError(res, 404, 'Endpoint tidak ditemukan.');
}

/* ============================================================
   XLSX Generator (no external dependencies)
   ============================================================ */

const TEMPLATE_HEADERS = [
  'kode_barang', 'nomor_register', 'nama_aset', 'kategori', 'merek_model',
  'tanggal_perolehan', 'nilai_perolehan', 'sumber_perolehan',
  'opd_unit', 'lokasi', 'ruangan', 'penanggung_jawab',
  'kondisi', 'status_penggunaan', 'url_foto', 'catatan'
];

const TEMPLATE_HEADER_LABELS = [
  'Kode Barang *', 'Nomor Register', 'Nama Aset *', 'Kategori', 'Merek / Model',
  'Tanggal Perolehan (YYYY-MM-DD)', 'Nilai Perolehan', 'Sumber Perolehan',
  'OPD / Unit *', 'Lokasi *', 'Ruangan', 'Penanggung Jawab',
  'Kondisi', 'Status Penggunaan', 'URL Foto', 'Catatan'
];

const TEMPLATE_EXAMPLE = [
  '02.06.01.01.001', 'REG-001', 'Laptop Inventaris Sekretariat', 'Peralatan dan Mesin', 'Lenovo ThinkPad',
  '2025-03-12', '14500000', 'APBD',
  'Sekretariat Daerah', 'Kantor Bupati', 'Subbag Umum', 'Pengurus Barang',
  'Baik', 'Digunakan', '', 'Contoh data'
];

function xmlEscape(str) {
  return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function colLetter(index) {
  let letter = '';
  let n = index;
  while (n >= 0) {
    letter = String.fromCharCode(65 + (n % 26)) + letter;
    n = Math.floor(n / 26) - 1;
  }
  return letter;
}

function buildSheetXml(headers, rows) {
  let xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  xml += '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
  
  // Column widths
  xml += '<cols>';
  for (let i = 0; i < headers.length; i++) {
    const w = Math.max(headers[i].length + 4, 18);
    xml += `<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`;
  }
  xml += '</cols>';
  
  xml += '<sheetData>';
  
  // Header row
  xml += '<row r="1">';
  for (let c = 0; c < headers.length; c++) {
    xml += `<c r="${colLetter(c)}1" t="inlineStr"><is><t>${xmlEscape(headers[c])}</t></is></c>`;
  }
  xml += '</row>';
  
  // Data rows
  for (let r = 0; r < rows.length; r++) {
    const rowNum = r + 2;
    xml += `<row r="${rowNum}">`;
    for (let c = 0; c < headers.length; c++) {
      const val = rows[r][c] ?? '';
      if (typeof val === 'number' && Number.isFinite(val)) {
        xml += `<c r="${colLetter(c)}${rowNum}"><v>${val}</v></c>`;
      } else {
        xml += `<c r="${colLetter(c)}${rowNum}" t="inlineStr"><is><t>${xmlEscape(val)}</t></is></c>`;
      }
    }
    xml += '</row>';
  }
  
  xml += '</sheetData></worksheet>';
  return xml;
}

function buildZip(entries) {
  // Build a ZIP file in memory (no compression for simplicity, using STORE method)
  const buffers = [];
  const centralDir = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuffer = Buffer.from(entry.name, 'utf8');
    const data = Buffer.from(entry.data, 'utf8');
    
    // CRC32
    const crc = crc32(data);
    
    // Local file header
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0, 6); // flags
    localHeader.writeUInt16LE(0, 8); // compression (STORE)
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0, 12); // mod date
    localHeader.writeUInt32LE(crc, 14); // crc32
    localHeader.writeUInt32LE(data.length, 18); // compressed size
    localHeader.writeUInt32LE(data.length, 22); // uncompressed size
    localHeader.writeUInt16LE(nameBuffer.length, 26); // filename length
    localHeader.writeUInt16LE(0, 28); // extra field length
    
    buffers.push(localHeader, nameBuffer, data);
    
    // Central directory entry
    const centralEntry = Buffer.alloc(46);
    centralEntry.writeUInt32LE(0x02014b50, 0); // signature
    centralEntry.writeUInt16LE(20, 4); // version made by
    centralEntry.writeUInt16LE(20, 6); // version needed
    centralEntry.writeUInt16LE(0, 8); // flags
    centralEntry.writeUInt16LE(0, 10); // compression
    centralEntry.writeUInt16LE(0, 12); // mod time
    centralEntry.writeUInt16LE(0, 14); // mod date
    centralEntry.writeUInt32LE(crc, 16); // crc32
    centralEntry.writeUInt32LE(data.length, 20); // compressed size
    centralEntry.writeUInt32LE(data.length, 24); // uncompressed size
    centralEntry.writeUInt16LE(nameBuffer.length, 28); // filename length
    centralEntry.writeUInt16LE(0, 30); // extra field length
    centralEntry.writeUInt16LE(0, 32); // comment length
    centralEntry.writeUInt16LE(0, 34); // disk start
    centralEntry.writeUInt16LE(0, 36); // internal attributes
    centralEntry.writeUInt32LE(0, 38); // external attributes
    centralEntry.writeUInt32LE(offset, 42); // local header offset
    
    centralDir.push(centralEntry, nameBuffer);
    
    offset += 30 + nameBuffer.length + data.length;
  }
  
  const centralDirOffset = offset;
  buffers.push(...centralDir);
  
  let centralDirSize = 0;
  for (let i = 0; i < centralDir.length; i++) centralDirSize += centralDir[i].length;
  
  // End of central directory
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirSize, 12);
  eocd.writeUInt32LE(centralDirOffset, 16);
  eocd.writeUInt16LE(0, 20);
  
  buffers.push(eocd);
  return Buffer.concat(buffers);
}

function crc32(buf) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
    }
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function buildXlsxZip(sheetXml) {
  const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
    + '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
    + '</Types>';

  const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
    + '</Relationships>';

  const workbookRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
    + '</Relationships>';

  const workbook = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    + '<sheets><sheet name="Data Aset" sheetId="1" r:id="rId1"/></sheets></workbook>';

  return buildZip([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rels },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRels },
    { name: 'xl/workbook.xml', data: workbook },
    { name: 'xl/worksheets/sheet1.xml', data: sheetXml }
  ]);
}

function generateXlsxTemplate() {
  const sheetXml = buildSheetXml(TEMPLATE_HEADER_LABELS, [TEMPLATE_EXAMPLE]);
  return buildXlsxZip(sheetXml);
}

function generateXlsxExport(assets) {
  const rows = assets.map(a => [
    a.asset_code, a.register_number, a.name, a.category, a.brand_model,
    a.acquisition_date, a.acquisition_value, a.source,
    a.opd, a.location, a.room, a.responsible_person,
    a.condition, a.status, a.photo_url, a.notes
  ]);
  const sheetXml = buildSheetXml(TEMPLATE_HEADER_LABELS, rows);
  return buildXlsxZip(sheetXml);
}

function getContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon'
  };
  return types[ext] || 'application/octet-stream';
}

function serveStatic(req, res, url) {
  let requestPath = decodeURIComponent(url.pathname);
  if (requestPath === '/') requestPath = '/index.html';

  const safePath = path.normalize(requestPath).replace(/^([.][.][/\\])+/, '');
  let filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Forbidden');
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(PUBLIC_DIR, 'index.html');
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Gagal membaca file.');
    }
    res.writeHead(200, {
      'Content-Type': getContentType(filePath),
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(content);
  });
}

initDb();

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) {
      return await handleApi(req, res, url);
    }
    return serveStatic(req, res, url);
  } catch (error) {
    console.error(error);
    return sendError(res, 500, error.message || 'Terjadi kesalahan pada server.');
  }
});

server.listen(PORT, () => {
  console.log(`BOLI BMD (Barcode Online Layanan Inventaris Barang Milik Daerah) running at http://localhost:${PORT}`);
  console.log(`Database lokal: ${DB_PATH}`);
});

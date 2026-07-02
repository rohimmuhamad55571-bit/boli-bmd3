const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variable');
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false }
});

function now() {
  return new Date().toISOString();
}

function normalizeCurrency(value) {
  if (value === undefined || value === null || value === '') return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function required(value) {
  return value !== undefined && value !== null && String(value).trim() !== '';
}

function generateBarcodeValue() {
  const year = new Date().getFullYear();
  const random = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ASET-${year}-${random}`;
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

function sendJson(statusCode, payload) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff'
    },
    body: JSON.stringify(payload)
  };
}

function sendFile(statusCode, data, filename) {
  return {
    statusCode,
    isBase64Encoded: true,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'X-Content-Type-Options': 'nosniff'
    },
    body: data.toString('base64')
  };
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
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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
  xml += '<cols>';
  for (let i = 0; i < headers.length; i++) {
    const w = Math.max(headers[i].length + 4, 18);
    xml += `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`;
  }
  xml += '</cols>';
  xml += '<sheetData>';
  xml += '<row r="1">';
  for (let c = 0; c < headers.length; c++) {
    xml += `<c r="${colLetter(c)}1" t="inlineStr"><is><t>${xmlEscape(headers[c])}</t></is></c>`;
  }
  xml += '</row>';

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
  const buffers = [];
  const centralDir = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuffer = Buffer.from(entry.name, 'utf8');
    const data = Buffer.from(entry.data, 'utf8');
    const crc = crc32(data);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(data.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBuffer.length, 26);
    localHeader.writeUInt16LE(0, 28);

    buffers.push(localHeader, nameBuffer, data);

    const centralEntry = Buffer.alloc(46);
    centralEntry.writeUInt32LE(0x02014b50, 0);
    centralEntry.writeUInt16LE(20, 4);
    centralEntry.writeUInt16LE(20, 6);
    centralEntry.writeUInt16LE(0, 8);
    centralEntry.writeUInt16LE(0, 10);
    centralEntry.writeUInt16LE(0, 12);
    centralEntry.writeUInt16LE(0, 14);
    centralEntry.writeUInt32LE(crc, 16);
    centralEntry.writeUInt32LE(data.length, 20);
    centralEntry.writeUInt32LE(data.length, 24);
    centralEntry.writeUInt16LE(nameBuffer.length, 28);
    centralEntry.writeUInt16LE(0, 30);
    centralEntry.writeUInt16LE(0, 32);
    centralEntry.writeUInt16LE(0, 34);
    centralEntry.writeUInt16LE(0, 36);
    centralEntry.writeUInt32LE(0, 38);
    centralEntry.writeUInt32LE(offset, 42);

    centralDir.push(centralEntry, nameBuffer);
    offset += 30 + nameBuffer.length + data.length;
  }

  const centralDirOffset = offset;
  buffers.push(...centralDir);
  let centralDirSize = centralDir.reduce((sum, item) => sum + item.length, 0);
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
  return buildXlsxZip(buildSheetXml(TEMPLATE_HEADER_LABELS, [TEMPLATE_EXAMPLE]));
}

function generateXlsxExport(assets) {
  const rows = assets.map(a => [
    a.asset_code, a.register_number, a.name, a.category, a.brand_model,
    a.acquisition_date, a.acquisition_value, a.source,
    a.opd, a.location, a.room, a.responsible_person,
    a.condition, a.status, a.photo_url, a.notes
  ]);
  return buildXlsxZip(buildSheetXml(TEMPLATE_HEADER_LABELS, rows));
}

async function searchAssets(query) {
  let builder = supabase.from('assets').select('*');
  if (query.condition) builder = builder.eq('condition', query.condition);
  if (query.status) builder = builder.eq('status', query.status);
  if (query.opd) builder = builder.ilike('opd', `%${query.opd}%`);
  if (query.search) {
    const q = `%${query.search}%`;
    builder = builder.or(
      `barcode_value.ilike.${q},asset_code.ilike.${q},register_number.ilike.${q},name.ilike.${q},category.ilike.${q},brand_model.ilike.${q},opd.ilike.${q},location.ilike.${q},room.ilike.${q},responsible_person.ilike.${q}`
    );
  }
  const { data, error } = await builder.order('id', { ascending: false });
  if (error) throw error;
  return data || [];
}

function getPathname(path) {
  if (!path) return '/';
  const prefix = '/.netlify/functions/api';
  if (path.startsWith(prefix)) {
    return path.slice(prefix.length) || '/';
  }
  return path;
}

exports.handler = async (event) => {
  try {
    const method = event.httpMethod;
    const pathname = getPathname(event.path);
    const queryParams = event.queryStringParameters || {};
    const body = await (async () => {
      if (!event.body) return {};
      try {
        return JSON.parse(event.body);
      } catch (error) {
        throw new Error('Format JSON tidak valid.');
      }
    })();

    if (method === 'OPTIONS') {
      return sendJson(204, {});
    }

    if (pathname === '/api/health' && method === 'GET') {
      return sendJson(200, { status: 'ok', time: now(), database: 'supabase' });
    }

    if (pathname === '/api/dashboard' && method === 'GET') {
      const { data: assets, error } = await supabase.from('assets').select('*');
      if (error) throw error;
      const total = assets.length;
      const totalValue = assets.reduce((sum, item) => sum + normalizeCurrency(item.acquisition_value), 0);
      const byCondition = Object.entries(assets.reduce((acc, item) => {
        const key = item.condition || '-';
        acc[key] = (acc[key] || 0) + 1;
        return acc;
      }, {})).map(([condition, total]) => ({ condition, total })).sort((a, b) => b.total - a.total);
      const byStatus = Object.entries(assets.reduce((acc, item) => {
        const key = item.status || '-';
        acc[key] = (acc[key] || 0) + 1;
        return acc;
      }, {})).map(([status, total]) => ({ status, total })).sort((a, b) => b.total - a.total);
      const recent = [...assets].sort((a, b) => Number(b.id) - Number(a.id)).slice(0, 5);
      return sendJson(200, { total, totalValue, byCondition, byStatus, recent });
    }

    if (pathname === '/api/assets' && method === 'GET') {
      const data = await searchAssets(queryParams);
      return sendJson(200, { data });
    }

    if (pathname === '/api/assets' && method === 'POST') {
      const validationError = validateAsset(body);
      if (validationError) return sendJson(400, { message: validationError });
      const newAsset = sanitizeAssetPayload(body, { barcode_value: required(body.barcode_value) ? String(body.barcode_value).trim() : generateBarcodeValue() });
      if (!required(newAsset.barcode_value)) {
        newAsset.barcode_value = generateBarcodeValue();
      }
      const { data, error } = await supabase.from('assets').insert([{ ...newAsset, created_at: now(), updated_at: now() }]).select('*').single();
      if (error) throw error;
      return sendJson(201, { message: 'Aset berhasil disimpan.', data });
    }

    if (pathname === '/api/assets/import-csv' && method === 'POST') {
      if (!body.csvText) {
        return sendJson(400, { message: 'Data CSV kosong.' });
      }
      const parsedLines = parseCsv(body.csvText);
      if (parsedLines.length < 2) {
        return sendJson(400, { message: 'Format CSV tidak valid atau tidak memiliki data.' });
      }
      const headers = parsedLines[0].map(h => String(h).trim().toLowerCase());
      const rows = parsedLines.slice(1);
      const imported = [];
      const errors = [];
      const assetsToInsert = [];

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (row.length === 0 || (row.length === 1 && row[0] === '')) continue;
        const rowNum = i + 2;
        const assetPayload = {};
        headers.forEach((header, colIndex) => {
          const value = row[colIndex] ? String(row[colIndex]).trim() : '';
          switch (header) {
            case 'kode_barang':
            case 'kode barang':
              assetPayload.asset_code = value;
              break;
            case 'nomor_register':
            case 'nomor register':
            case 'no register':
              assetPayload.register_number = value;
              break;
            case 'nama_aset':
            case 'nama aset':
            case 'nama':
              assetPayload.name = value;
              break;
            case 'kategori':
              assetPayload.category = value;
              break;
            case 'merek_model':
            case 'merek/model':
            case 'merek':
              assetPayload.brand_model = value;
              break;
            case 'tanggal_perolehan':
            case 'tanggal perolehan':
              assetPayload.acquisition_date = value;
              break;
            case 'nilai_perolehan':
            case 'nilai perolehan':
            case 'harga':
              assetPayload.acquisition_value = value;
              break;
            case 'sumber_perolehan':
            case 'sumber perolehan':
            case 'sumber':
              assetPayload.source = value;
              break;
            case 'opd_unit':
            case 'opd / unit':
            case 'opd':
              assetPayload.opd = value;
              break;
            case 'lokasi':
              assetPayload.location = value;
              break;
            case 'ruangan':
            case 'ruang':
              assetPayload.room = value;
              break;
            case 'penanggung_jawab':
            case 'penanggung jawab':
              assetPayload.responsible_person = value;
              break;
            case 'kondisi':
              assetPayload.condition = value || 'Baik';
              break;
            case 'status_penggunaan':
            case 'status penggunaan':
            case 'status':
              assetPayload.status = value || 'Digunakan';
              break;
            case 'url_foto':
            case 'url foto':
              assetPayload.photo_url = value;
              break;
            case 'catatan':
              assetPayload.notes = value;
              break;
          }
        });

        assetPayload.acquisition_value = normalizeCurrency(assetPayload.acquisition_value);
        const validationError = validateAsset(assetPayload);
        if (validationError) {
          errors.push(`Baris ${rowNum}: ${validationError}`);
          continue;
        }

        const barcodeValue = generateBarcodeValue();
        assetsToInsert.push({
          ...sanitizeAssetPayload(assetPayload, { barcode_value: barcodeValue }),
          barcode_value: barcodeValue,
          created_at: now(),
          updated_at: now()
        });
        imported.push(assetPayload);
      }

      if (assetsToInsert.length > 0) {
        const { error } = await supabase.from('assets').insert(assetsToInsert);
        if (error) throw error;
      }

      return sendJson(200, {
        success: true,
        total: rows.length,
        importedCount: imported.length,
        errorCount: errors.length,
        errors
      });
    }

    const assetMatch = pathname.match(/^\/api\/assets\/(.+)$/);
    if (assetMatch && method === 'GET') {
      const barcodeOrId = decodeURIComponent(assetMatch[1]);
      let query = supabase.from('assets').select('*');
      if (/^\d+$/.test(barcodeOrId)) {
        query = query.eq('id', Number(barcodeOrId));
      } else {
        query = query.eq('barcode_value', barcodeOrId);
      }
      const { data, error } = await query.limit(1).single();
      if (error) return sendJson(404, { message: 'Aset tidak ditemukan.' });
      await supabase.from('scan_logs').insert([{ asset_id: data.id, barcode_value: data.barcode_value, action: 'IDENTIFY', scanned_at: now() }]);
      return sendJson(200, { data });
    }

    if (assetMatch && method === 'PUT') {
      const id = Number(decodeURIComponent(assetMatch[1]));
      const validationError = validateAsset(body);
      if (validationError) return sendJson(400, { message: validationError });
      const { data: existing, error: fetchError } = await supabase.from('assets').select('*').eq('id', id).limit(1).single();
      if (fetchError) return sendJson(404, { message: 'Aset tidak ditemukan.' });
      const updatedAsset = {
        ...existing,
        ...sanitizeAssetPayload(body, existing),
        barcode_value: existing.barcode_value,
        updated_at: now()
      };
      const { data, error } = await supabase.from('assets').update(updatedAsset).eq('id', id).select('*').single();
      if (error) throw error;
      return sendJson(200, { message: 'Aset berhasil diperbarui.', data });
    }

    if (assetMatch && method === 'DELETE') {
      const id = Number(decodeURIComponent(assetMatch[1]));
      const { error } = await supabase.from('assets').delete().eq('id', id);
      if (error) return sendJson(404, { message: 'Aset tidak ditemukan.' });
      return sendJson(200, { message: 'Aset berhasil dihapus.' });
    }

    if (pathname === '/api/scan-logs' && method === 'GET') {
      const { data: logs, error } = await supabase.from('scan_logs').select('*').order('id', { ascending: false }).limit(50);
      if (error) throw error;
      const assetIds = Array.from(new Set(logs.map(log => log.asset_id)));
      const { data: assets } = await supabase.from('assets').select('*').in('id', assetIds);
      const assetMap = (assets || []).reduce((acc, asset) => { acc[asset.id] = asset; return acc; }, {});
      const response = logs.map(log => ({
        ...log,
        name: assetMap[log.asset_id]?.name || '',
        opd: assetMap[log.asset_id]?.opd || '',
        location: assetMap[log.asset_id]?.location || ''
      }));
      return sendJson(200, { data: response });
    }

    if (pathname === '/api/assets/template-xlsx' && method === 'GET') {
      return sendFile(200, generateXlsxTemplate(), 'boli_bmd_template_aset.xlsx');
    }

    if (pathname === '/api/assets/export-xlsx' && method === 'GET') {
      const { data: assets, error } = await supabase.from('assets').select('*');
      if (error) throw error;
      return sendFile(200, generateXlsxExport(assets), 'boli_bmd_export_aset.xlsx');
    }

    return sendJson(404, { message: 'Endpoint tidak ditemukan.' });
  } catch (error) {
    console.error(error);
    return sendJson(500, { message: error.message || 'Terjadi kesalahan pada server.' });
  }
};

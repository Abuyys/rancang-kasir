const supplierRepository = require('./supplier.repository');
const { buildCsv, csvTextCell, parseCsv, parseBool, pickField } = require('../../utils/csv');

class SupplierService {
  async getAll(options) { return await supplierRepository.findAll(options); }
  async getAllActive() { return await supplierRepository.findAllActive(); }

  async getById(id) {
    const supplier = await supplierRepository.findById(id);
    if (!supplier) throw Object.assign(new Error('Supplier tidak ditemukan.'), { statusCode: 404 });
    return supplier;
  }

  async create(data) {
    const id = await supplierRepository.create(data);
    return await supplierRepository.findById(id);
  }

  async update(id, data) {
    await this.getById(id);
    await supplierRepository.update(id, data);
    return await supplierRepository.findById(id);
  }

  async toggleStatus(id) {
    const supplier = await this.getById(id);
    await supplierRepository.updateStatus(id, !supplier.is_active);
    return await supplierRepository.findById(id);
  }

  async exportCsv() {
    const rows = await supplierRepository.findAllForExport();
    const headers = ['Nama Supplier', 'Telepon', 'Email', 'Alamat', 'Catatan', 'Status'];
    const data = rows.map(s => [
      s.name,
      csvTextCell(s.phone),
      s.email || '',
      s.address || '',
      s.notes || '',
      s.is_active ? 'Aktif' : 'Nonaktif',
    ]);
    return {
      csv: buildCsv(headers, data),
      filename: `supplier-${new Date().toISOString().split('T')[0]}.csv`,
    };
  }

  getImportTemplate() {
    const headers = ['Nama Supplier', 'Telepon', 'Email', 'Alamat', 'Catatan', 'Status'];
    const sample = [
      ['PT Sumber Makmur', csvTextCell('081234567890'), 'sales@sumbermakmur.test', 'Jl. Merdeka No. 1', 'Pengiriman Selasa & Jumat', 'Aktif'],
    ];
    return {
      csv: buildCsv(headers, sample),
      filename: 'template-import-supplier.csv',
    };
  }

  async importCsv(csvText) {
    const { rows } = parseCsv(csvText);
    if (rows.length === 0) {
      throw Object.assign(new Error('File CSV kosong atau tidak memiliki baris data.'), { statusCode: 422 });
    }

    let imported = 0;
    let skipped = 0;
    const errors = [];

    for (const { rowNum, data } of rows) {
      try {
        const name = String(pickField(data, ['name', 'nama', 'nama_supplier'])).trim();
        if (!name || name.length < 2) throw new Error('Nama supplier wajib diisi (minimal 2 karakter).');
        const existing = await supplierRepository.findByName(name);
        if (existing) throw new Error(`Supplier "${name}" sudah ada.`);

        const id = await supplierRepository.create({
          name,
          phone: String(pickField(data, ['phone', 'telepon', 'hp', 'no_hp'])).trim() || null,
          email: String(pickField(data, ['email'])).trim() || null,
          address: String(pickField(data, ['address', 'alamat'])).trim() || null,
          notes: String(pickField(data, ['notes', 'catatan'])).trim() || null,
        });
        const isActive = parseBool(pickField(data, ['is_active', 'status', 'aktif']), true);
        if (!isActive) await supplierRepository.updateStatus(id, false);
        imported++;
      } catch (err) {
        skipped++;
        errors.push({ row: rowNum, message: err.message });
      }
    }

    return { imported, skipped, errors };
  }
}

module.exports = new SupplierService();

const bwipjs = require('bwip-js');
const barcodeRepo = require('./barcode.repository');
const eanHelper = require('../../utils/ean13');
const { logActivity } = require('../../utils/audit-log');

class BarcodeService {
  /**
   * Search active product by barcode for POS
   */
  async searchByBarcodeForPos(barcode, storeId = null) {
    if (!barcode || typeof barcode !== 'string') {
      throw Object.assign(new Error('Barcode tidak boleh kosong.'), { statusCode: 400 });
    }

    const cleaned = barcode.trim();
    const product = await barcodeRepo.findActiveByBarcode(cleaned, storeId);

    if (!product) {
      // Check if product exists but inactive
      const anyStatus = await barcodeRepo.findByBarcode(cleaned, null, storeId);
      if (anyStatus && !anyStatus.is_active) {
        throw Object.assign(new Error(`Produk "${anyStatus.name}" sedang nonaktif dan tidak dapat dijual.`), { statusCode: 404 });
      }
      throw Object.assign(new Error(`Produk dengan barcode "${cleaned}" tidak ditemukan di toko ini.`), { statusCode: 404 });
    }

    return product;
  }

  /**
   * Generate a random internal EAN-13 barcode guaranteed unused across all products (active & inactive)
   */
  async generateUniqueRandomBarcode(excludeId = null) {
    for (let attempt = 0; attempt < 30; attempt++) {
      const candidate = eanHelper.generateRandomInternalEan13();
      const existing = await barcodeRepo.findByBarcode(candidate, excludeId, null);
      if (!existing) return candidate;
    }
    throw Object.assign(new Error('Gagal membuat barcode unik. Silakan coba lagi.'), { statusCode: 500 });
  }

  /**
   * Preview random unused internal EAN-13 barcode for a new product
   */
  async previewNextInternalBarcode() {
    const barcode = await this.generateUniqueRandomBarcode();
    return {
      barcode,
      type: 'ean13',
      source: 'internal',
    };
  }

  /**
   * Generate random internal EAN-13 barcode for a single product
   */
  async generateInternalBarcode(productId, userId = null, ipAddress = null) {
    const product = await barcodeRepo.findById(productId);
    if (!product) {
      throw Object.assign(new Error('Produk tidak ditemukan.'), { statusCode: 404 });
    }

    const generatedBarcode = await this.generateUniqueRandomBarcode(product.id);

    const oldBarcode = product.barcode;
    const now = new Date();

    await barcodeRepo.updateBarcode(product.id, {
      barcode: generatedBarcode,
      barcode_type: 'ean13',
      barcode_source: 'internal',
      barcode_generated_at: now,
    });

    // Record audit log
    await logActivity(
      userId,
      'barcode_generate',
      'product',
      String(product.id),
      `Generate barcode internal EAN-13: ${generatedBarcode} untuk produk "${product.name}"${oldBarcode ? ` (sebelumnya: ${oldBarcode})` : ''}`,
      ipAddress,
      product.store_id
    );

    return {
      ...product,
      barcode: generatedBarcode,
      barcode_type: 'ean13',
      barcode_source: 'internal',
      barcode_generated_at: now,
    };
  }

  /**
   * Generate internal barcode in bulk for all products without barcode
   */
  async generateBulkBarcodes(userId = null, ipAddress = null, storeId = null) {
    const productsWithoutBarcode = await barcodeRepo.findProductsWithoutBarcode(storeId);
    const results = [];
    const errors = [];

    for (const prod of productsWithoutBarcode) {
      try {
        const barcode = await this.generateUniqueRandomBarcode(prod.id);

        await barcodeRepo.updateBarcode(prod.id, {
          barcode,
          barcode_type: 'ean13',
          barcode_source: 'internal',
          barcode_generated_at: new Date(),
        });

        results.push({ id: prod.id, name: prod.name, barcode });
      } catch (err) {
        errors.push({ id: prod.id, name: prod.name, reason: err.message });
      }
    }

    if (results.length > 0) {
      await logActivity(
        userId,
        'barcode_generate_bulk',
        'product',
        null,
        `Generate massal barcode internal untuk ${results.length} produk.`,
        ipAddress,
        storeId
      );
    }

    return {
      totalFound: productsWithoutBarcode.length,
      generatedCount: results.length,
      results,
      errors,
    };
  }

  /**
   * Set or update barcode manually
   */
  async setManualBarcode(productId, barcode, userId = null, ipAddress = null) {
    const product = await barcodeRepo.findById(productId);
    if (!product) {
      throw Object.assign(new Error('Produk tidak ditemukan.'), { statusCode: 404 });
    }

    if (!barcode || typeof barcode !== 'string' || barcode.trim() === '') {
      throw Object.assign(new Error('Barcode tidak boleh kosong.'), { statusCode: 400 });
    }

    const cleaned = barcode.trim();

    // Validate format & check digit
    const validation = eanHelper.validateBarcode(cleaned);
    if (!validation.valid) {
      throw Object.assign(
        new Error(validation.error || 'Format atau check digit barcode tidak valid.'),
        { statusCode: 422 }
      );
    }

    // Check uniqueness within the product's store
    const existing = await barcodeRepo.findByBarcode(cleaned, product.id, product.store_id);
    if (existing) {
      throw Object.assign(
        new Error(`Barcode "${cleaned}" sudah digunakan oleh produk "${existing.name}" di toko ini.`),
        { statusCode: 409 }
      );
    }

    const oldBarcode = product.barcode;
    const barcodeSource = cleaned.startsWith('200') && validation.type === 'ean13' ? 'internal' : 'manufacturer';

    await barcodeRepo.updateBarcode(product.id, {
      barcode: cleaned,
      barcode_type: validation.type,
      barcode_source: barcodeSource,
      barcode_generated_at: barcodeSource === 'internal' ? new Date() : null,
    });

    // Record audit log
    await logActivity(
      userId,
      'barcode_update',
      'product',
      String(product.id),
      `Ubah barcode produk "${product.name}" dari "${oldBarcode || '-'}" menjadi "${cleaned}" (tipe: ${validation.type.toUpperCase()})`,
      ipAddress,
      product.store_id
    );

    return {
      ...product,
      barcode: cleaned,
      barcode_type: validation.type,
      barcode_source: barcodeSource,
    };
  }

  /**
   * Render barcode as SVG string or PNG Buffer using bwip-js
   */
  async renderBarcode({ text, type = null, format = 'svg', scale = 3, height = 14, includetext = true, textyoffset = null }) {
    if (!text || typeof text !== 'string') {
      throw Object.assign(new Error('Teks barcode wajib diisi.'), { statusCode: 400 });
    }

    const cleanedText = text.trim();
    const detectedType = type || eanHelper.detectBarcodeType(cleanedText) || 'code128';

    let bcid = 'code128';
    switch (detectedType) {
      case 'ean13':
        bcid = 'ean13';
        break;
      case 'ean8':
        bcid = 'ean8';
        break;
      case 'upca':
        bcid = 'upca';
        break;
      case 'upce':
        bcid = 'upce';
        break;
      case 'code128':
      default:
        bcid = 'code128';
        break;
    }

    const isGs1Retail = ['ean13', 'ean8', 'upca', 'upce'].includes(bcid);
    const options = {
      bcid,
      text: cleanedText,
      scale: parseInt(scale, 10) || 3,
      height: parseInt(height, 10) || 14,
      includetext: Boolean(includetext),
      // Quiet zone and crisp white background required by laser/camera scanners
      paddingwidth: 10,
      paddingheight: 3,
      backgroundcolor: 'ffffff',
      barcolor: '000000',
      textcolor: '000000',
    };

    if (options.includetext && !isGs1Retail) {
      // Keep native GS1 digit gaps for EAN/UPC so digits never collide with guard bars
      const parsedOffset = textyoffset !== null && textyoffset !== undefined ? parseInt(textyoffset, 10) : NaN;
      options.textxalign = 'center';
      options.textyoffset = isNaN(parsedOffset) ? -2 : parsedOffset;
    }

    if (format === 'png') {
      const buffer = await bwipjs.toBuffer(options);
      return {
        contentType: 'image/png',
        data: buffer,
      };
    } else {
      // Default SVG
      const svg = bwipjs.toSVG(options);
      return {
        contentType: 'image/svg+xml',
        data: svg,
      };
    }
  }

  /**
   * Get all active products with barcodes for label printing
   */
  async getAllProductsWithBarcode(storeId = null) {
    return await barcodeRepo.findAllWithBarcode(storeId);
  }

  /**
   * Get products for label printing
   */
  async getProductsForLabelPrint(productIds, storeId = null) {
    if (!productIds || productIds.length === 0) {
      return await barcodeRepo.findAllWithBarcode(storeId);
    }
    const products = await barcodeRepo.findByIds(productIds, storeId);
    return products;
  }
}

module.exports = new BarcodeService();

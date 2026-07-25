/**
 * csvService.js
 * -------------
 * CSV import/export helpers for transactions.
 *  - parseCsv(filePath): reads an uploaded CSV into an array of raw row objects.
 *  - buildCsv(transactions): serialises transactions to a CSV string.
 *
 * Expected CSV columns (case-insensitive, order-independent) for import:
 *   date, type, amount, category, description, wallet, tags
 * `tags` may be a semicolon- or pipe-separated list.
 */

const fs = require('fs');
const csvParser = require('csv-parser');

/**
 * Parse a CSV file into rows. Resolves with an array of objects keyed by
 * lower-cased header names.
 * @param {string} filePath
 * @returns {Promise<Array<Object>>}
 */
function parseCsv(filePath) {
  return new Promise((resolve, reject) => {
    const rows = [];
    fs.createReadStream(filePath)
      .pipe(
        csvParser({
          // Normalise headers so "Date", "DATE", " date " all map to "date".
          mapHeaders: ({ header }) => header.trim().toLowerCase(),
          mapValues: ({ value }) => (typeof value === 'string' ? value.trim() : value),
        })
      )
      .on('data', (row) => rows.push(row))
      .on('end', () => resolve(rows))
      .on('error', reject);
  });
}

/**
 * Convert a row object (from parseCsv) into a normalised transaction payload.
 * Returns { ok, value, error } so the controller can collect per-row errors
 * instead of failing the whole import.
 * @param {Object} row
 */
function rowToTransaction(row) {
  const type = String(row.type || '').toLowerCase();
  if (type !== 'income' && type !== 'expense') {
    return { ok: false, error: `Invalid type "${row.type}"` };
  }

  const amount = Number(row.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: `Invalid amount "${row.amount}"` };
  }

  const date = row.date ? new Date(row.date) : new Date();
  if (Number.isNaN(date.getTime())) {
    return { ok: false, error: `Invalid date "${row.date}"` };
  }

  let tags = [];
  if (row.tags) {
    tags = String(row.tags)
      .split(/[;|]/)
      .map((t) => t.trim())
      .filter(Boolean);
  }

  return {
    ok: true,
    value: {
      type,
      amount,
      category: row.category || 'Other',
      description: row.description || '',
      date,
      wallet: row.wallet || 'Cash',
      tags,
    },
  };
}

/**
 * Serialise transactions to a CSV string (with header row).
 * Values are quoted and internal quotes escaped, so commas/newlines are safe.
 * @param {Array<Object>} transactions  Plain objects with decrypted fields.
 * @returns {string}
 */
function buildCsv(transactions) {
  const headers = ['date', 'type', 'amount', 'category', 'description', 'wallet', 'tags'];
  const escape = (val) => {
    const s = val == null ? '' : String(val);
    return `"${s.replace(/"/g, '""')}"`;
  };

  const lines = [headers.join(',')];
  transactions.forEach((t) => {
    const date = t.date instanceof Date ? t.date.toISOString().slice(0, 10) : t.date;
    lines.push(
      [
        escape(date),
        escape(t.type),
        escape(t.amount),
        escape(t.category),
        escape(t.description),
        escape(t.wallet),
        escape(Array.isArray(t.tags) ? t.tags.join(';') : ''),
      ].join(',')
    );
  });

  return lines.join('\n');
}

// Aliases used by the transaction controller.
const parseFile = parseCsv;
const toCsv = buildCsv;

module.exports = { parseCsv, rowToTransaction, buildCsv, parseFile, toCsv };

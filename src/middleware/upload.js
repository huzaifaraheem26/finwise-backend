/**
 * Multer setup for temporary CSV uploads.
 * Files land in /uploads with a randomized name, are size-capped, and
 * filtered to CSV mime types. Controllers delete the file after parsing.
 */
const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');

// Ensure the directory exists even if .gitkeep was removed.
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const unique = crypto.randomBytes(8).toString('hex');
    cb(null, `${Date.now()}-${unique}${path.extname(file.originalname) || '.csv'}`);
  },
});

function fileFilter(req, file, cb) {
  const ok =
    file.mimetype === 'text/csv' ||
    file.mimetype === 'application/vnd.ms-excel' ||
    file.mimetype === 'text/plain' ||
    file.originalname.toLowerCase().endsWith('.csv');
  if (ok) return cb(null, true);
  cb(new Error('Only CSV files are allowed'));
}

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
});

// Exported as a named property so routes can do `const { uploadCsv } = ...`.
module.exports = { uploadCsv: upload };

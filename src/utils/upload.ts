import multer from 'multer';
import path from 'path';

// Store in memory for mock S3 upload
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB max
  fileFilter: (_req, file, cb) => {
    const allowed = ['.pdf'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'));
    }
  },
});

/**
 * Mock S3 upload — in production replace with real AWS SDK call.
 * Returns a fake CDN URL deterministically from the original filename.
 */
export const mockS3Upload = (file: Express.Multer.File, folder = 'decks'): string => {
  const timestamp = Date.now();
  const safeFilename = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `https://cdn.beetlex.fake/${folder}/${timestamp}_${safeFilename}`;
};

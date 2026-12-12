const MAX_PDF_BYTES = 5 * 1024 * 1024;

/** Compresses an uploaded ID document to a data URL before it's sent to
 * the server. Unlike the member/logo photo compressors (which shrink to
 * ~420px — fine for a thumbnail, unusable for reading PAN/Aadhar text),
 * this keeps a much larger max dimension and higher quality, since the
 * whole point of the document is staying legible. A PDF can't be
 * meaningfully re-compressed client-side without a heavy library, so
 * it's just read as-is and size-capped instead. */
export function compressDocumentFile(file: File): Promise<string> {
  if (file.type === 'application/pdf') {
    if (file.size > MAX_PDF_BYTES) {
      return Promise.reject(new Error('PDF is too large (max 5MB).'));
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error);
      reader.onload = () => resolve(reader.result as string);
      reader.readAsDataURL(file);
    });
  }

  if (!file.type.startsWith('image/')) {
    return Promise.reject(new Error('Only JPG, PNG, or PDF files are accepted.'));
  }

  const maxDim = 1600;
  const quality = 0.72;
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not read image.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas context unavailable.'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

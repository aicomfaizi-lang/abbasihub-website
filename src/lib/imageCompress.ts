const MAX_IMAGE_BYTES = 150 * 1024; // 150KB max per image
const HARD_LIMIT_BYTES = 150 * 1024; // 150KB strict hard limit per image

export function compressImageToDataUrl(
  file: File,
  maxBytes: number = MAX_IMAGE_BYTES,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Invalid image file.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Could not load image for compression.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas is not supported in this browser.'));
          return;
        }

        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
        const maxDimension = 960;
        if (width > maxDimension || height > maxDimension) {
          const ratio = Math.min(maxDimension / width, maxDimension / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }

        let quality = 0.78;
        let result = '';

        for (let attempt = 0; attempt < 12; attempt++) {
          canvas.width = width;
          canvas.height = height;
          ctx.clearRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          result = canvas.toDataURL('image/jpeg', quality);
          const approxBytes = Math.ceil((result.length * 3) / 4);
          if (approxBytes <= maxBytes) {
            resolve(result);
            return;
          }
          if (quality > 0.35) {
            quality -= 0.1;
          } else {
            width = Math.max(120, Math.round(width * 0.75));
            height = Math.max(120, Math.round(height * 0.75));
          }
        }

        const finalBytes = Math.ceil((result.length * 3) / 4);
        if (finalBytes > HARD_LIMIT_BYTES) {
          reject(new Error('Image is still over 150KB after compression. Please choose a smaller photo.'));
          return;
        }
        resolve(result);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function cleanPlainString(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

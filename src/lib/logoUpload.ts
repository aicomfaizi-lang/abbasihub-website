import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from './firebase';
import { compressImageToDataUrl } from './imageCompress';

/**
 * Compresses an uploaded brand logo (keeping it sharp and <= 150KB),
 * uploads it to Firebase Storage, and returns the download URL.
 * Falls back cleanly to the compressed data URL if Firebase Storage
 * is unavailable or restricted on the current project plan.
 */
export async function uploadSiteLogo(file: File): Promise<{
  url: string;
  storedInFirebaseStorage: boolean;
}> {
  const dataUrl = await compressImageToDataUrl(file);
  const res = await fetch(dataUrl);
  const blob = await res.blob();

  const ext = blob.type.includes('png')
    ? 'png'
    : blob.type.includes('webp')
      ? 'webp'
      : 'jpg';
  const storageRef = ref(storage, `branding/site-logo-${Date.now()}.${ext}`);

  try {
    const uploadTask = (async () => {
      await uploadBytes(storageRef, blob, {
        contentType: blob.type || 'image/png',
        cacheControl: 'public, max-age=31536000',
      });
      return await getDownloadURL(storageRef);
    })();

    const timeout = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('Firebase Storage upload timed out')), 8000);
    });

    const downloadUrl = await Promise.race([uploadTask, timeout]);
    return { url: downloadUrl, storedInFirebaseStorage: true };
  } catch (err) {
    console.warn('Firebase Storage logo upload fallback to compressed image:', err);
    return { url: dataUrl, storedInFirebaseStorage: false };
  }
}

const MAX_PAYMENT_LOGO_INPUT_BYTES = 2 * 1024 * 1024; // 2MB input max
const MAX_PAYMENT_LOGO_FALLBACK_BYTES = 65 * 1024; // <= 65KB so all 14 stay well inside Firestore 1MB limit

function compressPaymentLogoToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read logo image file.'));
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Invalid image file.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Could not decode image file.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas is not supported in this browser.'));
          return;
        }

        let width = img.naturalWidth || img.width || 128;
        let height = img.naturalHeight || img.height || 128;
        const maxDim = 220;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }

        // Preserve transparency first with PNG when small enough
        canvas.width = width;
        canvas.height = height;
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const pngUrl = canvas.toDataURL('image/png');
        const pngBytes = Math.ceil((pngUrl.length * 3) / 4);
        if (pngBytes <= MAX_PAYMENT_LOGO_FALLBACK_BYTES) {
          resolve(pngUrl);
          return;
        }

        // Otherwise try WebP (keeps alpha channel) then JPEG fallback on white bg
        let quality = 0.85;
        for (let attempt = 0; attempt < 8; attempt++) {
          canvas.width = width;
          canvas.height = height;
          ctx.clearRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const webpUrl = canvas.toDataURL('image/webp', quality);
          if (
            webpUrl.startsWith('data:image/webp;base64,') &&
            Math.ceil((webpUrl.length * 3) / 4) <= MAX_PAYMENT_LOGO_FALLBACK_BYTES
          ) {
            resolve(webpUrl);
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const jpgUrl = canvas.toDataURL('image/jpeg', quality);
          if (Math.ceil((jpgUrl.length * 3) / 4) <= MAX_PAYMENT_LOGO_FALLBACK_BYTES) {
            resolve(jpgUrl);
            return;
          }
          if (quality > 0.45) {
            quality -= 0.1;
          } else {
            width = Math.max(64, Math.round(width * 0.78));
            height = Math.max(64, Math.round(height * 0.78));
          }
        }
        reject(new Error('Logo image is too large. Please upload a smaller PNG, JPG, or WEBP file.'));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadPaymentMethodLogo(
  methodKey: string,
  file: File,
): Promise<{
  url: string;
  storedInFirebaseStorage: boolean;
}> {
  const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
  if (!allowedTypes.includes(file.type.toLowerCase())) {
    throw new Error('Please upload a PNG, JPG, or WEBP logo image.');
  }
  if (file.size <= 0 || file.size > MAX_PAYMENT_LOGO_INPUT_BYTES) {
    throw new Error('Logo image must be under 2 MB.');
  }

  const safeKey = methodKey.toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const dataUrl = await compressPaymentLogoToDataUrl(file);
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const ext = blob.type.includes('png')
    ? 'png'
    : blob.type.includes('webp')
      ? 'webp'
      : 'jpg';
  const storageRef = ref(storage, `branding/payment-logo-${safeKey}-${Date.now()}.${ext}`);

  try {
    const uploadTask = (async () => {
      await uploadBytes(storageRef, blob, {
        contentType: blob.type || 'image/png',
        cacheControl: 'public, max-age=31536000',
      });
      return await getDownloadURL(storageRef);
    })();

    const timeout = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('Firebase Storage upload timed out')), 8000);
    });

    const downloadUrl = await Promise.race([uploadTask, timeout]);
    return { url: downloadUrl, storedInFirebaseStorage: true };
  } catch (err) {
    console.warn('Firebase Storage payment logo upload fallback to compressed image:', err);
    return { url: dataUrl, storedInFirebaseStorage: false };
  }
}


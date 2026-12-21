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

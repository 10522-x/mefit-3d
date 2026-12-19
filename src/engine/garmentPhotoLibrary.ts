import { GarmentCategory } from '../types/garment';

const DB_NAME = 'mefit-garment-library';
const STORE_NAME = 'garments';
const MAX_IMAGE_EDGE = 1400;

export interface StoredGarmentPhoto {
  id: string;
  name: string;
  category: GarmentCategory;
  image: Blob;
  createdAt: number;
}

let databasePromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('无法打开本地衣橱'));
  });

  return databasePromise;
}

function saveRecord(record: StoredGarmentPhoto): Promise<void> {
  return openDatabase().then(
    (database) =>
      new Promise((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, 'readwrite');
        transaction.objectStore(STORE_NAME).put(record);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error ?? new Error('衣服保存失败'));
        transaction.onabort = () => reject(transaction.error ?? new Error('衣服保存失败'));
      })
  );
}

async function optimizeImage(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('请选择图片文件');
  if (file.size > 24 * 1024 * 1024) throw new Error('图片请控制在 24 MB 以内');

  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  if (!context) {
    bitmap.close();
    throw new Error('无法处理这张图片');
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('图片压缩失败'))),
      'image/webp',
      0.92
    );
  });
}

export async function listGarmentPhotos(): Promise<StoredGarmentPhoto[]> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAll();
    request.onsuccess = () =>
      resolve((request.result as StoredGarmentPhoto[]).sort((a, b) => b.createdAt - a.createdAt));
    request.onerror = () => reject(request.error ?? new Error('无法读取本地衣橱'));
  });
}

export async function addGarmentPhoto(
  file: File,
  category: GarmentCategory
): Promise<StoredGarmentPhoto> {
  const image = await optimizeImage(file);
  const name = file.name.replace(/\.[^.]+$/, '').trim().slice(0, 48) || '我的衣服';
  const garment: StoredGarmentPhoto = {
    id: crypto.randomUUID(),
    name,
    category,
    image,
    createdAt: Date.now(),
  };
  await saveRecord(garment);
  return garment;
}

export async function removeGarmentPhoto(id: string): Promise<void> {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite');
    transaction.objectStore(STORE_NAME).delete(id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('删除失败'));
    transaction.onabort = () => reject(transaction.error ?? new Error('删除失败'));
  });
}

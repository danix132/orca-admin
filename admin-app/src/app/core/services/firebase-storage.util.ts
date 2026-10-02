import { FirebaseApp, getApp, getApps, initializeApp } from '@firebase/app';
import { getDownloadURL, getStorage, ref, uploadBytes } from '@firebase/storage';

const firebaseConfig = {
  apiKey: 'AIzaSyDBE5BnxAtd8pkgEGqK2jKCm77C4h-TDHU',
  authDomain: 'orca-internet.firebaseapp.com',
  databaseURL: 'https://orca-internet-default-rtdb.firebaseio.com',
  projectId: 'orca-internet',
  storageBucket: 'orca-internet.firebasestorage.app',
  messagingSenderId: '881782928900',
  appId: '1:881782928900:web:60446907a8570a607c2751',
  measurementId: 'G-X61KTFE88M',
};

let app: FirebaseApp;

function getFirebaseApp(): FirebaseApp {
  if (app) {
    return app;
  }
  if (getApps().length > 0) {
    app = getApp();
    return app;
  }
  app = initializeApp(firebaseConfig);
  return app;
}

function safeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/g, '_');
}

export async function uploadFileToFirebaseStorage(folder: string, file: File): Promise<string> {
  const storage = getStorage(getFirebaseApp());
  const fileName = `${Date.now()}-${safeFileName(file.name)}`;
  const fileRef = ref(storage, `${folder}/${fileName}`);
  await uploadBytes(fileRef, file, { contentType: file.type || 'application/octet-stream' });
  return getDownloadURL(fileRef);
}

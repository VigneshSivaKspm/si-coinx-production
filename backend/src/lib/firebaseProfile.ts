/**
 * The website and the app read a person's role and ban status from their Firebase profile (Firestore `users/{uid}`),
 * while the API reads them from its own database. This keeps the profile in step whenever the API changes them.
 */
import { FieldValue } from 'firebase-admin/firestore';
import { firestore } from './firestoreDb';

interface ProfileSource {
  firebaseUid: string | null;
  email: string;
  name: string;
  role: string;
  isBanned: boolean;
}

export async function syncFirebaseProfile(user: ProfileSource): Promise<void> {
  if (!user.firebaseUid) return; // never signed in through Firebase
  const { firebaseUid, email, name, role, isBanned } = user;
  await firestore()
    .doc(`users/${firebaseUid}`)
    .set({ id: firebaseUid, email, name, role, isBanned, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
}

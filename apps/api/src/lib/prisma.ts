import { PrismaClient } from '@prisma/client';
import { createFirestoreClient } from './firestoreDb';

declare global {
  // eslint-disable-next-line no-var
  var prisma: PrismaClient | undefined;
}

/** The database. Data lives in Firebase Firestore; see firestoreDb.ts. */
export const prisma = global.prisma || createFirestoreClient();

if (process.env.NODE_ENV !== 'production') {
  global.prisma = prisma;
}

/**
 * The API's database, stored in Firebase Firestore.
 *
 * It offers the subset of the Prisma client API that this codebase uses, so routes and services are written as
 * `prisma.wallet.findUnique(...)`. Tables, defaults, unique keys and relations are read from prisma/schema.prisma.
 * Anything outside that subset throws instead of silently returning the wrong result.
 *
 * - One collection per model, prefixed `db_`. firestore.rules denies browsers and apps all access to them; only this
 *   server (which uses a service account) can read or write them.
 * - Firestore has no unique indexes, so each unique value is reserved by a document in `db__unique`.
 * - Every write runs in a Firestore transaction. Writes are held back until the end, because Firestore requires all
 *   reads to happen first; reads inside the transaction still see them.
 * - Filtering Firestore cannot do (OR, text search, relations) happens in memory.
 */
import crypto from 'crypto';
import { Prisma, PrismaClient } from '@prisma/client';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { DocumentReference, Firestore, getFirestore, Query, Timestamp, Transaction } from 'firebase-admin/firestore';

type Row = Record<string, any>;

interface Field {
  name: string;
  kind: string;
  type: string;
  isList: boolean;
  isRequired: boolean;
  isUnique: boolean;
  isUpdatedAt?: boolean;
  hasDefaultValue: boolean;
  default?: any;
  relationName?: string;
  relationFromFields?: readonly string[];
  relationToFields?: readonly string[];
  relationOnDelete?: string;
}

interface Model {
  name: string;
  fields: Field[];
  uniqueFields: string[][];
}

const MODELS = Prisma.dmmf.datamodel.models as unknown as Model[];

export class DatabaseError extends Error {
  constructor(public code: string, message: string) {
    super(message);
    this.name = 'DatabaseError';
  }
}

// ---------------------------------------------------------------- connection

let instance: Firestore | undefined;

export function firestore(): Firestore {
  if (instance) return instance;

  const key = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  let account: any;
  if (key) {
    try {
      account = JSON.parse(key.startsWith('{') ? key : Buffer.from(key, 'base64').toString('utf8'));
    } catch {
      throw new Error('FIREBASE_SERVICE_ACCOUNT is not valid. Paste the whole service account JSON file as its value.');
    }
  } else if (!process.env.FIRESTORE_EMULATOR_HOST && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    throw new Error('The database is not configured. Set FIREBASE_SERVICE_ACCOUNT.');
  }

  const app =
    getApps()[0] ??
    initializeApp({
      ...(account ? { credential: cert(account) } : {}),
      projectId: account?.project_id || process.env.FIREBASE_PROJECT_ID || 'sicoinx',
    });
  instance = getFirestore(app);
  return instance;
}

const collectionOf = (model: Model) => firestore().collection(`db_${model.name}`);
const isDocumentId = (id: string) => id.length > 0 && !id.includes('/') && id !== '.' && id !== '..';

function fromStore(data: Row): Row {
  const row: Row = {};
  for (const [key, value] of Object.entries(data)) row[key] = value instanceof Timestamp ? value.toDate() : value;
  return row;
}

/** Reads and (inside a transaction) buffered writes. */
class Session {
  private pending = new Map<string, { ref: DocumentReference; data: Row | null }>();

  constructor(readonly tx?: Transaction) {}

  async get(ref: DocumentReference): Promise<Row | null> {
    const buffered = this.pending.get(ref.path);
    if (buffered) return buffered.data && { ...buffered.data };
    const snapshot = this.tx ? await this.tx.get(ref) : await ref.get();
    return snapshot.exists ? fromStore(snapshot.data()!) : null;
  }

  async query(collectionId: string, query: Query): Promise<Row[]> {
    const snapshot = this.tx ? await this.tx.get(query) : await query.get();
    const rows = new Map(snapshot.docs.map((doc) => [doc.ref.path, fromStore(doc.data())]));
    for (const [path, { ref, data }] of this.pending) {
      if (ref.parent.id !== collectionId) continue;
      if (data) rows.set(path, { ...data });
      else rows.delete(path);
    }
    return [...rows.values()];
  }

  set(ref: DocumentReference, data: Row) {
    this.pending.set(ref.path, { ref, data });
  }

  delete(ref: DocumentReference) {
    this.pending.set(ref.path, { ref, data: null });
  }

  flush() {
    for (const { ref, data } of this.pending.values()) {
      if (data) this.tx!.set(ref, data);
      else this.tx!.delete(ref);
    }
  }
}

/** All or nothing. Firestore runs `work` again if another request changed the same data in the meantime. */
function transact<T>(work: (session: Session) => Promise<T>): Promise<T> {
  return firestore().runTransaction(
    async (tx) => {
      const session = new Session(tx);
      const result = await work(session);
      session.flush();
      return result;
    },
    { maxAttempts: 25 },
  );
}

// ---------------------------------------------------------------- schema helpers

function modelNamed(name: string): Model {
  const model = MODELS.find((m) => m.name === name);
  if (!model) throw new Error(`Unknown model ${name}`);
  return model;
}

function fieldOf(model: Model, name: string): Field {
  const field = model.fields.find((f) => f.name === name);
  if (!field) throw new Error(`Unknown field ${model.name}.${name}`);
  return field;
}

/** Replaces a compound unique key such as `userId_address: {...}` with its fields. */
function flattenWhere(model: Model, where: Row = {}): Row {
  const flat: Row = {};
  for (const [key, value] of Object.entries(where)) {
    if (model.uniqueFields.some((fields) => fields.join('_') === key)) Object.assign(flat, value);
    else flat[key] = value;
  }
  return flat;
}

/** Which field on this model matches which field on the related model. */
function linkOf(field: Field): { target: Model; local: string; foreign: string } {
  const target = modelNamed(field.type);
  if (field.relationFromFields?.length) {
    return { target, local: field.relationFromFields[0], foreign: field.relationToFields![0] };
  }
  const back = target.fields.find((f) => f.relationName === field.relationName && f.relationFromFields?.length)!;
  return { target, local: back.relationToFields![0], foreign: back.relationFromFields![0] };
}

// ---------------------------------------------------------------- filtering and sorting

const asArray = <T>(value: T | T[] | undefined): T[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

const coerce = (field: Field, value: any) =>
  field.type === 'DateTime' && typeof value === 'string' ? new Date(value) : value;

const comparable = (value: any) => (value instanceof Date ? value.getTime() : value);

function compare(a: any, b: any): number {
  const x = comparable(a);
  const y = comparable(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

function testValue(field: Field, value: any, condition: any): boolean {
  if (condition === null || typeof condition !== 'object' || condition instanceof Date) {
    return comparable(value) === comparable(coerce(field, condition));
  }
  const text = (x: any) => (condition.mode === 'insensitive' ? String(x).toLowerCase() : String(x));
  const equals = (x: any) => comparable(value) === comparable(coerce(field, x));
  const ordered = (x: any) => (value === null ? NaN : compare(value, coerce(field, x)));

  return Object.entries(condition).every(([operator, arg]: [string, any]) => {
    if (arg === undefined || operator === 'mode') return true;
    switch (operator) {
      case 'equals':
        return equals(arg);
      case 'not':
        return !testValue(field, value, arg);
      case 'in':
        return arg.some(equals);
      case 'notIn':
        return !arg.some(equals);
      case 'lt':
        return ordered(arg) < 0;
      case 'lte':
        return ordered(arg) <= 0;
      case 'gt':
        return ordered(arg) > 0;
      case 'gte':
        return ordered(arg) >= 0;
      case 'contains':
        return value !== null && text(value).includes(text(arg));
      case 'startsWith':
        return value !== null && text(value).startsWith(text(arg));
      case 'endsWith':
        return value !== null && text(value).endsWith(text(arg));
      default:
        throw new Error(`Unsupported filter "${operator}" on ${field.name}`);
    }
  });
}

async function matches(session: Session, model: Model, row: Row, where: Row): Promise<boolean> {
  for (const [key, condition] of Object.entries(flattenWhere(model, where))) {
    if (condition === undefined) continue;

    if (key === 'AND' || key === 'NOT') {
      for (const part of asArray<Row>(condition)) {
        if ((await matches(session, model, row, part)) !== (key === 'AND')) return false;
      }
      continue;
    }
    if (key === 'OR') {
      let any = false;
      for (const part of condition as Row[]) {
        if (await matches(session, model, row, part)) {
          any = true;
          break;
        }
      }
      if (!any) return false;
      continue;
    }

    const field = fieldOf(model, key);
    if (field.kind === 'object') {
      if (field.isList) throw new Error(`Filtering on the list ${model.name}.${key} is not supported`);
      const [related] = await relatedRows(session, row, field);
      if (!related || !(await matches(session, linkOf(field).target, related, condition))) return false;
    } else if (!testValue(field, row[key] ?? null, condition)) {
      return false;
    }
  }
  return true;
}

/** Same ordering as PostgreSQL: empty values come last ascending, first descending. */
function sortRows(rows: Row[], orderBy: any) {
  const keys = asArray<Row>(orderBy).flatMap((entry) => Object.entries(entry));
  rows.sort((a, b) => {
    for (const [key, direction] of keys) {
      const x = a[key] ?? null;
      const y = b[key] ?? null;
      const result = x === null || y === null ? Number(x === null) - Number(y === null) : compare(x, y);
      if (result) return direction === 'desc' ? -result : result;
    }
    return 0;
  });
}

// ---------------------------------------------------------------- reading

const isExactValue = (model: Model, key: string, value: unknown) => {
  const field = model.fields.find((f) => f.name === key);
  return !!field && field.kind !== 'object' && field.type !== 'DateTime' && ['string', 'boolean', 'number'].includes(typeof value);
};

const RANGE_OPERATORS: Record<string, FirebaseFirestore.WhereFilterOp> = { lt: '<', lte: '<=', gt: '>', gte: '>=' };

/** Lets Firestore do as much of the filtering as it can without custom indexes, so fewer documents are read. */
function narrowQuery(session: Session, model: Model, where: Row, args: Row): Query {
  const collection = collectionOf(model);
  const conditions = Object.entries(where).filter(([, value]) => value !== undefined);

  const exact = conditions.filter(([key, value]) => isExactValue(model, key, value));
  if (exact.length) return exact.reduce<Query>((query, [key, value]) => query.where(key, '==', value), collection);

  const list = conditions.find(
    ([key, value]: [string, any]) =>
      Array.isArray(value?.in) && value.in.length > 0 && value.in.length <= 30 && isExactValue(model, key, value.in[0]),
  );
  if (list) return collection.where(list[0], 'in', (list[1] as any).in);

  // "Newest N" lists (price history, audit log): sort and limit in Firestore instead of reading everything.
  const order = asArray<Row>(args.orderBy).flatMap((entry) => Object.entries(entry));
  if (!session.tx && order.length === 1 && args.take !== undefined) {
    const [key, direction] = order[0];
    const field = fieldOf(model, key);
    const onlyRangeOnSortKey = conditions.every(
      ([name, value]: [string, any]) => name === key && Object.keys(value ?? {}).every((op) => op in RANGE_OPERATORS),
    );
    if (field.isRequired && onlyRangeOnSortKey) {
      let query: Query = collection;
      for (const [operator, value] of Object.entries(where[key] ?? {})) {
        query = query.where(key, RANGE_OPERATORS[operator], coerce(field, value));
      }
      return query.orderBy(key, direction as 'asc' | 'desc').limit((args.skip ?? 0) + args.take);
    }
  }
  return collection;
}

async function findRows(session: Session, model: Model, args: Row = {}): Promise<Row[]> {
  const where = flattenWhere(model, args.where);

  let candidates: Row[];
  if (typeof where.id === 'string') {
    const row = isDocumentId(where.id) ? await session.get(collectionOf(model).doc(where.id)) : null;
    candidates = row ? [row] : [];
  } else {
    candidates = await session.query(collectionOf(model).id, narrowQuery(session, model, where, args));
  }

  const rows: Row[] = [];
  for (const row of candidates) {
    if (await matches(session, model, row, where)) rows.push(row);
  }
  sortRows(rows, args.orderBy);
  const skip = args.skip ?? 0;
  return rows.slice(skip, args.take === undefined ? undefined : skip + args.take);
}

async function relatedRows(session: Session, row: Row, field: Field, args: Row = {}): Promise<Row[]> {
  const { target, local, foreign } = linkOf(field);
  if (row[local] === null || row[local] === undefined) return [];
  return findRows(session, target, { ...args, where: { ...args.where, [foreign]: row[local] } });
}

/** Applies `select` / `include`. */
async function shape(session: Session, model: Model, row: Row, args: Row = {}): Promise<Row> {
  const result: Row = {};
  if (!args.select) {
    for (const field of model.fields) if (field.kind !== 'object') result[field.name] = row[field.name] ?? null;
  }

  for (const [key, spec] of Object.entries<any>(args.select ?? args.include ?? {})) {
    if (!spec) continue;
    const field = fieldOf(model, key);
    if (field.kind !== 'object') {
      result[key] = row[key] ?? null;
      continue;
    }
    const nested = spec === true ? {} : spec;
    const { where, orderBy, take, skip } = nested;
    const found = await relatedRows(session, row, field, { where, orderBy, take, skip });
    const shaped = await Promise.all(found.map((r) => shape(session, linkOf(field).target, r, nested)));
    result[key] = field.isList ? shaped : (shaped[0] ?? null);
  }
  return result;
}

// ---------------------------------------------------------------- writing

/** Reserves new unique values and releases the ones no longer used. */
async function claimUniqueValues(session: Session, model: Model, before: Row | null, after: Row | null) {
  const keys = [...model.fields.filter((f) => f.isUnique).map((f) => [f.name]), ...model.uniqueFields];

  for (const fields of keys) {
    const refFor = (row: Row | null) => {
      if (!row || fields.some((f) => row[f] === null || row[f] === undefined)) return null;
      const hash = crypto.createHash('sha256').update(JSON.stringify(fields.map((f) => row[f]))).digest('hex');
      return firestore().collection('db__unique').doc(`${model.name}.${fields.join('_')}.${hash}`);
    };
    const oldRef = refFor(before);
    const newRef = refFor(after);
    if (oldRef?.path === newRef?.path) continue;

    if (newRef) {
      const owner = await session.get(newRef);
      if (owner && owner.id !== after!.id) {
        throw new DatabaseError('P2002', `Unique constraint failed on ${model.name} (${fields.join(', ')})`);
      }
      session.set(newRef, { id: after!.id });
    }
    if (oldRef) session.delete(oldRef);
  }
}

function defaultValue(spec: any) {
  if (spec && typeof spec === 'object' && 'name' in spec) {
    if (spec.name === 'now') return new Date();
    if (spec.name.startsWith('uuid')) return crypto.randomUUID();
    throw new Error(`Unsupported default ${spec.name}()`);
  }
  return spec;
}

async function createRow(session: Session, model: Model, data: Row): Promise<Row> {
  const row: Row = {};
  const children: [Field, any][] = [];

  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    const field = fieldOf(model, key);
    if (field.kind === 'object') children.push([field, value]);
    else row[key] = coerce(field, value);
  }

  for (const field of model.fields) {
    if (field.kind === 'object') continue;
    if (row[field.name] === undefined) {
      if (field.isUpdatedAt) row[field.name] = new Date();
      else if (field.hasDefaultValue) row[field.name] = defaultValue(field.default);
      else row[field.name] = null;
    }
    if (field.isRequired && row[field.name] === null) {
      throw new Error(`Missing required field ${model.name}.${field.name}`);
    }
  }

  if (!isDocumentId(row.id)) throw new Error(`Invalid ${model.name} id`);
  const ref = collectionOf(model).doc(row.id);
  if (await session.get(ref)) throw new DatabaseError('P2002', `Unique constraint failed on ${model.name} (id)`);
  await claimUniqueValues(session, model, null, row);
  session.set(ref, row);

  for (const [field, value] of children) {
    if (!value.create || field.relationFromFields?.length) {
      throw new Error(`Unsupported nested write on ${model.name}.${field.name}`);
    }
    const { target, local, foreign } = linkOf(field);
    for (const child of asArray<Row>(value.create)) {
      await createRow(session, target, { ...child, [foreign]: row[local] });
    }
  }
  return row;
}

async function updateRow(session: Session, model: Model, row: Row, data: Row): Promise<Row> {
  const next: Row = { ...row };

  for (const [key, value] of Object.entries<any>(data)) {
    if (value === undefined) continue;
    const field = fieldOf(model, key);
    if (field.kind === 'object') throw new Error(`Unsupported nested write on ${model.name}.${key}`);

    if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
      if ('increment' in value) next[key] = (row[key] ?? 0) + value.increment;
      else if ('decrement' in value) next[key] = (row[key] ?? 0) - value.decrement;
      else if ('set' in value) next[key] = coerce(field, value.set);
      else throw new Error(`Unsupported update on ${model.name}.${key}`);
    } else {
      if (value === null && field.isRequired) throw new Error(`${model.name}.${key} cannot be empty`);
      next[key] = coerce(field, value);
    }
  }
  for (const field of model.fields) {
    if (field.isUpdatedAt && data[field.name] === undefined) next[field.name] = new Date();
  }
  if (next.id !== row.id) throw new Error(`Changing a ${model.name} id is not supported`);

  await claimUniqueValues(session, model, row, next);
  session.set(collectionOf(model).doc(next.id), next);
  return next;
}

/** Deletes a row and applies the schema's onDelete rules to everything that points at it. */
async function deleteRow(session: Session, model: Model, row: Row): Promise<void> {
  for (const other of MODELS) {
    for (const field of other.fields) {
      if (field.kind !== 'object' || field.type !== model.name || !field.relationFromFields?.length) continue;
      const from = field.relationFromFields[0];
      const dependents = await findRows(session, other, { where: { [from]: row[field.relationToFields![0]] } });
      for (const dependent of dependents) {
        if (field.relationOnDelete === 'Cascade') await deleteRow(session, other, dependent);
        else if (field.relationOnDelete === 'SetNull') await updateRow(session, other, dependent, { [from]: null });
        else throw new DatabaseError('P2003', `${model.name} is still used by ${other.name}`);
      }
    }
  }
  await claimUniqueValues(session, model, row, null);
  session.delete(collectionOf(model).doc(row.id));
}

// ---------------------------------------------------------------- client

/**
 * Like Prisma, an operation only starts when it is awaited, so `$transaction([a, b])` can run several of them
 * together.
 */
function operation<T>(bound: Session | undefined, writes: boolean, run: (session: Session) => Promise<T>) {
  let started: Promise<T> | undefined;
  const start = () => (started ??= bound ? run(bound) : writes ? transact(run) : run(new Session()));
  return {
    run,
    then: (onValue?: any, onError?: any) => start().then(onValue, onError),
    catch: (onError?: any) => start().catch(onError),
    finally: (onDone?: any) => start().finally(onDone),
  };
}

function modelClient(model: Model, bound?: Session) {
  const read = <T>(run: (session: Session) => Promise<T>) => operation(bound, false, run);
  const write = <T>(run: (session: Session) => Promise<T>) => operation(bound, true, run);

  const findOne = async (session: Session, args: Row) => {
    const [row] = await findRows(session, model, { ...args, take: 1 });
    return row ?? null;
  };
  const findExisting = async (session: Session, args: Row) => {
    const row = await findOne(session, { where: requireKey(args.where) });
    if (!row) throw new DatabaseError('P2025', `${model.name} not found`);
    return row;
  };
  /** Stops a missing id from matching, and so changing, an arbitrary row. */
  const requireKey = (where: Row | undefined) => {
    if (!where || !Object.values(where).some((v) => v !== undefined)) {
      throw new Error(`A unique key is required to look up one ${model.name}`);
    }
    return where;
  };
  const shapeFound = async (session: Session, row: Row | null, args: Row) => row && shape(session, model, row, args);

  return {
    findUnique: (args: Row) =>
      read(async (s) => shapeFound(s, await findOne(s, { where: requireKey(args.where) }), args)),

    findFirst: (args: Row = {}) => read(async (s) => shapeFound(s, await findOne(s, args), args)),

    findMany: (args: Row = {}) =>
      read(async (s) => Promise.all((await findRows(s, model, args)).map((row) => shape(s, model, row, args)))),

    count: (args: Row = {}) =>
      read(async (s) => {
        const conditions = Object.entries(flattenWhere(model, args.where)).filter(([, v]) => v !== undefined);
        if (!s.tx && conditions.every(([key, value]) => isExactValue(model, key, value))) {
          const query = conditions.reduce<Query>((q, [key, value]) => q.where(key, '==', value), collectionOf(model));
          return (await query.count().get()).data().count;
        }
        return (await findRows(s, model, { where: args.where })).length;
      }),

    groupBy: (args: Row) =>
      read(async (s) => {
        const groups = new Map<string, { values: Row; count: number }>();
        for (const row of await findRows(s, model, { where: args.where })) {
          const values = Object.fromEntries((args.by as string[]).map((key) => [key, row[key]]));
          const id = JSON.stringify(values);
          const group = groups.get(id) ?? { values, count: 0 };
          group.count++;
          groups.set(id, group);
        }
        return [...groups.values()].map(({ values, count }) => ({
          ...values,
          _count:
            typeof args._count === 'object'
              ? Object.fromEntries(Object.keys(args._count).map((key) => [key, count]))
              : count,
        }));
      }),

    create: (args: Row) => write(async (s) => shape(s, model, await createRow(s, model, args.data), args)),

    update: (args: Row) =>
      write(async (s) => shape(s, model, await updateRow(s, model, await findExisting(s, args), args.data), args)),

    upsert: (args: Row) =>
      write(async (s) => {
        const existing = await findOne(s, { where: requireKey(args.where) });
        const row = existing
          ? await updateRow(s, model, existing, args.update)
          : await createRow(s, model, args.create);
        return shape(s, model, row, args);
      }),

    delete: (args: Row) =>
      write(async (s) => {
        const row = await findExisting(s, args);
        const result = await shape(s, model, row, args);
        await deleteRow(s, model, row);
        return result;
      }),

    updateMany: (args: Row) =>
      write(async (s) => {
        const rows = await findRows(s, model, { where: args.where });
        for (const row of rows) await updateRow(s, model, row, args.data);
        return { count: rows.length };
      }),

    deleteMany: (args: Row = {}) =>
      write(async (s) => {
        const rows = await findRows(s, model, { where: args.where });
        for (const row of rows) await deleteRow(s, model, row);
        return { count: rows.length };
      }),
  };
}

function modelClients(bound?: Session): Record<string, any> {
  return Object.fromEntries(
    MODELS.map((model) => [model.name[0].toLowerCase() + model.name.slice(1), modelClient(model, bound)]),
  );
}

export function createFirestoreClient(): PrismaClient {
  return {
    ...modelClients(),
    /** Accepts a callback or an array of operations, like Prisma. */
    $transaction: (work: any) =>
      transact(async (session) => {
        if (typeof work === 'function') return work(modelClients(session));
        const results = [];
        for (const item of work) results.push(await item.run(session));
        return results;
      }),
    /** Only used by the health check: proves the database is reachable. */
    $queryRaw: async () => {
      await firestore().collection('db__health').limit(1).get();
      return [];
    },
    $connect: async () => {},
    $disconnect: async () => {
      await instance?.terminate();
    },
  } as unknown as PrismaClient;
}

import mongoose from 'mongoose';

const MONGODB_URI = process.env.MONGODB_URI!;
if (!MONGODB_URI) throw new Error('MONGODB_URI not set (copy .env.example to .env)');

declare global {
  // eslint-disable-next-line no-var
  var _limsMongooseCache: { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null };
}

const cache =
  global._limsMongooseCache ?? (global._limsMongooseCache = { conn: null, promise: null });

export async function connectDB() {
  if (cache.conn) return cache.conn;
  if (!cache.promise) {
    cache.promise = mongoose.connect(MONGODB_URI, { bufferCommands: false });
  }
  cache.conn = await cache.promise;
  return cache.conn;
}

/**
 * Runs `fn` inside a replica-set transaction when the deployment supports
 * transactions (Atlas, local single-node replica set) and transparently falls
 * back to a plain write on standalone mongod, where transactions are
 * unavailable. `fn` receives the session (or null) to attach to its writes.
 */
export async function withTxn<T>(
  fn: (session: mongoose.ClientSession | null) => Promise<T>,
): Promise<T> {
  await connectDB();
  try {
    const session = await mongoose.startSession();
    try {
      let result!: T;
      await session.withTransaction(async () => {
        result = await fn(session);
      });
      return result;
    } finally {
      session.endSession();
    }
  } catch (e) {
    const err = e as { message?: string; codeName?: string; code?: number };
    const msg = String(err?.message ?? '');
    const unsupported =
      /replica set|transaction|read concern|write concern|not supported/i.test(msg) ||
      err?.codeName === 'InvalidOptions' ||
      err?.code === 20 ||
      err?.code === 40;
    if (unsupported) return fn(null);
    throw e;
  }
}

export { mongoose };

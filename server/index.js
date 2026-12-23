import { createServer } from './server.js';
import { openMemoryStores } from './stores/memory.js';

const PORT = Number(process.env.PORT ?? 8080);
const HOST = process.env.HOST ?? '127.0.0.1';
const MONGODB_URI = process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/chatly_v3';

async function openStores() {
  if (process.argv.includes('--memory')) {
    console.log('🧪 Keeping everything in memory. It is gone when the server stops.');
    return openMemoryStores();
  }
  const { openMongoStores } = await import('./stores/mongodb.js');
  try {
    const stores = await openMongoStores(MONGODB_URI);
    console.log('📦 Connected to MongoDB');
    return stores;
  } catch (error) {
    console.error(`❌ Cannot connect to MongoDB: ${error.message}`);
    console.error('   Start MongoDB, or try the demo without it: npm run start:memory');
    process.exit(1);
  }
}

const stores = await openStores();
const server = await createServer({ stores, port: PORT, host: HOST });
console.log(`🚀 Chatly server running on http://${HOST}:${server.port}`);

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  console.log('\n🛑 Shutting down...');
  await server.close();
  await stores.close();
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

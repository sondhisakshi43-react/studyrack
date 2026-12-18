/**
 * One-time setup: creates the Pinecone index StudyRack needs.
 *   npm run pinecone:setup
 *
 * StudyRack makes its own vectors with Gemini, so this is a classic dense
 * index (no integrated embedding model): dimension = EMBEDDING_DIMENSIONS
 * (768 by default), metric cosine, serverless on AWS us-east-1 (free Starter plan).
 * Reads PINECONE_API_KEY, PINECONE_INDEX and EMBEDDING_DIMENSIONS from backend/.env.
 */
import 'dotenv/config';
import { Pinecone } from '@pinecone-database/pinecone';

const apiKey = process.env.PINECONE_API_KEY?.trim();
const name = process.env.PINECONE_INDEX?.trim() || 'studyrack';
const dimension = Number(process.env.EMBEDDING_DIMENSIONS) || 768;

if (!apiKey) {
  console.error('PINECONE_API_KEY is empty. Put your key in backend/.env first.');
  process.exit(1);
}

const pc = new Pinecone({ apiKey });

const existing = await pc.describeIndex(name).catch((err) => {
  if (err.name === 'PineconeNotFoundError' || /not ?found|404/i.test(err.message)) return null;
  throw err;
});

if (existing) {
  const ok = existing.dimension === dimension && existing.metric === 'cosine';
  console.log(`Index "${name}" already exists: dimension ${existing.dimension}, metric ${existing.metric}, status ${existing.status?.state}.`);
  if (!ok) {
    console.error(
      `It does not match what StudyRack needs (dimension ${dimension}, metric cosine).\n` +
        `Delete it in the Pinecone console (Indexes -> "${name}" -> Delete) and run this script again.`,
    );
    process.exit(1);
  }
  console.log('It matches. Nothing to do.');
  process.exit(0);
}

console.log(`Creating index "${name}" (dimension ${dimension}, cosine, serverless aws/us-east-1)...`);
await pc.createIndex({
  name,
  dimension,
  metric: 'cosine',
  vectorType: 'dense',
  spec: { serverless: { cloud: 'aws', region: 'us-east-1' } },
  waitUntilReady: true,
  timeout: 180_000,
});
console.log(`Index "${name}" is ready. Set VECTOR_STORE=pinecone in backend/.env and restart the backend.`);

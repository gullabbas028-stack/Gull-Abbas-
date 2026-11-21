import { MongoClient, type Db, type Document } from 'mongodb';
import {
  DEVELOPER_PROFILE,
  PROJECTS,
  SKILL_CATEGORIES,
  TIMELINE_EXPERIENCE,
} from '../../src/data/portfolioData';

type MongoGlobal = typeof globalThis & {
  portfolioMongoClient?: MongoClient;
  portfolioMongoPromise?: Promise<MongoClient>;
  portfolioSeedPromise?: Promise<void>;
};

const globalMongo = globalThis as MongoGlobal;
type StoredDocument = Document & { _id: string };

export async function getDatabase(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not configured.');

  if (!globalMongo.portfolioMongoPromise) {
    const client = new MongoClient(uri);
    globalMongo.portfolioMongoClient = client;
    globalMongo.portfolioMongoPromise = client.connect();
  }

  const client = await globalMongo.portfolioMongoPromise;
  return client.db();
}

export async function seedLegacyContent(db: Db): Promise<void> {
  if (!globalMongo.portfolioSeedPromise) {
    globalMongo.portfolioSeedPromise = (async () => {
      const projects = db.collection<StoredDocument>('projects');
      if ((await projects.countDocuments({})) === 0) {
        await projects.bulkWrite(
          PROJECTS.map((project, order) => ({
            updateOne: {
              filter: { _id: project.id },
              update: { $setOnInsert: { ...project, order, createdAt: new Date() } },
              upsert: true,
            },
          })),
        );
      }

      const skills = db.collection<StoredDocument>('skills');
      if ((await skills.countDocuments({})) === 0) {
        const entries = SKILL_CATEGORIES.flatMap((category, categoryOrder) =>
          category.skills.map((skill, order) => ({
            _id: `${category.id}-${skill.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
            ...skill,
            categoryId: category.id,
            category: category.label,
            categoryOrder,
            order,
            createdAt: new Date(),
          })),
        );
        if (entries.length) {
          await skills.bulkWrite(
            entries.map((entry) => ({
              updateOne: {
                filter: { _id: entry._id },
                update: { $setOnInsert: entry },
                upsert: true,
              },
            })),
          );
        }
      }

      const experience = db.collection<StoredDocument>('experience');
      if ((await experience.countDocuments({})) === 0) {
        await experience.bulkWrite(
          TIMELINE_EXPERIENCE.map((entry, order) => ({
            updateOne: {
              filter: { _id: `legacy-${order}` },
              update: {
                $setOnInsert: { ...entry, order, current: false, createdAt: new Date() },
              },
              upsert: true,
            },
          })),
        );
      }

      const profiles = db.collection<StoredDocument>('profiles');
      await profiles.updateOne(
        { _id: 'main' },
        { $setOnInsert: { ...DEVELOPER_PROFILE, createdAt: new Date() } },
        { upsert: true },
      );

      await db.collection<StoredDocument>('messages').createIndex({ submittedAt: -1 });
      await db.collection<StoredDocument>('media').createIndex({ uploadedAt: -1 });
      await db.collection<StoredDocument>('rateLimits').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    })();
  }

  await globalMongo.portfolioSeedPromise;
}

export function idFromDocument<T extends { _id: unknown }>(document: T) {
  const { _id, ...rest } = document;
  return { ...rest, id: String(_id) };
}

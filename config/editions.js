import { readFileSync } from 'node:fs';
import mongoose from 'mongoose';
import Book from '../models/Book.js';

const editions = JSON.parse(readFileSync(new URL('./editionCatalog.json', import.meta.url), 'utf8'));
export const catalogFilter = { published: true };

export async function syncEditions() {
  const migrations = mongoose.connection.collection('readifyMigrations');
  const key = 'publish-editions-v1';
  if (await migrations.findOne({ _id: key })) return;
  await Book.bulkWrite(editions.map(({ _id, slug, title, author, description, pages, genre }) => ({
    updateOne: {
      filter: { _id },
      update: { $set: { published: true }, $setOnInsert: { title, author, description, pages, genre, featured: true,
        coverGradient: 'linear-gradient(135deg,#263c35,#111)',
        coverImage: '/editions/' + slug + '.jpg', readerFile: '/editions/' + slug + '.pdf' } },
      upsert: true,
    },
  })));
  await migrations.updateOne({ _id: key }, { $setOnInsert: { completedAt: new Date() } }, { upsert: true });
}

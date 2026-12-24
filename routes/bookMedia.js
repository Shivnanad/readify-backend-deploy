import express from 'express';
import mongoose from 'mongoose';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';

const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'bookMedia' });
const signatures = [
  ['application/pdf', '255044462d'], ['image/png', '89504e470d0a1a0a'], ['image/jpeg', 'ffd8ff'],
];
export const receiveMedia = express.raw({ type: signatures.map(([type]) => type), limit: '25mb' });
export async function uploadMedia(req, res) {
  const match = signatures.find(([type, prefix]) => req.is(type) && Buffer.isBuffer(req.body) && req.body.subarray(0, prefix.length / 2).toString('hex') === prefix);
  if (!match) return res.status(400).json({ error: 'Choose a PDF, PNG or JPEG file.' });
  const file = bucket().openUploadStream('book-asset', { metadata: { mime: match[0] } });
  await pipeline(Readable.from([req.body]), file);
  res.status(201).json({ url: '/api/book-media/' + file.id });
}
export async function readMedia(req, res) {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) return res.sendStatus(404);
  const id = new mongoose.Types.ObjectId(req.params.id);
  const store = bucket();
  const file = await store.find({ _id: id }).next();
  if (!file) return res.sendStatus(404);
  res.set({ 'Content-Type': file.metadata.mime, 'Content-Length': String(file.length),
    'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'" });
  if (req.method === 'HEAD') return res.end();
  await pipeline(store.openDownloadStream(id), res);
}

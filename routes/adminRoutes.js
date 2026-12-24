import express from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Book from '../models/Book.js';
import ReadingProgress from '../models/ReadingProgress.js';
import UserBookList from '../models/UserBookList.js';
import Review from '../models/Review.js';
import Otp from '../models/Otp.js';
import { protect } from '../middleware/auth.js';
import { receiveMedia, uploadMedia } from './bookMedia.js';

const routeHandler = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
const router = express.Router();
router.use((req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  if (!req.headers.authorization?.startsWith('Bearer ')) return res.sendStatus(401);
  next();
}, protect, (req, res, next) => req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Administrator access required.' }));
router.post('/media', receiveMedia, routeHandler(uploadMedia));

const userFields = 'name email bio yearlyBookGoal favoriteGenres role createdAt updatedAt';
function bad(message) { throw Object.assign(new Error(message), { status: 400 }); }
function fields(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !allowed.includes(key))) bad('Invalid fields.');
  return { ...body };
}
function textField(data, key, limit, required = false) {
  if (!(key in data) && !required) return;
  if (typeof data[key] !== 'string' || data[key].trim().length > limit || (required && !data[key].trim())) bad('Check the ' + key + ' field.');
  data[key] = data[key].trim();
}
function bookData(body, create) {
  const d = fields(body, ['title','author','genre','description','coverImage','readerFile','pages','featured','rating']);
  for (const key of ['title','author']) textField(d,key,240,create || key in d);
  textField(d,'genre',100); textField(d,'description',12000);
  for (const key of ['coverImage','readerFile']) {
    textField(d,key,2048);
    if (d[key] && (!/^(\/(?!\/)|https:\/\/)/i.test(d[key]) || /[\s\\<>"'\x00-\x1f]/.test(d[key]))) bad('Use a site path or HTTPS URL for ' + key + '.');
  }
  if ('pages' in d && d.pages !== null && (!Number.isSafeInteger(d.pages) || d.pages < 1)) bad('Pages must be a positive whole number.');
  if ('rating' in d && (!Number.isFinite(d.rating) || d.rating < 0 || d.rating > 5)) bad('Rating must be between 0 and 5.');
  if ('featured' in d && typeof d.featured !== 'boolean') bad('Invalid featured value.');
  return { ...d, published:true, ...(create && {coverGradient:'linear-gradient(135deg,#263c35,#111)'}) };
}
async function userData(body, create) {
  const d = fields(body, ['name','email','bio','yearlyBookGoal','favoriteGenres','password']);
  textField(d,'name',60,create || 'name' in d); textField(d,'email',254,create || 'email' in d); textField(d,'bio',240);
  if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) bad('Enter a valid email address.');
  if ('favoriteGenres' in d && (!Array.isArray(d.favoriteGenres) || d.favoriteGenres.length > 10 || d.favoriteGenres.some(x=>typeof x !== 'string' || x.length>100))) bad('Enter up to ten genres.');
  if ('yearlyBookGoal' in d && (!Number.isInteger(d.yearlyBookGoal) || d.yearlyBookGoal<1 || d.yearlyBookGoal>365)) bad('Choose a goal from 1 to 365.');
  if (create || 'password' in d) {
    if (typeof d.password !== 'string' || d.password.length < 8 || Buffer.byteLength(d.password)>72) bad('Use a password of at least 8 characters and at most 72 bytes.');
    d.password = await bcrypt.hash(d.password,12);
  }
  return d;
}

router.param('id', (req,res,next,id)=>mongoose.isObjectIdOrHexString(id) ? next() : res.sendStatus(404));
for (const [resource,Model,parse] of [['books',Book,bookData],['users',User,userData]]) {
  const isUser = resource === 'users';
  const route = '/' + resource;
  const projection = isUser ? userFields : '-__v';
  router.get(route, routeHandler(async (req,res)=>{
    const query = String(req.query.q || '').trim().slice(0,160);
    const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i');
    const filter = query ? { $or: (isUser?['name','email']:['title','author','genre']).map(key=>({[key]:pattern})) } : {};
    const page = Math.max(1, Math.min(100000,parseInt(req.query.page,10)||1));
    const [items,total] = await Promise.all([Model.find(filter).select(projection).sort({createdAt:-1,_id:-1}).skip((page-1)*25).limit(25).lean(), Model.countDocuments(filter)]);
    res.json({items,total,page});
  }));
  router.post(route, routeHandler(async (req,res)=>{
    const doc = await Model.create(await parse(req.body,true));
    res.status(201).json(await Model.findById(doc._id).select(projection));
  }));
  router.get(route+'/:id',routeHandler(async(req,res)=>{
    const doc = await Model.findById(req.params.id).select(projection).lean();
    if (!doc) return res.sendStatus(404);
    res.json(doc);
  }));
  const editable = (req) => ({_id:req.params.id,...(isUser && {role:{$ne:'admin'}})});
  router.patch(route+'/:id',routeHandler(async(req,res)=>{
    const d = await parse(req.body,false);
    const invalidate = isUser && (d.password || d.email);
    const doc = await Model.findOneAndUpdate(editable(req),{$set:d,...(invalidate && {$inc:{sessionVersion:1},$unset:{resetDigest:1,resetExpires:1}})},{new:true,runValidators:true}).select(projection);
    if (!doc) return res.status(404).json({error:'Record missing or protected.'});
    res.json(doc);
  }));
  router.delete(route+'/:id',routeHandler(async(req,res)=>{
    const doc=await Model.findOne(editable(req));
    if (!doc) return res.status(404).json({error:'Record missing or protected.'});
    const filter = isUser ? {user:doc._id} : {book:doc._id};
    await Promise.all([ReadingProgress.deleteMany(filter),UserBookList.deleteMany(filter),Review.deleteMany(filter),
      ...(isUser ? [Otp.deleteMany({email:doc.email}),Review.updateMany({['votes.'+doc.id]:{$exists:true}},{$unset:{['votes.'+doc.id]:1}})] : [])]);
    await Model.deleteOne(editable(req));
    res.sendStatus(204);
  }));
}

router.get('/users/:id/activity',routeHandler(async(req,res)=>{
  const filter={user:req.params.id};
  const [shelves,reading,reviews]=await Promise.all([
    UserBookList.find(filter).populate('book','title').lean(),
    ReadingProgress.find(filter).populate('book','title').lean(),
    Review.find(filter).populate({path:'book',model:Book,select:'title'}).select('-votes').lean()
  ]);
  res.json({shelves,reading,reviews});
}));
router.use((err,req,res,next)=>{
  if (res.headersSent) return next(err);
  if(err.code===11000) return res.status(409).json({error:'This record already exists.'});
  const status=err.status || (err.name==='ValidationError'?400:500);
  res.status(status).json({error:status>=500?'Could not complete the database operation.':err.message});
});
export default router;

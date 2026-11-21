import { createHmac, createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import bcrypt from 'bcryptjs';
import { v2 as cloudinary } from 'cloudinary';
import type { Collection, Db, Document } from 'mongodb';
import { getDatabase, idFromDocument, seedLegacyContent } from './lib/db';

type Request = IncomingMessage & { body?: unknown };
type Entity = 'projects' | 'skills' | 'experience';
type ApiResult = { status: number; body: Record<string, unknown> };
type CloudinaryAsset = { secure_url: string; public_id: string; resource_type: string };
type StoredDocument = Document & { _id: string };

export const config = {
  api: {
    bodyParser: false,
  },
};

const COOKIE_NAME = 'portfolio_admin';
const SESSION_SECONDS = 8 * 60 * 60;
const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
const uploadTypes: Record<string, 'image' | 'raw'> = {
  'image/jpeg': 'image',
  'image/png': 'image',
  'image/webp': 'image',
  'image/gif': 'image',
  'application/pdf': 'raw',
};

class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function respond(res: ServerResponse, status: number, body: Record<string, unknown>) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(body));
}

function readCookie(request: Request, name: string): string | undefined {
  const cookie = request.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return cookie?.slice(name.length + 1);
}

function signingKey(): string {
  const hash = process.env.ADMIN_PASSWORD_HASH;
  if (!hash) throw new Error('ADMIN_PASSWORD_HASH is not configured.');
  return createHash('sha256').update(hash).digest('hex');
}

function sign(value: string): string {
  return createHmac('sha256', signingKey()).update(value).digest('base64url');
}

function createSession(email: string): string {
  const payload = Buffer.from(
    JSON.stringify({ email, expiresAt: Date.now() + SESSION_SECONDS * 1000, nonce: randomUUID() }),
  ).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

function isSessionValid(request: Request): boolean {
  const token = readCookie(request, COOKIE_NAME);
  if (!token) return false;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra) return false;

  const expected = Buffer.from(sign(payload));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return false;

  try {
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      email?: string;
      expiresAt?: number;
    };
    return (
      session.email === process.env.ADMIN_EMAIL &&
      typeof session.expiresAt === 'number' &&
      session.expiresAt > Date.now()
    );
  } catch {
    return false;
  }
}

function cookieHeader(value: string, maxAge: number): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${COOKIE_NAME}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure}`;
}

function requireCredentials(): { email: string; passwordHash: string } {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const passwordHash = process.env.ADMIN_PASSWORD_HASH;
  if (!email || !passwordHash || !/^\$2[aby]\$/.test(passwordHash)) {
    throw new Error('ADMIN_EMAIL and a bcrypt ADMIN_PASSWORD_HASH must be configured.');
  }
  return { email, passwordHash };
}

function validateOrigin(request: Request): boolean {
  const origin = request.headers.origin;
  if (!origin) return true;
  const forwardedHost = request.headers['x-forwarded-host'];
  const host = Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost ?? request.headers.host;
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

async function parseJson(request: Request, maxBytes = 256 * 1024): Promise<unknown> {
  const contentLength = Number(request.headers['content-length'] || 0);
  if (contentLength > maxBytes) throw new ApiError(413, 'Request body is too large.');
  if (request.body !== undefined) return request.body;
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    length += buffer.length;
    if (length > maxBytes) throw new ApiError(413, 'Request body is too large.');
    chunks.push(buffer);
  }
  if (length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw new ApiError(400, 'Request body must be valid JSON.');
  }
}

async function parseRawBody(request: Request): Promise<Buffer> {
  const contentLength = Number(request.headers['content-length'] || 0);
  if (contentLength > MAX_UPLOAD_BYTES) throw new ApiError(413, 'Files must be 3 MB or smaller.');
  if (Buffer.isBuffer(request.body)) return request.body;
  if (typeof request.body === 'string') return Buffer.from(request.body, 'binary');
  if (request.body !== undefined) throw new ApiError(400, 'Upload body must be binary.');
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    length += buffer.length;
    if (length > MAX_UPLOAD_BYTES) throw new ApiError(413, 'Files must be 3 MB or smaller.');
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

function validFileSignature(buffer: Buffer, contentType: string): boolean {
  if (contentType === 'image/jpeg') return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (contentType === 'image/png') return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (contentType === 'image/gif') return ['GIF87a', 'GIF89a'].includes(buffer.subarray(0, 6).toString('ascii'));
  if (contentType === 'image/webp') {
    return buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (contentType === 'application/pdf') return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  return false;
}

function objectBody(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized.length <= maxLength ? normalized : null;
}

function safeUrl(value: unknown): string | null {
  const result = text(value, 2048);
  if (result === '') return '';
  if (!result) return null;
  try {
    const parsed = new URL(result);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? result : null;
  } catch {
    return null;
  }
}

function safeStringArray(value: unknown, itemLimit = 50): string[] | null {
  if (!Array.isArray(value) || value.length > itemLimit) return null;
  const entries = value.map((item) => text(item, 300));
  return entries.every((item) => item !== null) ? (entries as string[]) : null;
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

function validateEntity(kind: Entity, body: Record<string, unknown>): Record<string, unknown> | null {
  const order = Number(body.order);
  if (!Number.isInteger(order) || order < 0 || order > 10000) return null;

  if (kind === 'projects') {
    const title = text(body.title, 120);
    const description = text(body.description, 2000);
    const techStack = safeStringArray(body.techStack);
    const liveUrl = safeUrl(body.liveUrl);
    const githubUrl = safeUrl(body.githubUrl);
    const image = safeUrl(body.image);
    if (!title || !description || !techStack || liveUrl === null || githubUrl === null || image === null) {
      return null;
    }
    return {
      ...body,
      title,
      description,
      techStack,
      liveUrl,
      githubUrl,
      image,
      order,
      featured: body.featured === true,
    };
  }

  if (kind === 'skills') {
    const name = text(body.name, 80);
    const category = text(body.category, 80);
    const experience = text(body.experience, 120);
    const iconName = text(body.iconName, 50);
    const level = Number(body.level);
    if (!name || !category || !experience || !iconName || !Number.isInteger(level) || level < 0 || level > 100) {
      return null;
    }
    return { ...body, name, category, experience, iconName, level, order };
  }

  const role = text(body.role, 120);
  const organization = text(body.organization, 120);
  const period = text(body.period, 80);
  const description = text(body.description, 3000);
  const location = text(body.location, 120);
  const achievements = safeStringArray(body.achievements);
  const skills = safeStringArray(body.skills);
  if (!role || !organization || !period || !description || !location || !achievements || !skills) {
    return null;
  }
  return {
    ...body,
    role,
    organization,
    period,
    description,
    location,
    achievements,
    skills,
    type: body.type === 'education' ? 'education' : 'experience',
    current: body.current === true,
    order,
  };
}

function publicDocument<T extends Document>(document: T) {
  return idFromDocument(document as T & { _id: unknown });
}

function entityCollection(db: Db, kind: Entity): Collection<StoredDocument> {
  return db.collection<StoredDocument>(kind);
}

function getCollection(db: Db, name: string): Collection<StoredDocument> {
  return db.collection<StoredDocument>(name);
}

async function rateLimit(
  db: Db,
  request: Request,
  action: 'login' | 'contact',
  identity: string,
  maxAttempts: number,
  windowMs: number,
): Promise<boolean> {
  const forwarded = request.headers['x-forwarded-for'];
  const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0])?.trim() || 'unknown';
  const timeBucket = Math.floor(Date.now() / windowMs);
  const rateSecret = process.env.ADMIN_PASSWORD_HASH || process.env.MONGODB_URI;
  if (!rateSecret) throw new Error('MONGODB_URI is not configured.');
  const ipHash = createHmac('sha256', rateSecret).update(ip).digest('hex');
  const ids = [`${action}:ip:${ipHash}:${timeBucket}`];
  if (identity) {
    const identityHash = createHmac('sha256', rateSecret).update(`${ip}:${identity}`).digest('hex');
    ids.push(`${action}:identity:${identityHash}:${timeBucket}`);
  }
  const expiresAt = new Date((timeBucket + 2) * windowMs);
  const limits = getCollection(db, 'rateLimits');
  await Promise.all(ids.map((id) =>
    limits.updateOne(
      { _id: id },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
      { upsert: true },
    ),
  ));
  const records = await limits.find({ _id: { $in: ids } }).toArray();
  return records.length === ids.length && records.every(
    (record) => typeof record.count === 'number' && record.count <= maxAttempts,
  );
}

async function uploadToCloudinary(buffer: Buffer, resourceType: 'image' | 'raw', filename: string) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Cloudinary server credentials are not configured.');
  }
  cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });

  return await new Promise<CloudinaryAsset>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        resource_type: resourceType,
        folder: 'portfolio',
        use_filename: true,
        unique_filename: true,
        filename_override: filename,
        allowed_formats: resourceType === 'raw' ? ['pdf'] : ['jpg', 'jpeg', 'png', 'webp', 'gif'],
      },
      (error, result) => {
        if (error) reject(error);
        else if (!result) reject(new Error('Cloudinary returned no upload result.'));
        else resolve(result as CloudinaryAsset);
      },
    );
    Readable.from([buffer]).pipe(stream);
  });
}

async function uploadHandler(db: Db, request: Request): Promise<ApiResult> {
  const contentType = request.headers['content-type']?.split(';')[0]?.trim().toLowerCase() || '';
  const resourceType = uploadTypes[contentType];
  if (!resourceType) return { status: 415, body: { error: 'Choose a JPEG, PNG, WebP, GIF, or PDF file.' } };

  const buffer = await parseRawBody(request);
  if (!buffer.length) return { status: 400, body: { error: 'The upload is empty.' } };
  if (buffer.length > MAX_UPLOAD_BYTES) {
    return { status: 413, body: { error: 'Files must be 3 MB or smaller.' } };
  }
  if (!validFileSignature(buffer, contentType)) {
    return { status: 415, body: { error: 'The file contents do not match the selected file type.' } };
  }

  const asset = await uploadToCloudinary(
    buffer,
    resourceType,
    (() => {
      try {
        return text(decodeURIComponent(String(request.headers['x-file-name'] || 'portfolio-upload')), 120) || 'portfolio-upload';
      } catch {
        return 'portfolio-upload';
      }
    })(),
  );
  const media = {
    publicId: asset.public_id,
    url: asset.secure_url,
    resourceType: asset.resource_type,
    format: contentType === 'application/pdf' ? 'pdf' : contentType.split('/')[1],
    uploadedAt: new Date(),
  };
  await getCollection(db, 'media').updateOne(
    { _id: media.publicId },
    { $set: media },
    { upsert: true },
  );
  return { status: 201, body: { media: { ...media, id: media.publicId } } };
}

async function deleteMedia(db: Db, publicId: string): Promise<ApiResult> {
  const [project, profile, resume] = await Promise.all([
    getCollection(db, 'projects').findOne({ imagePublicId: publicId }),
    getCollection(db, 'profiles').findOne({ portraitPublicId: publicId }),
    getCollection(db, 'resumes').findOne({ publicId }),
  ]);
  if (project || profile || resume) {
    return { status: 409, body: { error: 'This media is still in use. Replace its reference first.' } };
  }

  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  if (!apiSecret || !apiKey || !cloudName) throw new Error('Cloudinary server credentials are not configured.');
  cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });
  const media = await getCollection(db, 'media').findOne({ _id: publicId });
  if (!media) return { status: 404, body: { error: 'Media not found.' } };

  const result = await cloudinary.uploader.destroy(publicId, {
    resource_type: media.resourceType === 'raw' ? 'raw' : 'image',
  });
  if (result.result !== 'ok' && result.result !== 'not found') {
    throw new Error('Cloudinary could not delete this media item.');
  }
  await getCollection(db, 'media').deleteOne({ _id: publicId });
  return { status: 200, body: { success: true } };
}

async function publicData(db: Db): Promise<ApiResult> {
  await seedLegacyContent(db);
  const [projects, rawSkills, experience, profile, resume] = await Promise.all([
    getCollection(db, 'projects').find({}).sort({ order: 1, createdAt: -1 }).toArray(),
    getCollection(db, 'skills').find({}).sort({ categoryOrder: 1, order: 1 }).toArray(),
    getCollection(db, 'experience').find({}).sort({ order: 1, createdAt: -1 }).toArray(),
    getCollection(db, 'profiles').findOne({ _id: 'main' }),
    getCollection(db, 'resumes').findOne({ _id: 'current' }),
  ]);

  const categories = new Map<string, { id: string; label: string; skills: Document[] }>();
  for (const skill of rawSkills) {
    const id = String(skill.categoryId || slug(String(skill.category || 'General')));
    const label = String(skill.category || 'General');
    const category = categories.get(id) || { id, label, skills: [] };
    category.skills.push(skill);
    categories.set(id, category);
  }

  const profileData: Record<string, unknown> = profile ? publicDocument(profile) : {};
  const fallbackResume = (profileData.cvPdfUrl as string | undefined) || '/CV.pdf';
  return {
    status: 200,
    body: {
      projects: projects.map(publicDocument),
      skills: [...categories.values()].map((category) => ({
        ...category,
        skills: category.skills.map(publicDocument),
      })),
      experience: experience.map(publicDocument),
      profile: profileData,
      resumeUrl: (resume?.url as string | undefined) || fallbackResume,
    },
  };
}

function validMessage(body: Record<string, unknown>) {
  const name = text(body.name, 100);
  const email = text(body.email, 254);
  const subject = text(body.subject || 'Portfolio Inquiry', 160);
  const message = text(body.message, 5000);
  if (!name || !email || !subject || !message || message.length < 5) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return { name, email, subject, message };
}

async function handleContact(db: Db, request: Request): Promise<ApiResult> {
  await seedLegacyContent(db);
  const body = objectBody(await parseJson(request));
  if (!body) return { status: 400, body: { error: 'Invalid message body.' } };
  if (text(body.company, 200)) return { status: 200, body: { success: true } };
  const message = validMessage(body);
  if (!message) return { status: 400, body: { error: 'Enter a valid name, email, and message.' } };
  const limitKey = createHash('sha256').update(message.email.toLowerCase()).digest('hex');
  if (!(await rateLimit(db, request, 'contact', limitKey, 3, 15 * 60 * 1000))) {
    return { status: 429, body: { error: 'Too many messages. Please try again later.' } };
  }
  await getCollection(db, 'messages').insertOne({
    _id: randomUUID(),
    ...message,
    isRead: false,
    submittedAt: new Date(),
  });
  return { status: 201, body: { success: true } };
}

async function ensureAdmin(db: Db) {
  const { email } = requireCredentials();
  await getCollection(db, 'admins').updateOne(
    { _id: 'primary' },
    { $setOnInsert: { email, role: 'admin', createdAt: new Date() } },
    { upsert: true },
  );
}

async function handleAdmin(
  db: Db,
  request: Request,
  method: string,
  segments: string[],
): Promise<ApiResult> {
  await seedLegacyContent(db);
  await ensureAdmin(db);
  const [resource, rawId] = segments;
  const id = rawId ? decodeURIComponent(rawId) : undefined;

  if (resource === 'overview' && method === 'GET') {
    const [projects, skills, experience, messageCount, messages, recentProjects] = await Promise.all([
      getCollection(db, 'projects').countDocuments({}),
      getCollection(db, 'skills').countDocuments({}),
      getCollection(db, 'experience').countDocuments({ type: { $ne: 'education' } }),
      getCollection(db, 'messages').countDocuments({}),
      getCollection(db, 'messages').find({}).sort({ submittedAt: -1 }).limit(5).toArray(),
      getCollection(db, 'projects').find({}).sort({ createdAt: -1 }).limit(5).toArray(),
    ]);
    return {
      status: 200,
      body: {
        counts: { projects, skills, experience, messages: messageCount },
        recentMessages: messages.map(publicDocument),
        recentProjects: recentProjects.map(publicDocument),
      },
    };
  }

  if (resource === 'settings' && method === 'GET') {
    return {
      status: 200,
      body: {
        configured: {
          database: Boolean(process.env.MONGODB_URI),
          admin: Boolean(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD_HASH),
          cloudinary: Boolean(
            process.env.CLOUDINARY_CLOUD_NAME &&
            process.env.CLOUDINARY_API_KEY &&
            process.env.CLOUDINARY_API_SECRET,
          ),
        },
      },
    };
  }

  if (resource === 'upload' && method === 'POST') return uploadHandler(db, request);

  if (resource === 'media' && id && method === 'DELETE') return deleteMedia(db, id);
  if (resource === 'media' && method === 'GET') {
    const media = await getCollection(db, 'media').find({}).sort({ uploadedAt: -1 }).limit(100).toArray();
    return { status: 200, body: { items: media.map(publicDocument) } };
  }

  if (resource === 'profile') {
    const profiles = getCollection(db, 'profiles');
    if (method === 'GET') {
      const current = await profiles.findOne({ _id: 'main' });
      return { status: 200, body: { item: current ? publicDocument(current) : {} } };
    }
    if (method === 'PUT') {
      const body = objectBody(await parseJson(request));
      if (!body) return { status: 400, body: { error: 'Invalid profile body.' } };
      const allowed = [
        'name',
        'title',
        'tagline',
        'bio',
        'extendedBio',
        'portraitImage',
        'portraitPublicId',
        'languages',
        'strengths',
        'contact',
      ];
      const update = Object.fromEntries(allowed.filter((key) => key in body).map((key) => [key, body[key]]));
      if ('name' in update && !text(update.name, 120)) return { status: 400, body: { error: 'Name is invalid.' } };
      if ('title' in update && !text(update.title, 180)) return { status: 400, body: { error: 'Title is invalid.' } };
      if ('bio' in update && !text(update.bio, 4000)) return { status: 400, body: { error: 'Bio is invalid.' } };
      if ('extendedBio' in update && !text(update.extendedBio, 6000)) {
        return { status: 400, body: { error: 'Extended bio is invalid.' } };
      }
      if ('portraitImage' in update && safeUrl(update.portraitImage) === null) {
        return { status: 400, body: { error: 'Profile image URL is invalid.' } };
      }
      if ('languages' in update && !safeStringArray(update.languages, 20)) {
        return { status: 400, body: { error: 'Languages are invalid.' } };
      }
      if ('strengths' in update && !safeStringArray(update.strengths, 30)) {
        return { status: 400, body: { error: 'Strengths are invalid.' } };
      }
      if ('contact' in update) {
        const contact = objectBody(update.contact);
        if (!contact) return { status: 400, body: { error: 'Contact information is invalid.' } };
        const current = await profiles.findOne({ _id: 'main' });
        const existingContact = objectBody(current?.contact) || {};
        const nextContact = { ...existingContact };
        for (const key of ['email', 'phone', 'rawPhone', 'location', 'shortLocation', 'github', 'linkedin']) {
          if (key in contact) {
            const value = text(contact[key], 250);
            if (value === null) return { status: 400, body: { error: 'Contact information is invalid.' } };
            if (['github', 'linkedin'].includes(key) && value && !safeUrl(value)) {
              return { status: 400, body: { error: 'Social URL is invalid.' } };
            }
            nextContact[key] = value;
          }
        }
        update.contact = nextContact;
      }
      await profiles.updateOne({ _id: 'main' }, { $set: update }, { upsert: true });
      return { status: 200, body: { success: true } };
    }
  }

  if (resource === 'resume') {
    const resumes = getCollection(db, 'resumes');
    if (method === 'GET') {
      const resume = await resumes.findOne({ _id: 'current' });
      return { status: 200, body: { item: resume ? publicDocument(resume) : null } };
    }
    if (method === 'PUT') {
      const body = objectBody(await parseJson(request));
      const url = body && safeUrl(body.url);
      const publicId = body && text(body.publicId, 250);
      const filename = body && text(body.filename, 160);
      if (!url || !publicId || !filename) return { status: 400, body: { error: 'Resume details are invalid.' } };
      await resumes.updateOne(
        { _id: 'current' },
        { $set: { url, publicId, filename, updatedAt: new Date() } },
        { upsert: true },
      );
      await getCollection(db, 'profiles').updateOne({ _id: 'main' }, { $set: { cvPdfUrl: url } });
      return { status: 200, body: { success: true } };
    }
  }

  if (resource === 'messages') {
    const messages = getCollection(db, 'messages');
    if (method === 'GET') {
      const items = await messages.find({}).sort({ submittedAt: -1 }).limit(200).toArray();
      return { status: 200, body: { items: items.map(publicDocument) } };
    }
    if (id && method === 'PUT') {
      const body = objectBody(await parseJson(request));
      if (typeof body?.isRead !== 'boolean') return { status: 400, body: { error: 'Read status is invalid.' } };
      const result = await messages.updateOne({ _id: id }, { $set: { isRead: body.isRead } });
      return result.matchedCount ? { status: 200, body: { success: true } } : { status: 404, body: { error: 'Message not found.' } };
    }
    if (id && method === 'DELETE') {
      const result = await messages.deleteOne({ _id: id });
      return result.deletedCount ? { status: 200, body: { success: true } } : { status: 404, body: { error: 'Message not found.' } };
    }
  }

  const entity = resource as Entity;
  if (!['projects', 'skills', 'experience'].includes(entity)) {
    return { status: 404, body: { error: 'Admin resource not found.' } };
  }
  const collection = entityCollection(db, entity);
  if (method === 'GET') {
    const items = await collection.find({}).sort({ order: 1, createdAt: -1 }).toArray();
    return { status: 200, body: { items: items.map(publicDocument) } };
  }
  if (method === 'POST') {
    const body = objectBody(await parseJson(request));
    const safe = body && validateEntity(entity, body);
    if (!safe) return { status: 400, body: { error: 'Check the required fields and values.' } };
    const newId = text(body.id, 100) || `${slug(String(safe.title || safe.name || safe.role || 'entry'))}-${randomUUID().slice(0, 8)}`;
    const { id: _clientId, ...document } = safe;
    await collection.insertOne({ ...document, _id: newId, createdAt: new Date(), updatedAt: new Date() });
    return { status: 201, body: { item: { ...document, id: newId } } };
  }
  if (id && method === 'PUT') {
    const body = objectBody(await parseJson(request));
    const safe = body && validateEntity(entity, body);
    if (!safe) return { status: 400, body: { error: 'Check the required fields and values.' } };
    const { id: _clientId, _id: _mongoId, ...document } = safe;
    const result = await collection.updateOne(
      { _id: id },
      { $set: { ...document, updatedAt: new Date() } },
    );
    return result.matchedCount ? { status: 200, body: { success: true } } : { status: 404, body: { error: 'Entry not found.' } };
  }
  if (id && method === 'DELETE') {
    if (entity === 'projects') {
      const project = await collection.findOne({ _id: id });
      const publicId = project?.imagePublicId;
      if (typeof publicId === 'string') {
        await getCollection(db, 'media').updateOne(
          { _id: publicId },
          { $set: { detachedAt: new Date() } },
        );
      }
    }
    const result = await collection.deleteOne({ _id: id });
    return result.deletedCount ? { status: 200, body: { success: true } } : { status: 404, body: { error: 'Entry not found.' } };
  }
  return { status: 405, body: { error: 'Method not allowed.' } };
}

export default async function handler(request: Request, response: ServerResponse) {
  const method = request.method || 'GET';
  const url = new URL(request.url || '/', `https://${request.headers.host || 'localhost'}`);
  const segments = url.pathname
    .replace(/^\/api\/?/, '')
    .split('/')
    .filter(Boolean);

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && !validateOrigin(request)) {
    return respond(response, 403, { error: 'Request origin is not allowed.' });
  }

  try {
    if (segments[0] === 'auth') {
      if (segments[1] === 'session' && method === 'GET') {
        requireCredentials();
        return respond(response, 200, { authenticated: isSessionValid(request) });
      }
      if (segments[1] === 'logout' && method === 'POST') {
        response.setHeader('Set-Cookie', cookieHeader('', 0));
        return respond(response, 200, { success: true });
      }
      if (segments[1] === 'login' && method === 'POST') {
        const { email: adminEmail, passwordHash } = requireCredentials();
        const db = await getDatabase();
        await seedLegacyContent(db);
        const body = objectBody(await parseJson(request));
        const email = text(body?.email, 254)?.toLowerCase();
        const password = typeof body?.password === 'string' && body.password.length <= 200 ? body.password : null;
        if (!email || password === null || !password) return respond(response, 400, { error: 'Email and password are required.' });
        const allowed = await rateLimit(db, request, 'login', email, 10, 15 * 60 * 1000);
        if (!allowed) return respond(response, 429, { error: 'Too many login attempts. Try again in 15 minutes.' });

        const matches = await bcrypt.compare(password, passwordHash);
        if (email !== adminEmail || !matches) {
          return respond(response, 401, { error: 'Invalid email or password.' });
        }
        await ensureAdmin(db);
        response.setHeader('Set-Cookie', cookieHeader(createSession(adminEmail), SESSION_SECONDS));
        return respond(response, 200, { success: true });
      }
      return respond(response, 404, { error: 'Authentication route not found.' });
    }

    if (segments[0] === 'public' && method === 'GET') {
      const db = await getDatabase();
      const result = await publicData(db);
      return respond(response, result.status, result.body);
    }

    if (segments[0] === 'contact' && method === 'POST') {
      const db = await getDatabase();
      const result = await handleContact(db, request);
      return respond(response, result.status, result.body);
    }

    if (segments[0] === 'admin') {
      if (!isSessionValid(request)) return respond(response, 401, { error: 'Authentication required.' });
      const db = await getDatabase();
      const result = await handleAdmin(db, request, method, segments.slice(1));
      return respond(response, result.status, result.body);
    }

    return respond(response, 404, { error: 'API route not found.' });
  } catch (error) {
    console.error('Portfolio API request failed:', error instanceof Error ? error.name : 'UnknownError');
    const message = error instanceof Error ? error.message : 'Unexpected server error.';
    const isConfigurationError = /not configured|must be configured/.test(message);
    const status = error instanceof ApiError ? error.status : isConfigurationError ? 503 : 500;
    return respond(response, status, {
      error: error instanceof ApiError || isConfigurationError ? message : 'The request could not be completed.',
    });
  }
}

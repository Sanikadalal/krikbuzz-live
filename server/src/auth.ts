import type { NextFunction, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { config } from './config.js';
import { q } from './db.js';
import type { Role } from './types.js';

export const signupSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(120),
  password: z.string().min(8).max(100),
  name: z.string().trim().min(1).max(40),
});
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(100),
});

const publicUser = (r: any): Role => ({ id: r.id, email: r.email, name: r.name, role: r.role });
const sign = (u: Role): string => jwt.sign({ sub: String(u.id) }, config.jwtSecret, { expiresIn: '7d' });

export async function createUser(email: string, password: string, name: string, role: 'fan' | 'admin' = 'fan') {
  const hash = await bcrypt.hash(password, 10);
  const { rows } = await q(
    `INSERT INTO users (email, name, password_hash, role) VALUES ($1,$2,$3,$4)
     ON CONFLICT (email) DO NOTHING RETURNING *`,
    [email, name, hash, role],
  );
  return rows[0] ? publicUser(rows[0]) : null;
}

export async function signup(req: Request, res: Response) {
  const p = signupSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'invalid_input', details: p.error.flatten().fieldErrors });
  // Public signup can only ever make a fan. Admins are seeded from the environment, never self-served.
  const user = await createUser(p.data.email, p.data.password, p.data.name, 'fan');
  if (!user) return res.status(409).json({ error: 'email_taken' });
  res.status(201).json({ token: sign(user), user });
}

export async function login(req: Request, res: Response) {
  const p = loginSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'invalid_input' });
  const { rows } = await q('SELECT * FROM users WHERE email = $1', [p.data.email]);
  const row = rows[0];
  const ok = row && (await bcrypt.compare(p.data.password, row.password_hash));
  if (!ok) return res.status(401).json({ error: 'invalid_credentials' });
  const user = publicUser(row);
  res.json({ token: sign(user), user });
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: Role;
  }
}

async function userFromRequest(req: Request): Promise<Role | null> {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) return null;
  try {
    const { sub } = jwt.verify(h.slice(7), config.jwtSecret) as { sub: string };
    // The role is read from the database on every request, so demoting an admin takes effect at once.
    const { rows } = await q('SELECT id, email, name, role FROM users WHERE id = $1', [Number(sub)]);
    return rows[0] ? publicUser(rows[0]) : null;
  } catch {
    return null;
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const user = await userFromRequest(req);
  if (!user) return res.status(401).json({ error: 'unauthorized' });
  req.user = user;
  next();
}

export async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const user = await userFromRequest(req);
  if (!user) return res.status(401).json({ error: 'unauthorized' });
  if (user.role !== 'admin') return res.status(403).json({ error: 'forbidden', message: 'Admins only.' });
  req.user = user;
  next();
}

export async function seedUsers(): Promise<void> {
  const s = config.seed;
  if (s.fanEmail && s.fanPassword) await createUser(s.fanEmail.toLowerCase(), s.fanPassword, 'Demo Fan', 'fan');
  if (s.adminEmail && s.adminPassword) await createUser(s.adminEmail.toLowerCase(), s.adminPassword, 'Match Admin', 'admin');
}

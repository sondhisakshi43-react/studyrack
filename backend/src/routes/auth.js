import { Router } from 'express';
import { z } from 'zod';
import { User } from '../models/User.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { AppError } from '../utils/errors.js';
import { fromDateString } from '../utils/dates.js';

const router = Router();

const registerBody = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.email('Enter a valid email').trim().toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128)
    .regex(/[A-Za-z]/, 'Password must contain a letter')
    .regex(/\d/, 'Password must contain a number'),
});

const loginBody = z.object({
  email: z.email('Enter a valid email').trim().toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

const profileBody = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  examName: z.string().trim().max(120).optional(),
  examDate: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.null()]).optional(),
});

router.post('/register', authLimiter, validate(registerBody), async (req, res) => {
  const { name, email, password } = req.body;
  if (await User.exists({ email })) throw new AppError(409, 'An account with this email already exists');
  const user = await User.create({ name, email, password });
  res.status(201).json({ token: signToken(user._id), user: user.toPublic() });
});

router.post('/login', authLimiter, validate(loginBody), async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+password');
  // same message for unknown email and wrong password (no account enumeration)
  if (!user || !(await user.comparePassword(password))) throw new AppError(401, 'Invalid email or password');
  res.json({ token: signToken(user._id), user: user.toPublic() });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user.toPublic() });
});

router.patch('/me', requireAuth, validate(profileBody), async (req, res) => {
  const { name, examName, examDate } = req.body;
  if (name !== undefined) req.user.name = name;
  if (examName !== undefined) req.user.examName = examName;
  if (examDate !== undefined) req.user.examDate = examDate ? fromDateString(examDate) : null;
  await req.user.save();
  res.json({ user: req.user.toPublic() });
});

export default router;

import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import User from './models/User.js';
import Workspace from './models/Workspace.js';
import ReviewSession from './models/ReviewSession.js';
import bcrypt from 'bcryptjs';

await connectDB();
const pw = await bcrypt.hash('password123', 10);
const user = await User.create({ name: 'Demo User', email: 'demo@example.com', passwordHash: pw });
const ws = await Workspace.create({ name: 'Demo Workspace', owner: user._id, members: [{ user: user._id, role: 'OWNER' }] });
await ReviewSession.create({ workspaceId: ws._id, title: 'Buggy sample', baseCode: 'function a(){}\n', modifiedCode: 'function a(){ console.log(1); }\n' });
console.log('seeded');
process.exit(0);

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import bcrypt from 'bcryptjs';
import { db, initSchema, runInTransaction } from './db/database.js';
import { seedDatabase } from './db/seed.js';
import { config } from './config.js';
import { authenticate, errorHandler, requireRole, signToken } from './middleware/auth.js';
import { executeUserSimulation } from './services/auctionEngine.js';
import {
  computeCampaignTotals,
  formatCampaignRow,
  formatStamp,
  formatWalletResponse,
  getInitials,
  makeAccountId,
  makeId,
  nowIso,
  safeJsonParse,
  sanitizeUser,
} from './utils/helpers.js';

initSchema();
// A fresh checkout should be runnable with only `npm.cmd start`.
// Seed demo data only when the database has no users; never overwrite existing data.
if (db.prepare('SELECT COUNT(*) AS count FROM users').get().count === 0) {
  seedDatabase();
}

const app = express();
app.use(helmet());
app.use(cors({ origin: config.corsOrigins, credentials: true }));
app.use(express.json({ limit: '2mb' }));
app.use(morgan('dev'));

const ownedResources = {
  campaigns: { table: 'campaigns', format: formatCampaignRow },
  'campaign-groups': { table: 'campaign_groups' },
  'ad-groups': { table: 'ad_groups' },
  experiments: { table: 'experiments' },
  ads: { table: 'ads' },
  assets: { table: 'assets' },
  keywords: { table: 'keywords' },
  'negative-keywords': { table: 'negative_keywords' },
  'search-terms': { table: 'search_terms' },
  audiences: { table: 'audiences' },
  'conversion-actions': { table: 'conversion_actions' },
  transactions: { table: 'transactions' },
  'simulation-runs': { table: 'simulation_runs' },
  'change-history': { table: 'change_history' },
  notifications: { table: 'notifications' },
};

const writableColumns = {
  campaigns: ['name', 'campaignGroup', 'objective', 'type', 'targetAudience', 'targetAudiencesJson', 'locationsJson', 'keywordsJson', 'budgetType', 'dailyBudget', 'totalBudget', 'biddingStrategy', 'manualBidAmount', 'status', 'startDate', 'endDate'],
  'campaign-groups': ['name', 'monthlyTargetSpend', 'targetConversions', 'status'],
  'ad-groups': ['campaignId', 'campaignName', 'name', 'defaultBid', 'status'],
  experiments: ['campaignId', 'name', 'baseCampaign', 'status', 'trafficSplit', 'confidence', 'lift', 'startDate'],
  ads: ['campaignId', 'campaignName', 'adGroupName', 'type', 'name', 'status', 'headline1', 'headline2', 'headline3', 'description1', 'displayUrl', 'cta', 'price', 'merchant', 'rating', 'reviewsCount', 'appName', 'appRating', 'appCategory', 'videoDuration', 'videoChannel', 'imageUrl', 'imageName'],
  assets: ['name', 'type', 'status'],
  keywords: ['campaignId', 'keyword', 'matchType', 'campaign', 'maxCpc', 'qualityScore', 'status'],
  'negative-keywords': ['term', 'matchType', 'level', 'appliedTo'],
  'search-terms': ['query', 'matchedKeyword', 'status'],
  audiences: ['name', 'type', 'size', 'status'],
  'conversion-actions': ['name', 'category', 'source', 'value', 'counting', 'window', 'status'],
};

function publicRow(resource, row) {
  if (!row) return row;
  if (resource.format) return resource.format(row);
  return row;
}

function bodyColumns(table, body) {
  return (writableColumns[table] || []).filter((column) => Object.hasOwn(body, column));
}

function jsonField(value) {
  return Array.isArray(value) ? JSON.stringify(value) : value;
}

app.get('/health', (_req, res) => res.json({ ok: true, service: 'dm-sim-labs-backend', time: nowIso() }));

app.post('/api/auth/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const row = db.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').get(email);
  if (!row || !bcrypt.compareSync(password, row.passwordHash)) {
    return res.status(401).json({ error: 'Invalid email or password. Please check your credentials or create an account.' });
  }
  db.prepare('UPDATE users SET lastActive = ?, updatedAt = ? WHERE id = ?').run(formatStamp(), nowIso(), row.id);
  return res.json({ user: sanitizeUser(row), token: signToken(row) });
});

app.post('/api/auth/register', (req, res, next) => {
  try {
    const { name, email, password, role = 'student' } = req.body || {};
    if (!name || !email || !password || !['student', 'teacher'].includes(role)) {
      return res.status(400).json({ error: 'Name, email, password and a valid role are required.' });
    }
    if (db.prepare('SELECT id FROM users WHERE lower(email) = lower(?)').get(email.trim())) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    const ts = nowIso();
    const user = {
      id: makeId(role.slice(0, 3)), name: name.trim(), email: email.trim().toLowerCase(),
      passwordHash: bcrypt.hashSync(password, 10), role, cohort: '', department: '',
      avatarInitials: getInitials(name), accountId: makeAccountId(role), timezone: 'UTC',
      currency: 'VUSD', status: 'Active', joined: formatStamp(), lastActive: formatStamp(), createdAt: ts, updatedAt: ts,
    };
    db.prepare(`INSERT INTO users (id,name,email,passwordHash,role,cohort,department,avatarInitials,accountId,timezone,currency,status,joined,lastActive,createdAt,updatedAt)
      VALUES (@id,@name,@email,@passwordHash,@role,@cohort,@department,@avatarInitials,@accountId,@timezone,@currency,@status,@joined,@lastActive,@createdAt,@updatedAt)`).run(user);
    return res.status(201).json({ user: sanitizeUser(user), token: signToken(user) });
  } catch (err) { return next(err); }
});

app.post('/api/auth/forgot-password', (_req, res) => res.json({ message: 'If the account exists, password reset instructions will be sent.' }));
app.get('/api/auth/me', authenticate, (req, res) => res.json({ user: req.user }));
app.patch('/api/auth/me', authenticate, (req, res) => {
  const allowed = ['name', 'timezone', 'department', 'cohort'];
  const cols = allowed.filter((c) => Object.hasOwn(req.body || {}, c));
  if (!cols.length) return res.json({ user: req.user });
  const set = cols.map((c) => `${c} = ?`).concat('updatedAt = ?').join(', ');
  db.prepare(`UPDATE users SET ${set} WHERE id = ?`).run(...cols.map((c) => req.body[c]), nowIso(), req.user.id);
  return res.json({ user: sanitizeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)) });
});

app.use('/api', authenticate);

app.get('/api/dashboard', (req, res) => {
  const campaigns = db.prepare('SELECT * FROM campaigns WHERE userId = ? ORDER BY createdAt DESC').all(req.user.id).map((r) => formatCampaignRow(r));
  res.json({ campaigns, totals: computeCampaignTotals(campaigns), wallet: formatWalletResponse(db.prepare('SELECT * FROM wallets WHERE userId = ?').get(req.user.id)), notifications: db.prepare('SELECT * FROM notifications WHERE userId = ? ORDER BY createdAt DESC').all(req.user.id) });
});

app.get('/api/wallet', (req, res) => res.json({ wallet: formatWalletResponse(db.prepare('SELECT * FROM wallets WHERE userId = ?').get(req.user.id)), transactions: db.prepare('SELECT * FROM transactions WHERE userId = ? ORDER BY date DESC').all(req.user.id) }));
app.post('/api/wallet/grant', requireRole('student', 'teacher', 'admin'), (req, res) => {
  const amount = Number(req.body?.amount);
  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: 'Amount must be greater than zero.' });
  const ts = nowIso();
  const wallet = db.prepare('SELECT * FROM wallets WHERE userId = ?').get(req.user.id) || { totalFundsAdded: 0, totalExpenditure: 0 };
  const next = Number(wallet.totalFundsAdded) + amount;
  db.prepare(`INSERT INTO wallets (userId,totalFundsAdded,totalExpenditure,reservedForActiveCampaigns,dailyBurnCap,updatedAt) VALUES (?,?,?,?,?,?)
    ON CONFLICT(userId) DO UPDATE SET totalFundsAdded=excluded.totalFundsAdded, updatedAt=excluded.updatedAt`).run(req.user.id, next, wallet.totalExpenditure || 0, wallet.reservedForActiveCampaigns || 0, wallet.dailyBurnCap || 500, ts);
  const balance = next - Number(wallet.totalExpenditure || 0);
  db.prepare('INSERT INTO transactions (id,userId,date,type,description,amount,balanceAfter,status,createdAt) VALUES (?,?,?,?,?,?,?,?,?)').run(makeId('tx'), req.user.id, formatStamp(), 'Virtual Grant', req.body.note || 'Virtual Credit Allocation', amount, balance, 'Completed', ts);
  res.status(201).json({ wallet: formatWalletResponse(db.prepare('SELECT * FROM wallets WHERE userId = ?').get(req.user.id)) });
});

app.post('/api/campaigns/publish', (req, res, next) => {
  try {
    const body = req.body || {};
    const cmp = body.campaign || body;
    if (!cmp.name || !cmp.objective || !cmp.type) {
      return res.status(400).json({ error: 'Campaign name, objective, and type are required.' });
    }

    const audiences = Array.isArray(cmp.targetAudiences)
      ? cmp.targetAudiences
      : cmp.targetAudience
      ? String(cmp.targetAudience).split(',').map((s) => s.trim()).filter(Boolean)
      : [];
    const budgetType = cmp.budgetType === 'total' ? 'total' : 'daily';
    const dailyBudget = budgetType === 'daily' ? Number(cmp.dailyBudget) || 0 : 0;
    const totalBudget = budgetType === 'total' ? Number(cmp.totalBudget) || 0 : 0;
    const manualBidAmount = Number(cmp.manualBidAmount) || 0;
    const campaignId = makeId('cmp');
    const ts = nowIso();

    runInTransaction(() => {
      db.prepare(`
        INSERT INTO campaigns
          (id, userId, name, campaignGroup, objective, type, targetAudience, targetAudiencesJson,
           locationsJson, keywordsJson, budgetType, dailyBudget, totalBudget, biddingStrategy,
           manualBidAmount, status, startDate, endDate, createdAt, updatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?, ?, ?)
      `).run(
        campaignId,
        req.user.id,
        cmp.name.trim(),
        cmp.group || cmp.campaignGroup || '',
        cmp.objective,
        cmp.type,
        audiences.join(', '),
        JSON.stringify(audiences),
        JSON.stringify(Array.isArray(cmp.locations) ? cmp.locations : []),
        JSON.stringify(Array.isArray(cmp.keywords) ? cmp.keywords : []),
        budgetType,
        dailyBudget,
        totalBudget,
        cmp.biddingStrategy || '',
        manualBidAmount,
        cmp.startDate || ts.slice(0, 10),
        cmp.endDate || '2027-01-31',
        ts,
        ts
      );

      const grp = body.adGroup;
      if (grp?.name) {
        db.prepare(`
          INSERT INTO ad_groups (id, userId, campaignId, campaignName, name, defaultBid, status, keywordsCount, createdAt)
          VALUES (?, ?, ?, ?, ?, ?, 'Active', ?, ?)
        `).run(
          makeId('adg'),
          req.user.id,
          campaignId,
          cmp.name.trim(),
          grp.name.trim(),
          Number(grp.defaultBid) || manualBidAmount || 1.5,
          Array.isArray(body.keywords) ? body.keywords.length : 0,
          ts
        );
      }

      if (Array.isArray(body.keywords)) {
        const kwStmt = db.prepare(`
          INSERT INTO keywords (id, userId, campaignId, keyword, matchType, campaign, maxCpc, status, createdAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', ?)
        `);
        for (const kw of body.keywords) {
          if (!kw?.keyword) continue;
          kwStmt.run(
            makeId('kw'),
            req.user.id,
            campaignId,
            kw.keyword.trim(),
            kw.matchType || 'Phrase',
            cmp.name.trim(),
            Number(kw.maxCpc) || Number(grp?.defaultBid) || manualBidAmount || 1.5,
            ts
          );
        }
      }

      if (Array.isArray(body.negativeKeywords)) {
        const negStmt = db.prepare(`
          INSERT INTO negative_keywords (id, userId, term, matchType, level, appliedTo, addedOn, createdAt)
          VALUES (?, ?, ?, 'Phrase', 'Campaign', ?, ?, ?)
        `);
        for (const term of body.negativeKeywords) {
          if (!term) continue;
          negStmt.run(makeId('nkw'), req.user.id, String(term).trim(), cmp.name.trim(), ts.slice(0, 10), ts);
        }
      }

      const ad = body.ad;
      if (ad?.headline1) {
        db.prepare(`
          INSERT INTO ads (id, userId, campaignId, campaignName, adGroupName, type, name, status, headline1, headline2, description1, displayUrl, cta, createdAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?, ?, ?, ?, ?)
        `).run(
          makeId('ad'),
          req.user.id,
          campaignId,
          cmp.name.trim(),
          grp?.name || 'Default Ad Group',
          ad.type || 'Search Ads',
          ad.name || `${ad.type || 'Search Ads'} — ${ad.headline1.slice(0, 26)}`,
          ad.headline1.trim(),
          ad.headline2 || '',
          ad.description1 || '',
          ad.displayUrl || '',
          ad.cta || 'Learn More',
          ts
        );
      }
    });

    const simulation = body.startSimulation !== false ? executeUserSimulation(req.user.id, [campaignId]) : null;
    const saved = formatCampaignRow(db.prepare('SELECT * FROM campaigns WHERE id = ?').get(campaignId));
    return res.status(201).json({ campaign: saved, simulation });
  } catch (err) {
    return next(err);
  }
});

app.post('/api/simulations/run', (req, res, next) => {
  try {
    const targetIds = Array.isArray(req.body?.campaignIds) ? req.body.campaignIds : null;
    const result = executeUserSimulation(req.user.id, targetIds);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

for (const [pathName, resource] of Object.entries(ownedResources)) {
  const table = resource.table;
  app.get(`/api/${pathName}`, (req, res) => {
    const rows = db.prepare(`SELECT * FROM ${table} WHERE userId = ? ORDER BY createdAt DESC`).all(req.user.id);
    res.json({ items: rows.map((row) => publicRow(resource, row)) });
  });
  app.post(`/api/${pathName}`, (req, res, next) => {
    try {
      const cols = bodyColumns(pathName, req.body || {});
      if (!cols.length) return res.status(400).json({ error: 'No writable fields were provided.' });
      const id = makeId(pathName.replaceAll('-', '').slice(0, 4));
      const now = nowIso();
      const values = { id, userId: req.user.id, createdAt: now, updatedAt: now };
      for (const col of cols) values[col] = jsonField(req.body[col]);
      const all = ['id', 'userId', ...cols, 'createdAt'];
      if (table === 'campaigns') all.push('updatedAt');
      db.prepare(`INSERT INTO ${table} (${all.join(',')}) VALUES (${all.map((c) => `@${c}`).join(',')})`).run(values);
      const row = db.prepare(`SELECT * FROM ${table} WHERE id = ? AND userId = ?`).get(id, req.user.id);
      res.status(201).json({ item: publicRow(resource, row) });
    } catch (err) { next(err); }
  });
  app.patch(`/api/${pathName}/:id`, (req, res) => {
    const cols = bodyColumns(pathName, req.body || {});
    if (!cols.length) return res.status(400).json({ error: 'No writable fields were provided.' });
    const result = db.prepare(`UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(', ')}${table === 'campaigns' ? ', updatedAt = ?' : ''} WHERE id = ? AND userId = ?`).run(...cols.map((c) => jsonField(req.body[c])), ...(table === 'campaigns' ? [nowIso()] : []), req.params.id, req.user.id);
    if (!result.changes) return res.status(404).json({ error: 'Resource not found.' });
    res.json({ item: publicRow(resource, db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(req.params.id)) });
  });
  app.delete(`/api/${pathName}/:id`, (req, res) => {
    const result = db.prepare(`DELETE FROM ${table} WHERE id = ? AND userId = ?`).run(req.params.id, req.user.id);
    if (!result.changes) return res.status(404).json({ error: 'Resource not found.' });
    res.status(204).end();
  });
}

app.get('/api/learning', (req, res) => {
  const modules = db.prepare('SELECT * FROM learning_modules ORDER BY sortOrder').all();
  const lessons = db.prepare('SELECT * FROM lessons ORDER BY sortOrder').all();
  const progress = db.prepare('SELECT * FROM lesson_progress WHERE userId = ?').all(req.user.id);
  res.json({ modules: modules.map((m) => ({ ...m, lessons: lessons.filter((l) => l.moduleId === m.id).map((l) => ({ ...l, completed: Boolean(progress.find((p) => p.lessonId === l.id)?.completed) })) })), exercises: db.prepare('SELECT id,title,module,difficulty,objective,maxScore,questionsJson FROM practical_exercises ORDER BY sortOrder').all().map((e) => ({ ...e, questions: safeJsonParse(e.questionsJson, []) })) });
});
app.patch('/api/learning/lessons/:lessonId', (req, res) => {
  const completed = req.body?.completed ? 1 : 0;
  db.prepare(`INSERT INTO lesson_progress (userId,lessonId,completed,completedAt) VALUES (?,?,?,?) ON CONFLICT(userId,lessonId) DO UPDATE SET completed=excluded.completed, completedAt=excluded.completedAt`).run(req.user.id, req.params.lessonId, completed, completed ? nowIso() : null);
  res.json({ completed: Boolean(completed) });
});
app.post('/api/learning/exercises/:exerciseId/submit', (req, res) => {
  const exercise = db.prepare('SELECT * FROM practical_exercises WHERE id = ?').get(req.params.exerciseId);
  if (!exercise) return res.status(404).json({ error: 'Exercise not found.' });
  const answers = Array.isArray(req.body?.answers) ? req.body.answers : [];
  const questions = safeJsonParse(exercise.questionsJson, []);
  const score = Math.round((answers.filter((a, i) => a === questions[i]?.answer).length / Math.max(questions.length, 1)) * exercise.maxScore);
  db.prepare('INSERT INTO exercise_submissions (id,exerciseId,userId,answersJson,score,status,submittedAt) VALUES (?,?,?,?,?,?,?)').run(makeId('sub'), exercise.id, req.user.id, JSON.stringify(answers), score, 'Completed', formatStamp());
  res.status(201).json({ score, status: 'Completed' });
});

app.get('/api/admin/users', requireRole('admin', 'teacher'), (req, res) => {
  const where = req.user.role === 'teacher' ? "WHERE role = 'student'" : '';
  res.json({ users: db.prepare(`SELECT id,name,email,role,cohort,department,avatarInitials,accountId,timezone,currency,status,joined,lastActive,createdAt,updatedAt FROM users ${where} ORDER BY name`).all() });
});
app.get('/api/admin/overview', requireRole('admin'), (_req, res) => res.json({ users: db.prepare('SELECT role, COUNT(*) AS count FROM users GROUP BY role').all(), workers: db.prepare('SELECT * FROM system_workers').all(), auditLogs: db.prepare('SELECT * FROM audit_logs ORDER BY timestamp DESC').all(), settings: db.prepare('SELECT * FROM platform_settings WHERE id = 1').get(), simulation: db.prepare('SELECT * FROM simulation_config WHERE id = 1').get() }));

app.use((_req, res) => res.status(404).json({ error: 'Route not found.' }));
app.use(errorHandler);

const server = app.listen(config.port, config.host, () => {
  console.log(`DM Sim Labs API listening on http://localhost:${config.port}`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${config.port} is already in use. Stop the existing backend or change PORT in .env.`);
  } else {
    console.error('Backend failed to start:', err.message);
  }
  process.exitCode = 1;
});

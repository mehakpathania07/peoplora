import express from 'express';
import { apiCors, securityHeaders } from './middleware/security.ts';
import { errorHandler } from './lib/errors.ts';
import healthRouter from './routes/health.ts';
import workspaceRouter from './routes/workspace.ts';
import dashboardRouter from './routes/dashboard.ts';
import employeesRouter from './routes/employees.ts';
import attendanceRouter from './routes/attendance.ts';
import leavesRouter from './routes/leaves.ts';
import recruitmentRouter from './routes/recruitment.ts';
import salariesRouter from './routes/salaries.ts';
import notificationsRouter from './routes/notifications.ts';
import consentsRouter from './routes/consents.ts';
import invitationsRouter from './routes/invitations.ts';
import reportsRouter from './routes/reports.ts';

export function createApiApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(securityHeaders);
  app.use('/api', apiCors);
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', healthRouter);
  app.use('/api', workspaceRouter);
  app.use('/api', dashboardRouter);
  app.use('/api', employeesRouter);
  app.use('/api', attendanceRouter);
  app.use('/api', leavesRouter);
  app.use('/api', recruitmentRouter);
  app.use('/api', salariesRouter);
  app.use('/api', notificationsRouter);
  app.use('/api', consentsRouter);
  app.use('/api', invitationsRouter);
  app.use('/api', reportsRouter);

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.', code: 'NOT_FOUND' });
  });

  app.use(errorHandler);

  return app;
}

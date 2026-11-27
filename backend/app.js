import express from 'express';
import routes from './src/routes/index.js';
import { errorHandler } from './src/middlewares/errorHandler.js';

const app = express();

app.use((_req, res, next) => { res.set('Content-Type', 'application/json; charset=utf-8'); next(); });
app.use(express.json({ limit: '7mb' }));
app.use(routes);
app.use(errorHandler);

export default app;

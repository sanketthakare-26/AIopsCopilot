import { Request, Response, NextFunction } from 'express';

export function errorHandler(
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  console.error('[Error Handler]', err);

  const statusCode = err.status || err.statusCode || (err.name === 'CastError' ? 400 : 500);
  const isProd = process.env.NODE_ENV === 'production';

  res.status(statusCode).json({
    success: false,
    error: err.message || 'An internal server error occurred.',
    ...(isProd ? {} : { stack: err.stack }),
  });
}

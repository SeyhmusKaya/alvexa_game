import { WinstonModule, utilities as nestWinstonUtils } from 'nest-winston';
import * as winston from 'winston';

/**
 * Winston-based logger — prod'da JSON, dev'de renkli human-readable.
 *
 * Format secimi NODE_ENV'e gore:
 * - production → JSON (kubernetes/docker stdout + loki/elk/splunk icin uygun)
 * - development → nestWinstonModuleUtilities.format.nestLike (renkli, pretty)
 *
 * Log seviyesi LOG_LEVEL env ile override edilebilir. Default: prod=info, dev=debug.
 */

const NODE_ENV = process.env.NODE_ENV || 'development';
const LOG_LEVEL = process.env.LOG_LEVEL || (NODE_ENV === 'production' ? 'info' : 'debug');

const prodFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.errors({ stack: true }),
  winston.format.json(),
);

const devFormat = winston.format.combine(
  winston.format.timestamp({ format: 'HH:mm:ss.SSS' }),
  winston.format.ms(),
  winston.format.errors({ stack: true }),
  nestWinstonUtils.format.nestLike('Alvexa', {
    colors: true,
    prettyPrint: true,
  }),
);

export const winstonLogger = WinstonModule.createLogger({
  level: LOG_LEVEL,
  transports: [
    new winston.transports.Console({
      format: NODE_ENV === 'production' ? prodFormat : devFormat,
    }),
  ],
});

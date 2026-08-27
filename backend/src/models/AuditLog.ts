import { Schema, model, Document } from 'mongoose';

export interface IAuditLog extends Document {
  incident_id: string;
  actor: string;
  action: string;
  timestamp: Date;
  status: 'success' | 'failed' | 'info';
  target: string;
  details_summary: string;
}

const AuditLogSchema = new Schema<IAuditLog>(
  {
    incident_id: {
      type: String,
      required: true,
      index: true,
    },
    actor: {
      type: String,
      required: true,
      default: 'system',
    },
    action: {
      type: String,
      required: true,
      index: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
    status: {
      type: String,
      enum: ['success', 'failed', 'info'],
      default: 'info',
    },
    target: {
      type: String,
      default: '',
    },
    details_summary: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

export const AuditLog = model<IAuditLog>('AuditLog', AuditLogSchema);

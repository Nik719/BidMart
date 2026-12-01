import type { SchemaOptions } from 'mongoose'

/** Shared schema options: timestamps on, and JSON output that matches the web app's `id` field naming. */
export const baseOptions = {
  timestamps: true,
  toJSON: {
    versionKey: false,
    flattenMaps: true,
    transform: (_doc: unknown, ret: Record<string, unknown>) => {
      ret.id = String(ret._id)
      delete ret._id
      return ret
    },
  },
} satisfies SchemaOptions

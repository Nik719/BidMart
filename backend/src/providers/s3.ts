// Required env (STORAGE_PROVIDER=s3): S3_BUCKET, S3_PUBLIC_URL. Optional: S3_REGION (default auto),
// S3_ENDPOINT (Cloudflare R2, DigitalOcean Spaces, MinIO), S3_ACCESS_KEY_ID + S3_SECRET_ACCESS_KEY
// (otherwise the AWS default credential chain, e.g. an instance role).
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import type { FileStorage } from './types'

export interface S3Config {
  bucket: string
  /** Public base URL that serves the bucket, e.g. a CDN or R2 custom domain: https://img.bidmart.in */
  publicUrl: string
  region?: string
  endpoint?: string
  accessKeyId?: string
  secretAccessKey?: string
}

/** Any S3-compatible bucket. Works with several API servers, unlike local disk. */
export class S3Storage implements FileStorage {
  readonly name = 's3'
  private readonly client: S3Client
  private readonly base: string

  constructor(private readonly cfg: S3Config) {
    this.base = cfg.publicUrl.replace(/\/$/, '')
    this.client = new S3Client({
      region: cfg.region ?? 'auto',
      endpoint: cfg.endpoint,
      forcePathStyle: !!cfg.endpoint, // R2, Spaces and MinIO expect path-style addressing
      credentials: cfg.accessKeyId && cfg.secretAccessKey ? { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey } : undefined,
    })
  }

  async put(key: string, data: Buffer, contentType: string) {
    if (key.includes('..') || key.startsWith('/')) throw new Error('Invalid storage key')
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.cfg.bucket,
        Key: key,
        Body: data,
        ContentType: contentType,
        // Keys are random and never reused, so the CDN and browsers can cache them forever.
        CacheControl: 'public, max-age=31536000, immutable',
        // Refuses to overwrite an existing object (keys are random; this only guards against a bug).
        IfNoneMatch: '*',
      }),
    )
    return { url: `${this.base}/${key}` }
  }

  owns(url: string, prefix: string) {
    return url.startsWith(`${this.base}/${prefix}`) && !url.includes('..')
  }
}

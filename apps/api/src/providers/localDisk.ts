// Required env: UPLOAD_DIR, PUBLIC_URL (see config/env.ts)
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { FileStorage } from './types'

/**
 * Keeps uploads on the API server's disk and serves them from /uploads. Good for development and a
 * single server; with more than one API instance, switch to an object-storage adapter.
 */
export class LocalDiskStorage implements FileStorage {
  readonly name = 'local'
  constructor(
    readonly dir: string,
    private readonly baseUrl: string,
  ) {}

  async put(key: string, data: Buffer) {
    const file = path.join(this.dir, key)
    if (!file.startsWith(path.resolve(this.dir) + path.sep)) throw new Error('Invalid storage key')
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, data, { flag: 'wx' }) // keys are random; never overwrite
    return { url: `${this.baseUrl}/uploads/${key}` }
  }

  owns(url: string, prefix: string) {
    return url.startsWith(`${this.baseUrl}/uploads/${prefix}`) && !url.includes('..')
  }
}

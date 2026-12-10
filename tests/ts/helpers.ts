import crypto from 'node:crypto'
import { inject } from 'vitest'
import { AuthService } from '../../services/ts/auth/service'
import { createDb, type Db } from '../../services/ts/db/client'
import type { MediaStorageProvider } from '../../services/ts/storage/provider'

export function testDb(): Db {
  return createDb(inject('databaseUrl'))
}

/** Creates an owner with a unique email so test files never collide. */
export async function createOwner(db: Db, password = 'correct horse battery staple') {
  const email = `owner-${crypto.randomBytes(6).toString('hex')}@example.test`
  const res = await new AuthService(db).ensureOwner({ email, name: 'Test Owner', password })
  return { ...res, email, password }
}

/** Object storage held in memory. With publicUrl it behaves like R2/S3 and hands out URLs. */
export function memoryStorage(publicUrl = false): MediaStorageProvider & { objects: Map<string, Buffer> } {
  const objects = new Map<string, Buffer>()
  return {
    providerName: publicUrl ? 'r2' : 'local',
    objects,
    async putObject(key, data) {
      if (objects.has(key)) throw new Error('exists')
      objects.set(key, data)
    },
    async getObject(key) {
      const data = objects.get(key)
      if (!data) throw new Error('missing')
      return data
    },
    async deleteObject(key) {
      objects.delete(key)
    },
    async getAccessibleUrl(key) {
      return publicUrl ? `https://media.example.com/${key}` : null
    },
  }
}

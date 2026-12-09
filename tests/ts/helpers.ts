import crypto from 'node:crypto'
import { inject } from 'vitest'
import { AuthService } from '../../services/ts/auth/service'
import { createDb, type Db } from '../../services/ts/db/client'

export function testDb(): Db {
  return createDb(inject('databaseUrl'))
}

/** Creates an owner with a unique email so test files never collide. */
export async function createOwner(db: Db, password = 'correct horse battery staple') {
  const email = `owner-${crypto.randomBytes(6).toString('hex')}@example.test`
  const res = await new AuthService(db).ensureOwner({ email, name: 'Test Owner', password })
  return { ...res, email, password }
}

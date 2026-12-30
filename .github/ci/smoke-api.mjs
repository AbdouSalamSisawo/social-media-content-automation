// Runs inside the app container in CI: signs in through the API, uploads an
// image (which goes to object storage) and lists it back. With
// SMOKE_AFTER_RESTART=1 it only signs in and checks the image is still there.
//
//   docker compose exec -T app node - < .github/ci/smoke-api.mjs
const api = 'http://127.0.0.1:3111'
const json = { 'content-type': 'application/json' }

async function call(method, path, body, token) {
  const res = await fetch(api + path, {
    method,
    headers: { ...json, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`${method} ${path} answered ${res.status}: ${JSON.stringify(data)}`)
  return data
}

const health = await call('GET', '/api/health')
if (!health.ok || health.readiness?.storage?.provider !== 's3') throw new Error(`unexpected health: ${JSON.stringify(health)}`)
console.log('health ok, storage', health.readiness.storage.provider)

const { sessionToken } = await call('POST', '/api/auth/login', {
  email: process.env.ADMIN_EMAIL,
  password: process.env.ADMIN_PASSWORD,
})
console.log('signed in')

if (process.env.SMOKE_AFTER_RESTART) {
  const kept = await call('GET', '/api/media', undefined, sessionToken)
  if (!kept.assets?.some((a) => a.file_name === 'smoke.png')) throw new Error('the image is gone after a restart')
  console.log('still listed after restart')
  process.exit(0)
}

// A 1x1 transparent PNG.
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const uploaded = await call('POST', '/api/media', { fileName: 'smoke.png', contentBase64: png, altText: 'A single pixel' }, sessionToken)
console.log('uploaded', JSON.stringify(uploaded).slice(0, 160))

const list = await call('GET', '/api/media', undefined, sessionToken)
if (!list.assets?.some((a) => a.file_name === 'smoke.png')) throw new Error('the uploaded image is not listed')
console.log('listed', list.assets.length, 'image(s)')

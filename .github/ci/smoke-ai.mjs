// Runs inside the app container in CI with the Ollama profile up: adds a
// pasted-text source and waits until the Python worker has written its
// LinkedIn draft with the local model.
//
//   docker compose exec -T app node - < .github/ci/smoke-ai.mjs
const api = 'http://127.0.0.1:3111'

async function call(method, path, body, token) {
  const res = await fetch(api + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`${method} ${path} answered ${res.status}: ${JSON.stringify(data)}`)
  return data
}

const { sessionToken } = await call('POST', '/api/auth/login', { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD })
const { materialId } = await call(
  'POST',
  '/api/content/generate',
  {
    sourceType: 'text',
    title: 'Smaller pull requests',
    text: 'Over six months our team measured every pull request. Changes under 200 lines were reviewed in a median of 7 hours; larger ones waited 30 hours. After a soft limit of 400 lines, our revert rate fell by half.',
    platforms: ['linkedin'],
  },
  sessionToken,
)
console.log('source', materialId)

const deadline = Date.now() + 12 * 60_000
for (;;) {
  const { material, drafts } = await call('GET', `/api/materials/${materialId}`, undefined, sessionToken)
  const draft = drafts.find((d) => d.platform === 'linkedin')
  if (draft?.generation_status === 'generated') {
    if (!draft.body?.trim()) throw new Error('the draft is empty')
    console.log('draft written:', draft.body.slice(0, 200).replace(/\s+/g, ' '))
    break
  }
  if (draft?.generation_status === 'failed' || material.status === 'failed') {
    throw new Error(`generation failed: ${draft?.generation_error ?? material.error_message ?? 'unknown'}`)
  }
  if (Date.now() > deadline) throw new Error(`timed out; material ${material.status}, draft ${draft?.generation_status ?? 'none'}`)
  await new Promise((r) => setTimeout(r, 10_000))
}

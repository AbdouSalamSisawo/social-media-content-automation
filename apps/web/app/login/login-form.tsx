'use client'

import { useActionState } from 'react'
import { login, type FormState } from '../actions'
import { Alert, Button, Field, Input } from '@/components/ui'

export function LoginForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(login, {})
  return (
    <form action={action} className="mt-7 space-y-5">
      {state.error && <Alert>{state.error}</Alert>}
      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="username" required autoFocus defaultValue={String(state.values?.email ?? '')} />
      </Field>
      <Field label="Password" htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <Button type="submit" size="lg" className="w-full" disabled={pending} icon={pending ? 'loader' : undefined}>
        {pending ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  )
}

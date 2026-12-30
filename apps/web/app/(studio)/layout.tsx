import type { ReactNode } from 'react'
import { logout } from '../actions'
import { Icon } from '@/components/icons'
import { Shell } from '@/components/nav'
import { requireSession } from '@/lib/session'

export default async function StudioLayout({ children }: { children: ReactNode }) {
  const user = await requireSession()
  return (
    <Shell
      user={{ name: user.name, email: user.email, role: user.role }}
      signOut={
        <form action={logout}>
          <button
            type="submit"
            title="Sign out"
            className="grid size-8 place-items-center rounded-control text-shell-muted transition-colors hover:bg-shell-raised hover:text-shell-text"
          >
            <Icon name="logOut" size={16} aria-label="Sign out" />
          </button>
        </form>
      }
    >
      {children}
    </Shell>
  )
}

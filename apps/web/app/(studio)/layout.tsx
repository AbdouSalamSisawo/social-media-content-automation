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
            role="menuitem"
            className="flex h-10 w-full items-center gap-2.5 rounded-full px-3 text-sm font-medium text-ink transition-colors hover:bg-sunken"
          >
            <Icon name="logOut" size={16} className="text-subtle" />
            Sign out
          </button>
        </form>
      }
    >
      {children}
    </Shell>
  )
}

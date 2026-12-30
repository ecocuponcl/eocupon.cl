"use client"

import Link from "next/link"
import Image from "next/image"
import { usePathname, useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import {
  Home,
  Ticket,
  ShoppingBag,
  Plus,
  MessageCircle,
  Gift,
  Plug,
  User,
  LogOut,
  Menu,
  ChevronRight,
} from "lucide-react"
import type { User as SupabaseUser } from "@supabase/supabase-js"
import { cn } from "@/lib/utils"

interface DashboardNavProps {
  user: SupabaseUser
  /** Si la cuenta tiene acceso al catálogo (plan business+) */
  catalogEnabled?: boolean
  loyaltyEnabled?: boolean
  sidebar?: boolean
}

// Los accesos con ancla son acciones dentro de una página, no páginas independientes.
const NAV_ITEMS = {
  home: { href: "/dashboard", label: "Inicio", icon: Home, exact: true },
  create: { href: "/dashboard/crear", label: "Crear promoción", icon: Plus, exact: false },
  coupons: { href: "/dashboard/mis-cupones", label: "Cupones", icon: Ticket, exact: false },
  loyalty: { href: "/dashboard/crear#tarjeta-premios", label: "Tarjeta de premios", icon: Gift, exact: false },
  catalog: { href: "/integraciones?onboarding=jumpseller#comercios", label: "Catálogo", icon: ShoppingBag, exact: false },
  chatgpt: { href: "/integraciones#chatgpt", label: "ChatGPT", icon: MessageCircle, exact: false },
  channels: { href: "/integraciones", label: "Canales", icon: Plug, exact: false },
  account: { href: "/dashboard/cuenta", label: "Mi cuenta", icon: User, exact: false },
} as const

export function DashboardNav({ user, catalogEnabled = false, loyaltyEnabled = false, sidebar = false }: DashboardNavProps) {
  const router = useRouter()
  const pathname = usePathname()

  const handleLogout = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push("/")
    router.refresh()
  }

  const businessName =
    (user.user_metadata?.business_name as string | undefined) || "Mi negocio"

  const items = [
    NAV_ITEMS.home,
    NAV_ITEMS.create,
    NAV_ITEMS.coupons,
    ...(loyaltyEnabled ? [NAV_ITEMS.loyalty] : []),
    ...(catalogEnabled ? [NAV_ITEMS.catalog] : []),
    NAV_ITEMS.chatgpt,
    NAV_ITEMS.channels,
    NAV_ITEMS.account,
  ]

  const isActive = (href: string, exact: boolean) =>
    !href.includes("#") && (exact ? pathname === href : pathname === href || pathname.startsWith(href + "/"))

  return (
    <header className={cn("sticky top-0 z-50 border-b border-border bg-background", sidebar && "lg:self-start lg:h-dvh lg:max-h-dvh lg:overflow-y-auto lg:w-56 lg:shrink-0 lg:border-b-0 lg:border-r")}>
      <div className={cn("container mx-auto flex h-16 items-center justify-between px-4", sidebar && "lg:h-auto lg:min-h-full lg:flex-col lg:items-stretch lg:justify-start lg:gap-8 lg:py-6")}>
        {/* Logo */}
        <Link
          href="/dashboard"
          className="flex items-center gap-2 shrink-0"
          aria-label="Ecocupon — inicio del panel"
        >
          <Image src="/icon.svg" alt="" width={36} height={36} className="rounded-xl" />
          <span className="hidden text-lg font-bold text-foreground sm:inline">Ecocupon</span>
        </Link>

        {/* Menú lateral en escritorio; menú desplegable en tamaños menores. */}
        <nav className={cn("hidden items-center gap-0.5", sidebar ? "lg:flex lg:flex-1 lg:flex-col lg:items-stretch lg:gap-1" : "md:flex")} aria-label="Navegación principal">
          {items.map(({ href, label, icon: Icon, exact }) => (
            <Button key={href + label} asChild
                variant={isActive(href, exact) ? "secondary" : "ghost"}
                size="sm"
                className={cn("gap-1.5", sidebar && "lg:w-full lg:justify-start lg:gap-3 lg:px-3")}
                aria-current={isActive(href, exact) ? "page" : undefined}
              >
                <Link href={href} aria-label={label}>
                  <Icon className="h-4 w-4" />
                  <span className="hidden lg:inline">{label}</span>
                </Link>
              </Button>
          ))}
        </nav>

        <div className={cn("flex items-center gap-2", sidebar && "lg:mt-auto lg:border-t lg:pt-4")}>
          {/* Menú de usuario (escritorio) */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className={cn("hidden gap-2", sidebar ? "lg:flex" : "md:flex")}>
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#123b31] text-xs font-semibold text-[#ccf27f]">
                  {businessName.charAt(0).toUpperCase()}
                </div>
                <span className="hidden max-w-[120px] truncate lg:inline">{businessName}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <div className="px-2 py-1.5">
                <p className="text-sm font-medium truncate">{businessName}</p>
                <p className="text-xs text-muted-foreground truncate">{user.email}</p>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/dashboard/cuenta" className="cursor-pointer">
                  <User className="mr-2 h-4 w-4" />
                  Mi cuenta
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={handleLogout}
                className="text-destructive focus:text-destructive cursor-pointer"
              >
                <LogOut className="mr-2 h-4 w-4" />
                Cerrar sesión
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Menú móvil y tablet */}
          <Sheet>
            <SheetTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                className={cn("size-11", sidebar ? "lg:hidden" : "md:hidden")}
                aria-label="Abrir menú de navegación"
              >
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="flex w-72 max-w-[85vw] flex-col p-0">
              <SheetHeader className="border-b border-border px-5 py-4">
                <SheetTitle className="flex items-center gap-2 text-left">
                  <Image src="/icon.svg" alt="" width={28} height={28} className="rounded-lg" />
                  Ecocupon
                </SheetTitle>
                {/* Perfil compacto */}
                <div className="mt-2 flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#123b31] text-sm font-bold text-[#ccf27f]">
                    {businessName.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{businessName}</p>
                    <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                  </div>
                </div>
              </SheetHeader>

              <nav className="min-h-0 flex-1 overflow-y-auto px-3 py-3" aria-label="Menú móvil">
                {items.map(({ href, label, icon: Icon, exact }) => (
                  <SheetClose key={href + label} asChild>
                    <Link
                      href={href}
                      aria-current={isActive(href, exact) ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                        isActive(href, exact)
                          ? "bg-[#123b31] text-white"
                          : "text-foreground hover:bg-muted",
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {label}
                      {isActive(href, exact) && (
                        <ChevronRight className="ml-auto h-4 w-4 opacity-50" />
                      )}
                    </Link>
                  </SheetClose>
                ))}
              </nav>

              <div className="border-t border-border px-3 py-3">
                <button
                  onClick={handleLogout}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10"
                >
                  <LogOut className="h-4 w-4 shrink-0" />
                  Cerrar sesión
                </button>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  )
}

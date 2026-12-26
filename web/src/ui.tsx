import type { ComponentProps, ReactNode } from 'react'

export function Page({
  back,
  title,
  actions,
  notices,
  wide = false,
  plain = false,
  children,
}: {
  back?: { label: string; href: string }
  title?: string
  actions?: ReactNode
  notices?: ReactNode
  wide?: boolean
  plain?: boolean
  children: ReactNode
}) {
  const frame = `border-t border-line bg-page lg:rounded-t-xl lg:border-x ${wide ? 'lg:mx-2' : 'lg:mx-72'}`

  return (
    <div className={`flex h-dvh flex-col ${plain ? 'bg-page' : 'bg-pane'}`}>
      <header className="flex min-h-13 shrink-0 flex-wrap items-center gap-1 px-2 py-2">
        {back && <IconLink icon="back" {...back} />}
        {title && (
          <h1 className="min-w-0 flex-1 basis-40 truncate px-1 font-medium text-heading" title={title}>
            {title}
          </h1>
        )}
        {actions && <div className="ml-auto flex items-center gap-1">{actions}</div>}
      </header>
      {notices}
      <main
        className={`min-h-0 flex-1 ${wide ? 'flex flex-col overflow-hidden' : 'overflow-y-auto'} ${plain ? '' : frame}`}
      >
        {wide ? children : <div className="mx-auto grid max-w-2xl gap-4 px-6 pt-10 pb-16">{children}</div>}
      </main>
    </div>
  )
}

export function Title({ children, ...props }: ComponentProps<'h1'>) {
  return <h1 className="text-3xl font-medium tracking-tight text-heading" {...props}>{children}</h1>
}

const buttonStyles = {
  primary: 'border border-heading bg-heading text-page hover:opacity-90',
  secondary: 'border border-line text-heading hover:border-body',
  link: 'underline hover:text-heading',
}

type ButtonProps = ComponentProps<'button'> & { variant?: keyof typeof buttonStyles }

export function Button({ variant = 'primary', ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={`w-full cursor-pointer rounded-md px-3 py-2.5 disabled:cursor-default  ${buttonStyles[variant]}`}
      {...props}
    />
  )
}

export function Field({ label, ...props }: ComponentProps<'input'> & { label: string }) {
  return (
    <label className="grid gap-1">
      {label}
      <input
        className="w-full rounded-md border border-line px-3 py-2.5 text-heading"
        {...props}
      />
    </label>
  )
}

export function ErrorMessage({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-danger">
      {children}
    </p>
  )
}

export function TextLink(props: ComponentProps<'a'>) {
  return <a className="justify-self-start underline hover:text-heading" {...props} />
}

const icons = {
  add: 'M12 5v14M5 12h14',
  back: 'M15 6l-6 6 6 6',
  chats: 'M20 15a2 2 0 0 1-2 2H9l-5 4V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z',
  close: 'M6 6l12 12M18 6L6 18',
  delete: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  files: 'M3 6a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z',
  folder: 'M9 6l6 6-6 6',
  loading: 'M12 4a8 8 0 1 0 8 8',
  map: 'M9.5 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM20 9.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM15.5 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM9.5 7.5l6.5 1.5M8 9.3l3.8 6.4M17.2 11.3l-2.9 4.5',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  newFolder:
    'M3 6a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM12 10.5v6M9 13.5h6',
  note: 'M6 3h8l5 5v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M8.5 13h7M8.5 17h4.5',
  send: 'M12 19V5M6 11l6-6 6 6',
  settings:
    'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-2.82 1.18V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 7.18 19.73l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 3.09 14H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.18-2.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 10 3.09V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 2.82 1.18l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 20.91 10H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
}

export function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className={`size-4.5 ${name === 'loading' ? 'animate-spin motion-reduce:animate-none' : ''}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'more' ? 2.5 : 1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={icons[name]} />
    </svg>
  )
}

type IconProps = { icon: keyof typeof icons; label: string; size?: keyof typeof iconSizes }

const iconSizes = { normal: 'size-9', small: 'size-7' }
const iconStyle =
  'grid shrink-0 cursor-pointer place-items-center rounded-md hover:bg-heading/5 hover:text-heading aria-[current=page]:bg-heading/8 aria-[current=page]:text-heading aria-expanded:text-heading disabled:cursor-default'

export function IconButton({ icon, label, size = 'normal', ...props }: ComponentProps<'button'> & IconProps) {
  return (
    <button type="button" className={`${iconStyle} ${iconSizes[size]}`} aria-label={label} title={label} {...props}>
      <Icon name={icon} />
    </button>
  )
}

export function IconLink({ icon, label, size = 'normal', ...props }: ComponentProps<'a'> & IconProps) {
  return (
    <a className={`${iconStyle} ${iconSizes[size]}`} aria-label={label} title={label} {...props}>
      <Icon name={icon} />
    </a>
  )
}

const headerItemStyle =
  'rounded-md px-2.5 py-1.5 text-sm hover:bg-heading/5 hover:text-heading aria-pressed:bg-heading/8 aria-pressed:text-heading'

export function HeaderLink(props: ComponentProps<'a'>) {
  return <a className={headerItemStyle} {...props} />
}

export function HeaderButton(props: ComponentProps<'button'>) {
  return (
    <button type="button" className={`cursor-pointer disabled:cursor-default ${headerItemStyle}`} {...props} />
  )
}

export function PaneHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex h-10 shrink-0 items-center justify-between pl-2">
      <h2 className="font-medium text-heading">{title}</h2>
      {children}
    </div>
  )
}

export function PaneItem({
  title,
  icon,
  href,
  isOpen = false,
  busy,
  onDelete,
}: {
  title: string
  icon?: keyof typeof icons
  href: string
  isOpen?: boolean
  busy: boolean
  onDelete: () => void
}) {
  return (
    <li className={`group flex items-center rounded-md ${isOpen ? 'bg-heading/8' : 'hover:bg-heading/5'}`}>
      <a
        href={href}
        title={title}
        aria-current={isOpen ? 'page' : undefined}
        className={`flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 hover:text-heading ${isOpen ? 'text-heading' : ''}`}
      >
        {icon && <span className="shrink-0"><Icon name={icon} /></span>}
        <span className="truncate">{title}</span>
      </a>
      <div className="opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
        <IconButton icon="delete" size="small" label={`Delete ${title}`} disabled={busy} onClick={onDelete} />
      </div>
    </li>
  )
}
